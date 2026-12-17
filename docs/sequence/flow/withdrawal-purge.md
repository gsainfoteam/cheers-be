# 스케줄러: 기존 탈퇴 유예기간 만료 처리

CRB-10, CRB-38, CRB-98 · src/user/withdrawal.scheduler.ts · 매일 04:00 (Asia/Seoul)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  participant Scheduler as WithdrawalScheduler
  participant Service as WithdrawalService
  participant AuthService
  participant UserRepository
  participant UserOauthAccountRepository
  participant RefreshTokenRepository
  participant CoffeeChatContactRepository
  participant SendLogRepository as StudentEmailSendLogRepository
  participant StudentRepository
  participant StudentEmailVerificationRepository
  participant AttachmentRepository as StudentProfileAttachmentRepository
  participant GraduatedRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Scheduler ->> Service: purgeExpired()
  Service ->> Service: cutoffs<br/>active: now - WITHDRAWAL_GRACE_DAYS (기존 요청만)<br/>pending: now - 1일
  loop 더 처리할 유저가 없을 때까지
    Service ->> UserRepository: findWithdrawalDuePks(cutoffs, 100, attempted)
    UserRepository ->> PostgreSQL: SELECT pk FROM users WHERE is_deleted = false AND (<br/>(status = active AND withdraw_requested_at #lt;= active 기준) OR<br/>(status = pending AND withdraw_requested_at #lt;= pending 기준))<br/>AND pk NOT IN (이번 실행에서 시도한 유저)<br/>ORDER BY withdraw_requested_at LIMIT 100
    Note right of PostgreSQL: 부분 인덱스 users_withdraw_requested_at_idx
    UserRepository -->> Service: pks
    loop pk마다 (유저별 트랜잭션)
      rect rgba(120, 120, 120, 0.12)
        Note over Service,S3: transaction (DatabaseService.db.transaction)
        Service ->> UserRepository: lockWithdrawalDue(pk, cutoffs, tx)
        UserRepository ->> PostgreSQL: SELECT users WHERE pk = ? AND (위와 같은 만료 조건)<br/>FOR UPDATE SKIP LOCKED
        Note right of PostgreSQL: 다른 인스턴스가 처리 중이거나 같은 유저가 로그인(탈퇴 취소) 중이면<br/>기다리지 않고 건너뜀. 잠근 뒤 조건을 다시 보므로<br/>그 사이 탈퇴가 취소됐으면 null
        UserRepository -->> Service: user | null
        opt user 있음
          Service ->> UserOauthAccountRepository: deleteByUserPk(pk, tx)
          UserOauthAccountRepository ->> PostgreSQL: DELETE user_oauth_account
          Note right of PostgreSQL: hard delete라 같은 OAuth 계정으로 새로 가입 가능
          Service ->> AuthService: revokeAllTokens(pk, tx)
          AuthService ->> RefreshTokenRepository: deleteByUserPk(pk, tx)
          Service ->> CoffeeChatContactRepository: deleteByUserPk(pk, tx)
          CoffeeChatContactRepository ->> PostgreSQL: DELETE coffee_chat_contact (연락 이메일 · 전화번호)
          Service ->> SendLogRepository: deleteByUserPk(pk, tx)
          SendLogRepository ->> PostgreSQL: DELETE student_email_send_log
          Note right of PostgreSQL: 재학생이었다가 유형을 바꾼 유저에게도 남아 있어 유형과 상관없이 지움
          alt type = student
            Service ->> StudentRepository: findByUserPk(pk, tx)
            opt 재학생 행이 있음
              Service ->> StudentEmailVerificationRepository: deleteByStudentPk(studentPk, tx)
              StudentEmailVerificationRepository ->> PostgreSQL: DELETE student_email_verification
              Service ->> StudentRepository: clearEmailByUserPk(pk, tx)
              StudentRepository ->> PostgreSQL: UPDATE student SET email = NULL
              Note right of PostgreSQL: UQ를 풀어 같은 gist 이메일로 재가입 가능
              Service ->> AttachmentRepository: deleteFilesByStudentPk(studentPk, tx)
              AttachmentRepository ->> PostgreSQL: DELETE student_profile_attachment<br/>WHERE source = 'file' AND 이 학생의 모든 프로필 버전<br/>RETURNING url
              Note right of PostgreSQL: 탈퇴한 학생의 커피챗 상세는 410이라 볼 사람이 없음.<br/>행까지 지워야 S3 삭제 실패분을 flow/s3-orphan-cleanup.md이 정리할 수 있음.<br/>링크 첨부는 남김
            end
          else type = graduated
            Service ->> GraduatedRepository: findByUserPk(pk, tx)
            opt business_card_key가 있음
              Service ->> GraduatedRepository: clearBusinessCardKey(graduatedPk, tx)
              GraduatedRepository ->> PostgreSQL: UPDATE graduated SET business_card_key = NULL
            end
          end
          Service ->> UserRepository: withdraw(pk, tx)
          UserRepository ->> PostgreSQL: UPDATE users SET is_deleted = true, name = NULL, email = NULL, picture_url = NULL
        end
      end
      opt 명함 key를 지웠음
        Service ->> S3: deleteFileQuietly(businessCardKey)
        Note right of S3: 실패하면 로그만 (DB에는 이미 참조가 없음)
      end
      opt 첨부 파일 행을 지웠음
        Service ->> S3: deleteFileQuietly(key) (key마다)
        Note right of S3: 실패하면 로그만 (DB에는 이미 참조가 없음)
      end
      alt 이 유저 처리 중 예외
        Note over Service: 로그만 남기고 다음 유저로. 이번 실행에서는 다시 시도하지 않고 다음 날 재시도
      end
    end
  end
  Note over Service,PostgreSQL: 남기는 것: 약관 동의 이력, student / graduated · 프로필 행, 링크 첨부, 커피챗 요청(공유된 연락처 포함)과 알림 로그<br/>— 상대방의 커피챗 기록이 참조함. withdraw_requested_at도 기록으로 남김
  Note over Scheduler,Service: CRB-98 뒤 active 사용자의 새 탈퇴 요청은 API 안에서 즉시 처리되어 이 스케줄러에 들어오지 않음.<br/>이미 withdraw_requested_at이 있는 active 행은 기존 유예기간 뒤 호환 처리한다.
  Service -->> Scheduler: 처리한 유저 수
  Scheduler ->> Scheduler: 로그 (Purged N withdrawn user(s))
  alt purgeExpired 자체가 실패 (DB 연결 등)
    Note over Scheduler: 에러 로그만 남기고 다음 날 다시 실행
  end
```
