# POST /api/v1/cheers/received/{id}/share-contact

CRB-42 · CRB-75 · CRB-106 (수락 단계 없음, 바로 공유 가능) · 현업자 연락처를 공유 시점 값으로 저장 + 재학생 연락 설정으로 비동기 알림 (실패한 채널은 스케줄러가 재시도). 이미 공유했으면 다시 보내지 않음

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
  participant Pipe as ParseUUIDPipe
  participant Controller as CheersGraduatedController
  participant Service as CheersGraduatedService
  participant NotificationService
  participant GraduatedRepository
  participant CoffeeChatRequestRepository
  participant CoffeeChatContactRepository
  participant UserRepository
  participant PostgreSQL@{ "type": "database" }
  participant SMTP
  participant Aligo
  participant Slack

  Client ->> Guard: POST /api/v1/cheers/received/#lt;id#gt;/share-contact<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["graduated"]). 가입을 마친(active) 현업자만<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed / User type not allowed (재학생)
  Guard ->> Pipe: 통과
  alt id가 UUID 형식이 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: shareContact(id, user)
  Controller ->> Service: shareContact(userPk, id)
  Service ->> GraduatedRepository: findByUserPk(userPk)
  GraduatedRepository ->> PostgreSQL: SELECT graduated WHERE user_pk = ?
  PostgreSQL -->> GraduatedRepository: row
  alt verified_at = NULL (어드민이 명함 인증을 취소하고 아직 재업로드하지 않음)
    Service --x Client: 403 Business card verification is required
  end
  Note right of Service: 가드는 토큰의 status만 보므로 인증 여부는 DB에서 확인. 취소 즉시 반영됨 (CRB-44)
  par 동시에 조회 — 내 데이터 (트랜잭션 밖)
    Service ->> CoffeeChatContactRepository: findByUserPk(userPk)
    CoffeeChatContactRepository ->> PostgreSQL: SELECT * FROM coffee_chat_contact WHERE user_pk = ?
    CoffeeChatContactRepository -->> Service: 내 연락 설정 | null
  and
    Service ->> UserRepository: findByPk(userPk)
    UserRepository ->> PostgreSQL: SELECT * FROM users WHERE pk = ? AND isActiveAccount
    UserRepository -->> Service: 내 이름 (알림 문구에 사용)
  end
  Note right of Service: 요청 행과 원자적으로 묶을 필요가 없어 밖에서 읽음.<br/>행 잠금을 짧게 유지함
  Service ->> Service: shared_email = email_enabled ? email : null<br/>shared_phone = kakao_enabled ? phone : null
  rect rgba(120, 120, 120, 0.12)
    Note over Client,Slack: transaction (DatabaseService.db.transaction)
    Service ->> CoffeeChatRequestRepository: findReceivedForShare(id, userPk, tx)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT r.pk, r.contact_shared_at, r.shared_email, r.shared_phone,<br/>u.name, isActiveAccount AS student_active, c.*<br/>FROM coffee_chat_request r<br/>JOIN graduated g ON g.pk = r.graduated_pk AND g.user_pk = ?<br/>JOIN student s ON s.pk = r.student_pk<br/>JOIN users u ON u.pk = s.user_pk<br/>LEFT JOIN coffee_chat_contact c ON c.user_pk = s.user_pk<br/>WHERE r.pk = ?<br/>FOR UPDATE OF r
    Note right of PostgreSQL: 요청 행을 잠가, 동시에 두 번 눌러도<br/>뒤의 호출은 커밋된 공유 결과를 보고 알림을 보내지 않음
    CoffeeChatRequestRepository -->> Service: row | null
    alt 요청 없음 또는 내가 받은 요청이 아님
      Service --x Client: 404 Coffee chat request not found
    else 이미 공유함 (contact_shared_at 있음)
      Service -->> Client: 200 { contact_shared_at, shared_email, shared_phone }
      Note right of Service: 처음 공유한 결과를 그대로 반환. 알림 없음.<br/>이후 재학생이 탈퇴했어도 내 연락처만 담기므로 같은 응답
    else 재학생이 탈퇴했거나 탈퇴 유예기간 중 (student_active = false)
      Service --x Client: 410 Student has withdrawn
    else 연락 설정이 없거나 "희망하지 않음" (shared_email · shared_phone 모두 null)
      Service --x Client: 409 No contact to share
      Note right of Service: 조회는 트랜잭션 밖이지만 판단은 여기서 함: 남의 요청이면 404가 먼저이고,<br/>공유 후 연락 설정을 꺼도 다시 호출하면 처음 결과를 반환해야 함
    end
    Service ->> CoffeeChatRequestRepository: markContactShared(id, { sharedEmail, sharedPhone }, tx)
    CoffeeChatRequestRepository ->> PostgreSQL: UPDATE coffee_chat_request<br/>SET contact_shared_at = now(), shared_email = ?, shared_phone = ?,<br/>updated_at = now() WHERE pk = ?<br/>RETURNING contact_shared_at
    Note right of PostgreSQL: 공유 시점의 값을 저장. 이후 연락 설정을 바꿔도 재학생에게는 이 값이 보임
    CoffeeChatRequestRepository -->> Service: contact_shared_at
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Note over Client,Slack: ── 커밋 뒤 ──
  Service ->> Service: 재학생이 켠 채널만 담음<br/>email_enabled → buildContactSharedMail(c.email, studentName, graduatedName,<br/>  link = WEB_BASE_URL/applications/#lt;id#gt;)<br/>kakao_enabled → { to: c.phone,<br/>  variables: { recipientName, graduatedName, coffeeChatRequestPk } }
  Note right of Service: 연락처 자체는 알림에 넣지 않음 (링크의 상세에서 로그인 후 확인).<br/>WEB_BASE_URL: production에서 비어 있으면 서버 시작 실패,<br/>로컬에서 비어 있으면 링크 없이 발송.<br/>이름이 null이면 "재학생" · "현업자"로 대체
  Service -) NotificationService: notifyAsync({ coffeeChatRequestPk, event: "contact_shared", email?, alimtalk? })
  Note right of NotificationService: 응답을 기다리지 않음. 로그 insert가 트랜잭션 밖 connection에서<br/>coffee_chat_request FK를 참조하므로 반드시 커밋 뒤 호출
  Service -->> Controller: { contact_shared_at, shared_email, shared_phone }
  Controller -->> Client: 200 { contact_shared_at, shared_email, shared_phone }
  Note over Client,Slack: ── 비동기 알림 (NotificationService.notify) ──
  par 채널별 독립 발송
    NotificationService ->> SMTP: MailService.send
    SMTP -->> NotificationService: MailResult
  and
    NotificationService ->> Aligo: AlimtalkService.send (템플릿 contact_shared)
    Aligo -->> NotificationService: AlimtalkResult
  end
  alt 실제 발송 안 함 (로컬 메일 · 알리고 키 미설정 → skipped)
    Note over NotificationService: notification_log 기록 안 함
  else 발송 성공
    NotificationService ->> PostgreSQL: INSERT notification_log<br/>(event = contact_shared, channel, status = sent, attempt = 1, recipient)
    Note right of PostgreSQL: CRB-77: 알림톡은 provider_message_id(알리고 mid)와 함께<br/>delivery_status = pending, delivery_next_check_at = now + 1분으로 남김.<br/>접수 성공일 뿐이라 카카오 최종 결과는 flow/notification-delivery-sync.md에서 가져옴
  else 발송 실패
    NotificationService ->> PostgreSQL: INSERT notification_log<br/>(event = contact_shared, channel, status = failed, attempt = 1,<br/>next_retry_at = now + 1분, recipient, error)
    Note right of PostgreSQL: CRB-75: 실패한 채널만 재시도 대상.<br/>재시도는 flow/notification-retry.md (1분 · 5분 · 30분 뒤, 최대 3번).<br/>채널마다 따로 기록하므로 메일만 성공해도 알림톡은 재시도함
  end
  opt 로그 insert 실패
    NotificationService -) Slack: [NOTIFICATION ERROR] (수신자 마스킹)
    Note right of Slack: 로그가 없으면 재시도도 할 수 없으므로 바로 알림
  end
  Note over NotificationService,PostgreSQL: ref: 재시도 — flow/notification-retry.md
```
