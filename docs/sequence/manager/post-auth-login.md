# POST /api/manager/v1/auth/login

CRB-35 · IdP code 교환, admin_account 허용 목록 확인, 매니저 토큰 발급

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Pipe as ValidationPipe
  participant Controller as ManagerAuthController
  participant Service as ManagerAuthService
  participant IdpService as InfoteamIdpService
  participant AdminAccountRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }
  participant IdP as Infoteam IdP

  Client ->> Pipe: POST /api/manager/v1/auth/login<br/>{ code, redirect_uri, code_verifier }
  Note right of Client: 가드 없음 (Authorization 불필요). 호출 순서는 flow/admin-login.md
  alt body 검증 실패 (누락 · 빈 문자열)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: login(req)
  Controller ->> Service: login(code, redirect_uri, code_verifier)
  Note over Client,IdP: ── IdP 확인 (timeout 5초) ──
  Service ->> IdpService: exchangeAuthorizationCode(code, redirect_uri, code_verifier)
  IdpService ->> IdP: POST /oauth/token<br/>{ grant_type, client_id, client_secret, code, redirect_uri, code_verifier }
  alt IdP가 4xx (잘못되거나 재사용된 code, redirect_uri · verifier 불일치)
    IdpService --x Client: 401 Failed to exchange authorization code
  else 5xx · 타임아웃 · 네트워크 오류
    IdpService --x Client: 500 An unexpected error occurred. (Slack 알림)
  end
  IdP -->> IdpService: { access_token }
  IdpService ->> IdP: GET /oauth/userinfo<br/>Authorization: Bearer #lt;idp access token#gt;
  alt IdP가 401
    IdpService --x Client: 401 Failed to fetch IdP user info
  else 그 외 오류 · 타임아웃
    IdpService --x Client: 500 An unexpected error occurred. (Slack 알림)
  end
  IdP -->> IdpService: { sub, email, ... }
  IdpService -->> Service: { email }
  Note over Client,IdP: ── 허용 목록 확인 ──
  Service ->> Service: email trim + 소문자 변환
  alt email 없음
    Service --x Client: 403 This account is not allowed as a manager.
  end
  Service ->> AdminAccountRepository: findByEmail(email)
  AdminAccountRepository ->> PostgreSQL: SELECT admin_account WHERE email = ?
  PostgreSQL -->> AdminAccountRepository: row
  AdminAccountRepository -->> Service: account | null
  alt 계정 없음
    Service --x Client: 403 This account is not allowed as a manager.
  end
  Note over Client,IdP: ── 감사 로그 (CRB-81, flow/admin-audit.md) ──
  rect rgba(120, 120, 120, 0.12)
    Note over Service,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminAuditLogRepository: insert({ adminEmail: account.email, action: "admin_auth.login", targetType: "admin_account", targetId: account.pk }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: 토큰을 내주기 전에 기록. 기록이 실패하면 500이고 토큰도 발급하지 않음.<br/>허용 목록에 없는 이메일(403)은 어드민이 아니라서 남기지 않음
  end
  Note over Client,IdP: ── 매니저 토큰 발급 ──
  Service ->> Service: 서명 (RS256, JwtKeyService.privateKey,<br/>issuer = "Cheers-Manager", 수명 1일, 클레임 sub = account.pk)
  Note right of Service: 사용자 토큰과 키는 같고 issuer만 다름.<br/>role은 넣지 않음 (ManagerGuard가 DB에서 읽음).<br/>refresh token 없음
  Service -->> Controller: { accessToken }
  Controller -->> Client: 201 { access_token }
```
