# GET /api/v1/cheers/received

CRB-42 · 내가 받은 커피챗 요청 목록 (최근 요청 순). 탈퇴한 재학생의 신청도 목록에 남김\n목록 카드에 요청 당시 관심 분야(interests) · 활동(activities) 포함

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
  participant Controller as CheersGraduatedController
  participant Service as CheersGraduatedService
  participant GraduatedRepository
  participant CoffeeChatRequestRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/cheers/received?page=&size=<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["graduated"]). 가입을 마친(active) 현업자만<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed / User type not allowed (재학생)
  Guard ->> Pipe: 통과
  alt query 검증 실패 (page #lt; 1, size #lt; 1 또는 #gt; 50, 정수가 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 기본값 page = 1, size = 20
  Pipe ->> Controller: getReceivedList(query, user)
  Controller ->> Service: getReceivedList(userPk, query)
  Service ->> GraduatedRepository: findByUserPk(userPk)
  GraduatedRepository ->> PostgreSQL: SELECT graduated WHERE user_pk = ?
  PostgreSQL -->> GraduatedRepository: row
  alt verified_at = NULL (어드민이 명함 인증을 취소하고 아직 재업로드하지 않음)
    Service --x Client: 403 Business card verification is required
  end
  Note right of Service: 가드는 토큰의 status만 보므로 인증 여부는 DB에서 확인. 취소 즉시 반영됨 (CRB-44)
  par 동시에 조회 — 같은 조건
    Service ->> CoffeeChatRequestRepository: findReceivedPage(userPk, offset, limit)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT r.pk, r.created_at, r.graduated_viewed_at, r.contact_shared_at,<br/>d.name, u.name, isActiveAccount AS student_active,<br/>sp.interests, sp.activities<br/>FROM coffee_chat_request r<br/>JOIN graduated g ON g.pk = r.graduated_pk AND g.user_pk = ?<br/>JOIN student_profile sp ON sp.pk = r.student_profile_pk<br/>JOIN department d ON d.pk = sp.department_pk<br/>JOIN student s ON s.pk = r.student_pk<br/>JOIN users u ON u.pk = s.user_pk<br/>ORDER BY r.created_at DESC, r.pk DESC LIMIT OFFSET
    Note right of PostgreSQL: 학과 · 관심 분야 · 활동은 요청 당시 버전(student_profile_pk).<br/>activities가 null이면 []로 응답.<br/>상대 재학생이 탈퇴했어도 요청 기록은 보여 줌<br/>(탈퇴 정책상 student · 프로필 · 요청 기록은 보관)
    CoffeeChatRequestRepository -->> Service: rows
  and
    Service ->> CoffeeChatRequestRepository: (count)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT count(*) FROM coffee_chat_request r<br/>JOIN graduated g ON g.pk = r.graduated_pk AND g.user_pk = ?
    CoffeeChatRequestRepository -->> Service: total
  end
  Note right of Service: 트랜잭션 없음 (조회만)
  Service ->> Service: status 계산<br/>contact_shared_at 있음 → "contact_shared"<br/>graduated_viewed_at 있음 → "viewed"<br/>그 외 → "requested"
  alt student_active = true
    Service ->> Service: student_withdrawn = false<br/>student_name = u.name, department = d.name,<br/>interests = sp.interests, activities = sp.activities ?? []
  else 탈퇴 또는 탈퇴 유예기간 중 (student_active = false)
    Service ->> Service: student_withdrawn = true<br/>student_name = "탈퇴한 학생의 신청서입니다"<br/>department · interests · activities는 요청 당시 값 그대로
    Note right of Service: 탈퇴 처리 후에는 users.name이 지워져 null이고,<br/>유예기간 중에는 다른 회원에게 보이지 않아야 함.<br/>유예기간 중 다시 로그인해 탈퇴를 취소하면 원래 이름으로 돌아옴.<br/>프론트는 student_withdrawn으로 목록 클릭을 막음
  end
  Service -->> Controller: { items, page, size, total }
  Controller -->> Client: 200 { items: ReceivedRequestDto[], page, size, total }<br/>item = { id, student_name, department, interests, activities,<br/>student_withdrawn, status, created_at }
```
