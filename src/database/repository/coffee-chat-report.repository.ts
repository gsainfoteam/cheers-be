import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "@src/database/database.service";
import { coffeeChatReport } from "@drizzle/schema/coffee-chat-report";

@Injectable()
export class CoffeeChatReportRepository {
  constructor(private readonly dbService: DatabaseService) {}

  /*
  INSERT INTO coffee_chat_report
    (pk, coffee_chat_request_pk, reporter_user_pk, reported_user_pk, reason_code, detail)
  VALUES (...)
  ON CONFLICT (coffee_chat_request_pk, reporter_user_pk) DO NOTHING
  RETURNING pk, created_at;
   */
  // 이미 신고한 요청이면 null
  async create(
    report: Pick<
      typeof coffeeChatReport.$inferInsert,
      | "coffeeChatRequestPk"
      | "reporterUserPk"
      | "reportedUserPk"
      | "reasonCode"
      | "detail"
    >,
  ): Promise<{ pk: string; createdAt: Date } | null> {
    const result = await this.dbService.db
      .insert(coffeeChatReport)
      .values({ pk: randomUUID(), ...report })
      .onConflictDoNothing({
        target: [
          coffeeChatReport.coffeeChatRequestPk,
          coffeeChatReport.reporterUserPk,
        ],
      })
      .returning({
        pk: coffeeChatReport.pk,
        createdAt: coffeeChatReport.createdAt,
      });

    return result[0] ?? null;
  }
}
