# GET /api/manager/v1/admin-account

CRB-35 · 어드민 계정 목록. admin도 조회 가능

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
  participant Controller as AdminAccountController
  participant Service as AdminAccountService
  participant AdminAccountRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/admin-account<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Controller: list()
  Controller ->> Service: list()
  Service ->> AdminAccountRepository: findAll()
  AdminAccountRepository ->> PostgreSQL: SELECT admin_account ORDER BY created_at
  PostgreSQL -->> AdminAccountRepository: rows
  Service -->> Controller: AdminAccountDto[]
  Controller -->> Client: 200 [{ pk, email, role, created_at, updated_at }]
```
