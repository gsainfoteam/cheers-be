# POST /api/v1/cheers/received/{id}/report

CRB-121 · 현업자가 커피챗 요청의 재학생을 신고. 같은 요청을 여러 번 신고할 수 있고 건마다 따로 저장 (직전 신고 후 1분 동안은 429). 신고 대상은 서버가 요청에서 정함

CRB-122 · 접수되면 신고 전용 Slack 채널에 접수 사실과 어드민 링크를 알림 (개인정보 없음)

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Guard as UserGuard<br/>+ UserTypeGuard
  participant Pipe as ParseUUIDPipe<br/>+ ValidationPipe
  participant Controller as CheersReportController
  participant Service as CheersReportService
  participant GraduatedRepository
  participant ReportReasonService
  participant CoffeeChatRequestRepository
  participant CoffeeChatReportRepository
  participant PostgreSQL@{ "type": "database" }
  participant SlackService
  participant Slack as Slack

  Note over Service,Slack: 서버 시작 때 SLACK_REPORT_WEBHOOK_URL · ADMIN_BASE_URL을 읽어 둠.<br/>비어 있으면 그때 한 번 bug 채널에 변수 이름을 알림
  Client ->> Guard: POST /api/v1/cheers/received/#lt;id#gt;/report { reason, detail? }<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["graduated"])<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed / User type not allowed
  Guard ->> Pipe: 통과
  alt id가 UUID 형식이 아님, reason이 없음, detail이 150자 초과
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: reason은 문자열(64자 이하), detail은 앞뒤 공백을 지운 뒤 검사. 없거나 빈 문자열이면 null로 저장
  Pipe ->> Controller: report(id, body, user)
  Controller ->> Service: report(userPk, id, body)
  Service ->> ReportReasonService: has(reason)
  alt 메모리의 사유 목록에 없는 code
    Service --x Client: 400 Unknown report reason
  end
  Service ->> GraduatedRepository: findByUserPk(userPk)
  GraduatedRepository ->> PostgreSQL: SELECT graduated WHERE user_pk = ?
  PostgreSQL -->> GraduatedRepository: row
  alt verified_at = NULL (명함 인증 취소)
    Service --x Client: 403 Business card verification is required
  end
  Service ->> CoffeeChatRequestRepository: findParticipants(id)
  CoffeeChatRequestRepository ->> PostgreSQL: SELECT s.user_pk AS student_user_pk, g.user_pk AS graduated_user_pk<br/>FROM coffee_chat_request r JOIN student s JOIN graduated g<br/>WHERE r.pk = ?
  CoffeeChatRequestRepository -->> Service: row | null
  alt 요청 없음 또는 내가 받은 요청이 아님
    Service --x Client: 404 Coffee chat request not found
  end
  Note right of Service: 상대가 탈퇴했거나 탈퇴 유예기간 중이어도 접수.<br/>열람 시각(viewed_at)은 바꾸지 않음
  Service ->> CoffeeChatReportRepository: create({ requestPk: id, reporterUserPk: userPk,<br/>  reportedUserPk: student_user_pk, reasonCode: reason, detail })
  CoffeeChatReportRepository ->> PostgreSQL: BEGIN<br/>SELECT pk FROM coffee_chat_request WHERE pk = ? FOR NO KEY UPDATE
  Note right of PostgreSQL: 요청 행을 잠가 동시에 두 번 눌러도 한 건만 저장
  CoffeeChatReportRepository ->> PostgreSQL: SELECT created_at FROM coffee_chat_report<br/>WHERE coffee_chat_request_pk = ? AND reporter_user_pk = ?<br/>AND created_at > NOW() - 1분 ORDER BY created_at DESC LIMIT 1
  alt 1분 안에 신고한 기록이 있음
    CoffeeChatReportRepository -->> Service: { retryAvailableAt }
    Service --x Client: 429 Reported too recently (retry_available_at)
  end
  CoffeeChatReportRepository ->> PostgreSQL: INSERT coffee_chat_report (status = pending 기본값)<br/>RETURNING pk, created_at → COMMIT
  CoffeeChatReportRepository -->> Service: row
  Note over Service,Slack: 알림은 응답을 기다리지 않고 보냄 (저장되면 바로 201)
  opt SLACK_REPORT_WEBHOOK_URL이 설정됨
    Service -) SlackService: sendText("[NEW REPORT] 접수 + #lt;ADMIN_BASE_URL#gt;/reports/#lt;신고 id#gt;", channel: report)
    SlackService -) Slack: webhook POST
    Note right of SlackService: ADMIN_BASE_URL이 비어 있으면 링크 없이 보냄
  end
  Note right of Service: 연결 실패는 error 로그만 남기고 재시도하지 않음 (접수에는 영향 없음).<br/>400 · 403 · 404 · 429로 끝난 요청은 알리지 않음
  Service -->> Controller: { id, created_at }
  Controller -->> Client: 201 { id, created_at }
```
