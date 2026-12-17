# GET /api/manager/v1/access-log

CRB-81 · 어드민의 개인정보 열람 · 개발용 회원 완전탈퇴 기록 목록 (superadmin 전용, 읽기 전용). 기록은 기존대로 명함 조회 · 회원 삭제 서비스가 남김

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
  participant Controller as AdminAccessLogController
  participant Service as AdminAccessLogService
  participant AccessRepository as AdminAccessLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/access-log?admin_email&target_type&created_from&created_to&page&size<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt query 검증 실패 (target_type은 business_card · user_contact · dev_user_hard_delete, 날짜 형식, page · size 범위)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: list(query)
  Controller ->> Service: list(query)
  alt created_from이 created_to보다 늦음
    Service --x Client: 400 created_from must not be after created_to
  end
  Service ->> AccessRepository: findPage(filter, offset, limit)
  par 동시에 조회 — 같은 조건
    AccessRepository ->> PostgreSQL: SELECT admin_access_log<br/>WHERE admin_email ILIKE ? AND target_type = ? AND created_at 범위<br/>ORDER BY created_at DESC, pk DESC LIMIT OFFSET
    PostgreSQL -->> AccessRepository: rows
  and
    AccessRepository ->> PostgreSQL: SELECT count(*) (같은 조건)
    PostgreSQL -->> AccessRepository: total
  end
  AccessRepository -->> Service: { rows, total }
  Note right of Service: target_id: business_card는 graduated.pk, user_contact는 연락처를 본 users.pk, dev_user_hard_delete는 지운 users.pk.<br/>이 조회 자체는 기록하지 않음
  Service -->> Controller: PageResponseDto#lt;AdminAccessLogDto#gt;
  Controller -->> Client: 200 { items: [{ pk, admin_email, target_type, target_id, created_at }], page, size, total }
```
