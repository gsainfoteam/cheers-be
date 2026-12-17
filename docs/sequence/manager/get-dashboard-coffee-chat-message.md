# GET /api/manager/v1/dashboard/coffee-chat/message

CRB-108 · 어드민 홈 대시보드 — 커피챗 신청 메시지 글자 수 평균과 분포 (앰플리튜드에서 이전). 읽기 전용, 기존 테이블만 집계. 개인정보 · 메시지 본문을 내려주지 않고 글자 수 집계만 내려줌 → access-log 없음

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
  participant Controller as ManagerDashboardController
  participant Service as ManagerDashboardService
  participant Repository as AdminDashboardRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/dashboard/coffee-chat/message?range=30d<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과 (admin · superadmin 모두 조회 가능)
  alt range 검증 실패 (7d · 30d · 90d 중 하나, 생략하면 30d)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: getCoffeeChatMessage(query)
  Controller ->> Service: getCoffeeChatMessage(range)
  Service ->> Repository: messageLength(from = now - range)
  Repository ->> PostgreSQL: SELECT count(*) 메시지 수, avg(char_length(message)),<br/>  count(*) FILTER (WHERE len BETWEEN 0 AND 50), (51~100), (101~150), (151~)<br/>FROM coffee_chat_request WHERE created_at #gt;= from AND message IS NOT NULL
  PostgreSQL -->> Repository: 집계 결과
  Repository -->> Service: 원시 집계값
  Note right of Service: message가 NULL인 요청은 제외 (신청 메시지 최대 200자, MESSAGE_MAX_LENGTH)<br/>구간은 항상 4개 고정: 0~50 · 51~100 · 101~150 · 151~200 (포함 경계). 메시지가 없으면 평균 null, 구간은 0
  Service -->> Controller: ManagerDashboardCoffeeChatMessageDto
  Controller -->> Client: 200 {<br/>  range, generated_at,<br/>  count, avg_length (null 가능),<br/>  histogram: [{ label: "0-50", min: 0, max: 50, count }, ... 4개]<br/>}
```
