import { Injectable, OnModuleInit } from "@nestjs/common";
import {
  ReportReasonRepository,
  ReportReasonRow,
} from "@src/database/repository/report-reason.repository";

// 신고 사유는 마이그레이션으로만 바뀌므로 기동 때 한 번 읽어 메모리에 둠
@Injectable()
export class ReportReasonService implements OnModuleInit {
  private reasons: readonly ReportReasonRow[] = [];

  constructor(
    private readonly reportReasonRepository: ReportReasonRepository,
  ) {}

  async onModuleInit() {
    // 조회 오류는 잡지 않고 기동을 실패시킴
    this.reasons = await this.reportReasonRepository.findAll();
  }

  getAll(): ReportReasonRow[] {
    return [...this.reasons];
  }

  has(code: string): boolean {
    return this.reasons.some((reason) => reason.code === code);
  }
}
