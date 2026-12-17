# GET /api/manager/v1/audit-log

CRB-81 · 어드민 감사 로그 목록 (superadmin 전용, 읽기 전용). 수정 · 삭제 API는 없음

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
  participant Controller as AdminAuditLogController
  participant Service as AdminAuditLogService
  participant AuditRepository as AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/audit-log?admin_email&action&target_type&target_id&created_from&created_to&page&size<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt query 검증 실패 (action · target_type은 정의된 값, target_id 길이, 날짜 형식, page · size 범위)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: list(query)
  Controller ->> Service: list(query)
  alt created_from이 created_to보다 늦음
    Service --x Client: 400 created_from must not be after created_to
  end
  Service ->> AuditRepository: findPage(filter, offset, limit)
  par 동시에 조회 — 같은 조건
    AuditRepository ->> PostgreSQL: SELECT admin_audit_log<br/>WHERE admin_email ILIKE ? AND action = ? AND target_type = ? AND target_id = ? AND created_at 범위<br/>ORDER BY created_at DESC, pk DESC LIMIT OFFSET
    PostgreSQL -->> AuditRepository: rows
  and
    AuditRepository ->> PostgreSQL: SELECT count(*) (같은 조건)
    PostgreSQL -->> AuditRepository: total
  end
  AuditRepository -->> Service: { rows, total }
  Note right of Service: admin_email은 기록 시점 이메일이라 어드민 계정을 지워도 그대로 남음.<br/>before · after는 JSON 그대로 응답 (생성이면 before = null, 삭제면 after = null).<br/>이 조회 자체는 기록하지 않음
  Service -->> Controller: PageResponseDto#lt;AdminAuditLogDto#gt;
  Controller -->> Client: 200 { items: [{ pk, admin_email, action, target_type, target_id, before, after, created_at }], page, size, total }
```
