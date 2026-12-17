# GET /api/v1/cheers/sent

CRB-37 · 내가 보낸 커피챗 요청 목록 (최근 요청 순)\nCRB-54 · 선배가 탈퇴했거나 탈퇴 유예기간 중이면 graduated_withdrawn = true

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
  participant CoffeeChatRequestRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/cheers/sent?page=&size=<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["student"]). 가입을 마친(active) 재학생만<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed / User type not allowed (현업자)
  Guard ->> Pipe: 통과
  alt query 검증 실패 (page #lt; 1, size #lt; 1 또는 #gt; 50, 정수가 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 기본값 page = 1, size = 20
  Pipe ->> Controller: getSentList(query, user)
  Controller ->> Service: getSentList(userPk, query)
  par 동시에 조회 — 같은 조건
    Service ->> CoffeeChatRequestRepository: findSentPage(userPk, offset, limit)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT r.pk, r.message, r.created_at,<br/>r.graduated_viewed_at, r.contact_shared_at,<br/>gp.graduated_pk, gp.nickname, ca.name AS company, gp.department, gp.job, gp.hashtags,<br/>isActiveAccount AS graduated_active<br/>FROM coffee_chat_request r<br/>JOIN student s ON s.pk = r.student_pk AND s.user_pk = ?<br/>JOIN graduated_profile gp<br/>ON gp.graduated_pk = r.graduated_pk<br/>JOIN company_alias ca ON ca.pk = gp.company_alias_pk<br/>JOIN graduated g ON g.pk = r.graduated_pk JOIN users u ON u.pk = g.user_pk<br/>ORDER BY r.created_at DESC, r.pk DESC LIMIT OFFSET
    Note right of PostgreSQL: 상대 현업자가 탈퇴했어도 요청 기록은 보여 줌<br/>(탈퇴 정책상 graduated_profile · 요청 기록은 보관).<br/>닉네임 · 회사 · 직무는 그대로 두고 graduated_withdrawn으로 탈퇴 여부만 알림<br/>CRB-87: 새로 추가한 department · hashtags는 탈퇴면 비워서 내림 (DB에는 보관)
    CoffeeChatRequestRepository -->> Service: rows
  and
    Service ->> CoffeeChatRequestRepository: (count)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT count(*) FROM coffee_chat_request r<br/>JOIN student s ON s.pk = r.student_pk AND s.user_pk = ?
    CoffeeChatRequestRepository -->> Service: total
  end
  Note right of Service: 트랜잭션 없음 (조회만)
  Service ->> Service: status 계산<br/>contact_shared_at 있음 → "contact_shared"<br/>graduated_viewed_at 있음 → "viewed"<br/>그 외 → "requested"<br/>graduated_withdrawn = NOT graduated_active<br/>graduated_active = true → department (없으면 null), hashtags ?? []<br/>탈퇴 또는 유예 중 → department = null, hashtags = []
  Service -->> Controller: { items, page, size, total }
  Controller -->> Client: 200 { items: SentRequestDto[] (graduated_withdrawn 포함), page, size, total }
```
