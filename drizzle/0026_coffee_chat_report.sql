CREATE TYPE "public"."report_status" AS ENUM('pending', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TABLE "coffee_chat_report" (
	"pk" uuid PRIMARY KEY NOT NULL,
	"coffee_chat_request_pk" uuid NOT NULL,
	"reporter_user_pk" uuid NOT NULL,
	"reported_user_pk" uuid NOT NULL,
	"reason_code" varchar(64) NOT NULL,
	"detail" varchar(150),
	"status" "report_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coffee_chat_report_coffee_chat_request_pk_reporter_user_pk_unique" UNIQUE("coffee_chat_request_pk","reporter_user_pk")
);
--> statement-breakpoint
CREATE TABLE "report_reason" (
	"code" varchar(64) PRIMARY KEY NOT NULL,
	"label" varchar(100) NOT NULL,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coffee_chat_report" ADD CONSTRAINT "coffee_chat_report_coffee_chat_request_pk_coffee_chat_request_pk_fk" FOREIGN KEY ("coffee_chat_request_pk") REFERENCES "public"."coffee_chat_request"("pk") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coffee_chat_report" ADD CONSTRAINT "coffee_chat_report_reporter_user_pk_users_pk_fk" FOREIGN KEY ("reporter_user_pk") REFERENCES "public"."users"("pk") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coffee_chat_report" ADD CONSTRAINT "coffee_chat_report_reported_user_pk_users_pk_fk" FOREIGN KEY ("reported_user_pk") REFERENCES "public"."users"("pk") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coffee_chat_report" ADD CONSTRAINT "coffee_chat_report_reason_code_report_reason_code_fk" FOREIGN KEY ("reason_code") REFERENCES "public"."report_reason"("code") ON DELETE no action ON UPDATE no action;