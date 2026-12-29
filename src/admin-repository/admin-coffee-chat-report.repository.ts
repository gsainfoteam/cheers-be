import { Injectable } from "@nestjs/common";
import { and, count, desc, eq, gte, lt, SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { DatabaseService } from "@src/database/database.service";
import { isActiveAccountAs } from "@src/database/repository/user.sql";
import { isProfileCompany } from "@src/database/repository/company.sql";
import { TxType } from "@src/global/types/tx.types";
import { coffeeChatReport } from "@drizzle/schema/coffee-chat-report";
import { coffeeChatRequest } from "@drizzle/schema/coffee-chat-request";
import { companyAlias } from "@drizzle/schema/company-alias";
import { department } from "@drizzle/schema/department";
import { graduated } from "@drizzle/schema/graduated";
import { graduatedProfile } from "@drizzle/schema/graduated-profile";
import { reportReason } from "@drizzle/schema/report-reason";
import { student } from "@drizzle/schema/student";
import { studentProfile } from "@drizzle/schema/student-profile";
import { users } from "@drizzle/schema/users";

type ReportRow = typeof coffeeChatReport.$inferSelect;

export type AdminReportStatus = ReportRow["status"];

export type AdminCoffeeChatReportRow = Pick<
  ReportRow,
  | "pk"
  | "status"
  | "reporterUserPk"
  | "detail"
  | "adminMemo"
  | "createdAt"
  | "updatedAt"
> & {
  reason: { code: string; label: string };
  student: {
    userPk: string;
    // 탈퇴 처리 후에는 null
    name: string | null;
    // 요청 당시 학과
    department: string;
    active: boolean;
  };
  graduated: {
    userPk: string;
    name: string | null;
    nickname: string;
    company: string;
    active: boolean;
  };
  request: {
    pk: string;
    message: string | null;
    createdAt: Date;
    contactSharedAt: Date | null;
  };
};

export type AdminCoffeeChatReportFilter = {
  status?: AdminReportStatus;
  reportedUserPk?: string;
  // 접수 시각 [createdFrom, createdTo)
  createdFrom?: Date;
  createdTo?: Date;
};

const studentUser = alias(users, "student_user");
const graduatedUser = alias(users, "graduated_user");

// 이메일 · 전화번호 · 공유된 연락처는 읽지 않음
const reportColumns = {
  pk: coffeeChatReport.pk,
  status: coffeeChatReport.status,
  reporterUserPk: coffeeChatReport.reporterUserPk,
  detail: coffeeChatReport.detail,
  adminMemo: coffeeChatReport.adminMemo,
  createdAt: coffeeChatReport.createdAt,
  updatedAt: coffeeChatReport.updatedAt,
  reason: { code: reportReason.code, label: reportReason.label },
  student: {
    userPk: studentUser.pk,
    name: studentUser.name,
    department: department.name,
    active: sql<boolean>`${isActiveAccountAs("student_user")}`,
  },
  graduated: {
    userPk: graduatedUser.pk,
    name: graduatedUser.name,
    nickname: graduatedProfile.nickname,
    company: companyAlias.name,
    active: sql<boolean>`${isActiveAccountAs("graduated_user")}`,
  },
  request: {
    pk: coffeeChatRequest.pk,
    message: coffeeChatRequest.message,
    createdAt: coffeeChatRequest.createdAt,
    contactSharedAt: coffeeChatRequest.contactSharedAt,
  },
};

const toConditions = (filter: AdminCoffeeChatReportFilter): SQL | undefined =>
  and(
    filter.status && eq(coffeeChatReport.status, filter.status),
    filter.reportedUserPk
      ? eq(coffeeChatReport.reportedUserPk, filter.reportedUserPk)
      : undefined,
    filter.createdFrom && gte(coffeeChatReport.createdAt, filter.createdFrom),
    filter.createdTo && lt(coffeeChatReport.createdAt, filter.createdTo),
  );

@Injectable()
export class AdminCoffeeChatReportRepository {
  constructor(private readonly dbService: DatabaseService) {}

  private selectReports() {
    return this.dbService.db
      .select(reportColumns)
      .from(coffeeChatReport)
      .innerJoin(
        reportReason,
        eq(reportReason.code, coffeeChatReport.reasonCode),
      )
      .innerJoin(
        coffeeChatRequest,
        eq(coffeeChatRequest.pk, coffeeChatReport.coffeeChatRequestPk),
      )
      .innerJoin(student, eq(student.pk, coffeeChatRequest.studentPk))
      .innerJoin(studentUser, eq(studentUser.pk, student.userPk))
      .innerJoin(
        studentProfile,
        eq(studentProfile.pk, coffeeChatRequest.studentProfilePk),
      )
      .innerJoin(department, eq(department.pk, studentProfile.departmentPk))
      .innerJoin(graduated, eq(graduated.pk, coffeeChatRequest.graduatedPk))
      .innerJoin(graduatedUser, eq(graduatedUser.pk, graduated.userPk))
      .innerJoin(
        graduatedProfile,
        eq(graduatedProfile.graduatedPk, coffeeChatRequest.graduatedPk),
      )
      .innerJoin(companyAlias, isProfileCompany);
  }

  /*
    SELECT 신고 + report_reason + coffee_chat_request + 재학생 + 현업자
    FROM coffee_chat_report ... WHERE <filter>
    ORDER BY created_at DESC, pk DESC LIMIT ?1 OFFSET ?2;
    SELECT count(*) FROM coffee_chat_report WHERE <filter>;
     */
  async findPage(
    filter: AdminCoffeeChatReportFilter,
    offset: number,
    limit: number,
  ): Promise<{ rows: AdminCoffeeChatReportRow[]; total: number }> {
    const where = toConditions(filter);
    const [rows, [{ total }]] = await Promise.all([
      this.selectReports()
        .where(where)
        .orderBy(desc(coffeeChatReport.createdAt), desc(coffeeChatReport.pk))
        .limit(limit)
        .offset(offset),
      // join은 모두 FK라 행 수가 변하지 않음
      this.dbService.db
        .select({ total: count() })
        .from(coffeeChatReport)
        .where(where),
    ]);

    return { rows, total };
  }

  /*
    findPage와 같은 SELECT, WHERE coffee_chat_report.pk = ?1;
     */
  async findByPk(pk: string): Promise<AdminCoffeeChatReportRow | null> {
    const result = await this.selectReports().where(
      eq(coffeeChatReport.pk, pk),
    );
    return result[0] ?? null;
  }

  /*
    SELECT status, admin_memo FROM coffee_chat_report WHERE pk = ?1 FOR UPDATE;
     */
  async findForUpdate(
    pk: string,
    tx: TxType,
  ): Promise<Pick<ReportRow, "status" | "adminMemo"> | null> {
    const result = await tx
      .select({
        status: coffeeChatReport.status,
        adminMemo: coffeeChatReport.adminMemo,
      })
      .from(coffeeChatReport)
      .where(eq(coffeeChatReport.pk, pk))
      .for("update");
    return result[0] ?? null;
  }

  /*
    UPDATE coffee_chat_report SET status = ?, admin_memo = ?, updated_at = now() WHERE pk = ?;
     */
  async update(
    pk: string,
    fields: Pick<ReportRow, "status" | "adminMemo">,
    tx: TxType,
  ): Promise<void> {
    await tx
      .update(coffeeChatReport)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(coffeeChatReport.pk, pk));
  }
}
