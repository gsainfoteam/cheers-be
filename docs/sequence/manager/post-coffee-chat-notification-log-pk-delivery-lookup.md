# POST /api/manager/v1/coffee-chat/notification-log/{pk}/delivery-lookup

CRB-77 · 어드민이 알림톡 한 건의 카카오 최종 결과를 알리고에서 바로 조회 (어드민 화면의 "알리고 결과 조회" 버튼)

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
  participant Controller as ManagerCoffeeChatController
  participant Service as ManagerCoffeeChatService
  participant LogRepository as AdminNotificationLogRepository
  participant SyncService as NotificationDeliverySyncService
  participant Alimtalk as AlimtalkService
  participant NotificationLogRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }
  participant Aligo

  Client ->> Guard: POST /api/manager/v1/coffee-chat/notification-log/{pk}/delivery-lookup<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 UUID가 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: lookupDelivery(pk, manager)
  Controller ->> Service: lookupDelivery(pk, manager)
  Service ->> LogRepository: findByPk(pk)
  LogRepository ->> PostgreSQL: SELECT * FROM notification_log WHERE pk = ?
  PostgreSQL -->> LogRepository: row | 없음
  LogRepository -->> Service: log | null
  alt 없는 로그
    Service --x Client: 404 Notification log not found.
  end
  alt channel != kakao_alimtalk 또는 status != sent 또는 provider_message_id 없음
    Service --x Client: 400 Only alimtalk accepted by Aligo has a delivery result.
  end
  Service ->> SyncService: refresh(pk, provider_message_id)
  SyncService ->> Alimtalk: fetchResult(mid)
  Alimtalk ->> Aligo: POST https://kakaoapi.aligo.in/akv10/history/detail/ (apikey, userid, mid)
  Aligo -->> Alimtalk: { code, message, list: [{ msgid, rslt, rslt_message, rsltdate, ... }] }
  Note right of Alimtalk: 해석 규칙은 flow/notification-delivery-sync.md과 같음
  Alimtalk -->> SyncService: delivered | failed | pending | error
  opt delivered · failed
    SyncService ->> NotificationLogRepository: updateDelivery(pk, ...)
    NotificationLogRepository ->> PostgreSQL: UPDATE notification_log SET delivery_status, delivery_code,<br/>delivery_message, delivery_reported_at, delivery_next_check_at = NULL WHERE pk = ?
    Note right of PostgreSQL: 스케줄러와 같은 저장. 결과가 확정돼 스케줄러는 더 조회하지 않음.<br/>운영자가 보고 있으므로 Slack으로 알리지 않음
  end
  Note over SyncService: pending · error는 아무것도 바꾸지 않음 (스케줄러가 하던 대로 계속 조회)
  SyncService -->> Service: delivery
  alt error (HTTP 오류 · JSON 아님 · code != 0 · 타임아웃 · 키 미설정)
    Service --x Client: 502 Failed to fetch the result from Aligo: #lt;사유, 이메일 · 전화번호 가림#gt;
  end
  Service ->> LogRepository: findByPk(pk)
  LogRepository ->> PostgreSQL: SELECT * FROM notification_log WHERE pk = ?
  LogRepository -->> Service: 조회 뒤의 log
  opt 카카오 결과 컬럼(delivery_status · code · message · reported_at)이 조회 전과 달라짐 (CRB-81, flow/admin-audit.md)
    rect rgba(120, 120, 120, 0.12)
      Note over Service,PostgreSQL: transaction (DatabaseService.db.transaction)
      Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "notification_log.delivery_lookup", targetType: "notification_log", targetId: pk,<br/>before: { delivery_* }, after: { delivery_* } }, tx)
      AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    end
    Note right of PostgreSQL: 저장은 스케줄러와 같이 쓰는 SyncService가 먼저 커밋하므로 이 기록만 별도 트랜잭션.<br/>기록이 실패하면 500이지만 알리고 결과는 이미 저장됨. delivery_message는 수신자 정보를 가림
  end
  Note right of Service: recipient는 응답에 넣지 않음.<br/>error · delivery_message는 이메일 · 전화번호를 가려서 응답 (maskPersonalInfo)
  Service -->> Controller: NotificationDeliveryLookupDto
  Controller -->> Client: 200 { lookup: delivered | failed | pending, log: { pk, coffee_chat_request_pk, event, channel, status, error, provider_message_id, delivery_status, delivery_code, delivery_message, delivery_reported_at, attempt, next_retry_at, created_at } }
```
