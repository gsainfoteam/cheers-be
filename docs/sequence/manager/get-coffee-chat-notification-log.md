# GET /api/manager/v1/coffee-chat/notification-log

CRB-45 · CRB-75 · CRB-77 · 커피챗 알림 발송 결과 목록 (읽기 전용). 수신자는 응답하지 않음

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
  participant Pipe as ValidationPipe
  participant Controller as ManagerCoffeeChatController
  participant Service as ManagerCoffeeChatService
  participant LogRepository as AdminNotificationLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/coffee-chat/notification-log?channel&status&event&delivery_status&created_from&created_to&page&size<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt query 검증 실패 (channel · status · event · delivery_status · 날짜 형식, page · size 범위)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: listNotificationLogs(query)
  Controller ->> Service: listNotificationLogs(query)
  alt created_from이 created_to보다 늦음
    Service --x Client: 400 created_from must not be after created_to
  end
  Service ->> LogRepository: findPage(filter, offset, limit)
  par 동시에 조회 — 같은 조건
    LogRepository ->> PostgreSQL: SELECT notification_log ORDER BY created_at DESC, pk DESC LIMIT OFFSET
    PostgreSQL -->> LogRepository: rows
  and
    LogRepository ->> PostgreSQL: SELECT count(*) (같은 조건)
    PostgreSQL -->> LogRepository: total
  end
  LogRepository -->> Service: { rows, total }
  Note right of Service: recipient는 응답에 넣지 않음.<br/>error는 이메일 · 전화번호를 가려서 응답 (maskPersonalInfo).<br/>탈퇴 처리 후에도 notification_log는 원문 그대로 남아 있음.<br/>attempt: 몇 번째 발송 시도인지 (1~4), next_retry_at: 재시도 예정 시각 (CRB-75)<br/>provider_message_id: 알림톡은 알리고 mid.<br/>delivery_status · code · message · reported_at: 카카오 최종 결과 (CRB-77,<br/>flow/notification-delivery-sync.md). delivery_message도 maskPersonalInfo로 가림
  Service -->> Controller: PageResponseDto#lt;NotificationLogItemDto#gt;
  Controller -->> Client: 200 { items: [{ pk, coffee_chat_request_pk, event, channel, status, error, provider_message_id, delivery_status, delivery_code, delivery_message, delivery_reported_at, attempt, next_retry_at, created_at }], page, size, total }
```
