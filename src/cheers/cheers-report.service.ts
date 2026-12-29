import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { SlackService } from "nestjs-slack";
import { CoffeeChatReportRepository } from "@src/database/repository/coffee-chat-report.repository";
import { CoffeeChatRequestRepository } from "@src/database/repository/coffee-chat-request.repository";
import { GraduatedRepository } from "@src/database/repository/graduated.repository";
import { REPORT_COOLDOWN_MS } from "./cheers.constants";
import { CreateReportDto, CreateReportResponseDto } from "./dto/report.dto";
import { ReportReasonService } from "./report-reason.service";

// 신고를 보내는 쪽. student는 보낸 요청의 현업자를, graduated는 받은 요청의 재학생을 신고
export type ReporterType = "student" | "graduated";

@Injectable()
export class CheersReportService implements OnModuleInit {
  private readonly logger = new Logger(CheersReportService.name);
  private readonly webhookUrl?: string;
  private readonly adminBaseUrl?: string;

  constructor(
    private readonly reportReasonService: ReportReasonService,
    private readonly coffeeChatRequestRepository: CoffeeChatRequestRepository,
    private readonly coffeeChatReportRepository: CoffeeChatReportRepository,
    private readonly graduatedRepository: GraduatedRepository,
    configService: ConfigService,
    private readonly slackService: SlackService,
  ) {
    this.webhookUrl = configService.get<string>("SLACK_REPORT_WEBHOOK_URL");
    this.adminBaseUrl = configService.get<string>("ADMIN_BASE_URL");
  }

  // 신고 알림 설정이 비어 있으면 기동 때 한 번 bug 채널에 알림 (CRB-122)
  onModuleInit(): void {
    const missing = [
      !this.webhookUrl && "SLACK_REPORT_WEBHOOK_URL",
      !this.adminBaseUrl && "ADMIN_BASE_URL",
    ].filter(Boolean);
    if (missing.length > 0) {
      this.send(
        "bug",
        `*[CONFIG]* 커피챗 신고 알림 환경 변수가 비어 있습니다: ${missing.join(", ")}`,
      );
    }
  }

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
    const created = await this.coffeeChatReportRepository.create(
      {
        coffeeChatRequestPk: requestPk,
        reporterUserPk,
        reportedUserPk,
        reasonCode: body.reason,
        detail: body.detail || null,
      },
      REPORT_COOLDOWN_MS,
    );
    if ("retryAvailableAt" in created) {
      throw new HttpException(
        {
          message: "Reported too recently",
          retry_available_at: created.retryAvailableAt,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.notify(created.pk);
    return { id: created.pk, created_at: created.createdAt.toISOString() };
  }

  // 접수 사실과 어드민 링크만 알림 (CRB-122). 개인정보는 넣지 않고, 응답이 늦어지지 않게 기다리지 않음
  private notify(reportPk: string): void {
    if (!this.webhookUrl) return;
    const link = this.adminBaseUrl
      ? `\n${this.adminBaseUrl}/reports/${reportPk}`
      : "";
    this.send("report", `*[NEW REPORT]* 커피챗 신고가 접수됐습니다.${link}`);
  }

  private send(channel: "report" | "bug", text: string): void {
    this.slackService.sendText(text, { channel }).catch((err) => {
      this.logger.error("Failed to send Slack notification", err);
    });
  }
}
