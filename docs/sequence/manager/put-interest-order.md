# PUT /api/manager/v1/interest/order

CRB-58 · 관심 분야 정렬 (전체 pk를 원하는 순서로 보냄)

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

  Client ->> Guard: PUT /api/manager/v1/interest/order<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ pks: number[] }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pks가 빈 배열, 중복, 1 ~ 2147483647의 정수가 아닌 항목
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: reorder(req, manager)
  Controller ->> Service: reorder(req, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminInterestRepository: lockForWrite(tx)
    AdminInterestRepository ->> PostgreSQL: LOCK TABLE interest IN SHARE ROW EXCLUSIVE MODE
    Service ->> AdminInterestRepository: findAll(tx)
    AdminInterestRepository ->> PostgreSQL: SELECT interest ORDER BY sort_order, pk
    PostgreSQL -->> AdminInterestRepository: rows
    alt pks가 현재 목록의 pk 전체와 다름 (화면을 연 뒤 다른 어드민이 추가 · 삭제)
      Service --x Client: 409 The interest list has changed. Reload and try again.
    end
    loop pks (index 순서)
      Service ->> AdminInterestRepository: updateSortOrder(pk, index + 1, tx)
      AdminInterestRepository ->> PostgreSQL: UPDATE interest SET sort_order WHERE pk = ?
    end
    Service ->> AdminInterestRepository: findAll(tx)
    AdminInterestRepository ->> PostgreSQL: SELECT interest ORDER BY sort_order, pk
    PostgreSQL -->> AdminInterestRepository: rows
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "interest.reorder", targetType: "interest", targetId: null,<br/>before: { order: [{ pk, name }] }, after: { order: [{ pk, name }] } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Service ->> InterestService: refresh()
  Note over Service,PostgreSQL: ref: 커밋 뒤 이 인스턴스 캐시를 다시 읽음 — flow/interest-cache-bootstrap.md<br/>재조회 실패는 로그만 남기고 응답은 성공
  Service -->> Controller: AdminInterestDto[]
  Controller -->> Client: 200 [{ pk, name, sort_order }]
```
