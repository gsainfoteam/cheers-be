# 공통 흐름: 인증 · 가입 단계 · 유형 가드

CRB-4 · src/auth/guard/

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
  participant AuthService
  participant SignupStepService
  participant UserRepository
  participant PostgreSQL@{ "type": "database" }
  participant Controller

  Note over Client,Controller: ── authenticate() — 모든 인증 가드가 먼저 실행 (access-token.ts) ──
  Client ->> Guard: 요청<br/>Authorization: Bearer #lt;access token#gt;
  alt Bearer 형식이 아님 (헤더 없음 포함)
    Guard --x Client: 401 Missing access token
  end
  Guard ->> AuthService: verifyAccessToken(token)
  Note right of AuthService: RS256 공개키 · issuer 검증
  alt 만료
    AuthService --x Client: 401 Token expired
  else 서명 · issuer · 형식 오류
    AuthService --x Client: 401 Invalid token
  end
  AuthService -->> Guard: payload { sub, type, status }
  Guard ->> Guard: request.user = UserContext(sub, type, status)
  Note right of Guard: 토큰 클레임 기준. DB 조회 없음
  Note over Client,Controller: ── AnyStatusGuard — 가입 상태와 관계없이 통과 ──
  Guard ->> Controller: 통과
  Note over Client,Controller: ── UserGuard — 가입을 마친 유저만 (일반 API) ──
  alt 클레임 status ≠ active
    Guard --x Client: 403 Signup is not completed
  end
  Guard ->> Controller: 통과
  Note over Client,Controller: ── SignupStepGuard + @SignupStep({ step, allowActive }) — 가입 단계 API ──
  Note over Guard: @SignupStep이 없으면 Error → 500 (설정 오류).<br/>authenticate()보다 먼저 확인
  Guard ->> UserRepository: findByPk(userPk)
  UserRepository ->> PostgreSQL: SELECT users (is_deleted = false<br/>AND withdraw_requested_at IS NULL)
  PostgreSQL -->> UserRepository: row
  UserRepository -->> Guard: user | null
  alt 유저 없음 (탈퇴 · 탈퇴 유예기간 중)
    Guard --x Client: 401 User not found
  end
  Guard ->> Guard: request.user = UserContext(DB의 pk, type, status)
  Note right of Guard: 가입 중 유형 변경 · 가입 완료로<br/>클레임이 DB와 어긋날 수 있어 DB 값으로 교체
  alt status = active
    alt allowActive
      Guard ->> Controller: 통과
    else
      Guard --x Client: 403 Signup is already completed
    end
  else status = pending
    Guard ->> SignupStepService: getNextStep(user)
    SignupStepService ->> UserRepository: findSignupProgress(pk, type)
    UserRepository ->> PostgreSQL: 필수 약관 미동의 여부,<br/>유형별 인증(verified_at) · 추가 정보 존재 여부
    PostgreSQL -->> UserRepository: row
    UserRepository -->> SignupStepService: { hasMissingRequiredConsent, verified, hasProfile }
    SignupStepService ->> SignupStepService: calculateNextStep()
    Note right of SignupStepService: 재학생: consent → verify → profile 순서<br/>현업자: consent → profile 순서 (가입 중 verify 단계 없음, CRB-107)<br/>active 현업자는 verified_at 이 NULL 이면 verify (어드민 인증 취소 뒤 재업로드)
    SignupStepService -->> Guard: nextStep
    alt nextStep ≠ @SignupStep.step
      Guard --x Client: 403 Signup step mismatch: expected #lt;nextStep#gt;, got #lt;step#gt;
    end
    Guard ->> Controller: 통과
  end
  Note over Client,Controller: ── UserTypeGuard + @UserTypes(...) — 인증 가드 뒤에 사용 ──
  Note over Guard: @UseGuards(UserGuard, UserTypeGuard)처럼 인증 가드 다음에 둠.<br/>@UserTypes 없음 · request.user 없음은 Error → 500 (설정 오류)
  alt request.user.type이 @UserTypes에 없음
    Guard --x Client: 403 User type not allowed
  end
  Guard ->> Controller: 통과
```
