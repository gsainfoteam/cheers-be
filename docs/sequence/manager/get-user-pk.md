# GET /api/manager/v1/user/{pk}

CRB-91 · 회원 상세 (읽기 전용). 연락처 값 · OAuth 식별자 · 토큰 · 명함 사진은 응답에 넣지 않음 (연락처 · 명함은 화면의 보기 버튼이 별도 API로 조회하고 열람 기록을 남김)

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
  participant Pipe as ParseUUIDPipe
  participant Controller as ManagerUserController
  participant Service as ManagerUserService
  participant UserRepository as AdminUserRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/user/{pk}<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 uuid가 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: getUser(pk)
  Controller ->> Service: getUser(pk)
  Service ->> UserRepository: findDetailByPk(pk)
  UserRepository ->> PostgreSQL: SELECT users WHERE pk
  PostgreSQL -->> UserRepository: row | 없음
  alt 없는 회원
    Service --x Client: 404 User not found
  end
  par 동시에 조회 — 모두 user_pk 기준
    UserRepository ->> PostgreSQL: SELECT user_oauth_account (provider · email · created_at · last_login_at)<br/>provider_sub는 SELECT하지 않음
  and
    UserRepository ->> PostgreSQL: SELECT coffee_chat_contact (kakao_enabled · email_enabled)<br/>phone · email은 SELECT하지 않음
  and
    UserRepository ->> PostgreSQL: SELECT user_consent ORDER BY agreed_at DESC, pk DESC
  and
    alt type = student
      UserRepository ->> PostgreSQL: SELECT student (학교 이메일 · verified_at)<br/>+ 최신 student_profile (학교 · 학과 · 관심분야 · 활동)<br/>+ 보낸 커피챗 요청 수 (서브쿼리 count)
    else type = graduated
      UserRepository ->> PostgreSQL: SELECT graduated (verified_at · 명함 등록 여부) + graduated_profile<br/>(닉네임 · 회사 · 부서 · 직무 · 해시태그 · 링크)<br/>+ 받은 커피챗 요청 수 (서브쿼리 count)
    end
  and
  end
  PostgreSQL -->> UserRepository: rows
  UserRepository -->> Service: detail
  Note right of Service: 탈퇴 완료(is_deleted)면 purge로 지워진 값은 null — 그대로 내려줌<br/>가입 미완료(pending)면 profile · contact는 null<br/>[명함 보기] 버튼: 기존 GET /api/manager/v1/business-card/{graduatedPk} 호출<br/>(graduated_pk 내려줌, 열람 기록 admin_access_log는 그 API가 남김)<br/>[연락처 보기] 버튼: GET /api/manager/v1/user/{pk}/contact 호출 (manager/get-user-pk-contact.md, 열람 기록을 남김)<br/>하단 커피챗 목록: 기존 GET /api/manager/v1/coffee-chat/request?student_pk= 또는 graduated_pk= 재사용<br/>(재학생은 보낸 요청, 현업자는 받은 요청. 새 API 없음. student_pk · graduated_pk를 내려줌)
  Service -->> Controller: UserDetailDto
  Controller -->> Client: 200 { pk, name, email, type, status, withdrawal_state, created_at, updated_at, last_active_at, withdraw_requested_at,<br/>oauth_accounts: [{ provider, email, created_at, last_login_at }],<br/>contact_methods: { kakao_enabled, email_enabled } | null,<br/>consents: [{ type, version, agreed_at, revoked_at }],<br/>student: { student_pk, school_email, verified_at, school, department, interests, activities } | null,<br/>graduated: { graduated_pk, verified_at, has_business_card, nickname, company, department, job, hashtags, links } | null,<br/>coffee_chat_request_count }
```
