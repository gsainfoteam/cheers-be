# GET /api/manager/v1/consent

CRB-39 · 약관 종류별 버전 목록. admin도 조회 가능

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
  participant Controller as ManagerConsentController
  participant Service as ManagerConsentService
  participant AdminConsentRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/consent<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Controller: list()
  Controller ->> Service: list()
  Service ->> AdminConsentRepository: findAllVersions()
  AdminConsentRepository ->> PostgreSQL: SELECT consent + is_latest<br/>ORDER BY type, created_at DESC, version DESC
  Note right of PostgreSQL: is_latest는 사용자 API와 같은 조각(consent.sql.ts isLatestConsent)으로 판정
  PostgreSQL -->> AdminConsentRepository: rows
  Service ->> Service: type별로 묶음 (각 type 안은 최신 버전부터)
  Service -->> Controller: ConsentTypeDto[]
  Controller -->> Client: 200 [{ type, versions: [{ type, version, is_required, url, created_at, is_latest }] }]
```
