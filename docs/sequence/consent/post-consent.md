# POST /api/v1/user/consent

CRB-12 · 가입 시 동의, 개정 약관 재동의, 선택 약관 동의 · 철회

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as SignupStepGuard
  participant Pipe as ValidationPipe
  participant Controller as ConsentController
  participant Service as ConsentService
  participant ConsentRepository
  participant UserConsentRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/v1/user/consent<br/>Authorization: Bearer #lt;access token#gt;<br/>{ consents: [{ type, version, agreed }] }
  Note over Client,Guard: ref: SignupStepGuard — flow/auth-guards.md<br/>@SignupStep({ step: "consent", allowActive: true })<br/>pending: next_step = consent 일 때만 / active: 항상 통과 (재동의 · 선택 약관 변경)<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch
  Guard ->> Pipe: 통과
  alt body 검증 실패 (빈 배열, 21개 이상, type · version 빈 문자열, agreed 누락 등)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: updateConsents(req, user)
  Controller ->> Service: updateConsents(userPk, req)
  alt 요청에 같은 type이 두 번 이상
    Service --x Client: 400 Duplicate consent type
  end
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> ConsentRepository: findLatestWithAgreement(userPk, tx)
    ConsentRepository ->> PostgreSQL: SELECT consent (type별 최신 버전)<br/>+ 내 유효한 동의 여부
    PostgreSQL -->> ConsentRepository: rows
    ConsentRepository -->> Service: LatestConsent[]
    alt 요청의 version이 그 type의 최신 버전이 아님 (없는 type 포함)
      Service --x Client: 400 Not the latest consent version: #lt;type#gt; #lt;version#gt;
    else 최신 필수 약관 중 agreed: true로 오지 않은 것이 있음
      Service --x Client: 400 Required consents must be agreed: #lt;type, ...#gt;
    end
    Note right of Service: 위 검사를 통과하면 agreed: false는 선택 약관만 남음.<br/>요청에 없는 선택 약관은 그대로 둠
    Service ->> UserConsentRepository: insertAgreements(userPk, agreed: true 항목, tx)
    UserConsentRepository ->> PostgreSQL: INSERT user_consent ... ON CONFLICT DO NOTHING
    Note right of PostgreSQL: 이미 유효한 동의가 있는 버전은<br/>부분 unique index에 걸려 그대로 둠
    Service ->> UserConsentRepository: revokeByTypes(userPk, agreed: false 항목의 type, tx)
    UserConsentRepository ->> PostgreSQL: UPDATE user_consent SET revoked_at = now()<br/>WHERE type IN (...) AND revoked_at IS NULL
    Note right of PostgreSQL: 이전 버전에 남은 유효한 동의까지 같이 철회
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 201 { result: "OK" }
```
