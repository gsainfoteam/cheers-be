# GET /api/manager/v1/user/{pk}/contact

CRB-91 · 회원 상세의 [연락처 보기] 버튼. 커피챗 연락처 값(전화번호 · 이메일) 조회. 열람 기록을 먼저 남기고, 저장에 실패하면 값을 내려주지 않음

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
  participant AdminAccessLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/user/{pk}/contact<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>admin · superadmin 모두 가능
  Guard ->> Pipe: 통과
  alt pk가 uuid가 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: getContact(pk, manager)
  Controller ->> Service: getContact(pk, manager)
  Service ->> UserRepository: findContactByUserPk(pk)
  UserRepository ->> PostgreSQL: SELECT c.kakao_enabled, c.email_enabled, c.phone, c.email<br/>FROM coffee_chat_contact c JOIN users u<br/>WHERE c.user_pk = ? AND u.is_deleted = false
  PostgreSQL -->> UserRepository: row | 0행
  alt 회원 없음 · 탈퇴 완료 · 연락수단 미입력 (가입 미완료)
    Service --x Client: 404 Contact not found
  end
  Service ->> AdminAccessLogRepository: insert({ adminEmail, targetType: "user_contact", targetId: pk })
  AdminAccessLogRepository ->> PostgreSQL: INSERT INTO admin_access_log
  Note right of PostgreSQL: 명함 열람과 같은 방식 (개인정보 열람 기록).<br/>users로 FK를 걸지 않아 탈퇴 삭제(purge)를 막지 않음. 이 INSERT 하나만 씀.<br/>QueryLogWriter가 이 테이블의 쿼리 파라미터(이메일)를 로그에서 가림.<br/>연락처 값은 로그 · 기록에 남기지 않음. 누가 · 언제 · 누구 것을 봤는지만 남김
  alt 기록 저장 실패
    PostgreSQL -->> AdminAccessLogRepository: 오류
    AdminAccessLogRepository --x Client: 500 An unexpected error occurred. (값을 내려주지 않음, Slack 알림)
  end
  Service -->> Controller: UserContactDto
  Controller -->> Client: 200 { kakao_enabled, email_enabled, phone | null, email | null }
```
