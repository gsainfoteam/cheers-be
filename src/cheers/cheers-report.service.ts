import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { CoffeeChatReportRepository } from "@src/database/repository/coffee-chat-report.repository";
import { CoffeeChatRequestRepository } from "@src/database/repository/coffee-chat-request.repository";
import { GraduatedRepository } from "@src/database/repository/graduated.repository";
import { CreateReportDto, CreateReportResponseDto } from "./dto/report.dto";
import { ReportReasonService } from "./report-reason.service";

// 신고를 보내는 쪽. student는 보낸 요청의 현업자를, graduated는 받은 요청의 재학생을 신고
export type ReporterType = "student" | "graduated";

@Injectable()
export class CheersReportService {
  constructor(
    private readonly reportReasonService: ReportReasonService,
    private readonly coffeeChatRequestRepository: CoffeeChatRequestRepository,
    private readonly coffeeChatReportRepository: CoffeeChatReportRepository,
    private readonly graduatedRepository: GraduatedRepository,
  ) {}

  async report(
    reporterType: ReporterType,
    userPk: string,
    requestPk: string,
    body: CreateReportDto,
  ): Promise<CreateReportResponseDto> {
    if (!this.reportReasonService.has(body.reason)) {
      throw new BadRequestException("Unknown report reason");
    }
    // 받은 신청의 다른 API와 같이, 명함 인증이 취소된 현업자는 막음
    if (reporterType === "graduated") {
      const graduated = await this.graduatedRepository.findByUserPk(userPk);
      if (!graduated?.verifiedAt) {
        throw new ForbiddenException("Business card verification is required");
      }
    }

    const participants =
      await this.coffeeChatRequestRepository.findParticipants(requestPk);
    const [reporterUserPk, reportedUserPk] =
      reporterType === "student"
        ? [participants?.studentUserPk, participants?.graduatedUserPk]
        : [participants?.graduatedUserPk, participants?.studentUserPk];
    // 남의 요청은 없는 것으로 봄
    if (reporterUserPk !== userPk || !reportedUserPk) {
      throw new NotFoundException("Coffee chat request not found");
    }

    // 상대가 탈퇴했어도 접수
    const created = await this.coffeeChatReportRepository.create({
      coffeeChatRequestPk: requestPk,
      reporterUserPk,
      reportedUserPk,
      reasonCode: body.reason,
      detail: body.detail || null,
    });
    if (!created) {
      throw new ConflictException("Already reported");
    }

    return { id: created.pk, created_at: created.createdAt.toISOString() };
  }
}
