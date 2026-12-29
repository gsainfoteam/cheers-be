import { Injectable } from "@nestjs/common";
import { asc } from "drizzle-orm";
import { DatabaseService } from "@src/database/database.service";
import { reportReason } from "@drizzle/schema/report-reason";

export type ReportReasonRow = { code: string; label: string };

@Injectable()
export class ReportReasonRepository {
  constructor(private readonly dbService: DatabaseService) {}

  /*
  SELECT code, label FROM report_reason ORDER BY sort_order;
   */
  async findAll(): Promise<ReportReasonRow[]> {
    return this.dbService.db
      .select({ code: reportReason.code, label: reportReason.label })
      .from(reportReason)
      .orderBy(asc(reportReason.sortOrder));
  }
}
