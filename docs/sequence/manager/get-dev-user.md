# GET /api/manager/v1/dev/user

CRB-72 · 개발용 회원 목록 (완전탈퇴 화면용, superadmin 전용). DEV_USER_DELETE_ENABLED=true인 환경(staging)에서만 열림

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as DevUserDeleteEnabledGuard<br/>+ ManagerGuard<br/>+ SuperAdminGuard
  participant Pipe as ValidationPipe
  participant Controller as DevUserController
  participant Service as DevUserService
  participant AdminDevUserRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/dev/user?page=&size=<br/>Authorization: Bearer #lt;manager token#gt;
  alt DEV_USER_DELETE_ENABLED가 true가 아님 (기본 꺼짐)
    Guard --x Client: 404 Cannot GET /api/manager/v1/dev/user?...
    Note right of Guard: 매니저 가드보다 먼저 봐서 토큰 없이도 없는 경로와 같은 응답.<br/>값은 서버가 뜰 때 읽음. true · false · 빈 값 외에는 서버가 뜨지 않음
  end
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt query 검증 실패 (page #lt; 1, size #lt; 1 또는 #gt; 50, 정수가 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 기본값 page = 1, size = 20
  Pipe ->> Controller: list(query)
  Controller ->> Service: list(query)
  par 동시에 조회
    Service ->> AdminDevUserRepository: findPage(offset, limit)
    AdminDevUserRepository ->> PostgreSQL: SELECT pk, type, status, is_deleted, withdraw_requested_at,<br/>name, email, created_at FROM users<br/>ORDER BY created_at DESC, pk LIMIT OFFSET
    Note right of PostgreSQL: 탈퇴 처리가 끝난(is_deleted) 유저도 행이 남아 있어 같이 보여 줌.<br/>방금 가입한 테스트 계정을 찾기 쉽게 최근 가입 순.<br/>연락처(coffee_chat_contact, 공유된 연락처)는 내려주지 않음
    AdminDevUserRepository -->> Service: rows
  and
    Service ->> AdminDevUserRepository: (count)
    AdminDevUserRepository ->> PostgreSQL: SELECT count(*) FROM users
    AdminDevUserRepository -->> Service: total
  end
  Service ->> Service: status 계산<br/>is_deleted → "withdrawn"<br/>withdraw_requested_at 있음 → "withdrawal_requested"<br/>그 외 → users.status (pending | active)
  Service -->> Controller: { items, page, size, total }
  Controller -->> Client: 200 { items: DevUserDto[], page, size, total }<br/>item = { user_pk, type, status, name, email, created_at }
```
