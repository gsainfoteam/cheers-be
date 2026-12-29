import { Module } from "@nestjs/common";
import { AuthModule } from "@src/auth/auth.module";
import { ConfigModule } from "@src/config/config.module";
import { DatabaseModule } from "@src/database/database.module";
import { FileModule } from "@src/file/file.module";
import { NotificationModule } from "@src/notification/notification.module";
import { CheersGraduatedController } from "./cheers-graduated.controller";
import { CheersGraduatedService } from "./cheers-graduated.service";
import { CheersNotificationRetryScheduler } from "./cheers-notification-retry.scheduler";
import { CheersNotificationRetryService } from "./cheers-notification-retry.service";
import { CheersNotificationBuilder } from "./cheers-notification.builder";
import { CheersStudentController } from "./cheers-student.controller";
import { CheersStudentService } from "./cheers-student.service";
import { CheersReportController } from "./cheers-report.controller";
import { CheersReportService } from "./cheers-report.service";
import { ReportReasonService } from "./report-reason.service";

// 커피챗 (재학생 쪽 · 현업자 쪽)
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuthModule,
    FileModule,
    NotificationModule,
  ],
  controllers: [
    CheersStudentController,
    CheersGraduatedController,
    CheersReportController,
  ],
  providers: [
    CheersStudentService,
    CheersGraduatedService,
    CheersNotificationBuilder,
    CheersNotificationRetryService,
    CheersNotificationRetryScheduler,
    CheersReportService,
    ReportReasonService,
  ],
})
export class CheersModule {}
