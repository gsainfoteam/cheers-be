import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { UserContext } from "@src/auth/context/user-context";
import { DatabaseService } from "@src/database/database.service";
import {
  CoffeeChatRequestRepository,
  SentRequestRow,
} from "@src/database/repository/coffee-chat-request.repository";
import { GraduatedCardRepository } from "@src/database/repository/graduated-card.repository";
import { StudentRepository } from "@src/database/repository/student.repository";
import { NotificationService } from "@src/notification/notification.service";
import { FileService } from "@src/file/file.service";
import { CheersNotificationBuilder } from "./cheers-notification.builder";
import {
  DEFAULT_RANDOM_SEED_MINUTES,
  GRADUATED_FALLBACK_NAME,
  WITHDRAWN_ACCOUNT_NAME,
} from "./cheers.constants";
import {
  randomSeed,
  retryAvailableAt,
  toOffset,
  toRequestStatus,
} from "./cheers.utils";
import {
  CreateRequestDto,
  CreateRequestResponseDto,
} from "./dto/create-request.dto";
import { CheersCardDto, GraduatedListQueryDto } from "./dto/graduated-list.dto";
import { PageResponseDto, PaginationQueryDto } from "./dto/pagination.dto";
import {
  RequestGraduatedDto,
  SentRequestDetailDto,
  SentRequestDto,
} from "./dto/sent-request.dto";

// API 명세 "커피챗 · 재학생" 섹션. 받은 요청 · 연락처 공유(현업자)는 CheersGraduatedService
@Injectable()
export class CheersStudentService {
  private readonly randomSeedMinutes: number;

  constructor(
    configService: ConfigService,
    private readonly dbService: DatabaseService,
    private readonly studentRepository: StudentRepository,
    private readonly graduatedCardRepository: GraduatedCardRepository,
    private readonly coffeeChatRequestRepository: CoffeeChatRequestRepository,
    private readonly notificationService: NotificationService,
    private readonly notificationBuilder: CheersNotificationBuilder,
    private readonly fileService: FileService,
  ) {
    // 빈 값은 미설정으로 봄
    const raw = configService.get<string>("CHEERS_RANDOM_SEED_MINUTES")?.trim();
    const minutes = raw ? Number(raw) : DEFAULT_RANDOM_SEED_MINUTES;
    if (!Number.isInteger(minutes) || minutes <= 0) {
      throw new Error(
        "CHEERS_RANDOM_SEED_MINUTES must be a positive integer (minutes).",
      );
    }
    this.randomSeedMinutes = minutes;
  }

  async getGraduatedList(
    query: GraduatedListQueryDto,
    user: UserContext,
  ): Promise<PageResponseDto<CheersCardDto>> {
    const { rows, total } = await this.graduatedCardRepository.findPage({
      sort: query.sort,
      offset: toOffset(query.page, query.size),
      limit: query.size,
      // 같은 구간 안에서는 페이지를 넘겨도 random 순서가 유지됨
      seed: randomSeed(new Date(), this.randomSeedMinutes),
    });
    // 같은 회사 현업자가 여러 명이어도 로고 key당 한 번만 서명
    const logoUrls = await this.fileService.getPresignedUrls(
      rows.map((row) => row.companyLogoKey),
    );

    // 현업자가 조회하면 재학생 요청 이력이 없어 빈 Map
    const latestRequests =
      await this.coffeeChatRequestRepository.findLatestCreatedAtByGraduated(
        user.userPk,
        rows.map((row) => row.graduatedPk),
      );
    const now = new Date();

    return {
      items: rows.map((row) => ({
        graduated_id: row.graduatedPk,
        retry_available_at:
          retryAvailableAt(
            latestRequests.get(row.graduatedPk),
            now,
          )?.toISOString() ?? null,
        nickname: row.nickname,
        company: row.company,
        company_logo_url: row.companyLogoKey
          ? (logoUrls.get(row.companyLogoKey) ?? null)
          : null,
        department: row.department,
        job: row.job,
        hashtags: row.hashtags ?? [],
        links: row.links ?? [],
        last_active_at: row.lastActiveAt.toISOString(),
        can_request: row.canRequest,
      })),
      page: query.page,
      size: query.size,
      total,
    };
  }

  async createRequest(
    userPk: string,
    req: CreateRequestDto,
  ): Promise<CreateRequestResponseDto> {
    const { request, target } = await this.dbService.db.transaction(
      async (tx) => {
        const me = await this.studentRepository.findByUserPkWithLatestProfile(
          userPk,
          tx,
        );
        // active 재학생은 추가 정보가 항상 있음 (방어 코드)
        if (!me?.latest) {
          throw new ForbiddenException("Student profile not found");
        }

        const graduated = await this.graduatedCardRepository.findRequestTarget(
          req.graduated_id,
          tx,
        );
        if (!graduated) {
          throw new NotFoundException("Graduated not found");
        }
        if (
          !graduated.contact ||
          (!graduated.contact.emailEnabled && !graduated.contact.kakaoEnabled)
        ) {
          throw new ConflictException(
            "Graduated does not accept coffee chat requests",
          );
        }

        // 같은 현업자에게 7일 안에 다시 요청 불가 (CRB-109). 락으로 동시 요청도 직렬화
        const retryAt = retryAvailableAt(
          await this.coffeeChatRequestRepository.lockAndFindLatestCreatedAt(
            me.student.pk,
            graduated.graduatedPk,
            tx,
          ),
        );
        if (retryAt) {
          throw new ConflictException({
            message: "Coffee chat request already sent recently",
            retry_available_at: retryAt.toISOString(),
          });
        }

        // 요청 당시의 재학생 정보 버전 (현재 = 가장 큰 version)
        const inserted = await this.coffeeChatRequestRepository.insert(
          {
            graduatedPk: graduated.graduatedPk,
            studentPk: me.student.pk,
            studentProfilePk: me.latest.profile.pk,
            message: req.message,
          },
          tx,
        );
        return { request: inserted, target: graduated };
      },
    );

    // notification_log가 coffee_chat_request를 참조하므로 커밋 뒤에 호출
    this.notificationService.notifyAsync(
      this.notificationBuilder.requested(request.pk, target),
    );

    return { id: request.pk, created_at: request.createdAt.toISOString() };
  }

  async getSentList(
    userPk: string,
    query: PaginationQueryDto,
  ): Promise<PageResponseDto<SentRequestDto>> {
    const { rows, total } = await this.coffeeChatRequestRepository.findSentPage(
      userPk,
      toOffset(query.page, query.size),
      query.size,
    );

    return {
      items: rows.map((row) => this.toSentRequestDto(row)),
      page: query.page,
      size: query.size,
      total,
    };
  }

  async getSentDetail(
    userPk: string,
    requestPk: string,
  ): Promise<SentRequestDetailDto> {
    const row = await this.dbService.db.transaction(async (tx) => {
      const found = await this.coffeeChatRequestRepository.findSentByPk(
        requestPk,
        userPk,
        tx,
      );
      if (!found) {
        throw new NotFoundException("Coffee chat request not found");
      }

      // 공유받은 연락처를 처음 확인한 시각
      if (found.contactSharedAt && !found.studentViewedAt) {
        await this.coffeeChatRequestRepository.markStudentViewed(found.pk, tx);
      }
      return found;
    });

    // 탈퇴한 현업자는 프로필 정보(로고 · 링크)를 내리지 않으므로 로고도 서명하지 않음
    const logoKey = row.graduatedActive ? row.graduated.companyLogoKey : null;
    const logoUrls = await this.fileService.getPresignedUrls([logoKey]);

    return {
      ...this.toSentRequestDto(row),
      graduated: {
        ...this.toRequestGraduatedDto(row),
        company_logo_url: logoKey ? (logoUrls.get(logoKey) ?? null) : null,
        links: row.graduatedActive ? (row.graduated.links ?? []) : [],
      },
      reported: row.reported,
      shared_contact: row.contactSharedAt
        ? {
            // 탈퇴 처리 후에는 이름이 지워지고, 유예기간 중에는 다른 회원에게 보이지 않아야 함
            name: row.graduatedActive
              ? (row.graduatedName ?? GRADUATED_FALLBACK_NAME)
              : WITHDRAWN_ACCOUNT_NAME,
            // 탈퇴한 현업자의 연락처는 내리지 않음 (유예기간 중 탈퇴를 취소하면 다시 내려감)
            email: row.graduatedActive ? row.sharedEmail : null,
            phone: row.graduatedActive ? row.sharedPhone : null,
            shared_at: row.contactSharedAt.toISOString(),
          }
        : null,
    };
  }

  private toSentRequestDto(row: SentRequestRow): SentRequestDto {
    return {
      id: row.pk,
      graduated: this.toRequestGraduatedDto(row),
      graduated_withdrawn: !row.graduatedActive,
      message: row.message ?? "",
      status: toRequestStatus(row),
      created_at: row.createdAt.toISOString(),
    };
  }

  // 탈퇴했거나 유예기간 중인 현업자의 프로필 정보(부서 · 해시태그)는 DB에는 남아 있어도 내리지 않음
  private toRequestGraduatedDto(row: SentRequestRow): RequestGraduatedDto {
    return {
      graduated_id: row.graduated.graduatedPk,
      nickname: row.graduated.nickname,
      company: row.graduated.company,
      department: row.graduatedActive ? row.graduated.department : null,
      job: row.graduated.job,
      hashtags: row.graduatedActive ? (row.graduated.hashtags ?? []) : [],
    };
  }
}
