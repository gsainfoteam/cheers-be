# PATCH /api/manager/v1/admin-account/{pk}

CRB-35 · 어드민 권한 변경 (superadmin 전용, 자기 자신은 불가)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as ManagerGuard<br/>+ SuperAdminGuard
  participant Pipe as ParseUUIDPipe<br/>+ ValidationPipe
  participant Controller as AdminAccountController
  participant Service as AdminAccountService
  participant AdminAccountRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: PATCH /api/manager/v1/admin-account/{pk}<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ role }
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt pk가 UUID가 아님, role이 admin · superadmin이 아님
    Pipe --x Client: 400 (ParseUUIDPipe · class-validator 메시지)
  end
  Pipe ->> Controller: updateRole(pk, req, manager)
  Controller ->> Service: updateRole(pk, req, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction) — CRB-81, flow/admin-audit.md
    Service ->> AdminAccountRepository: findByPk(pk, tx)
    AdminAccountRepository ->> PostgreSQL: SELECT admin_account WHERE pk = ? FOR UPDATE
    PostgreSQL -->> AdminAccountRepository: row (= before)
    alt 계정 없음
      Service --x Client: 404 Admin account not found.
    end
    alt 대상이 나 자신
      Service --x Client: 403 You cannot change your own role.
    end
    Note right of Service: 호출자가 superadmin으로 남으므로 superadmin이 0명이 되지 않음
    Service ->> AdminAccountRepository: updateRole(pk, role, tx)
    AdminAccountRepository ->> PostgreSQL: UPDATE admin_account SET role, updated_at WHERE pk = ? RETURNING
    PostgreSQL -->> AdminAccountRepository: row (= after)
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "admin_account.role_update", targetType: "admin_account", targetId: pk,<br/>before: { email, role }, after: { email, role } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: 기록이 실패하면 권한 변경도 rollback
  end
  Note right of Service: 대상이 가진 토큰에도 다음 요청부터 바로 반영 (ManagerGuard가 DB의 role을 읽음)
  Service -->> Controller: AdminAccountDto
  Controller -->> Client: 200 { pk, email, role, created_at, updated_at }
```
