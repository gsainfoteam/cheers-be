# DELETE /api/manager/v1/interest/{pk}

CRB-58 · 관심 분야 삭제 (student_profile.interests의 옛 값은 그대로)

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
  participant Pipe as ParseInterestPkPipe
  participant Controller as AdminInterestController
  participant Service as AdminInterestService
  participant InterestService
  participant AdminInterestRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: DELETE /api/manager/v1/interest/{pk}<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 1 ~ 2147483647의 정수가 아님
    Pipe --x Client: 400 pk must be a positive integer.
  end
  Pipe ->> Controller: remove(pk, manager)
  Controller ->> Service: remove(pk, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction) — CRB-81, flow/admin-audit.md
    Service ->> AdminInterestRepository: lockForWrite(tx)
    AdminInterestRepository ->> PostgreSQL: LOCK TABLE interest IN SHARE ROW EXCLUSIVE MODE
    Service ->> AdminInterestRepository: findByPk(pk, tx)
    AdminInterestRepository ->> PostgreSQL: SELECT interest WHERE pk = ?
    PostgreSQL -->> AdminInterestRepository: row (= before) | 없음
    alt 없는 관심 분야
      Service --x Client: 404 Interest not found.
    end
    Service ->> AdminInterestRepository: deleteByPk(pk, tx)
    AdminInterestRepository ->> PostgreSQL: DELETE interest WHERE pk = ? RETURNING pk
    PostgreSQL -->> AdminInterestRepository: pk | 0행
    alt 0행 (그 사이 삭제됨)
      Service --x Client: 404 Interest not found.
    end
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "interest.delete", targetType: "interest", targetId: pk,<br/>before: { name, sort_order } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Note right of Service: FK가 없어 지울 자식이 없음.<br/>student_profile.interests는 문자열 복사본이라 그대로 남음.<br/>sort_order 빈 번호는 메우지 않음 (순서만 쓰므로 문제없음)
  Service ->> InterestService: refresh()
  Note over Service,PostgreSQL: ref: 삭제 뒤 이 인스턴스 캐시를 다시 읽음 — flow/interest-cache-bootstrap.md<br/>재조회 실패는 로그만 남기고 응답은 성공
  Service -->> Controller: void
  Controller -->> Client: 200 { result: "OK" }
```
