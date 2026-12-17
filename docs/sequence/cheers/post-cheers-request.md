# POST /api/v1/cheers/request

CRB-37 · CRB-75 · CRB-109 · 재학생 → 현업자 커피챗 요청 저장 + 현업자 연락 설정으로 비동기 알림 (실패한 채널은 스케줄러가 재시도)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as UserGuard<br/>+ UserTypeGuard
  participant Pipe as ValidationPipe
  participant Controller as CheersStudentController
  participant Service as CheersStudentService
  participant NotificationService
  participant StudentRepository
  participant GraduatedCardRepository
  participant CoffeeChatRequestRepository
  participant PostgreSQL@{ "type": "database" }
  participant SMTP
  participant Aligo
  participant Slack

  Client ->> Guard: POST /api/v1/cheers/request<br/>Authorization: Bearer #lt;access token#gt;<br/>{ graduated_id, message }
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["student"]). 가입을 마친(active) 재학생만<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed / User type not allowed (현업자)
  Guard ->> Pipe: 통과
  alt body 검증 실패 (graduated_id가 UUID가 아님,<br/>message가 trim 후 비었거나 200자 초과)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: createRequest(req, user)
  Controller ->> Service: createRequest(userPk, req)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,Slack: transaction (DatabaseService.db.transaction)
    Service ->> StudentRepository: findByUserPkWithLatestProfile(userPk, tx)
    StudentRepository ->> PostgreSQL: SELECT student<br/>LEFT JOIN LATERAL (student_profile ...<br/>ORDER BY version DESC LIMIT 1)
    StudentRepository -->> Service: { student, latest } | null
    alt 재학생 행 또는 추가 정보(latest)가 없음
      Service --x Client: 403 Student profile not found
      Note right of Service: active 재학생은 항상 있으므로 방어 코드
    end
    Service ->> GraduatedCardRepository: findRequestTarget(graduated_id, tx)
    GraduatedCardRepository ->> PostgreSQL: SELECT g.pk, u.name, c.*<br/>FROM graduated g JOIN users u JOIN graduated_profile gp<br/>LEFT JOIN coffee_chat_contact c<br/>WHERE g.pk = ? AND u.type = 'graduated' AND u.status = 'active'<br/>AND g.verified_at IS NOT NULL AND isActiveAccount
    Note right of PostgreSQL: 목록과 같은 조건.<br/>탈퇴 · 탈퇴 유예기간 중 · 가입 미완료 · 명함 인증 취소 현업자는 없는 것으로 봄
    GraduatedCardRepository -->> Service: { graduatedPk, name, contact | null } | null
    alt 현업자 없음
      Service --x Client: 404 Graduated not found
    else contact 없음, 또는 kakao_enabled · email_enabled 모두 false ("희망하지 않음")
      Service --x Client: 409 Graduated does not accept coffee chat requests
    end
    Service ->> CoffeeChatRequestRepository: lockAndFindLatestCreatedAt(studentPk, graduatedPk, tx)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT pg_advisory_xact_lock(hashtextextended(student_pk || graduated_pk, 0))#59;<br/>SELECT max(created_at) FROM coffee_chat_request<br/>WHERE student_pk = ? AND graduated_pk = ?
    Note right of PostgreSQL: CRB-109: 같은 (재학생, 현업자) 쌍의 동시 요청(더블 클릭)을 트랜잭션 끝까지 직렬화.<br/>락은 커밋 · 롤백 때 자동 해제. 스키마 · 인덱스 변경 없음
    CoffeeChatRequestRepository -->> Service: latestCreatedAt | null
    alt latestCreatedAt + 7일 #gt; now (상태 무관, 연락처 공유 여부와도 무관)
      Service --x Client: 409 Coffee chat request already sent recently<br/>{ statusCode, message, retry_available_at = latestCreatedAt + 7일 (ISO 8601) }
      Note right of Service: 정책: 같은 재학생이 같은 현업자에게 신청 시점부터 7일간 재신청 제한.<br/>하루 신청 횟수 제한은 두지 않음
    end
    Service ->> CoffeeChatRequestRepository: insert({ graduatedPk, studentPk,<br/>studentProfilePk: latest.profile.pk, message }, tx)
    CoffeeChatRequestRepository ->> PostgreSQL: INSERT coffee_chat_request RETURNING *
    Note right of PostgreSQL: 요청 당시의 재학생 정보 버전을 저장.<br/>복합 FK (student_profile_pk, student_pk) → 본인 버전만 들어감.<br/>7일이 지나면 같은 현업자에게 다시 요청 가능
    CoffeeChatRequestRepository -->> Service: request
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Note over Client,Slack: ── 커밋 뒤 ──
  Service ->> Service: 켜진 채널만 담음<br/>email_enabled → buildCoffeeChatRequestedMail(contact.email, name,<br/>  link = WEB_BASE_URL/applications/#lt;id#gt;?type=graduated)<br/>kakao_enabled → { to: contact.phone,<br/>  variables: { recipientName: name, coffeeChatRequestPk } }
  Note right of Service: WEB_BASE_URL: production에서 비어 있으면 서버 시작 실패,<br/>로컬에서 비어 있으면 링크 없이 발송.<br/>name이 null이면 "현업자"로 대체<br/>type=graduated는 선배 수신 링크의 프런트 안내 UI 선택용이며,<br/>API 권한 판정이나 데이터 접근 제어에는 사용하지 않음.
  Service -) NotificationService: notifyAsync({ coffeeChatRequestPk, event: "coffee_chat_requested", email?, alimtalk? })
  Note right of NotificationService: 응답을 기다리지 않음. 로그 insert가 트랜잭션 밖 connection에서<br/>coffee_chat_request FK를 참조하므로 반드시 커밋 뒤 호출
  Service -->> Controller: { id, created_at }
  Controller -->> Client: 201 { id, created_at }
  Note over Client,Slack: ── 비동기 알림 (NotificationService.notify) ──
  par 채널별 독립 발송
    NotificationService ->> SMTP: MailService.send
    SMTP -->> NotificationService: MailResult
  and
    NotificationService ->> Aligo: AlimtalkService.send (템플릿 coffee_chat_requested)
    Aligo -->> NotificationService: AlimtalkResult
  end
  alt 실제 발송 안 함 (로컬 메일 · 알리고 키 미설정 → skipped)
    Note over NotificationService: notification_log 기록 안 함
  else 발송 성공
    NotificationService ->> PostgreSQL: INSERT notification_log<br/>(event = coffee_chat_requested, channel, status = sent, attempt = 1, recipient)
    Note right of PostgreSQL: CRB-77: 알림톡은 provider_message_id(알리고 mid)와 함께<br/>delivery_status = pending, delivery_next_check_at = now + 1분으로 남김.<br/>접수 성공일 뿐이라 카카오 최종 결과는 flow/notification-delivery-sync.md에서 가져옴
  else 발송 실패
    NotificationService ->> PostgreSQL: INSERT notification_log<br/>(event = coffee_chat_requested, channel, status = failed, attempt = 1,<br/>next_retry_at = now + 1분, recipient, error)
    Note right of PostgreSQL: CRB-75: 실패한 채널만 재시도 대상.<br/>재시도는 flow/notification-retry.md (1분 · 5분 · 30분 뒤, 최대 3번).<br/>채널마다 따로 기록하므로 메일만 성공해도 알림톡은 재시도함
  end
  opt 로그 insert 실패
    NotificationService -) Slack: [NOTIFICATION ERROR] (수신자 마스킹)
    Note right of Slack: 로그가 없으면 재시도도 할 수 없으므로 바로 알림
  end
  Note over NotificationService,PostgreSQL: ref: 재시도 — flow/notification-retry.md
```
