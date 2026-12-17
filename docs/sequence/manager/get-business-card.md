# GET /api/manager/v1/business-card

CRB-44 · 현업자 명함 현황 목록 (최근 인증 순). 명함 파일에 접근하지 않아 열람 기록을 남기지 않음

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
  participant Controller as BusinessCardController
  participant Service as BusinessCardService
  participant AdminGraduatedRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/business-card?page=&size=<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt query 검증 실패 (page #lt; 1, size #lt; 1 또는 #gt; 50, 정수가 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 기본값 page = 1, size = 20
  Pipe ->> Controller: list(query)
  Controller ->> Service: list(query)
  par 동시에 조회 — 같은 조건
    Service ->> AdminGraduatedRepository: findPage(offset, limit)
    AdminGraduatedRepository ->> PostgreSQL: SELECT g.pk, g.verified_at, business_card_key IS NOT NULL,<br/>u.status, u.withdraw_requested_at, u.name,<br/>gp.nickname, ca.name AS company, gp.job<br/>FROM graduated g JOIN users u<br/>LEFT JOIN graduated_profile gp<br/>LEFT JOIN company_alias ca ON ca.pk = gp.company_alias_pk<br/>WHERE u.is_deleted = false<br/>ORDER BY g.verified_at DESC NULLS LAST, g.pk LIMIT OFFSET
    Note right of PostgreSQL: 탈퇴 처리가 끝난 현업자는 명함과 이름이 지워져 관리할 것이 없어 뺌.<br/>business_card_key 값은 내려주지 않고 있는지만 봄.<br/>가입 중(프로필 없음)이면 nickname · company · job은 null
    AdminGraduatedRepository -->> Service: rows
  and
    Service ->> AdminGraduatedRepository: (count)
    AdminGraduatedRepository ->> PostgreSQL: SELECT count(*) (같은 FROM · WHERE)
    AdminGraduatedRepository -->> Service: total
  end
  Service ->> Service: signup_status 계산<br/>withdraw_requested_at 있음 → "withdrawal_requested"<br/>그 외 → users.status (pending | active)
  Service -->> Controller: { items, page, size, total }
  Controller -->> Client: 200 { items: BusinessCardGraduatedDto[], page, size, total }<br/>item = { graduated_pk, name, nickname, company, job,<br/>has_business_card, verified_at, signup_status }
```
