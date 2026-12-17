# 스케줄러: 미완료 가입 · 만료 인증번호 · 만료 refresh token 정리

CRB-29 · src/user/cleanup.scheduler.ts · 가입 미완료 03:00 / 만료 데이터 03:30 (Asia/Seoul, 탈퇴 스케줄러 04:00과 분리)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  participant Scheduler as CleanupScheduler
  participant Service as CleanupService
  participant AuthService
  participant UserService
  participant FileService
  participant UserRepository
  participant UserOauthAccountRepository
  participant UserConsentRepository
  participant CoffeeChatContactRepository
  participant SendLogRepository as StudentEmailSendLogRepository
  participant RefreshTokenRepository
  participant StudentRepository
  participant StudentEmailVerificationRepository
  participant AttachmentRepository as StudentProfileAttachmentRepository
  participant StudentProfileRepository
  participant GraduatedRepository
  participant GraduatedProfileRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Note over Scheduler,S3: ── ① 03:00 가입 미완료 계정 삭제 (hard delete) ──
  Scheduler ->> Service: purgeIncompleteSignups()
  Service ->> Service: cutoff = now - 24시간 (가안)
  loop 더 처리할 유저가 없을 때까지
    Service ->> UserRepository: findIncompleteSignupPks(cutoff, 100, skipped)
    UserRepository ->> PostgreSQL: SELECT pk FROM users WHERE status = 'pending'<br/>AND created_at #lt;= cutoff AND last_active_at #lt;= cutoff AND pk NOT IN (이번 실행에서 지우지 못한 유저)<br/>ORDER BY created_at LIMIT 100
    Note right of PostgreSQL: 부분 인덱스 users_pending_created_at_idx.<br/>last_active_at도 24시간 지나야 함: 가입을 진행 중인 유저는 지우지 않음.<br/>withdraw_requested_at · is_deleted는 보지 않음: 탈퇴 요청한 pending, 탈퇴 스케줄러가<br/>이미 soft delete한 pending 행(약관 동의 이력 등)까지 hard delete. 어느 쪽이 먼저 돌아도 hard delete로 끝남
    UserRepository -->> Service: pks
    loop pk마다 (유저별 트랜잭션)
      rect rgba(120, 120, 120, 0.12)
        Note over Service,PostgreSQL: transaction (DatabaseService.db.transaction)
        Service ->> UserRepository: lockIncompleteSignup(pk, cutoff, tx)
        UserRepository ->> PostgreSQL: SELECT users WHERE pk = ? AND status = 'pending'<br/>AND created_at #lt;= cutoff AND last_active_at #lt;= cutoff<br/>FOR UPDATE SKIP LOCKED
        Note right of PostgreSQL: 다른 인스턴스 · 탈퇴 스케줄러가 처리 중이거나, 같은 유저가 로그인 · 추가 정보 입력 중이면<br/>기다리지 않고 건너뜀. 잠근 뒤 조건을 다시 보므로<br/>그 사이 가입을 마쳐 active가 됐으면 null
        UserRepository -->> Service: user | null
        opt user 있음
          Service ->> AuthService: revokeAllTokens(pk, tx)
          AuthService ->> RefreshTokenRepository: deleteByUserPk(pk, tx)
          Service ->> UserOauthAccountRepository: deleteByUserPk(pk, tx)
          Service ->> UserConsentRepository: deleteByUserPk(pk, tx)
          Service ->> CoffeeChatContactRepository: deleteByUserPk(pk, tx)
          Service ->> SendLogRepository: deleteByUserPk(pk, tx)
          Note right of SendLogRepository: 유형을 바꾼 유저의 기록도 있으므로 유형과 상관없이 지움
          Service ->> UserService: deleteStudent(pk, tx)
          Note right of UserService: 유형 변경에서 쓰는 삭제 로직 재사용. 유형과 상관없이 student · graduated 둘 다 호출 (행이 없으면 건너뜀)
          UserService ->> StudentRepository: findByUserPk(pk, tx)
          opt 재학생 행이 있음
            UserService ->> StudentEmailVerificationRepository: deleteByStudentPk(studentPk, tx)
            UserService ->> AttachmentRepository: deleteByStudentPk(studentPk, tx)
            UserService ->> StudentProfileRepository: deleteByStudentPk(studentPk, tx)
            UserService ->> StudentRepository: deleteByPk(studentPk, tx)
          end
          Service ->> UserService: deleteGraduated(pk, tx)
          UserService ->> GraduatedRepository: findByUserPk(pk, tx)
          opt 현업자 행이 있음
            UserService ->> GraduatedProfileRepository: deleteByGraduatedPk(graduatedPk, tx)
            UserService ->> GraduatedRepository: deleteByPk(graduatedPk, tx)
          end
          UserService -->> Service: 명함 S3 key | null
          Service ->> UserRepository: deleteByPk(pk, tx)
          UserRepository ->> PostgreSQL: DELETE FROM users WHERE pk = ?
          Note right of PostgreSQL: FK cascade가 없어 위 순서(자식 → 부모)를 지켜야 함.<br/>커피챗 요청 · 알림 로그는 active 유저만 만들 수 있어 pending에는 없음.<br/>프로필 · 첨부는 가입 완료와 같은 트랜잭션에서 생기므로 pending에는 첨부 S3 파일도 없음
        end
      end
      Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback
      opt 명함 key를 지웠음 (커밋 뒤)
        Service ->> FileService: deleteFileQuietly(key)
        FileService ->> S3: DeleteObject
        alt S3 삭제 실패
          Note over FileService: 로그만 남기고 계속 (DB에는 이미 참조가 없음)
        end
      end
      alt 잠금 실패 · 대상 아님 (user = null)
        Note over Service: skipped에 넣고 다음 유저로
      else 이 유저 처리 중 예외
        Note over Service: 로그를 남기고 skipped에 넣은 뒤 다음 유저로. 이번 실행에서는 다시 시도하지 않고 다음 날 재시도
      else 삭제함
        Note over Service: skipped에 넣지 않음 (다시 조회되지 않으므로 쿼리 파라미터가 늘지 않음)
      end
    end
  end
  Service -->> Scheduler: 삭제한 유저 수
  Scheduler ->> Scheduler: 로그 (Deleted N incomplete signup(s))
  alt purgeIncompleteSignups 자체가 실패 (DB 연결 등)
    Note over Scheduler: 에러 로그만 남기고 다음 날 다시 실행
  end
  Note over Scheduler,S3: ── ② ③ 03:30 만료된 인증 데이터 삭제 ──
  Scheduler ->> Service: purgeExpiredData()
  Note over Service: 세 정리는 각자 트랜잭션으로 실행. 하나가 실패하면 runPurge가 에러 로그를 남기고 0을 반환하며 나머지는 실행 (다음 날 재시도).<br/>단순 DELETE라 서버가 여러 대여서 동시에 돌아도 같은 행을 두 번 지울 뿐 결과는 같음
  Service ->> StudentEmailVerificationRepository: deleteExpired(now)
  StudentEmailVerificationRepository ->> PostgreSQL: DELETE FROM student_email_verification<br/>WHERE expires_at #lt; now
  Note right of PostgreSQL: 만료된 코드는 검증 불가. 해시 · gist 이메일이 남지 않게 지움
  Service ->> SendLogRepository: deleteOlderThan(now - 48시간)
  SendLogRepository ->> PostgreSQL: DELETE FROM student_email_send_log<br/>WHERE created_at #lt; now - 48시간
  Note right of PostgreSQL: 상한 계산은 최근 24시간만 봄. 서버 간 시각 차이에 대비해 48시간 보존 (하루 한 번 실행이라 최대 약 72시간 남음).<br/>행에 이메일 원문이 있어 오래 두지 않음.<br/>유형 변경 시에는 지우지 않음 (지우면 상한이 초기화)
  Service ->> RefreshTokenRepository: deleteExpired()
  RefreshTokenRepository ->> PostgreSQL: DELETE FROM refresh_token WHERE expires_at #lt; now()
  Service -->> Scheduler: 종류별 삭제 건수
  Scheduler ->> Scheduler: 로그 (verification N, send log N, refresh token N)
```
