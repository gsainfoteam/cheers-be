# GET /api/manager/v1/coffee-chat/request/{pk}

CRB-45 · CRB-75 · CRB-77 · 커피챗 요청 상세와 그 요청의 알림 발송 결과 (읽기 전용)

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
  participant RequestRepository as AdminCoffeeChatRequestRepository
  participant LogRepository as AdminNotificationLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/coffee-chat/request/{pk}<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 uuid가 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: getRequest(pk)
  Controller ->> Service: getRequest(pk)
  Service ->> RequestRepository: findByPk(pk)
  RequestRepository ->> PostgreSQL: SELECT 요청 (message · 시각) + 재학생 + 현업자<br/>shared_phone · shared_email은 SELECT하지 않음
  PostgreSQL -->> RequestRepository: row | 없음
  RequestRepository -->> Service: row | null
  alt 없는 요청
    Service --x Client: 404 Coffee chat request not found.
  end
  Service ->> LogRepository: findByRequestPk(pk)
  LogRepository ->> PostgreSQL: SELECT notification_log WHERE coffee_chat_request_pk ORDER BY created_at DESC, pk DESC
  PostgreSQL -->> LogRepository: rows
  LogRepository -->> Service: rows
  Note right of Service: recipient는 응답에 넣지 않음.<br/>error는 발송사 문구에 수신자가 섞여 있을 수 있어<br/>이메일 · 전화번호를 가려서 응답 (maskPersonalInfo). delivery_message도 같음.<br/>provider_message_id: 알림톡은 알리고 mid.<br/>delivery_*: 카카오 최종 결과 (CRB-77, flow/notification-delivery-sync.md)
  Service -->> Controller: CoffeeChatRequestDetailDto
  Controller -->> Client: 200 { pk, status, student, graduated, message, created_at, graduated_viewed_at, contact_shared_at, student_viewed_at, notifications: [{ pk, event, channel, status, error, provider_message_id, delivery_status, delivery_code, delivery_message, delivery_reported_at, attempt, next_retry_at, created_at }] }
```
