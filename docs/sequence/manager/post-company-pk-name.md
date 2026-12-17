# POST /api/manager/v1/company/{pk}/name

CRB-68 · 회사에 표기(검색어) 추가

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
  participant Controller as AdminCompanyController
  participant Service as AdminCompanyService
  participant AdminCompanyRepository
  participant AdminAuditLogRepository
  participant FileService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/manager/v1/company/{pk}/name<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ name }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk 가 1~2147483647 정수가 아님
    Pipe --x Client: 400 pk must be a positive integer.
  else name 이 trim 후 비었거나 60자 초과 · 보이지 않는 문자만
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: addName(pk, req, manager)
  Controller ->> Service: addName(pk, name, manager)
  Service ->> Service: normalized = normalizeCompanyName(name)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminCompanyRepository: findByPkForUpdate(pk, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_alias WHERE pk = ? FOR UPDATE
    alt 회사 없음
      Service --x Client: 404 Company not found
    end
    Service ->> AdminCompanyRepository: lockNames([normalized], tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT pg_advisory_xact_lock(hashtext('company:' || normalized))
    Note right of PostgreSQL: 현업자의 직접 입력과 같은 잠금. 같은 표기로 새 회사가 동시에 생기지 않음
    Service ->> AdminCompanyRepository: findNamesByNormalized([normalized], tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_name JOIN company_alias WHERE normalized_name = ?
    alt 이미 등록된 표기 (이 회사 또는 다른 회사)
      Service --x Client: 409 Company name already registered: #lt;name#gt; (#lt;회사 이름#gt;)
    end
    Note right of Service: 다른 회사의 표기면 그 회사를 이 회사로 병합하면 됨
    Service ->> AdminCompanyRepository: insertNames(pk, [{ name, normalizedName }], tx)
    AdminCompanyRepository ->> PostgreSQL: INSERT company_name (alias_pk, name, normalized_name)
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "company_name.add", targetType: "company_name", targetId: pk (회사),<br/>before: { company_id, names },<br/>after: { company_id, names } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81 · flow/admin-audit.md. 기록이 실패하면 변경도 rollback. 변경 전 · 후 값은 회사 이름 · 표기 · 로고 key만 (현업자 정보 제외)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Service ->> AdminCompanyRepository: findDetail(pk)
  Service ->> FileService: getPresignedUrls([logo_key])
  Service -->> Controller: AdminCompanyDto
  Controller -->> Client: 201 { company_id, name, logo_url | null, needs_review,<br/>names, graduated_count, created_at }
```
