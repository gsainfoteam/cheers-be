# POST /api/v1/user/oauth/login

CRB-10, CRB-52, CRB-86, CRB-98 · OAuth 토큰 검증, 최초 가입 / 재로그인 유형 처리, 토큰 발급 (이름은 OAuth에서 받지 않고 추가 정보 입력에서 받음, 프로필 이미지 URL은 google에서만 받아 저장)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Pipe as ValidationPipe
  participant Controller as UserController
  participant Service as UserService
  participant OAuthService
  participant AuthService
  participant UserOauthAccountRepository
  participant UserRepository
  participant StudentRepository
  participant StudentEmailVerificationRepository
  participant StudentProfileAttachmentRepository
  participant StudentProfileRepository
  participant GraduatedRepository
  participant GraduatedProfileRepository
  participant RefreshTokenRepository
  participant PostgreSQL@{ "type": "database" }
  participant JWKS as Google / Apple JWKS
  participant Naver as Naver API
  participant S3

  Client ->> Pipe: POST /api/v1/user/oauth/login<br/>{ provider, type, token, nonce }
  Note right of Client: 가드 없음 (Authorization 불필요)
  alt body 검증 실패 (provider가 google이 아님 — 지금은 google만 받음,<br/>type이 허용 값이 아님, token 빈 문자열,<br/>google / apple인데 nonce 누락 · 빈 문자열 · 256자 초과)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: login(req)
  Controller ->> Service: login(req)
  Note over Client,S3: ── provider 토큰 검증 (트랜잭션 밖) ──
  Service ->> OAuthService: verify(provider, token, nonce)
  Note right of OAuthService: 지금은 GoogleVerifier만 연결 (ENABLED_OAUTH_PROVIDERS).<br/>아래 apple · naver 분기는 코드는 있지만 열기 전까지 요청 검증에서 400
  alt provider = google / apple (GoogleVerifier / AppleVerifier → IdTokenVerifier)
    alt nonce 없음
      OAuthService --x Client: 401 Invalid OAuth token
    end
    OAuthService ->> JWKS: 공개키 조회 (jose createRemoteJWKSet)
    Note right of JWKS: 캐시하고, 모르는 kid가 오면 다시 받음
    JWKS -->> OAuthService: JWKS
    OAuthService ->> OAuthService: jwtVerify(서명 · iss · aud = *_CLIENT_ID · exp)<br/>sub 존재 · payload.nonce = SHA-256(nonce) hex
    alt 검증 실패 (서명 · iss · aud · 만료 · sub 없음 · nonce 불일치, JWKS 조회 실패 포함)
      OAuthService --x Client: 401 Invalid OAuth token
    end
    Note right of OAuthService: google: email_verified = true일 때만 email 사용.<br/>picture 클레임이 문자열이고 https URL이며 2048자 이하일 때만 picture_url로 사용 (아니면 null)<br/>apple: email(릴레이 주소 가능) 사용, picture 없음<br/>토큰에 이름이 있어도 쓰지 않음
  else provider = naver (NaverVerifier)
    OAuthService ->> Naver: GET https://openapi.naver.com/v1/nid/me<br/>Authorization: Bearer #lt;token#gt; (timeout 5초)
    Naver -->> OAuthService: { resultcode, response: { id, email } }
    alt HTTP 오류 · 타임아웃 · resultcode ≠ "00" · id 없음
      OAuthService --x Client: 401 Invalid OAuth token
    end
    Note right of OAuthService: 토큰이 cheers 앱에서 발급됐는지는 확인하지 않음.<br/>id는 애플리케이션마다 다른 값이라 다른 앱의 토큰으로는<br/>기존 계정에 로그인할 수 없음
  end
  OAuthService -->> Service: OAuthProfile { provider, sub, email, picture }
  rect rgba(120, 120, 120, 0.12)
    Note over Client,S3: transaction (DatabaseService.db.transaction)
    Service ->> UserOauthAccountRepository: findUserForLogin(provider, sub, tx)
    UserOauthAccountRepository ->> PostgreSQL: SELECT users JOIN user_oauth_account<br/>WHERE provider, provider_sub, is_deleted = false<br/>FOR UPDATE OF users
    Note right of PostgreSQL: 같은 계정의 동시 로그인 · 탈퇴 요청 · 만료 처리와<br/>겹치지 않도록 유저 행을 잠금.<br/>탈퇴 유예기간 중인 유저도 찾음
    PostgreSQL -->> UserOauthAccountRepository: row
    UserOauthAccountRepository -->> Service: user | null
    alt 계정 없음 — 최초 로그인
      Service ->> UserRepository: insert({ type, email, pictureUrl }, tx)
      UserRepository ->> PostgreSQL: INSERT users (status = pending, name = NULL, picture_url)
      Note right of PostgreSQL: 이름은 추가 정보 입력 때 사용자에게 받음.<br/>picture_url은 google이 준 값 (없으면 NULL)
      Service ->> UserOauthAccountRepository: insert({ provider, sub, userPk, email }, tx)
      UserOauthAccountRepository ->> PostgreSQL: INSERT user_oauth_account ... ON CONFLICT DO NOTHING
      alt 같은 계정으로 동시에 최초 로그인해서 다른 요청이 먼저 넣음 (행을 못 받음)
        Service --x Client: 409 Login already in progress
      end
      alt type = student
        Service ->> StudentRepository: insert(userPk, tx)
      else type = graduated
        Service ->> GraduatedRepository: insert(userPk, tx)
      end
    else 계정 있음
      opt pending 탈퇴 유예기간 중 (withdraw_requested_at 있음)
        Service ->> UserRepository: cancelWithdrawal(pk, tx)
        UserRepository ->> PostgreSQL: UPDATE users SET withdraw_requested_at = NULL
        Note right of PostgreSQL: 가입 중(pending) 유저만 다시 로그인하면 탈퇴 취소.<br/>active 유저는 즉시 탈퇴되어 OAuth 연결이 없으므로<br/>다음 로그인은 신규 가입. 스케줄러는 FOR UPDATE SKIP LOCKED라<br/>로그인 중인 pending 유저를 건너뜀
      end
      Service ->> UserOauthAccountRepository: updateLastLogin(provider, sub, email, tx)
      UserOauthAccountRepository ->> PostgreSQL: UPDATE user_oauth_account SET last_login_at<br/>(email은 받았을 때만)
      opt OAuth에서 email을 받음
        Service ->> UserRepository: fillEmail(pk, email, tx)
        UserRepository ->> PostgreSQL: UPDATE users SET email = COALESCE(email, ?)
      end
      opt OAuth에서 picture를 받음 (google이고 유효한 URL)
        Service ->> UserRepository: updatePictureUrl(pk, picture, tx)
        UserRepository ->> PostgreSQL: UPDATE users SET picture_url = ?
        Note right of PostgreSQL: email과 달리 덮어씀 (구글 프로필 사진을 바꾸면 다음 로그인에 반영).<br/>토큰에 picture가 없으면 기존 값 유지
      end
      alt status = active 또는 요청 type = 기존 type
        Note over Service: active: 요청 type 무시 / pending + 같은 type: 이어서 진행
      else pending + 다른 type — 새 유형으로 다시 시작 (약관 동의는 유지)
        alt 기존 type = student
          Service ->> StudentRepository: findByUserPk(pk, tx)
          Service ->> StudentEmailVerificationRepository: deleteByStudentPk(studentPk, tx)
          Service ->> StudentProfileAttachmentRepository: deleteByStudentPk(studentPk, tx)
          Service ->> StudentProfileRepository: deleteByStudentPk(studentPk, tx)
          Service ->> StudentRepository: deleteByPk(studentPk, tx)
        else 기존 type = graduated
          Service ->> GraduatedRepository: findByUserPk(pk, tx)
          Service ->> GraduatedProfileRepository: deleteByGraduatedPk(graduatedPk, tx)
          Service ->> GraduatedRepository: deleteByPk(graduatedPk, tx)
          Note right of Service: 지운 행의 business_card_key를 기억 (커밋 후 S3 삭제)
        end
        Note right of Service: FK cascade가 없으므로 자식 행부터 삭제.<br/>커피챗 요청은 active 유저만 만들 수 있어 여기서는 없음
        Service ->> UserRepository: updateType(pk, newType, tx)
        UserRepository ->> PostgreSQL: UPDATE users SET type
        alt 새 type = student
          Service ->> StudentRepository: insert(pk, tx)
        else 새 type = graduated
          Service ->> GraduatedRepository: insert(pk, tx)
        end
        Service ->> AuthService: revokeAllTokens(pk, tx)
        AuthService ->> RefreshTokenRepository: deleteByUserPk(pk, tx)
        Note right of RefreshTokenRepository: 다른 기기의 refresh token은<br/>이전 유형으로 발급된 것이라 폐기
      end
    end
    Service ->> AuthService: issueTokens({ pk, type, status }, tx)
    AuthService ->> AuthService: access token 서명 (RS256, 클레임 sub · type · status)
    AuthService ->> RefreshTokenRepository: insert({ opaqueHash, userPk, expiresAt }, tx)
    RefreshTokenRepository ->> PostgreSQL: INSERT refresh_token (원문이 아닌 SHA-256 해시)
    AuthService ->> UserRepository: updateLastActiveAt(pk, tx)
    AuthService -->> Service: { accessToken, refreshToken }
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  opt 유형 변경으로 명함 key를 지웠음
    Service ->> S3: deleteFileQuietly(businessCardKey)
    alt S3 삭제 실패
      Note over Service,S3: 로그만 남기고 계속 진행 (DB에는 이미 참조가 없음)
    end
  end
  Service -->> Controller: { access_token, refresh_token }
  Controller -->> Client: 201 { access_token, refresh_token }
```
