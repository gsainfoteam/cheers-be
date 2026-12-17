# GET /api/manager/v1/coffee-chat/request

CRB-45 · 커피챗 요청 목록 (읽기 전용). 공유된 연락처는 조회하지 않음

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
  participant RequestRepository as AdminCoffeeChatRequestRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/coffee-chat/request?status&created_from&created_to&student_pk&student_name&graduated_pk&graduated_nickname&page&size<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt query 검증 실패 (status · 날짜 · uuid 형식, 빈 검색어, page · size 범위)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: listRequests(query)
  Controller ->> Service: listRequests(query)
  alt created_from이 created_to보다 늦음
    Service --x Client: 400 created_from must not be after created_to
  end
  Service ->> RequestRepository: findPage(filter, offset, limit)
  par 동시에 조회 — 같은 조건
    RequestRepository ->> PostgreSQL: SELECT 요청 + 재학생 이름 · 요청 당시 학과 + 현업자 닉네임 · 회사 · 직무<br/>ORDER BY created_at DESC, pk DESC LIMIT OFFSET
    PostgreSQL -->> RequestRepository: rows
  and
    RequestRepository ->> PostgreSQL: SELECT count(*) (같은 조건)
    PostgreSQL -->> RequestRepository: total
  end
  Note right of RequestRepository: shared_phone · shared_email은 SELECT하지 않음.<br/>상태는 시각 컬럼으로 계산: contact_shared_at → graduated_viewed_at 순<br/>탈퇴 처리 후에는 이름이 null이라 이름 검색에 걸리지 않으므로 student_pk로 찾음
  RequestRepository -->> Service: { rows, total }
  Service -->> Controller: PageResponseDto#lt;CoffeeChatRequestDto#gt;
  Controller -->> Client: 200 { items: [{ pk, status, student, graduated, created_at, graduated_viewed_at, contact_shared_at }], page, size, total }
```
