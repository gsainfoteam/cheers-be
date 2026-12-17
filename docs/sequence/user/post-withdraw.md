# POST /api/v1/user/withdraw

CRB-10, CRB-98 · 가입 중(pending)은 1일 유예, 가입 완료(active)는 즉시 탈퇴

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

  Client ->> Guard: POST /api/v1/user/withdraw<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: authenticate() — flow/auth-guards.md<br/>401 Missing access token / Token expired / Invalid token
  Note right of Guard: 가입 중(pending)인 유저도 탈퇴 가능
  Guard ->> Controller: withdraw(user)
  Controller ->> Service: request(userCtx)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,S3: transaction (DatabaseService.db.transaction)
    Service ->> UserRepository: findByPkForUpdate(userPk, tx)
    UserRepository ->> PostgreSQL: SELECT users<br/>WHERE is_deleted = false AND withdraw_requested_at IS NULL<br/>FOR UPDATE
    Note right of PostgreSQL: 다른 기기의 동시 로그인(탈퇴 취소)과 겹치지 않도록 잠금<br/>(로그인도 같은 유저 행을 FOR UPDATE로 잠금)
    PostgreSQL -->> UserRepository: row
    UserRepository -->> Service: user | null
    alt 유저 없음 (이미 탈퇴했거나 탈퇴 요청함)
      Service --x Client: 401 User not found
    end
    alt status = pending (가입 중)
      Service ->> UserRepository: requestWithdrawal(pk, tx)
      UserRepository ->> PostgreSQL: UPDATE users SET withdraw_requested_at = now()
      Note right of PostgreSQL: 기존 API 호환 경로: 1일 유예기간 시작. 개인정보는 아직 지우지 않음.<br/>프런트의 가입 이탈 정리는 이 API가 아니라 CleanupService의 24시간 스케줄러가 담당.<br/>유예기간 안에 동일 OAuth 계정으로 로그인하면 탈퇴 취소 가능.
      Service ->> AuthService: revokeAllTokens(pk, tx)
      AuthService ->> RefreshTokenRepository: deleteByUserPk(pk, tx)
      RefreshTokenRepository ->> PostgreSQL: DELETE refresh_token
      Note right of PostgreSQL: 모든 기기에서 로그아웃
    else status = active (가입 완료 · 일반 사용자)
      Service ->> UserOauthAccountRepository: deleteByUserPk(pk, tx)
      UserOauthAccountRepository ->> PostgreSQL: DELETE user_oauth_account
      Service ->> AuthService: revokeAllTokens(pk, tx)
      AuthService ->> RefreshTokenRepository: deleteByUserPk(pk, tx)
      Service ->> CoffeeChatContactRepository: deleteByUserPk(pk, tx)
      Service ->> SendLogRepository: deleteByUserPk(pk, tx)
      alt type = student
        Service ->> StudentRepository: findByUserPk(pk, tx)
        opt 재학생 행이 있음
          Service ->> StudentEmailVerificationRepository: deleteByStudentPk(studentPk, tx)
          Service ->> StudentRepository: clearEmailByUserPk(pk, tx)
          Service ->> AttachmentRepository: deleteFilesByStudentPk(studentPk, tx)
        end
      else type = graduated
        Service ->> GraduatedRepository: findByUserPk(pk, tx)
        opt business_card_key가 있음
          Service ->> GraduatedRepository: clearBusinessCardKey(graduatedPk, tx)
        end
      end
      Service ->> UserRepository: withdraw(pk, tx)
      UserRepository ->> PostgreSQL: UPDATE users SET is_deleted = true,<br/>name = NULL, email = NULL, picture_url = NULL
      Note right of PostgreSQL: 즉시 탈퇴 완료. OAuth 연결도 함께 지워<br/>같은 OAuth 계정으로 재가입할 수 있음.
    end
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  opt active 사용자의 명함 · 첨부 파일 key가 있음 (커밋 뒤)
    Service ->> S3: deleteFileQuietly(key)
    Note right of S3: 실패하면 로그만 남김 (DB 참조는 이미 제거됨)
  end
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 201 { result: "OK" }
  Note right of Client: pending 유예기간 중에는 비활성: findByPk가 탈퇴 요청 유저를 찾지 않아<br/>GET /user/info · 토큰 갱신 · 가입 단계 API는 401 User not found.<br/>이미 발급된 access token은 만료(기본 1시간)까지 UserGuard를 통과할 수 있음.<br/>pending만 유예기간 안에 같은 OAuth 계정으로 로그인하면 탈퇴 취소<br/>(user/post-oauth-login.md). active는 즉시 탈퇴라 취소할 계정이 없음.
```
