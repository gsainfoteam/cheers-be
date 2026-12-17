# POST /api/manager/v1/admin-account

CRB-35 · 어드민 계정 등록 (superadmin 전용)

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
  participant Pipe as ValidationPipe
  participant Controller as AdminAccountController
  participant Service as AdminAccountService
  participant AdminAccountRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/manager/v1/admin-account<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ email, role? }
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt body 검증 실패 (email 형식 · 64자 초과, role이 admin · superadmin이 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: create(req, manager)
  Controller ->> Service: create(req, manager)
  Service ->> Service: email trim + 소문자 변환
  alt @gm.gist.ac.kr이 아님
    Service --x Client: 400 Only gm.gist.ac.kr emails can be registered.
  end
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction) — CRB-81, flow/admin-audit.md
    Service ->> AdminAccountRepository: insertIfAbsent({ email, role ?? admin }, tx)
    AdminAccountRepository ->> PostgreSQL: INSERT admin_account<br/>ON CONFLICT (email) DO NOTHING RETURNING
    Note right of PostgreSQL: 먼저 조회하지 않아 동시 요청이어도 500이 아니라 409
    PostgreSQL -->> AdminAccountRepository: row | 0행
    alt 0행 (이미 등록된 이메일)
      Service --x Client: 409 This admin email is already registered.
    end
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "admin_account.create", targetType: "admin_account", targetId: pk,<br/>after: { email, role } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: 기록이 실패하면 등록도 rollback
  end
  Service -->> Controller: AdminAccountDto
  Controller -->> Client: 201 { pk, email, role, created_at, updated_at }
```
