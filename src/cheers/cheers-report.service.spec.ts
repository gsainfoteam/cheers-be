import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { CheersReportService, ReporterType } from "./cheers-report.service";

describe("CheersReportService", () => {
  const reportReasonService = { has: jest.fn() };
  const coffeeChatRequestRepository = { findParticipants: jest.fn() };
  const coffeeChatReportRepository = { create: jest.fn() };
  const graduatedRepository = { findByUserPk: jest.fn() };
  const service = new CheersReportService(
    reportReasonService as never,
    coffeeChatRequestRepository as never,
    coffeeChatReportRepository as never,
    graduatedRepository as never,
  );
  const report = (type: ReporterType, userPk: string, detail?: string) =>
    service.report(type, userPk, "request", { reason: "abuse", detail });

  beforeEach(() => {
    jest.resetAllMocks();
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
    expect(coffeeChatReportRepository.create).toHaveBeenCalledWith({
      coffeeChatRequestPk: "request",
      reporterUserPk: me,
      reportedUserPk: other,
      reasonCode: "abuse",
      detail: null,
    });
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

  it("두 번째 신고는 409", async () => {
    coffeeChatReportRepository.create.mockResolvedValue(null);
    await expect(report("student", "s")).rejects.toThrow(ConflictException);
  });
});
