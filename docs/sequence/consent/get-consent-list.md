# GET /api/v1/user/consent/list

CRB-12 · 최신 약관 목록과 내 동의 여부

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as AnyStatusGuard
  participant Controller as ConsentController
  participant Service as ConsentService
  participant ConsentRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/user/consent/list<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: authenticate() — flow/auth-guards.md<br/>401 Missing access token / Token expired / Invalid token
  Note right of Guard: 가입 상태와 관계없이 통과 (pending · active)
  Guard ->> Controller: getList(user)
  Controller ->> Service: getList(userPk)
  Service ->> ConsentRepository: findLatestWithAgreement(userPk)
  ConsentRepository ->> PostgreSQL: SELECT consent (type별 최신 버전)<br/>+ 내 유효한 동의 여부 (revoked_at IS NULL)
  Note right of PostgreSQL: 최신 버전 · 유효한 동의 판정은<br/>consent.sql.ts (가입 단계 가드와 같은 조각)
  PostgreSQL -->> ConsentRepository: rows (ORDER BY type)
  ConsentRepository -->> Service: LatestConsent[]
  Service -->> Controller: { consents }
  Controller -->> Client: 200 { consents: [{ type, version, is_required, url, agreed }] }
```
