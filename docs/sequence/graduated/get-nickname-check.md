# GET /api/v1/user/graduated/nickname/check

CRB-84 · 현업자 가입 시 닉네임 중복 확인 (조회만 하며 예약하지 않음, 최종 저장은 POST /api/v1/user/graduated/info)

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
  participant ProfileRepository as GraduatedProfileRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/user/graduated/nickname/check?nickname=철수<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "profile" })  (allowActive 아님)<br/>pending: next_step = profile 일 때만 통과 (닉네임은 가입 후 변경 불가라 가입 완료 뒤에는 호출할 일이 없음)<br/>@UserTypes("graduated")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch / User type not allowed
  Guard ->> Pipe: 통과
  alt query 검증 실패
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: nickname 은 앞뒤 공백 제거 후 검사 (필수)<br/>^[가-힣A-Za-z0-9_]{2,10}$ — POST /graduated/info 의 nickname 규칙과 동일
  Pipe ->> Controller: checkNickname(query)
  Controller ->> Service: checkNickname(nickname)
  Service ->> ProfileRepository: existsByNickname(nickname)
  ProfileRepository ->> PostgreSQL: SELECT 1 FROM graduated_profile<br/>WHERE lower(nickname) = lower(?) LIMIT 1
  Note right of PostgreSQL: 대소문자 구분 없이 비교 (철수 / Chulsoo · chulsoo 구분)<br/>탈퇴 요청 후 유예기간 중인 유저의 프로필도 purge 전까지 닉네임을 차지함
  PostgreSQL -->> ProfileRepository: row | none
  ProfileRepository -->> Service: boolean
  Service -->> Controller: { available: !exists }
  Controller -->> Client: 200 { "available": true | false }
  Note over Client,PostgreSQL: 조회만 하므로 확인 직후 다른 사람이 같은 닉네임으로 먼저 저장할 수 있음.<br/>현재 graduated_profile.nickname 에는 UNIQUE 제약이 없고 POST /graduated/info 도 중복을 막지 않음 (범위 결정 필요)
```
