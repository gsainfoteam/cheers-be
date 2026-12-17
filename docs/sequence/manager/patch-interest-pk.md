# PATCH /api/manager/v1/interest/{pk}

CRB-58 · 관심 분야 이름 수정 (student_profile.interests의 옛 값은 그대로)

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
  participant Pipe as ParseInterestPkPipe<br/>+ ValidationPipe
  participant Controller as AdminInterestController
  participant Service as AdminInterestService
  participant InterestService
  participant AdminInterestRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: PATCH /api/manager/v1/interest/{pk}<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ name }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 1 ~ 2147483647의 정수가 아님
    Pipe --x Client: 400 pk must be a positive integer.
  else name이 문자열이 아님, trim 후 비었거나 50자 초과
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: updateName(pk, req, manager)
  Controller ->> Service: updateName(pk, req, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminInterestRepository: lockForWrite(tx)
    AdminInterestRepository ->> PostgreSQL: LOCK TABLE interest IN SHARE ROW EXCLUSIVE MODE
    Service ->> AdminInterestRepository: findByPk(pk, tx)
    AdminInterestRepository ->> PostgreSQL: SELECT interest WHERE pk = ?
    PostgreSQL -->> AdminInterestRepository: row (= before) | 없음
    alt 없는 관심 분야
      Service --x Client: 404 Interest not found.
    end
    Service ->> AdminInterestRepository: findByName(name, tx)
    AdminInterestRepository ->> PostgreSQL: SELECT interest WHERE name = ?
    PostgreSQL -->> AdminInterestRepository: row | 없음
    alt 다른 행이 같은 이름을 씀
      Service --x Client: 409 This interest name already exists.
    end
    Note right of Service: 자기 이름 그대로 보내면 성공 (변경 없음)
    Service ->> AdminInterestRepository: updateName(pk, name, tx)
    AdminInterestRepository ->> PostgreSQL: UPDATE interest SET name WHERE pk = ? RETURNING
    PostgreSQL -->> AdminInterestRepository: row (= after)
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "interest.rename", targetType: "interest", targetId: pk,<br/>before: { name, sort_order }, after: { name, sort_order } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답.<br/>student_profile.interests는 문자열 복사본이라 일괄 변경하지 않음 (옛 이름이 남음)
  Service ->> InterestService: refresh()
  Note over Service,PostgreSQL: ref: 커밋 뒤 이 인스턴스 캐시를 다시 읽음 — flow/interest-cache-bootstrap.md<br/>재조회 실패는 로그만 남기고 응답은 성공
  Service -->> Controller: AdminInterestDto
  Controller -->> Client: 200 { pk, name, sort_order }
```
