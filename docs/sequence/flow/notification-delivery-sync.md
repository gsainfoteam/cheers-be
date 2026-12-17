# 스케줄러: 알림톡 최종 결과 동기화

CRB-77 · src/notification/notification-delivery-sync.scheduler.ts · 매분 30초 (Asia/Seoul)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  participant Scheduler as NotificationDeliverySyncScheduler
  participant Service as NotificationDeliverySyncService
  participant LogRepository as NotificationLogRepository
  participant Alimtalk as AlimtalkService
  participant PostgreSQL@{ "type": "database" }
  participant Aligo
  participant Slack

  Note over Scheduler,Aligo: 알리고 /akv10/alimtalk/send/ 의 code = 0은 접수 성공일 뿐이라 notification_log.status = sent여도<br/>카카오 단계(템플릿 불일치 등)에서 실패할 수 있음. 접수된 알림톡은 delivery_status = pending,<br/>delivery_next_check_at = 접수 + 1분으로 남기고 (cheers/post-cheers-request.md 등), 이 스케줄러가 최종 결과를 가져옴.<br/>어드민이 한 건을 바로 조회할 수도 있음 (manager/post-coffee-chat-notification-log-pk-delivery-lookup.md)
  Scheduler ->> Scheduler: running이면 건너뜀
  Note right of Scheduler: 조회가 느려 1분을 넘기면 같은 서버에서 실행이 겹치지 않게 함
  Scheduler ->> Service: syncDue(now)
  loop 잡히는 로그가 없을 때까지
    Service ->> LogRepository: claimDeliveryCheckDue(now, now + 5분, 50)
    LogRepository ->> PostgreSQL: UPDATE notification_log SET delivery_next_check_at = now + 5분<br/>WHERE pk IN (SELECT pk FROM notification_log<br/>  WHERE delivery_next_check_at IS NOT NULL AND delivery_next_check_at #lt;= now<br/>  ORDER BY delivery_next_check_at LIMIT 50 FOR UPDATE SKIP LOCKED)<br/>RETURNING pk, coffee_chat_request_pk, event, attempt, created_at, recipient, provider_message_id
    Note right of PostgreSQL: 부분 인덱스 notification_log_delivery_next_check_at_idx.<br/>한 문장이라 트랜잭션을 길게 잡지 않음. 서버가 여러 대여도 다른 인스턴스가 잠근 행은 건너뜀.<br/>잡은 행은 5분 뒤로 미뤄져서 같은 실행에서 다시 잡히지 않고,<br/>알리고 조회 중 서버가 죽어도 5분 뒤 다시 조회됨
    LogRepository -->> Service: rows
    loop 행마다 (트랜잭션 밖에서 HTTP)
      Service ->> Alimtalk: fetchResult(provider_message_id)
      Alimtalk ->> Aligo: POST https://kakaoapi.aligo.in/akv10/history/detail/<br/>(apikey, userid, mid)
      Aligo -->> Alimtalk: { code, message, list: [{ msgid, rslt, rslt_message, rsltdate, ... }] }
      Note right of Alimtalk: throw하지 않음. 수신자가 1명이라 list의 첫 건만 봄<br/>· HTTP 오류 · JSON 아님 · code != 0 (예: -101 인증오류입니다.) · 타임아웃 10초 → error<br/>· list가 비었거나 msgid가 Q로 시작(전송 중)하거나 rslt가 비어 있음 → pending<br/>· rslt = "0" → delivered<br/>· 그 밖의 rslt (예: U 메시지가 템플릿과 일치하지않음) → failed<br/>rsltdate (KST)는 reported_at으로 변환
      Alimtalk -->> Service: delivered | failed | pending | error
      alt delivered · failed
        Service ->> LogRepository: updateDelivery(pk, ...)
        LogRepository ->> PostgreSQL: UPDATE notification_log SET delivery_status, delivery_code = rslt,<br/>delivery_message = rslt_message, delivery_reported_at = rsltdate,<br/>delivery_next_check_at = NULL WHERE pk = ?
        opt failed
          Service -) Slack: [ALIMTALK DELIVERY FAILED] event, 요청 pk, attempt, mid, rslt, 사유 (전화번호 가림)
          Note right of Slack: 다시 보내지 않음 (템플릿 불일치처럼 재시도로 해결되지 않는 경우가 많음).<br/>운영자가 확인 후 조치
        end
      else pending · error, 접수 후 25시간이 지남
        Service ->> LogRepository: updateDelivery(pk, ...)
        LogRepository ->> PostgreSQL: UPDATE notification_log SET delivery_status = 'unknown',<br/>delivery_message = 마지막 조회 error | NULL, delivery_next_check_at = NULL WHERE pk = ?
        Service -) Slack: [ALIMTALK DELIVERY UNKNOWN] event, 요청 pk, mid
        Note right of Slack: 알리고는 최대 24시간 동안 전송을 시도함. 여유 1시간
      else pending · error
        Service ->> LogRepository: updateDelivery(pk, ...)
        LogRepository ->> PostgreSQL: UPDATE notification_log SET delivery_next_check_at = now + 간격 WHERE pk = ?
        Note right of PostgreSQL: 간격: 접수 후 1시간 안이면 5분, 그 뒤로는 1시간.<br/>error는 경고 로그만 남김
      end
      Note over Service,PostgreSQL: 행 하나의 예외는 에러 로그만 남기고 다음으로 넘어감 (그 행은 5분 lease 뒤 다시 잡힘)
    end
  end
  Service -->> Scheduler: { delivered, failed, unknown, pending }
  Note right of Scheduler: 실행 중 예외는 에러 로그만 남김 (다음 분에 다시 실행)
```
