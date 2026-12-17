# GET /api/manager/v1/coffee-chat/alimtalk-template

CRB-78 · 알림톡 템플릿 목록 (이벤트당 1건, DB 저장본)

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
  participant Controller as ManagerCoffeeChatController
  participant Service as ManagerCoffeeChatService
  participant Repository as AdminAlimtalkTemplateRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/coffee-chat/alimtalk-template<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Controller: 통과
  Controller ->> Service: listAlimtalkTemplates()
  Service ->> Repository: findAll()
  Repository ->> PostgreSQL: SELECT * FROM alimtalk_template ORDER BY event
  PostgreSQL -->> Repository: rows
  Repository -->> Service: templates
  Note right of Service: 행은 마이그레이션이 현재 하드코딩된 2건(coffee_chat_requested, contact_shared)으로 채워 둠
  Service -->> Controller: AlimtalkTemplateDto[]
  Controller -->> Client: 200 { items: [{ event, tpl_code, title, message, button_name, updated_at }] }
```
