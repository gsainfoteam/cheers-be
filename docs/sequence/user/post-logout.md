# POST /api/v1/user/logout

CRB-10 · 보낸 refresh token 폐기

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
  participant Pipe as ValidationPipe
  participant Controller as UserController
  participant Service as UserService
  participant AuthService
  participant RefreshTokenRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/v1/user/logout<br/>Authorization: Bearer #lt;access token#gt;<br/>{ refresh_token }
  Note over Client,Guard: ref: authenticate() — flow/auth-guards.md<br/>401 Missing access token / Token expired / Invalid token
  Note right of Guard: 가입 상태와 관계없이 통과 (pending · active)
  Guard ->> Pipe: 통과
  alt body 검증 실패 (refresh_token 누락 · 빈 문자열)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: logout(req, user)
  Controller ->> Service: logout(req, userCtx)
  Service ->> AuthService: logout(refresh_token, userPk)
  AuthService ->> RefreshTokenRepository: deleteByOpaqueHashAndUserPk(SHA-256(refresh_token), userPk)
  RefreshTokenRepository ->> PostgreSQL: DELETE refresh_token<br/>WHERE opaque_hash = ? AND user_pk = ?
  Note right of PostgreSQL: 다른 유저의 refresh token은 지우지 않음 (user_pk 조건).<br/>이미 없는 토큰이어도 성공으로 처리
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 201 { result: "OK" }
  Note right of Client: access token은 서버에 저장하지 않으므로 만료까지 유효. 클라이언트에서 버림
```
