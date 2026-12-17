# POST /api/v1/user/student/verify/send-code

CRB-31 · CRB-48 · CRB-53 · CRB-75 · CRB-97 · GIST 학교 이메일로 6자리 인증코드 전송 (gm.gist.ac.kr · gist.ac.kr, 재전송도 같은 API, 이전 코드 무효). 최근 24시간 전송 상한 적용. 발송 실패 시 되돌리고 502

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
  participant Controller as StudentController
  participant Service as StudentVerificationService
  participant MailService
  participant SchoolRepository
  participant StudentRepository
  participant VerificationRepository as StudentEmailVerificationRepository
  participant SendLogRepository as StudentEmailSendLogRepository
  participant PostgreSQL@{ "type": "database" }
  participant SMTP
  participant Slack

  Client ->> Guard: POST /api/v1/user/student/verify/send-code<br/>Authorization: Bearer #lt;access token#gt;<br/>{ email }
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "verify" }) — pending 이고 next_step = verify 일 때만 (active 불가)<br/>@UserTypes("student")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup is already completed / Signup step mismatch / User type not allowed
  Guard ->> Pipe: 통과
  Note right of Pipe: email은 trim + 소문자로 정규화한 뒤 검사
  alt body 검증 실패 (email 누락 · 이메일 형식 아님 · 255자 초과 · "+" 포함)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: sendCode(req, user)
  Controller ->> Service: sendCode(userPk, email)
  Service ->> SchoolRepository: findByEmailDomain(email의 @ 뒤)
  SchoolRepository ->> PostgreSQL: SELECT s.* FROM school s JOIN school_email_domain sd ON sd.school_pk = s.pk<br/>WHERE sd.domain = ?
  PostgreSQL -->> SchoolRepository: row
  SchoolRepository -->> Service: school | null
  Note right of SchoolRepository: CRB-97: GIST(school_pk = 1)의 허용 도메인은<br/>gm.gist.ac.kr와 gist.ac.kr를 각각 저장한다.<br/>도메인 전체를 정확히 일치 비교하므로 두 주소 형식 모두 같은 GIST 학교로 인증한다.
  alt 등록된 학교 도메인이 아님 (서브도메인 · 대소문자 차이 없이 정확히 일치해야 함)
    Service --x Client: 400 Email domain not allowed
  end
  Service ->> Service: code = crypto.randomInt(0, 1_000_000)<br/>6자리 0 채움, created_at = now, expires_at = now + 5분
  rect rgba(120, 120, 120, 0.12)
    Note over Client,Slack: transaction (DatabaseService.db.transaction)
    Service ->> StudentRepository: findByUserPkForUpdate(userPk, tx)
    StudentRepository ->> PostgreSQL: SELECT student WHERE user_pk = ? FOR UPDATE
    Note right of PostgreSQL: 같은 학생의 동시 전송을 직렬화<br/>(쿨다운 검사와 upsert 사이에 끼어들지 않게)
    PostgreSQL -->> StudentRepository: row
    StudentRepository -->> Service: student | null
    alt 재학생 행 없음 (가드 통과 뒤 다른 기기에서 현업자로 유형 변경)
      Service --x Client: 403 User type not allowed
    end
    Service ->> VerificationRepository: findByStudentPk(studentPk, tx)
    VerificationRepository ->> PostgreSQL: SELECT student_email_verification WHERE student_pk = ?
    PostgreSQL -->> VerificationRepository: row
    VerificationRepository -->> Service: verification | null
    alt 진행 중인 요청의 created_at + 60초 #gt; now
      Service --x Client: 429 Resend is not available yet<br/>{ statusCode, message, retry_available_at = created_at + 60초 }
    end
    Note right of Service: 시도 횟수를 다 쓴(5회) 요청 · 만료된 요청도<br/>created_at 기준 60초가 지나야 다시 보낼 수 있음
    Service ->> StudentRepository: existsByEmailExcept(email, studentPk, tx)
    StudentRepository ->> PostgreSQL: SELECT 1 FROM student WHERE email = ? AND pk #lt;#gt; ?
    PostgreSQL -->> StudentRepository: row?
    StudentRepository -->> Service: boolean
    alt 다른 계정이 이미 인증한 이메일
      Service --x Client: 409 Email already verified by another account<br/>{ statusCode, message, error_code = EMAIL_ALREADY_REGISTERED }
    end
    Note right of Service: CRB-53: 코드를 보내기 전에 미리 알림 (메일 발송 · 전송 상한 소모 없음).<br/>409는 쿨다운 · 전송 상한 · 기록 어디에도 걸리지 않음 (횟수 제한 없음, 열거 위험은 PR에 명시).<br/>    프론트는 error_code로 "이미 가입된 계정이 있습니다" 안내를 띄움.<br/>어느 계정인지(가입 방식 등)는 알려 주지 않음.<br/>탈퇴 유예기간 중인 계정도 student.email을 갖고 있어 같은 응답.<br/>유예기간이 끝나 탈퇴 처리되면 student.email = NULL 로 풀림
    Service ->> SendLogRepository: findRecentByUserPk(userPk, now - 24시간, tx)
    SendLogRepository ->> PostgreSQL: SELECT student_email_send_log<br/>WHERE user_pk = ? AND created_at #gt; ? ORDER BY created_at
    Note right of PostgreSQL: student_pk가 아니라 user_pk 기준.<br/>유형을 바꾸면 student 행이 새로 만들어져서<br/>student_pk 기준이면 횟수가 초기화됨
    PostgreSQL -->> SendLogRepository: rows
    SendLogRepository -->> Service: 내 최근 24시간 전송 기록
    alt 내 전송 횟수 #gt;= 5
      Service --x Client: 429 Daily send limit exceeded<br/>{ statusCode, message, retry_available_at }
    else failed_attempt_count 합계 #gt;= 10
      Service --x Client: 429 Too many failed attempts<br/>{ statusCode, message, retry_available_at }
    end
    Note right of Service: retry_available_at = 오래된 기록부터 24시간이 지나<br/>상한 아래로 내려가는 시각
    Service ->> SendLogRepository: findRecentByEmail(email, now - 24시간, tx)
    SendLogRepository ->> PostgreSQL: SELECT student_email_send_log<br/>WHERE email = ? AND created_at #gt; ? ORDER BY created_at
    PostgreSQL -->> SendLogRepository: rows
    SendLogRepository -->> Service: 이 이메일의 최근 24시간 전송 기록 (모든 계정)
    alt 이 이메일 전송 횟수 #gt;= 10
      Service --x Client: 429 Daily send limit exceeded for this email<br/>{ statusCode, message, retry_available_at }
    end
    Note right of Service: 메일 폭탄 · 여러 계정을 쓰는 대입 방지.<br/>학생 행 잠금으로 직렬화되지 않으므로 계정 여러 개가<br/>동시에 보내면 조금 넘을 수 있음 (계정당 상한으로 제한됨)
    Service ->> Service: codeHash = HMAC-SHA256(key, code)
    Note right of Service: key는 JWT 서명 개인키(JwtKeyService)에서 파생.<br/>원문 코드는 저장하지 않음
    Service ->> VerificationRepository: upsert({ studentPk, email, code: codeHash,<br/>created_at: now, expires_at: now + 5분 }, tx)
    VerificationRepository ->> PostgreSQL: INSERT student_email_verification ...<br/>ON CONFLICT (student_pk) DO UPDATE
    Note right of PostgreSQL: 학생당 진행 중인 요청 1개.<br/>덮어쓰므로 이전 코드는 무효
    Service ->> SendLogRepository: insert({ userPk, email, created_at: now }, tx)
    SendLogRepository ->> PostgreSQL: INSERT student_email_send_log (failed_attempt_count = 0)
    Note right of PostgreSQL: 재전송해도 기록이 남아 횟수 · 누적 실패가 유지됨.<br/>48시간 지난 행은 정리 스케줄러가 지움 (CRB-29)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Service ->> MailService: sendAndAlert(buildVerificationCodeMail(email, code, 5))
  Note right of MailService: CRB-75: 커밋 뒤에 호출하고 결과를 기다림 (학생 행 잠금은 이미 풀림).<br/>최대 SMTP 연결 10초 + greeting 10초 + socket 30초
  MailService ->> SMTP: sendMail
  SMTP -->> MailService: 결과
  alt 로컬 (자격증명 없음 → skipped)
    Note over MailService: 로그만 남기고 성공으로 봄
  end
  MailService -->> Service: MailResult
  alt 발송 실패 (success = false)
    MailService -) Slack: [MAIL ERROR]
    rect rgba(120, 120, 120, 0.12)
      Note over Service,PostgreSQL: transaction (보상 처리)
      Service ->> SendLogRepository: deleteByUserPkAndCreatedAt(userPk, created_at, tx)
      SendLogRepository ->> PostgreSQL: DELETE student_email_send_log<br/>WHERE user_pk = ? AND created_at = ?
      Service ->> VerificationRepository: deleteByStudentPkAndCreatedAt(studentPk, created_at, tx)
      VerificationRepository ->> PostgreSQL: DELETE student_email_verification<br/>WHERE student_pk = ? AND created_at = ?
    end
    Note right of Service: 방금 넣은 행만 지움 (created_at으로 확인. 그사이 다른 전송이 덮어썼으면 그대로 둠).<br/>실패한 발송은 24시간 전송 상한 · 60초 쿨다운에 세지 않음 → 바로 다시 보낼 수 있음.<br/>이전 코드는 upsert 때 이미 덮어써져 무효
    opt 보상 실패
      Service -) Slack: [MAIL ERROR] 보상 실패
    end
    Service --x Client: 502 Failed to send verification mail<br/>{ statusCode, message, error_code = VERIFICATION_MAIL_SEND_FAILED }
  end
  Service -->> Controller: { expiresAt, resendAvailableAt = created_at + 60초 }
  Controller -->> Client: 201 { expires_at, resend_available_at }
```
