# GET /api/manager/v1/coffee-chat/report

CRB-120 · 커피챗 신고 목록 (최근 접수 순). admin · superadmin 모두

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Guard as ManagerGuard
  participant Pipe as ValidationPipe
  participant Controller as ManagerCoffeeChatController
  participant Service as ManagerCoffeeChatService
  participant ReportRepository as AdminCoffeeChatReportRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/coffee-chat/report<br/>?status&reported_user_pk&created_from&created_to&page&size<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt query 형식 오류
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: listReports(query)
  Controller ->> Service: listReports(query)
  alt created_from이 created_to보다 늦음
    Service --x Client: 400 created_from must not be after created_to
  end
  Service ->> ReportRepository: findPage(filter, offset, size)
  ReportRepository ->> PostgreSQL: SELECT 신고 + 사유 label + 재학생(이름 · 학과) + 현업자(이름 · 닉네임 · 회사)<br/>ORDER BY created_at DESC, pk DESC + count(*)
  PostgreSQL -->> ReportRepository: rows, total
  ReportRepository -->> Service: rows, total
  Note right of Service: 신고자 · 대상은 reporter_user_pk로 구분해 만듦.<br/>이메일 · 전화번호는 SELECT하지 않음
  Service -->> Controller: PageResponseDto
  Controller -->> Client: 200 { items: [{ pk, status, reason: { code, label }, reporter, reported, created_at }], page, size, total }
```
