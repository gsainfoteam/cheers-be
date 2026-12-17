# POST /api/v1/user/graduated/info

CRB-32 · 현업자 추가 정보 저장 · 수정 (전체 교체, 닉네임 · 이름은 가입 후 변경 불가), 연락 설정, 가입 완료 시 토큰 재발급\nCRB-68 · 회사는 검색 결과 선택(company_id) 또는 직접 입력(company_name) → company_alias pk 로 저장\n부서(department)는 선택 항목 · 안 보내거나 빈 값이면 null 로 저장 (graduated_profile.department NULL 허용)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as SignupStepGuard<br/>UserTypeGuard
  participant Pipe as ValidationPipe
  participant Controller as GraduatedController
  participant Service as GraduatedService
  participant AuthService
  participant UserRepository
  participant GraduatedRepository
  participant ProfileRepository as GraduatedProfileRepository
  participant ContactRepository as CoffeeChatContactRepository
  participant CompanyRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/v1/user/graduated/info<br/>Authorization: Bearer #lt;access token#gt;<br/>{ name?, nickname?, company_id? | company_name?, department?, job, hashtags?, links?, contact }
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "profile", allowActive: true })<br/>pending: next_step = profile 일 때만 / active: 항상 통과 (마이페이지 수정)<br/>@UserTypes("graduated")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch / User type not allowed
  Guard ->> Pipe: 통과
  alt body 검증 실패
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: name · nickname 은 앞뒤 공백 제거 후 검사<br/>name 1~64자 / nickname ^[가-힣A-Za-z0-9_]{2,10}$ / job 1~30자 / department 는 선택 (보내면 앞뒤 공백 제거 후 1~128자, 빈 문자열은 null)<br/>company_id 1~2147483647 정수 / company_name 앞뒤 공백 제거 후 1~30자 (둘 다 선택 항목)<br/>hashtags 최대 5개, 각 1~20자, "#35#59;" 불가, 중복 불가<br/>links 최대 5개, http(s) URL 2048자 이하<br/>contact: email_enabled · kakao_enabled boolean, email 형식,<br/>phone 은 "-" · 공백 제거 후 01로 시작하는 10~11자리
  Pipe ->> Controller: saveInfo(req, user)
  Controller ->> Service: saveInfo(userPk, req)
  alt company_id · company_name 이 둘 다 없거나 둘 다 있음
    Service --x Client: 400 Exactly one of company_id, company_name is required
  else email_enabled 인데 contact.email 없음
    Service --x Client: 400 Contact email is required
  else kakao_enabled 인데 contact.phone 없음
    Service --x Client: 400 Contact phone is required
  end
  Note right of Service: 현업자는 "희망하지 않음"(둘 다 false) 가능 → 커피챗 신청을 받지 않음.<br/>끈 연락 방법의 email · phone 은 요청에 값이 있어도 null 로 저장 (toContactRow)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> UserRepository: findByPkForUpdate(userPk, tx)
    UserRepository ->> PostgreSQL: SELECT users WHERE pk = ? AND is_deleted = false<br/>AND withdraw_requested_at IS NULL FOR UPDATE
    PostgreSQL -->> UserRepository: row
    UserRepository -->> Service: user | null
    alt 유저 없음 (가드 통과 직후 탈퇴 요청)
      Service --x Client: 401 User not found
    end
    Note right of Service: 같은 유저의 동시 저장 · 로그인(유형 변경)과 직렬화하고,<br/>가입 완료(pending → active) 여부를 잠근 행 기준으로 판단
    alt user.name = null 이고 요청에 name 없음
      Service --x Client: 400 Name is required
    end
    Note right of Service: OAuth 에서 이름을 받지 않으므로 가입 중에는 항상 null → 첫 저장에 필수
    Service ->> GraduatedRepository: findByUserPkWithProfile(userPk, tx)
    GraduatedRepository ->> PostgreSQL: SELECT graduated LEFT JOIN graduated_profile<br/>WHERE user_pk = ?
    PostgreSQL -->> GraduatedRepository: row
    GraduatedRepository -->> Service: { graduated, profile | null } | null
    alt graduated 없음 (가드 통과 직후 다른 기기에서 재학생으로 유형 변경)
      Service --x Client: 403 User type not allowed
    else profile = null (첫 저장) 이고 요청에 nickname 없음
      Service --x Client: 400 Nickname is required
    end
    alt company_id (검색 결과에서 선택)
      Service ->> CompanyRepository: findByPkForKeyShare(company_id, tx)
      CompanyRepository ->> PostgreSQL: SELECT company_alias WHERE pk = ? FOR KEY SHARE
      Note right of PostgreSQL: 어드민의 병합 · 삭제(FOR UPDATE)와 직렬화.<br/>기다리는 사이 병합으로 지워졌으면 null
      CompanyRepository -->> Service: alias | null
      alt alias 없음 (잘못된 id, 검색 후 어드민이 병합 · 삭제)
        Service --x Client: 404 Company not found
      end
    else company_name (직접 입력)
      Service ->> Service: normalized = normalizeCompanyName(company_name)
      Service ->> PostgreSQL: SELECT pg_advisory_xact_lock(hashtext('company:' || normalized))
      Note right of PostgreSQL: 같은 새 이름을 동시에 입력해도 alias 가 하나만 생기도록 직렬화 (커밋 · 롤백 때 풀림)
      Service ->> CompanyRepository: findAliasByNormalizedName(normalized, tx)
      CompanyRepository ->> PostgreSQL: SELECT ca.* FROM company_name cn JOIN company_alias ca<br/>WHERE cn.normalized_name = ? FOR KEY SHARE OF ca
      CompanyRepository -->> Service: alias | null
      opt 등록되지 않은 이름 (alias 없음)
        Service ->> CompanyRepository: createPending(company_name, normalized, tx)
        CompanyRepository ->> PostgreSQL: INSERT company_alias (name = 입력값(앞뒤 공백 제거), needs_review = true)<br/>INSERT company_name (alias_pk, name, normalized_name)
        Note right of PostgreSQL: 어드민 검토 대기열에 들어감 (needs_review = true).<br/>다른 사용자 검색에도 바로 노출.<br/>alias.name UNIQUE 충돌 = 표기만 다른 같은 이름은 normalized 로 이미 걸러짐
        CompanyRepository -->> Service: alias
      end
      Note right of Service: 이미 등록된 표기면 검색 결과를 고르지 않았어도 그 alias 로 연결<br/>(예: "마이크로소프트" 입력 → Microsoft)
    end
    Service ->> ProfileRepository: upsert({ graduatedPk, nickname, companyAliasPk,<br/>department | null, job, hashtags, links }, tx)
    ProfileRepository ->> PostgreSQL: INSERT graduated_profile ...<br/>ON CONFLICT (graduated_pk) DO UPDATE SET company_alias_pk, department, job,<br/>hashtags, links, updated_at = now()
    Note right of PostgreSQL: nickname 은 첫 저장(INSERT)에만 들어가고 이후 갱신하지 않음<br/>(가입 후 변경 불가, 이후 보낸 nickname 은 무시).<br/>hashtags · links 를 안 보내면 빈 배열로 교체 (전체 교체)
    Service ->> ContactRepository: upsert(userPk, { emailEnabled, kakaoEnabled, email, phone }, tx)
    ContactRepository ->> PostgreSQL: INSERT coffee_chat_contact ...<br/>ON CONFLICT (user_pk) DO UPDATE SET ..., updated_at = now()
    Note right of PostgreSQL: 신청 알림 수단이자 연락처 공유 때 학생에게 보낼 연락처.<br/>끈 방법의 값은 null. CHECK(kakao → phone, email → email)
    opt user.name = null
      Service ->> UserRepository: fillName(userPk, name, tx)
      UserRepository ->> PostgreSQL: UPDATE users SET name = COALESCE(name, ?)
      Note right of PostgreSQL: 한 번 저장한 이름은 수정 불가 (이후 보낸 name 은 무시)
    end
    opt user.status = pending (이번 호출로 가입 완료)
      Service ->> UserRepository: activate(userPk, tx)
      UserRepository ->> PostgreSQL: UPDATE users SET status = 'active', updated_at = now()
      Service ->> GraduatedRepository: markVerifiedIfNull(graduated.pk, tx)
      GraduatedRepository ->> PostgreSQL: UPDATE graduated SET verified_at = now(), updated_at = now()<br/>WHERE pk = ? AND verified_at IS NULL
      Note right of PostgreSQL: CRB-107: 가입 완료 시 명함 없이 자동 인증. business_card_key 는 그대로 NULL.<br/>이미 명함으로 인증한 경우(verified_at 있음)는 덮어쓰지 않음.<br/>이후 어드민이 인증을 취소하면 기존처럼 명함을 다시 올려야 함
      Service ->> AuthService: issueTokens({ ...user, status: "active" }, tx)
      AuthService ->> PostgreSQL: INSERT refresh_token, UPDATE users.last_active_at
      AuthService -->> Service: { accessToken, refreshToken }
      Note right of AuthService: 기존 refresh token 은 폐기하지 않음 (갱신 때 DB 의 status 로<br/>클레임을 다시 만듦). 클라이언트는 새 토큰으로 교체
    end
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  alt 가입 완료
    Service -->> Controller: { result: "OK", access_token, refresh_token }
    Controller -->> Client: 201 { result: "OK", access_token, refresh_token }
  else 마이페이지 수정 (이미 active)
    Service -->> Controller: BaseResultDto.OK
    Controller -->> Client: 201 { result: "OK" }
  end
```
