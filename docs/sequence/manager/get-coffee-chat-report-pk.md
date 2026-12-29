# GET /api/manager/v1/coffee-chat/report/{pk}

CRB-120 · 커피챗 신고 상세: 신고 내용, 처리 메모, 대상 커피챗 요청

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Guard as ManagerGuard
  participant Pipe as ParseUUIDPipe
  participant Controller as ManagerCoffeeChatController
  participant Service as ManagerCoffeeChatService
  participant ReportRepository as AdminCoffeeChatReportRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/coffee-chat/report/{pk}<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 uuid가 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: getReport(pk)
  Controller ->> Service: getReport(pk)
  Service ->> ReportRepository: findByPk(pk)
  ReportRepository ->> PostgreSQL: 목록과 같은 SELECT + detail, admin_memo, updated_at,<br/>커피챗 요청 pk · message · 요청 시각 · 연락처 공유 시각
  PostgreSQL -->> ReportRepository: row | 없음
  ReportRepository -->> Service: row | null
  alt 없는 신고
    Service --x Client: 404 Report not found.
  end
  Service -->> Controller: CoffeeChatReportDetailDto
  Controller -->> Client: 200 { 목록 항목, detail, memo, updated_at, request: { pk, message, created_at, contact_shared_at } }
```
