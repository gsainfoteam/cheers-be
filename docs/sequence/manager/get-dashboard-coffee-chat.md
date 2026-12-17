# GET /api/manager/v1/dashboard/coffee-chat

CRB-92 · CRB-106 (수락 단계 제거: 확인 → 연락처 공유 기준) · 어드민 홈 대시보드 — 커피챗 요청 퍼널과 월별 추이. 읽기 전용, 기존 테이블만 집계 (신규 테이블 · 컬럼 없음). 개인정보를 내려주지 않아 access-log는 남기지 않음. 커피챗 요청 이력은 요청자가 탈퇴해도 그대로 셈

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

  Client ->> Guard: GET /api/manager/v1/dashboard/coffee-chat?range=30d<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과 (admin · superadmin 모두 조회 가능)
  alt range 검증 실패 (7d · 30d · 90d 중 하나, 생략하면 30d)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: getCoffeeChat(query)
  Controller ->> Service: getCoffeeChat(range)
  Note right of Service: range는 퍼널에만 적용. 월별 추이는 range와 무관하게 최근 6개월 (Asia/Seoul 월 경계)
  Service ->> Repository: coffeeChatFunnel(from = now - range), monthlyRequests(6개월)
  par 동시에 조회
    Repository ->> PostgreSQL: SELECT count(*) 요청 수, count(graduated_viewed_at) 현업자 확인,<br/>count(contact_shared_at) 연락처 공유, count(student_viewed_at) 재학생 확인<br/>FROM coffee_chat_request WHERE created_at #gt;= from
  and
    Repository ->> PostgreSQL: 단계 간 평균 소요시간<br/>avg(graduated_viewed_at - created_at), avg(contact_shared_at - graduated_viewed_at)
  and
    Repository ->> PostgreSQL: 방치 요청 수 (기준 3일)<br/>미확인: graduated_viewed_at IS NULL AND created_at #lt; now - 3 days<br/>연락처 미공유: graduated_viewed_at #lt; now - 3 days AND contact_shared_at IS NULL
  and
    Repository ->> PostgreSQL: SELECT date_trunc('month', created_at AT TIME ZONE 'Asia/Seoul') AS month, count(*)<br/>FROM coffee_chat_request WHERE created_at #gt;= 최근 6개월 시작 GROUP BY month ORDER BY month
  end
  PostgreSQL -->> Repository: 집계 결과
  Repository -->> Service: 원시 집계값
  Note right of Service: 전환율은 서비스에서 계산 (분모 0이면 null, 0%로 내리지 않음)<br/>월별 추이는 요청이 없는 달도 0으로 채워 6개월을 모두 내려줌
  Service -->> Controller: ManagerDashboardCoffeeChatDto
  Controller -->> Client: 200 {<br/>  range, generated_at,<br/>  funnel: { requested, graduated_viewed, contact_shared, student_viewed,<br/>    rates: { viewed, contact_shared }, avg_hours: { to_viewed, to_shared },<br/>    stale: { unviewed_3d, unshared_3d } },<br/>  monthly_requests: [{ month, count }] (6개)<br/>}
```
