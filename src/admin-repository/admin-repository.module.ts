import { Module } from "@nestjs/common";
import { AdminAccessLogRepository } from "@src/admin-repository/admin-access-log.repository";
import { AdminAuditLogRepository } from "@src/admin-repository/admin-audit-log.repository";
import { AdminDashboardRepository } from "@src/admin-repository/admin-dashboard.repository";
import { AdminAccountRepository } from "@src/admin-repository/admin-account.repository";
import { AdminDevUserRepository } from "@src/admin-repository/admin-dev-user.repository";
import { AdminCoffeeChatRequestRepository } from "@src/admin-repository/admin-coffee-chat-request.repository";
import { AdminCoffeeChatReportRepository } from "@src/admin-repository/admin-coffee-chat-report.repository";
import { AdminAlimtalkTemplateRepository } from "@src/admin-repository/admin-alimtalk-template.repository";
import { AdminNotificationLogRepository } from "@src/admin-repository/admin-notification-log.repository";
import { AdminConsentRepository } from "@src/admin-repository/admin-consent.repository";
import { AdminGraduatedRepository } from "@src/admin-repository/admin-graduated.repository";
import { AdminDepartmentRepository } from "@src/admin-repository/admin-department.repository";
import { AdminSchoolEmailDomainRepository } from "@src/admin-repository/admin-school-email-domain.repository";
import { AdminSchoolRepository } from "@src/admin-repository/admin-school.repository";
import { AdminStudentRepository } from "@src/admin-repository/admin-student.repository";
import { AdminInterestRepository } from "@src/admin-repository/admin-interest.repository";
import { AdminCompanyRepository } from "@src/admin-repository/admin-company.repository";
import { AdminUserRepository } from "@src/admin-repository/admin-user.repository";
import { DatabaseModule } from "@src/database/database.module";

const repositories = [
  AdminDashboardRepository,
  AdminAccountRepository,
  AdminCoffeeChatRequestRepository,
  AdminCoffeeChatReportRepository,
  AdminDevUserRepository,
  AdminNotificationLogRepository,
  AdminAlimtalkTemplateRepository,
  AdminAccessLogRepository,
  AdminAuditLogRepository,
  AdminConsentRepository,
  AdminGraduatedRepository,
  AdminDepartmentRepository,
  AdminSchoolEmailDomainRepository,
  AdminSchoolRepository,
  AdminStudentRepository,
  AdminInterestRepository,
  AdminCompanyRepository,
  AdminUserRepository,
];

// 어드민 API에서 쓰는 레포지토리. 앱 API용 src/database/repository와 섞지 않음.
// 기존 테이블을 어드민에서 조회 · 수정해야 하면 여기에 admin-{table}.repository.ts를 따로 만듦
@Module({
  imports: [DatabaseModule],
  providers: repositories,
  exports: repositories,
})
export class AdminRepositoryModule {}
