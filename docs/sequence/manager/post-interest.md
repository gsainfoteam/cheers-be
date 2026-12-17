# POST /api/manager/v1/interest

CRB-58 · 관심 분야 추가 (맨 뒤에 붙음)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as ManagerGuard
  participant Pipe as ValidationPipe
  participant Controller as AdminInterestController
  participant Service as AdminInterestService
  participant InterestService
  participant AdminInterestRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/manager/v1/interest<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ name }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt name이 문자열이 아님, trim 후 비었거나 50자 초과
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: create(req, manager)
  Controller ->> Service: create(req, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminInterestRepository: lockForWrite(tx)
    AdminInterestRepository ->> PostgreSQL: LOCK TABLE interest IN SHARE ROW EXCLUSIVE MODE
    Note right of AdminInterestRepository: sort_order를 MAX + 1로 정하고 이름 중복을 미리 확인하므로 쓰기를 한 줄로 세움.<br/>SELECT는 막지 않음. 어드민 쓰기는 드물어 대기가 거의 없음
    Service ->> AdminInterestRepository: findByName(name, tx)
    AdminInterestRepository ->> PostgreSQL: SELECT interest WHERE name = ?
    PostgreSQL -->> AdminInterestRepository: row | 없음
    alt 같은 이름이 있음
      Service --x Client: 409 This interest name already exists.
    end
    Service ->> AdminInterestRepository: insert(name, tx)
    AdminInterestRepository ->> PostgreSQL: INSERT interest (name, sort_order = MAX(sort_order) + 1) RETURNING
    Note right of AdminInterestRepository: pk는 시퀀스로 발급. 삭제한 pk를 다시 쓰지 않아 열려 있는 옛 화면의 요청이 새 항목에 닿지 않음
    PostgreSQL -->> AdminInterestRepository: row
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "interest.create", targetType: "interest", targetId: pk,<br/>after: { name, sort_order } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Service ->> InterestService: refresh()
  Note over Service,PostgreSQL: ref: 커밋 뒤 이 인스턴스 캐시를 다시 읽음 — flow/interest-cache-bootstrap.md<br/>재조회 실패는 로그만 남기고 응답은 성공
  Service -->> Controller: AdminInterestDto
  Controller -->> Client: 201 { pk, name, sort_order }
```
