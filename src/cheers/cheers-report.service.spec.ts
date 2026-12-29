import {
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  NotFoundException,
} from "@nestjs/common";
import { CheersReportService, ReporterType } from "./cheers-report.service";

describe("CheersReportService", () => {
  const reportReasonService = { has: jest.fn() };
  const coffeeChatRequestRepository = { findParticipants: jest.fn() };
  const coffeeChatReportRepository = { create: jest.fn() };
  const graduatedRepository = { findByUserPk: jest.fn() };
  const configService = { get: jest.fn() };
  const slackService = { sendText: jest.fn() };
  const env = (values: Record<string, string>) =>
    configService.get.mockImplementation((key: string) => values[key]);
  const create = () =>
    new CheersReportService(
      reportReasonService as never,
      coffeeChatRequestRepository as never,
      coffeeChatReportRepository as never,
      graduatedRepository as never,
      configService as never,
      slackService as never,
    );
  let service: CheersReportService;
  const report = (type: ReporterType, userPk: string, detail?: string) =>
    service.report(type, userPk, "request", { reason: "abuse", detail });

  beforeEach(() => {
    jest.resetAllMocks();
    env({
      SLACK_REPORT_WEBHOOK_URL: "https://hooks.slack.test/report",
      ADMIN_BASE_URL: "https://cheers.test/admin",
    });
    slackService.sendText.mockResolvedValue(undefined);
    service = create();
    reportReasonService.has.mockReturnValue(true);
    graduatedRepository.findByUserPk.mockResolvedValue({
      verifiedAt: new Date(),
    });
    coffeeChatRequestRepository.findParticipants.mockResolvedValue({
      studentUserPk: "s",
      graduatedUserPk: "g",
    });
    coffeeChatReportRepository.create.mockResolvedValue({
      pk: "report",
      createdAt: new Date("2026-12-29T00:00:00.000Z"),
    });
  });

  it.each([
    ["student", "s", "g"],
    ["graduated", "g", "s"],
  ] as const)("%s의 신고 대상은 요청의 상대", async (type, me, other) => {
    await expect(report(type, me, "")).resolves.toEqual({
      id: "report",
      created_at: "2026-12-29T00:00:00.000Z",
    });
    expect(coffeeChatReportRepository.create).toHaveBeenCalledWith(
      {
        coffeeChatRequestPk: "request",
        reporterUserPk: me,
        reportedUserPk: other,
        reasonCode: "abuse",
        detail: null,
      },
      60_000,
    );
  });

  it("목록에 없는 사유는 400", async () => {
    reportReasonService.has.mockReturnValue(false);
    await expect(report("student", "s")).rejects.toThrow(BadRequestException);
  });

  it("명함 인증이 취소된 현업자는 403", async () => {
    graduatedRepository.findByUserPk.mockResolvedValue({ verifiedAt: null });
    await expect(report("graduated", "g")).rejects.toThrow(ForbiddenException);
  });

  it("남의 요청이나 없는 요청은 404", async () => {
    await expect(report("student", "g")).rejects.toThrow(NotFoundException);
    coffeeChatRequestRepository.findParticipants.mockResolvedValue(null);
    await expect(report("student", "s")).rejects.toThrow(NotFoundException);
    expect(coffeeChatReportRepository.create).not.toHaveBeenCalled();
  });

  it("방금 신고한 요청은 429이고 알리지 않음", async () => {
    const retryAvailableAt = new Date("2026-12-29T00:01:00.000Z");
    coffeeChatReportRepository.create.mockResolvedValue({ retryAvailableAt });
    await expect(report("student", "s")).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
      response: { retry_available_at: retryAvailableAt },
    });
    expect(slackService.sendText).not.toHaveBeenCalled();
  });

  it("접수되면 신고 채널에 어드민 링크만 알림", async () => {
    await report("student", "s", "개인정보가 담긴 상세");
    expect(slackService.sendText.mock.calls).toEqual([
      [
        "*[NEW REPORT]* 커피챗 신고가 접수됐습니다.\nhttps://cheers.test/admin/reports/report",
        { channel: "report" },
      ],
    ]);
  });

  it("환경 변수가 없으면 기동 때 bug 채널에 한 번 알림", async () => {
    env({});
    service = create();
    service.onModuleInit();
    await report("student", "s");
    expect(slackService.sendText.mock.calls).toEqual([
      [
        expect.stringContaining("SLACK_REPORT_WEBHOOK_URL, ADMIN_BASE_URL"),
        { channel: "bug" },
      ],
    ]);
  });

  it("Slack 발송이 실패해도 신고는 접수", async () => {
    slackService.sendText.mockRejectedValue(new Error("down"));
    await expect(report("student", "s")).resolves.toHaveProperty("id");
  });
});
