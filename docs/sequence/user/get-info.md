# GET /api/v1/user/info

CRB-10, CRB-38, CRB-86 · 내 정보(구글 프로필 이미지 picture_url 포함), 가입 다음 단계(next_step), 재동의 필요 여부, 유형별 정보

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
  participant Controller as UserController
  participant Service as UserService
  participant AuthService
  participant UserRepository
  participant CoffeeChatContactRepository
  participant StudentRepository
  participant GraduatedRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Client ->> Guard: GET /api/v1/user/info<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: authenticate() — flow/auth-guards.md<br/>401 Missing access token / Token expired / Invalid token
  Note right of Guard: 가입 상태와 관계없이 통과 (pending · active)
  Guard ->> Controller: getInfo(user)
  Controller ->> Service: getInfo(userCtx)
  par 동시에 조회 — 유형이 필요한 조회는 토큰 클레임의 type(claimType)으로
    Service ->> UserRepository: findByPk(userPk)
    UserRepository ->> PostgreSQL: SELECT users (is_deleted = false<br/>AND withdraw_requested_at IS NULL)
    UserRepository -->> Service: user | null
    Note right of UserRepository: user.picture_url은 DB에 저장된 구글 URL 그대로 (서명 없음, 없으면 null)
  and
    Service ->> CoffeeChatContactRepository: findByUserPk(userPk)
    CoffeeChatContactRepository ->> PostgreSQL: SELECT coffee_chat_contact
    CoffeeChatContactRepository -->> Service: contact | null
  and
    Service ->> UserRepository: findSignupProgress(userPk, claimType)
    UserRepository ->> PostgreSQL: 필수 약관 미동의 여부,<br/>유형별 인증(verified_at) · 추가 정보 존재 여부
    UserRepository -->> Service: { hasMissingRequiredConsent, verified, hasProfile }
  and claimType = student
    Service ->> StudentRepository: findByUserPkWithLatestProfile(userPk)
    StudentRepository ->> PostgreSQL: SELECT student<br/>LEFT JOIN LATERAL (student_profile JOIN department,<br/>첨부는 json_agg ORDER BY sort_order,<br/>ORDER BY version DESC LIMIT 1)
    Note right of PostgreSQL: 현재 정보 = 가장 큰 version.<br/>재학생 행 · 프로필 · 학과 · 첨부를 한 쿼리로
    StudentRepository -->> Service: { student, latest: { profile, department, attachments } | null }
  and claimType = graduated
    Service ->> GraduatedRepository: findByUserPkWithProfile(userPk)
    GraduatedRepository ->> PostgreSQL: SELECT graduated LEFT JOIN graduated_profile<br/>LEFT JOIN company_alias ON pk = company_alias_pk<br/>(회사 로고 logo_key 포함)
    GraduatedRepository -->> Service: { graduated, profile | null, company | null }
  and
    Service ->> AuthService: touchLastActive(userPk)
    AuthService ->> UserRepository: updateLastActiveAt(userPk)
    UserRepository ->> PostgreSQL: UPDATE users SET last_active_at = now()<br/>WHERE is_deleted = false AND withdraw_requested_at IS NULL
    Note right of PostgreSQL: 유저 조회와 동시에 실행되므로<br/>탈퇴 · 탈퇴 요청한 유저는 건드리지 않게 조건을 둠
  end
  Note right of Service: 트랜잭션 없음 (조회 + 최근 접속 시각 갱신만)
  alt 유저 없음 (탈퇴 · 탈퇴 유예기간 중)
    Service --x Client: 401 User not found
  end
  opt DB의 type ≠ claimType
    Note over Service: 다른 기기에서 가입 중 유형을 바꾼 뒤 남은 access token (최대 access token 수명).<br/>응답은 DB의 type · status 기준이어야 하므로 유형이 필요한 조회만 다시 함
    par DB type으로 다시 조회
      Service ->> UserRepository: findSignupProgress(userPk, user.type)
      UserRepository ->> PostgreSQL: 필수 약관 미동의 여부, 인증 · 추가 정보 존재 여부
    and
      Service ->> StudentRepository: findByUserPkWithLatestProfile(userPk)
      Note right of StudentRepository: user.type = student일 때
    and
      Service ->> GraduatedRepository: findByUserPkWithProfile(userPk)
      Note right of GraduatedRepository: user.type = graduated일 때
    end
  end
  opt type = graduated이고 추가 정보가 있고 회사에 logo_key가 있음
    Service ->> S3: getPresignedUrl(logo_key)
    Note right of S3: profile.company_logo_url = 서명 URL (로고 없으면 null).<br/>서명 실패 시 500
  end
  opt type = student이고 추가 정보가 있음
    loop source = file인 첨부
      Service ->> S3: getPresignedUrl(key)
      Note right of S3: 비공개 버킷이라 url 은 presigned GET URL (기본 600초)로 내려줌.<br/>서명은 서버에서 계산 (S3 호출 없음).<br/>응답에 key(최종 key)와 file_name 도 같이 내려줌:<br/>수정 때 기존 파일을 유지하려고 다시 보내는 값
      alt 서명 실패 (FileService가 InternalServerErrorException)
        Service --x Client: 500 Internal Server Error
      end
    end
  end
  Service ->> Service: next_step = calculateNextStep(status, type, progress)<br/>consent_required = active && hasMissingRequiredConsent
  Note right of Service: pending: next_step으로 안내 (재학생 consent → verify → profile, 현업자 consent → profile: 가입 중 명함 인증 없음, CRB-107), consent_required = false<br/>active: next_step = null, 개정된 필수 약관에 동의하지 않았으면 consent_required = true<br/>active지만 어드민이 명함 인증을 취소한 현업자: next_step = verify (재업로드하면 null). 추가 정보는 다시 받지 않음<br/>현업자 가입 완료 시 verified_at 이 자동으로 기록되므로 graduated.verified 는 가입 직후 true<br/>null 배열(activities, hashtags, links)은 []로 응답
  Service -->> Controller: UserInfoDto
  Controller -->> Client: 200 { id, type, status, next_step, name, email,<br/>picture_url, consent_required, student, graduated }
```
