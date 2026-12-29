import { index, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { coffeeChatRequest } from "./coffee-chat-request";
import { reportStatus } from "./enums";
import { reportReason } from "./report-reason";
import { users } from "./users";

/*
CREATE TYPE "report_status" AS ENUM ('pending', 'resolved', 'dismissed');
CREATE TABLE "coffee_chat_report" (
    "pk"                     uuid                     NOT NULL,
    "coffee_chat_request_pk" uuid                     NOT NULL REFERENCES "coffee_chat_request" ("pk"),
    "reporter_user_pk"       uuid                     NOT NULL REFERENCES "users" ("pk"),
    "reported_user_pk"       uuid                     NOT NULL REFERENCES "users" ("pk"),
    "reason_code"            varchar(64)              NOT NULL REFERENCES "report_reason" ("code"),
    "detail"                 varchar(150)             NULL,
    "status"                 report_status            NOT NULL DEFAULT 'pending',
    "admin_memo"             varchar(500)             NULL,
    "created_at"             timestamp with time zone NOT NULL DEFAULT NOW(),
    "updated_at"             timestamp with time zone NOT NULL DEFAULT NOW()
);
CREATE INDEX ON "coffee_chat_report" ("coffee_chat_request_pk", "reporter_user_pk");
*/
// 커피챗 상대 신고 (CRB-121). 같은 요청을 여러 번 신고할 수 있고 건마다 따로 저장
export const coffeeChatReport = pgTable(
  "coffee_chat_report",
  {
    pk: uuid("pk").primaryKey().notNull(),
    coffeeChatRequestPk: uuid("coffee_chat_request_pk")
      .notNull()
      .references(() => coffeeChatRequest.pk),
    reporterUserPk: uuid("reporter_user_pk")
      .notNull()
      .references(() => users.pk),
    reportedUserPk: uuid("reported_user_pk")
      .notNull()
      .references(() => users.pk),
    reasonCode: varchar("reason_code", { length: 64 })
      .notNull()
      .references(() => reportReason.code),
    detail: varchar("detail", { length: 150 }),
    status: reportStatus("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // 어드민의 처리 메모 (CRB-120). 신고자 · 대상에게는 보이지 않음
    adminMemo: varchar("admin_memo", { length: 500 }),
    // status · admin_memo를 바꿀 때 갱신
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("coffee_chat_report_request_reporter_idx").on(
      table.coffeeChatRequestPk,
      table.reporterUserPk,
    ),
  ],
);
