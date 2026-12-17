# GET /api/v1/user/student/interests

CRB-55 · 재학생 기본정보 입력 화면에 내려줄 고정 관심 분야 목록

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
  participant Controller as StudentController
  participant Service as StudentService
  participant InterestService

  Client ->> Guard: GET /api/v1/user/student/interests<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "profile", allowActive: true })<br/>pending: next_step = profile 일 때만 (이메일 인증 이후) / active: 항상 통과 (마이페이지 수정)<br/>@UserTypes("student")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch / User type not allowed
  Guard ->> Controller: getInterests()
  Controller ->> Service: getInterests()
  Service ->> InterestService: getNames()
  InterestService -->> Service: name[]
  Note right of InterestService: interest 테이블을 읽어 메모리에 보관한 목록 (이 요청에서 DB 조회 없음)<br/>기동 시 로드, 어드민 쓰기 후 · 1분마다 갱신 (인스턴스 사이 최대 1분 차이)<br/>flow/interest-cache-bootstrap.md<br/>화면에 띄울 추천 목록일 뿐, 저장 API 가 이 값만 받는 것은 아님<br/>순서는 sort_order
  Service -->> Controller: { interests: string[] }
  Controller -->> Client: 200 { interests: ["반도체", "소프트웨어", ...] }
```
