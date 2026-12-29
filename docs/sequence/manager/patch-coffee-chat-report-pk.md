# PATCH /api/manager/v1/coffee-chat/report/{pk}

CRB-120 · 커피챗 신고의 처리 상태 · 처리 메모 변경. 이용 제한은 하지 않음 (CRB-119)

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Guard as ManagerGuard
  participant Pipe as ParseUUIDPipe<br/>+ ValidationPipe
  participant Controller as ManagerCoffeeChatController
  participant Service as ManagerCoffeeChatService
  participant ReportRepository as AdminCoffeeChatReportRepository
  participant AuditRepository as AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: PATCH /api/manager/v1/coffee-chat/report/{pk} { status?, memo? }<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 uuid가 아님, status가 pending · resolved · dismissed가 아님, memo가 500자 초과
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: memo는 앞뒤 공백을 지움. 빈 문자열은 메모 삭제(null)
  Pipe ->> Controller: updateReport(pk, body, manager)
  Controller ->> Service: updateReport(pk, body, manager)
  alt status, memo 둘 다 없음
    Service --x Client: 400 At least one field is required.
  end
  rect rgba(120, 120, 120, 0.12)
    Note over Service,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> ReportRepository: findForUpdate(pk, tx)
    ReportRepository ->> PostgreSQL: SELECT status, admin_memo FOR UPDATE
    PostgreSQL -->> ReportRepository: row | 없음
    ReportRepository -->> Service: row | null
    alt 없는 신고
      Service --x Client: 404 Report not found.
    end
    opt 값이 실제로 바뀜
      Service ->> ReportRepository: update(pk, { status, adminMemo, updatedAt: now }, tx)
      ReportRepository ->> PostgreSQL: UPDATE coffee_chat_report
      Service ->> AuditRepository: insert(coffee_chat_report.update, before, after, tx)
      AuditRepository ->> PostgreSQL: INSERT admin_audit_log (status, memo의 전 · 후 값)
    end
  end
  Note right of Service: 상태는 어느 쪽으로든 바꿀 수 있음 (처리완료 · 기각을 접수로 되돌리기 포함).<br/>동시에 저장하면 나중 값이 남고 이전 값은 감사 로그에 있음
  Service ->> ReportRepository: findByPk(pk)
  ReportRepository -->> Service: row
  Service -->> Controller: CoffeeChatReportDetailDto
  Controller -->> Client: 200 (상세 조회와 같은 형식)
```
