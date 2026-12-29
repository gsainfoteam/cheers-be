import { Injectable } from "@nestjs/common";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "@src/database/database.service";
import { coffeeChatReport } from "@drizzle/schema/coffee-chat-report";
import { coffeeChatRequest } from "@drizzle/schema/coffee-chat-request";

@Injectable()
export class CoffeeChatReportRepository {
  constructor(private readonly dbService: DatabaseService) {}

  /*
  BEGIN;
  SELECT pk FROM coffee_chat_request WHERE pk = ? FOR NO KEY UPDATE;
  SELECT created_at FROM coffee_chat_report
    WHERE coffee_chat_request_pk = ? AND reporter_user_pk = ?
      AND created_at > NOW() - cooldown
    ORDER BY created_at DESC LIMIT 1;
  INSERT INTO coffee_chat_report
    (pk, coffee_chat_request_pk, reporter_user_pk, reported_user_pk, reason_code, detail)
  VALUES (...)
  RETURNING pk, created_at;
  COMMIT;
   */
  // 같은 사람이 같은 요청을 cooldownMs 안에 신고했으면 저장하지 않고 다시 가능한 시각을 돌려줌
  async create(
    report: Pick<
      typeof coffeeChatReport.$inferInsert,
      | "coffeeChatRequestPk"
      | "reporterUserPk"
      | "reportedUserPk"
      | "reasonCode"
      | "detail"
    >,
    cooldownMs: number,
  ): Promise<{ pk: string; createdAt: Date } | { retryAvailableAt: Date }> {
    return this.dbService.db.transaction(async (tx) => {
      // 동시에 들어온 요청이 둘 다 통과하지 않게 요청 행을 잠금
      await tx
        .select({ pk: coffeeChatRequest.pk })
        .from(coffeeChatRequest)
        .where(eq(coffeeChatRequest.pk, report.coffeeChatRequestPk))
        .for("no key update");

      const [recent] = await tx
        .select({ createdAt: coffeeChatReport.createdAt })
        .from(coffeeChatReport)
        .where(
          and(
            eq(
              coffeeChatReport.coffeeChatRequestPk,
              report.coffeeChatRequestPk,
            ),
            eq(coffeeChatReport.reporterUserPk, report.reporterUserPk),
            gt(
              coffeeChatReport.createdAt,
              sql`now() - ${cooldownMs} * interval '1 millisecond'`,
            ),
          ),
        )
        .orderBy(desc(coffeeChatReport.createdAt))
        .limit(1);
      if (recent) {
        return {
          retryAvailableAt: new Date(recent.createdAt.getTime() + cooldownMs),
        };
      }

      const [created] = await tx
        .insert(coffeeChatReport)
        .values({ pk: randomUUID(), ...report })
        .returning({
          pk: coffeeChatReport.pk,
          createdAt: coffeeChatReport.createdAt,
        });
      return created;
    });
  }
}
