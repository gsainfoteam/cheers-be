# GET /api/manager/v1/dashboard/todo

CRB-92 · 어드민 홈 대시보드 — 처리할 일과 알림 상태. 읽기 전용, 기존 테이블만 집계 (신규 테이블 · 컬럼 없음). 개인정보를 내려주지 않아 access-log는 남기지 않음. 탈퇴한 회원(is_deleted)은 집계에서 제외 (커피챗 요청 이력은 탈퇴와 무관하게 그대로 셈)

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

  Client ->> Guard: GET /api/manager/v1/dashboard/todo<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과 (admin · superadmin 모두 조회 가능)
  Pipe ->> Controller: getTodo()
  Controller ->> Service: getTodo()
  Note right of Service: range 없음. 처리할 일은 현재 시점 건수, 알림 상태는 최근 7일
  Service ->> Repository: todoCounts(), notificationCounts(since = now - 7 days)
  par 동시에 조회
    Repository ->> PostgreSQL: 명함 인증 대기: graduated WHERE business_card_key IS NOT NULL AND verified_at IS NULL (탈퇴한 회원 제외)
  and
    Repository ->> PostgreSQL: 회사명 검토 필요: company_alias WHERE needs_review = true
  and
    Repository ->> PostgreSQL: notification_log WHERE created_at #gt;= since<br/>· 최종 실패: status = 'failed' AND next_retry_at IS NULL<br/>· 재시도 대기: next_retry_at IS NOT NULL<br/>· 알림톡 결과 확인 불가: delivery_status = 'unknown'
  end
  PostgreSQL -->> Repository: 집계 결과
  Repository -->> Service: 원시 집계값
  Note right of Service: 알리고 잔여량은 외부 호출이라 포함하지 않음 (기존 coffee-chat/aligo-status 사용)
  Service -->> Controller: ManagerDashboardTodoDto
  Controller -->> Client: 200 {<br/>  generated_at,<br/>  business_card_pending, company_needs_review,<br/>  notification: { failed, retry_waiting, delivery_unknown }<br/>}
```
