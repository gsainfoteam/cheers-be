# POST /api/v1/user/refresh

CRB-65 · access token만 새로 발급. refresh token은 재발급 · 연장 없이 발급 후 180일까지 그대로 사용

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
  participant Controller as UserController
  participant Service as UserService
  participant AuthService
  participant RefreshTokenRepository
  participant UserRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Pipe: POST /api/v1/user/refresh<br/>{ refresh_token }
  Note right of Client: 가드 없음. access token이 만료된 뒤에도 호출 가능
  alt body 검증 실패 (refresh_token 누락 · 빈 문자열)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: refresh(req)
  Controller ->> Service: refresh(req)
  Service ->> AuthService: refresh(refresh_token)
  AuthService ->> RefreshTokenRepository: findByOpaqueHash(SHA-256(refresh_token))
  RefreshTokenRepository ->> PostgreSQL: SELECT refresh_token WHERE opaque_hash = ?
  PostgreSQL -->> RefreshTokenRepository: row | 없음
  RefreshTokenRepository -->> AuthService: stored | null
  Note right of RefreshTokenRepository: 토큰을 소비하지 않고 조회만 함.<br/>같은 토큰으로 동시에 여러 번 호출해도 모두 성공
  alt 행 없음 (모르는 토큰, 로그아웃 · 탈퇴 · 유형 변경으로 지워진 토큰)
    AuthService --x Client: 401 Invalid refresh token
  else expires_at 지남
    AuthService --x Client: 401 Refresh token expired
  end
  Note right of AuthService: expires_at은 발급 시각 + 180일로 고정.<br/>호출해도 늘어나지 않으며, 만료되면 다시 로그인
  AuthService ->> UserRepository: findByPk(userPk)
  UserRepository ->> PostgreSQL: SELECT users (is_deleted = false<br/>AND withdraw_requested_at IS NULL)
  PostgreSQL -->> UserRepository: row
  UserRepository -->> AuthService: user | null
  alt 유저 없음 (탈퇴 · 탈퇴 유예기간 중)
    AuthService --x Client: 401 User not found
  end
  Note right of AuthService: 클레임은 DB의 현재 status · type으로 다시 만듦.<br/>가입 중 유형 변경 · 가입 완료 뒤에 refresh해도 어긋나지 않음
  AuthService ->> AuthService: signAccessToken(user)<br/>access token 서명 (RS256, 1시간, sub · type · status)
  AuthService ->> UserRepository: updateLastActiveAt(userPk)
  UserRepository ->> PostgreSQL: UPDATE users SET last_active_at = now()
  AuthService -->> Service: { accessToken }
  Service -->> Controller: { access_token }
  Controller -->> Client: 201 { access_token }
  Note right of Client: refresh token은 응답에 없음. 가지고 있던 토큰을 만료까지 계속 사용
```
