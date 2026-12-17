# GET /api/manager/v1/auth/me

CRB-35 · 현재 매니저 정보. role은 DB의 현재 값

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
  participant Controller as ManagerAuthController

  Client ->> Guard: GET /api/manager/v1/auth/me<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Controller: me(manager)
  Note right of Controller: 가드가 읽은 ManagerContext를 그대로 반환 (추가 조회 없음)
  Controller -->> Client: 200 { email, role }
```
