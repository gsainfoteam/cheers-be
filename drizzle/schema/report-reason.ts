import { integer, pgTable, varchar } from "drizzle-orm/pg-core";

/*
CREATE TABLE "report_reason" (
    "code"       varchar(64) NOT NULL PRIMARY KEY,
    "label"      varchar(100) NOT NULL,
    "sort_order" integer     NOT NULL
);
*/
// 커피챗 상대 신고 사유 (기준 데이터, CRB-121). 행은 마이그레이션으로 넣고 서버는 기동 때 한 번 읽어 메모리에 둠
export const reportReason = pgTable("report_reason", {
  code: varchar("code", { length: 64 }).primaryKey().notNull(),
  label: varchar("label", { length: 100 }).notNull(),
  sortOrder: integer("sort_order").notNull(),
});
