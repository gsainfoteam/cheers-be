# GET /api/v1/cheers/sent/{id}

CRB-37 · CRB-121 (reported) · 보낸 요청 상세 + 공유받은 연락처. 공유 후 처음 열람 시 student_viewed_at 기록\nCRB-54 · 선배가 탈퇴했거나 탈퇴 유예기간 중이면 연락처(email · phone)를 내리지 않고 탈퇴 안내

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Guard as UserGuard<br/>+ UserTypeGuard
  participant Pipe as ParseUUIDPipe
  participant Controller as CheersStudentController
  participant Service as CheersStudentService
  participant CoffeeChatRequestRepository
  participant FileService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/cheers/sent/#lt;id#gt;<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["student"]). 가입을 마친(active) 재학생만<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed / User type not allowed (현업자)
  Guard ->> Pipe: 통과
  alt id가 UUID 형식이 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: getSentDetail(id, user)
  Controller ->> Service: getSentDetail(userPk, id)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> CoffeeChatRequestRepository: findSentByPk(id, userPk, tx)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT r.*, g.pk, gp.nickname, ca.name AS company, ca.logo_key, gp.department, gp.job,<br/>gp.hashtags, gp.links, u.name,<br/>isActiveAccount AS graduated_active,<br/>EXISTS(coffee_chat_report, reporter_user_pk = 나) AS reported<br/>FROM coffee_chat_request r<br/>JOIN student s ON s.pk = r.student_pk AND s.user_pk = ?<br/>JOIN graduated_profile gp<br/>JOIN company_alias ca ON ca.pk = gp.company_alias_pk<br/>JOIN graduated g JOIN users u ON u.pk = g.user_pk<br/>WHERE r.pk = ?
    Note right of PostgreSQL: 내가 보낸 요청만 (다른 재학생의 요청은 없는 것으로 봄)
    CoffeeChatRequestRepository -->> Service: row | null
    alt 요청 없음 또는 내가 보낸 요청이 아님
      Service --x Client: 404 Coffee chat request not found
    end
    opt contact_shared_at 있음 AND student_viewed_at 없음 (공유 후 처음 열람)
      Service ->> CoffeeChatRequestRepository: markStudentViewed(id, tx)
      CoffeeChatRequestRepository ->> PostgreSQL: UPDATE coffee_chat_request<br/>SET student_viewed_at = now(), updated_at = now()<br/>WHERE pk = ? AND contact_shared_at IS NOT NULL<br/>AND student_viewed_at IS NULL
      Note right of PostgreSQL: 처음 시각만 남김.<br/>동시에 두 번 열어도 조건 때문에 덮어쓰지 않음
    end
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  opt company_logo_key 있음 AND 현업자 활성
    Service ->> FileService: getPresignedUrls([logo_key])
    FileService -->> Service: presigned GET URL
    Note right of FileService: 로고 서명 실패 시 company_logo_url = null (CheersCardDto와 같음)
  end
  Service ->> Service: status 계산 (GET /api/v1/cheers/sent 와 같음)<br/>graduated_withdrawn = NOT graduated_active
  alt 현업자 활성
    Service ->> Service: graduated = { graduated_id, nickname, company, company_logo_url,<br/>  department, job, hashtags ?? [], links ?? [] }
  else 현업자 탈퇴 또는 탈퇴 유예기간 중
    Service ->> Service: 위와 같되 department = null, hashtags = [],<br/>  company_logo_url = null, links = []
    Note right of Service: 탈퇴 처리 후에도 graduated_profile(링크 포함)은 보관되므로(flow/withdrawal-purge.md)<br/>CRB-87에서 추가한 4개 필드는 응답에 내리지 않음 (DB는 그대로).<br/>nickname · company · job은 기존 정책대로 유지.<br/>유예기간 중 탈퇴를 취소하면 다시 내려감
  end
  alt 공유 전 (contact_shared_at 없음)
    Service ->> Service: shared_contact = null
  else 공유됨 AND 현업자 활성 (graduated_active = true)
    Service ->> Service: shared_contact = { name: u.name,<br/>  email: shared_email, phone: shared_phone,<br/>  shared_at: contact_shared_at }
  else 공유됨 AND 현업자 탈퇴 또는 탈퇴 유예기간 중 (graduated_active = false)
    Service ->> Service: shared_contact = { name: "탈퇴한 계정",<br/>  email: null, phone: null,<br/>  shared_at: contact_shared_at }
  end
  Note right of Service: CRB-54: 탈퇴한 선배의 연락처는 응답에서 뺌. 프론트는 graduated_withdrawn = true로<br/>"탈퇴한 선배입니다" 안내를 띄움 (연락처가 null인 이유를 구분하는 값).<br/>DB의 shared_email · shared_phone은 지우지 않음 (탈퇴 정책상 요청 기록 보관).<br/>유예기간 중 선배가 다시 로그인해 탈퇴를 취소하면 연락처가 다시 내려감.<br/>탈퇴 처리 후에는 users.name이 지워져 null이므로 name은 항상 "탈퇴한 계정"
  Service -->> Controller: SentRequestDetailDto
  Controller -->> Client: 200 { id, graduated (+ department · hashtags · company_logo_url · links), graduated_withdrawn, message, status, created_at, shared_contact, reported }
```
