# GET /api/v1/cheers/received/{id}

CRB-42 · CRB-106 · CRB-121 (reported) · 받은 요청 상세 (요청 당시 재학생 정보). 수락 단계가 없어 처음 열람부터 재학생 연락처를 내려줌. 처음 열람 시 graduated_viewed_at 기록

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant Guard as UserGuard<br/>+ UserTypeGuard
  participant Pipe as ParseUUIDPipe
  participant Controller as CheersGraduatedController
  participant Service as CheersGraduatedService
  participant FileService
  participant GraduatedRepository
  participant CoffeeChatRequestRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Client ->> Guard: GET /api/v1/cheers/received/#lt;id#gt;<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["graduated"]). 가입을 마친(active) 현업자만<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed / User type not allowed (재학생)
  Guard ->> Pipe: 통과
  alt id가 UUID 형식이 아님
    Pipe --x Client: 400 Validation failed (uuid is expected)
  end
  Pipe ->> Controller: getReceivedDetail(id, user)
  Controller ->> Service: getReceivedDetail(userPk, id)
  Service ->> GraduatedRepository: findByUserPk(userPk)
  GraduatedRepository ->> PostgreSQL: SELECT graduated WHERE user_pk = ?
  PostgreSQL -->> GraduatedRepository: row
  alt verified_at = NULL (어드민이 명함 인증을 취소하고 아직 재업로드하지 않음)
    Service --x Client: 403 Business card verification is required
  end
  Note right of Service: 가드는 토큰의 status만 보므로 인증 여부는 DB에서 확인. 취소 즉시 반영됨 (CRB-44)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,S3: transaction (DatabaseService.db.transaction)
    Service ->> CoffeeChatRequestRepository: findReceivedByPk(id, userPk, tx)
    CoffeeChatRequestRepository ->> PostgreSQL: SELECT r.*, sp.interests, sp.activities, d.name, u.name,<br/>isActiveAccount AS student_active, c.*, (첨부 json_agg),<br/>EXISTS(coffee_chat_report, reporter_user_pk = 나) AS reported<br/>FROM coffee_chat_request r<br/>JOIN graduated g ON g.pk = r.graduated_pk AND g.user_pk = ?<br/>JOIN student_profile sp ON sp.pk = r.student_profile_pk<br/>JOIN department d ON d.pk = sp.department_pk<br/>JOIN student s ON s.pk = r.student_pk<br/>JOIN users u ON u.pk = s.user_pk<br/>LEFT JOIN coffee_chat_contact c ON c.user_pk = s.user_pk<br/>WHERE r.pk = ?
    Note right of PostgreSQL: 내가 받은 요청만 (다른 현업자의 요청은 없는 것으로 봄).<br/>학과 · 관심 분야 · 활동 · 첨부는 요청 당시 버전, 연락처는 현재 값
    CoffeeChatRequestRepository -->> Service: row | null
    alt 요청 없음 또는 내가 받은 요청이 아님
      Service --x Client: 404 Coffee chat request not found
    else 재학생이 탈퇴했거나 탈퇴 유예기간 중 (student_active = false)
      Service --x Client: 410 Student has withdrawn
      Note right of Service: 상세 내용을 내리지 않고, 열람 기록도 남기지 않음.<br/>목록은 프론트가 클릭을 막지만, 알림 링크로 바로 들어올 수 있어<br/>서버도 막고 이 응답으로 탈퇴 안내를 보여 줌
    end
    opt graduated_viewed_at 없음 (처음 열람)
      Service ->> CoffeeChatRequestRepository: markGraduatedViewed(id, tx)
      CoffeeChatRequestRepository ->> PostgreSQL: UPDATE coffee_chat_request<br/>SET graduated_viewed_at = now(), updated_at = now()<br/>WHERE pk = ? AND graduated_viewed_at IS NULL
      Note right of PostgreSQL: 처음 시각만 남김.<br/>동시에 두 번 열어도 조건 때문에 덮어쓰지 않음
    end
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Note over Client,S3: ── 커밋 뒤 ──
  loop source = file 인 첨부마다 (link는 url 그대로)
    Service ->> FileService: getPresignedUrl(key)
    FileService ->> S3: presign GET (비공개 버킷)
    FileService -->> Service: url
  end
  Note right of Service: S3 서명은 트랜잭션 밖에서 처리해 DB 연결을 오래 잡지 않음
  Service ->> Service: status 계산 ("viewed" | "contact_shared")<br/>student.email = c.email_enabled ? c.email : null<br/>student.phone = c.kakao_enabled ? c.phone : null<br/>(재학생의 현재 연락 설정에서 고른 값. 설정이 없거나 희망하지 않음이면 null)<br/>activities, attachments는 없으면 []
  Service -->> Controller: ReceivedRequestDetailDto
  Controller -->> Client: 200 { id, message, status, created_at, contact_shared_at,<br/>student: { name, department, interests, activities, attachments, email, phone }, reported }
```
