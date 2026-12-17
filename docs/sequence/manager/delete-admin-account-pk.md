# DELETE /api/manager/v1/admin-account/{pk}

CRB-35 · 어드민 계정 삭제 (superadmin 전용, 자기 자신 · superadmin은 불가)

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
  participant Pipe as ParseUUIDPipe
  participant Controller as AdminAccountController
  participant Service as AdminAccountService
  participant AdminAccountRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: DELETE /api/manager/v1/admin-account/{pk}<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt pk가 UUID가 아님
    Pipe --x Client: 400 (ParseUUIDPipe 메시지)
  end
  Pipe ->> Controller: remove(pk, manager)
  Controller ->> Service: remove(pk, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction) — CRB-81, flow/admin-audit.md
    Service ->> AdminAccountRepository: findByPk(pk, tx)
    AdminAccountRepository ->> PostgreSQL: SELECT admin_account WHERE pk = ? FOR UPDATE
    PostgreSQL -->> AdminAccountRepository: row (= before)
    alt 계정 없음
      Service --x Client: 404 Admin account not found.
    end
    alt 대상이 나 자신
      Service --x Client: 403 You cannot remove yourself.
    else 대상이 superadmin
      Service --x Client: 403 Superadmin accounts cannot be removed. Demote to admin first.
    end
    Service ->> AdminAccountRepository: deleteAdminByPk(pk, tx)
    AdminAccountRepository ->> PostgreSQL: DELETE admin_account<br/>WHERE pk = ? AND role = 'admin' RETURNING
    Note right of PostgreSQL: 행을 잠근 채로 확인하지만 삭제 쿼리에도 role 조건을 둠
    PostgreSQL -->> AdminAccountRepository: row | 0행
    alt 0행
      Service --x Client: 403 Superadmin accounts cannot be removed. Demote to admin first.
    end
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "admin_account.delete", targetType: "admin_account", targetId: pk,<br/>before: { email, role } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: 기록이 실패하면 삭제도 rollback
  end
  Note right of Service: 대상이 가진 토큰은 다음 요청부터 401 Manager not found.<br/>admin_account를 참조하는 FK 없음
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 200 { result: "OK" }
```
