# GET /api/manager/v1/user

CRB-91 · 회원 목록 (읽기 전용). 연락처 · OAuth 식별자 · 토큰은 조회하지 않음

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
  participant Controller as ManagerUserController
  participant Service as ManagerUserService
  participant UserRepository as AdminUserRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/user?type&status&withdrawal&q&created_from&created_to&page&size<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt query 검증 실패 (type · status · withdrawal enum, 날짜 형식, 빈 검색어, page · size 범위)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: listUsers(query)
  Controller ->> Service: listUsers(query)
  alt created_from이 created_to보다 늦음
    Service --x Client: 400 created_from must not be after created_to
  end
  Service ->> UserRepository: findPage(filter, offset, limit)
  par 동시에 조회 — 같은 조건
    UserRepository ->> PostgreSQL: SELECT users + 재학생 학과 · 현업자 닉네임 · 회사 · 직무 (LEFT JOIN)<br/>WHERE ... AND (pk::text ILIKE ? OR name ILIKE ? OR email ILIKE ?)<br/>ORDER BY created_at DESC, pk DESC LIMIT OFFSET
    PostgreSQL -->> UserRepository: rows
  and
    UserRepository ->> PostgreSQL: SELECT count(*) (같은 조건)
    PostgreSQL -->> UserRepository: total
  end
  Note right of UserRepository: q: pk(uuid 문자열) · 이름 · 이메일 부분 일치 (대소문자 무시). 탈퇴 purge 후에는 이름 · 이메일이 null이라 pk로 찾음<br/>LIKE 특수문자(%, _)는 이스케이프. pk::text 비교라 pk 인덱스는 타지 않음 (회원 수가 많아지면 다시 검토)<br/>목록 컬럼에 pk 포함 (화면에서 전체 값 복사 가능)<br/>withdrawal: all(기본) | none(정상) | requested(탈퇴 유예 중) | deleted(탈퇴 완료)<br/>탈퇴 상태는 is_deleted · withdraw_requested_at으로 계산<br/>재학생은 최신 student_profile의 학교 · 학과, 현업자는 회사 · 직무. 가입 중이라 프로필이 없으면 모두 null
  UserRepository -->> Service: { rows, total }
  Service -->> Controller: PageResponseDto#lt;UserListItemDto#gt;
  Controller -->> Client: 200 { items: [{ pk, name, email, type, status, withdrawal_state, affiliation: { school, department, company, job }, created_at, last_active_at }], page, size, total }
```
