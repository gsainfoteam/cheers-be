import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ScheduleModule } from "@nestjs/schedule";
import { ServeStaticModule } from "@nestjs/serve-static";
import { join } from "node:path";
import { SlackModule } from "nestjs-slack";
import { ConfigModule } from "./config/config.module";
import { DatabaseModule } from "./database/database.module";
import { LoggerModule } from "@src/global/logger/logger.module";
import { ConsentModule } from "@src/consent/consent.module";
import { FileModule } from "@src/file/file.module";
import { GraduatedModule } from "@src/graduated/graduated.module";
import { UserModule } from "@src/user/user.module";
import { StudentModule } from "@src/student/student.module";
import { CheersModule } from "@src/cheers/cheers.module";
import { CompanyModule } from "@src/company/company.module";
import { HealthModule } from "@src/health/health.module";
import { AdminInterestModule } from "@src/manager/interest/admin-interest.module";
import { AdminAccessLogModule } from "@src/manager/access-log/admin-access-log.module";
import { AdminAuditModule } from "@src/manager/audit/admin-audit.module";
import { ManagerModule } from "@src/manager/manager.module";
import { ManagerDashboardModule } from "@src/manager/dashboard/manager-dashboard.module";
import { ManagerCoffeeChatModule } from "@src/manager/coffee-chat/manager-coffee-chat.module";
import { ManagerUserModule } from "@src/manager/user/manager-user.module";
import { ManagerConsentModule } from "@src/manager/consent/manager-consent.module";
import { BusinessCardModule } from "@src/manager/business-card/business-card.module";
import { SchoolDepartmentModule } from "@src/manager/department/school-department.module";
import { DevUserModule } from "@src/manager/dev-user/dev-user.module";
import { AdminCompanyModule } from "@src/manager/company/admin-company.module";

@Module({
  imports: [
    // 어드민 화면 (admin/ 빌드 결과). /admin 아래만 차지해 다른 경로에 영향이 없음
    ServeStaticModule.forRoot({
      // 빌드 결과물 기준 __dirname: dist/src -> ../../admin/dist
      rootPath: join(__dirname, "..", "..", "admin", "dist"),
      serveRoot: "/admin",
    }),
    ConfigModule,
    DatabaseModule,
    ScheduleModule.forRoot(),
    LoggerModule,
    SlackModule.forRootAsync({
      imports: [ConfigModule],
      isGlobal: true,
      useFactory: (configService: ConfigService) => ({
        type: "webhook",
        channels: [
          {
            name: "bug",
            url: configService.get<string>("SLACK_WEBHOOK_URL"),
          },
          {
            name: "report",
            url: configService.get<string>("SLACK_REPORT_WEBHOOK_URL"),
          },
        ],
        defaultChannel: "bug",
      }),
      inject: [ConfigService],
    }),
    UserModule,
    ConsentModule,
    FileModule,
    StudentModule,
    GraduatedModule,
    CheersModule,
    CompanyModule,
    HealthModule,
    ManagerModule,
    AdminAccessLogModule,
    AdminAuditModule,
    AdminInterestModule,
    ManagerCoffeeChatModule,
    ManagerDashboardModule,
    ManagerUserModule,
    ManagerConsentModule,
    BusinessCardModule,
    SchoolDepartmentModule,
    DevUserModule,
    AdminCompanyModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
