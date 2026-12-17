# GET /api/manager/v1/interest

CRB-58 · 관심 분야 목록 (캐시가 아니라 DB에서 바로 읽음)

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
  participant Controller as AdminInterestController
  participant Service as AdminInterestService
  participant AdminInterestRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/interest<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Controller: list()
  Controller ->> Service: list()
  Service ->> AdminInterestRepository: findAll()
  AdminInterestRepository ->> PostgreSQL: SELECT interest ORDER BY sort_order, pk
  PostgreSQL -->> AdminInterestRepository: rows
  Service -->> Controller: AdminInterestDto[]
  Controller -->> Client: 200 [{ pk, name, sort_order }]
```
