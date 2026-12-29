# GET /api/v1/cheers/report-reasons

CRB-121 · 신고 화면의 사유 목록. 서버 기동 때 DB에서 읽어 메모리에 둔 값을 내려줌

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Guard as UserGuard<br/>+ UserTypeGuard
  participant Controller as CheersReportController
  participant ReportReasonService
  participant ReportReasonRepository
  participant PostgreSQL@{ "type": "database" }

  Note over ReportReasonService,PostgreSQL: ── onModuleInit (요청을 받기 전) ──
  ReportReasonService ->> ReportReasonRepository: findAll()
  ReportReasonRepository ->> PostgreSQL: SELECT code, label FROM report_reason ORDER BY sort_order
  PostgreSQL -->> ReportReasonService: rows (마이그레이션이 넣은 7개)
  Note right of ReportReasonService: 메모리에 보관. 다시 읽지 않음<br/>(사유를 바꾸려면 마이그레이션 + 배포).<br/>조회 실패 시 기동 실패
  Note over Client,PostgreSQL: ── 요청 ──
  Client ->> Guard: GET /api/v1/cheers/report-reasons<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["student", "graduated"])<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed
  Guard ->> Controller: getReportReasons()
  Controller ->> ReportReasonService: getAll()
  ReportReasonService -->> Controller: [{ code, label }]
  Controller -->> Client: 200 { reasons: [{ code: "abuse", label: "욕설·괴롭힘·차별" }, ...] }
```
