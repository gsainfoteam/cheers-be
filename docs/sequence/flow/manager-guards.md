# 공통 흐름: 매니저 가드

CRB-35 · ManagerGuard, SuperAdminGuard. 사용자 가드는 flow/auth-guards.md

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard
  participant AuthService as ManagerAuthService
  participant AdminAccountRepository
  participant PostgreSQL@{ "type": "database" }
  participant Controller

  Note over Client,Controller: ── ManagerGuard — 모든 매니저 API ──
  Client ->> Guard: 요청<br/>Authorization: Bearer #lt;manager token#gt;
  alt Bearer 형식이 아님 (헤더 없음 포함)
    Guard --x Client: 401 Missing access token
  end
  Guard ->> AuthService: verifyAccessToken(token)
  Note right of AuthService: RS256 공개키(JwtKeyService, 사용자 토큰과 같은 키) ·<br/>issuer = "Cheers-Manager" 검증.<br/>사용자 토큰은 issuer가 "Cheers"라 여기서 거부되고,<br/>매니저 토큰은 같은 이유로 UserGuard에서 거부됨
  alt 만료
    AuthService --x Client: 401 Token expired
  else 서명 · issuer · 형식 오류
    AuthService --x Client: 401 Invalid token
  end
  AuthService -->> Guard: payload { sub: admin_account.pk }
  Guard ->> AdminAccountRepository: findByPk(sub)
  AdminAccountRepository ->> PostgreSQL: SELECT admin_account WHERE pk = ?
  PostgreSQL -->> AdminAccountRepository: row
  AdminAccountRepository -->> Guard: account | null
  Note right of AdminAccountRepository: 사용자 가드와 달리 요청마다 DB를 봄.<br/>토큰 수명이 1일이라, 계정 삭제 · 권한 변경을 바로 반영하려고<br/>role은 토큰이 아니라 DB의 현재 값을 씀
  alt 계정 없음 (삭제됨. 같은 이메일을 다시 등록해도 pk가 달라 이전 토큰은 무효)
    Guard --x Client: 401 Manager not found
  end
  Guard ->> Guard: request.manager = ManagerContext(pk, email, role)
  Note over Client,Controller: ── SuperAdminGuard — ManagerGuard 다음에 실행 ──
  alt request.manager.role ≠ superadmin
    Guard --x Client: 403 Superadmin privilege is required.
  end
  Guard ->> Controller: 통과
```
