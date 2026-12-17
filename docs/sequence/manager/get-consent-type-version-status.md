# GET /api/manager/v1/consent/{type}/{version}/status

CRB-39 · 버전별 동의 · 철회 현황. admin도 조회 가능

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
  participant Controller as ManagerConsentController
  participant Service as ManagerConsentService
  participant AdminConsentRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/consent/{type}/{version}/status<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt path 검증 실패 (type · version 형식 · 길이)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: getStatus(params)
  Controller ->> Service: getStatus(type, version)
  Service ->> AdminConsentRepository: exists(type, version)
  AdminConsentRepository ->> PostgreSQL: SELECT consent WHERE type, version
  PostgreSQL -->> AdminConsentRepository: row | 0행
  alt 0행
    Service --x Client: 404 Consent version not found.
  end
  Service ->> AdminConsentRepository: countStatus(type, version)
  AdminConsentRepository ->> PostgreSQL: SELECT user_consent JOIN users<br/>사용자별로 묶어 유효한 동의 여부와 탈퇴 여부로 집계
  Note right of PostgreSQL: 철회 후 재동의하면 행이 2개라 행이 아니라 사용자를 셈.<br/>세 값은 겹치지 않음. agreed · revoked는 is_deleted = false 전체<br/>(가입 미완료 · 탈퇴 유예 중 포함), withdrawn은 is_deleted = true
  PostgreSQL -->> AdminConsentRepository: agreed, revoked, withdrawn
  Service -->> Controller: ConsentStatusDto
  Controller -->> Client: 200 { type, version, agreed_count, revoked_count, withdrawn_count }
```
