# POST /api/v1/user/student/verify/code

CRB-31 · CRB-48 · CRB-53 · CRB-43 · CRB-97 · 인증코드 확인. GIST의 gm.gist.ac.kr · gist.ac.kr를 같은 학교로 확인하고, 성공 시 student.email · verified_at 기록, 5회 틀리면 무효. 실패는 전송 기록에 누적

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
  participant SchoolRepository
  participant StudentRepository
  participant VerificationRepository as StudentEmailVerificationRepository
  participant SendLogRepository as StudentEmailSendLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/v1/user/student/verify/code<br/>Authorization: Bearer #lt;access token#gt;<br/>{ code }
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "verify" }) — pending 이고 next_step = verify 일 때만 (active 불가)<br/>@UserTypes("student")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup is already completed / Signup step mismatch / User type not allowed
  Guard ->> Pipe: 통과
  alt body 검증 실패 (code 누락 · 숫자 6자리 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: verifyCode(req, user)
  Controller ->> Service: verifyCode(userPk, code)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> StudentRepository: findByUserPkForUpdate(userPk, tx)
    StudentRepository ->> PostgreSQL: SELECT student WHERE user_pk = ? FOR UPDATE
    Note right of PostgreSQL: 동시에 여러 번 확인해도<br/>시도 횟수가 정확히 쌓이도록 직렬화
    PostgreSQL -->> StudentRepository: row
    StudentRepository -->> Service: student | null
    alt 재학생 행 없음 (가드 통과 뒤 다른 기기에서 현업자로 유형 변경)
      Service --x Client: 403 User type not allowed
    end
    Service ->> VerificationRepository: findByStudentPk(studentPk, tx)
    VerificationRepository ->> PostgreSQL: SELECT student_email_verification WHERE student_pk = ?
    PostgreSQL -->> VerificationRepository: row
    VerificationRepository -->> Service: verification | null
    alt 요청 없음 또는 attempt_count #gt;= 5
      Note over Service: 결과 = NOT_FOUND
    else expires_at #lt;= now
      Note over Service: 결과 = EXPIRED<br/>(행은 만료 인증번호 정리 스케줄러가 지움, CRB-29)
    else HMAC(code) ≠ 저장된 code (timingSafeEqual)
      Service ->> VerificationRepository: incrementAttemptCount(studentPk, tx)
      VerificationRepository ->> PostgreSQL: UPDATE student_email_verification<br/>SET attempt_count = attempt_count + 1 RETURNING attempt_count
      Note right of PostgreSQL: 5번째 실패여도 행은 지우지 않음<br/>→ 이후 확인은 404, 재전송 60초 대기도 유지
      Service ->> SendLogRepository: incrementFailedAttemptCount(userPk, verification.created_at, tx)
      SendLogRepository ->> PostgreSQL: UPDATE student_email_send_log<br/>SET failed_attempt_count = failed_attempt_count + 1<br/>WHERE user_pk = ? AND created_at = ?
      Note right of PostgreSQL: 이 코드를 보낸 전송 기록에 누적.<br/>재전송(attempt_count 초기화) 뒤에도 남아서<br/>send-code의 누적 실패 상한에 쓰임
      Note over Service: 결과 = WRONG, remaining = 5 - attempt_count
    else HMAC(code) = 저장된 code
      Service ->> SchoolRepository: findByEmailDomainForShare(verification.email 의 @ 뒤, tx)
      SchoolRepository ->> PostgreSQL: SELECT s.* FROM school s JOIN school_email_domain sd ON sd.school_pk = s.pk<br/>WHERE sd.domain = ? FOR SHARE OF sd
      Note right of SchoolRepository: CRB-97: GIST(school_pk = 1)에 gm.gist.ac.kr와 gist.ac.kr를<br/>별도 행으로 매핑한다. 둘 다 같은 학교의 학과 목록으로 이어진다.
      Note right of PostgreSQL: 커밋할 때까지 어드민이 이 도메인을 빼지 못하게 잡음.<br/>어드민이 먼저 지웠으면 그 커밋을 기다렸다가 0행
      alt 인증번호를 받은 뒤 어드민이 도메인을 뺌
        Note over Service: 결과 = DOMAIN_NOT_ALLOWED<br/>(인증하면 학과를 고를 수 없어 가입이 막히므로 여기서 거름)
      else 도메인 허용됨
        Service ->> StudentRepository: markVerified(studentPk, email, tx)
        StudentRepository ->> PostgreSQL: UPDATE student SET email = ?, verified_at = now(), updated_at = now()
        alt student.email UNIQUE 위반 (23505: 다른 계정이 같은 이메일을 방금 인증)
          PostgreSQL --x Service: DrizzleQueryError (cause.code = 23505)
          Note right of Service: 트랜잭션 rollback 후<br/>isUniqueViolation(e)로 판별
          Service --x Client: 409 Email already verified by another account<br/>{ statusCode, message, error_code = EMAIL_ALREADY_REGISTERED }
          Note right of Service: CRB-53: send-code와 같은 응답 형식.<br/>코드 발송 뒤에 다른 계정이 먼저 인증한 경우에만 여기까지 옴
        end
        Service ->> VerificationRepository: deleteByStudentPk(studentPk, tx)
        VerificationRepository ->> PostgreSQL: DELETE student_email_verification WHERE student_pk = ?
        Note over Service: 결과 = OK
      end
    end
  end
  Note over Service,PostgreSQL: 틀린 횟수가 커밋되도록 트랜잭션 안에서는 결과만 정하고<br/>404 · 410 · 400 예외는 커밋 뒤에 던짐
  alt NOT_FOUND
    Service --x Client: 404 No verification in progress
  else EXPIRED
    Service --x Client: 410 Verification code expired
  else DOMAIN_NOT_ALLOWED
    Service --x Client: 400 Email domain not allowed
  else WRONG
    Service --x Client: 400 Invalid verification code<br/>{ statusCode, message, remaining_attempts }
    Note right of Service: AllExceptionsFilter가 HttpException 응답 객체의<br/>추가 필드(remaining_attempts)를 같이 내보냄
  end
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 201 { result: "OK" }
  Note right of Client: 다음 단계는 next_step = profile<br/>(GET /api/v1/user/info 로 확인)
```
