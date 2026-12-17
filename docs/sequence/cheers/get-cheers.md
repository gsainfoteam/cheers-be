# GET /api/v1/cheers

CRB-109 · 재학생 조회 시 카드마다 retry_available_at(7일 재신청 가능 시각) 포함\nCRB-37 · 현업자 정보 카드 목록 (정렬: 최근 가입 · 최근 접속 · 랜덤)\nCRB-68 · 회사는 company_alias 이름 + 로고 presigned GET URL\n현업자 부서 공개 · 선택 입력이라 없으면 null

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
  participant GraduatedCardRepository
  participant CoffeeChatRequestRepository
  participant FileService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/cheers?sort=&page=&size=<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["student", "graduated"]). 가입을 마친(active) 재학생 · 현업자<br/>401 Missing access token / Token expired / Invalid token<br/>403 Signup is not completed
  Guard ->> Pipe: 통과
  alt query 검증 실패 (sort가 recent_joined · recent_active · random 이 아님,<br/>page #lt; 1, size #lt; 1 또는 #gt; 50, 정수가 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 기본값 sort = recent_joined, page = 1, size = 20
  Pipe ->> Controller: getGraduatedList(query, user)
  Controller ->> Service: getGraduatedList(query, userPk)
  Service ->> Service: offset = (page - 1) * size
  Service ->> Service: seed = floor(now / CHEERS_RANDOM_SEED_MINUTES분)
  Note right of Service: 항상 계산하고 sort = random일 때만 쓰임.<br/>CHEERS_RANDOM_SEED_MINUTES 기본 60.<br/>같은 구간 안에서는 seed가 같아 페이지를 넘겨도 순서가 유지됨.<br/>구간이 바뀌는 순간 넘기면 중복 · 누락이 생길 수 있음
  par 동시에 조회 — 같은 조건
    Service ->> GraduatedCardRepository: findPage({ sort, offset, limit: size, seed })
    GraduatedCardRepository ->> PostgreSQL: SELECT g.pk, gp.nickname, ca.name AS company, ca.logo_key, gp.department, gp.job,<br/>gp.hashtags, gp.links, u.last_active_at,<br/>COALESCE(c.kakao_enabled OR c.email_enabled, false) AS can_request<br/>FROM graduated g JOIN users u JOIN graduated_profile gp<br/>JOIN company_alias ca ON ca.pk = gp.company_alias_pk<br/>LEFT JOIN coffee_chat_contact c<br/>WHERE u.type = 'graduated' AND u.status = 'active'<br/>AND g.verified_at IS NOT NULL AND isActiveAccount<br/>ORDER BY #lt;sort#gt;, g.pk LIMIT size OFFSET offset
    Note right of PostgreSQL: isActiveAccount (user.sql.ts) = is_deleted = false<br/>AND withdraw_requested_at IS NULL → 탈퇴 · 탈퇴 유예기간 중인 현업자 제외<br/>verified_at IS NOT NULL → 어드민이 명함 인증을 취소한 현업자 제외 (CRB-44)<br/>정렬: recent_joined = gp.created_at DESC<br/>recent_active = u.last_active_at DESC<br/>random = md5(g.pk || seed)<br/>이름 · 연락처는 select하지 않음. 부서(gp.department)는 공개.
    GraduatedCardRepository -->> Service: rows
  and
    Service ->> GraduatedCardRepository: (count)
    GraduatedCardRepository ->> PostgreSQL: SELECT count(*) (같은 FROM · WHERE)
    GraduatedCardRepository -->> Service: total
  end
  Note right of Service: 트랜잭션 없음 (조회만)
  Service ->> CoffeeChatRequestRepository: findRetryBlockedUntil(userPk, rows.graduatedPk[])
  CoffeeChatRequestRepository ->> PostgreSQL: SELECT graduated_pk, max(created_at)<br/>FROM coffee_chat_request r JOIN student s ON s.pk = r.student_pk<br/>WHERE s.user_pk = ? AND r.graduated_pk IN (...) GROUP BY graduated_pk
  CoffeeChatRequestRepository -->> Service: Map#lt;graduatedPk, latestCreatedAt#gt;
  Note right of CoffeeChatRequestRepository: CRB-109: 현업자(user type graduated)가 조회하면 재학생이 아니므로 조회하지 않고 모두 null.<br/>retry_available_at = latestCreatedAt + 7일이 아직 지나지 않았으면 그 시각, 아니면 null
  Service ->> FileService: getPresignedUrls(rows.logo_key)
  Note right of FileService: 서버에서 서명만 계산 (S3 호출 없음).<br/>같은 회사 현업자가 여러 명이어도 key당 한 번
  Service ->> Service: department = gp.department | null,<br/>hashtags · links가 null이면 [],<br/>last_active_at ISO 8601,<br/>company_logo_url = 서명 URL | null (로고 없음),<br/>retry_available_at = ISO 8601 | null
  Service -->> Controller: { items, page, size, total }
  Controller -->> Client: 200 { items: CheersCardDto[], page, size, total }
```
