# POST /api/manager/v1/company

CRB-68 · 회사(alias) 미리 등록 + 가능한 이름(name) 여러 개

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
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/manager/v1/company<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ name, names? }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt body 검증 실패 (name 이 trim 후 비었거나 30자 초과, names 각 항목이 trim 후 비었거나 60자 초과, names 50개 초과)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 예: { name: "Microsoft", names: ["마이크로소프트", "마소", "MS", "(주) Microsoft"] }
  Pipe ->> Controller: create(req, manager)
  Controller ->> Service: create(req, manager)
  Service ->> Service: 등록할 이름 = [name, ...names]<br/>normalizeCompanyName 기준으로 중복 제거
  Note right of Service: alias 이름도 company_name 에 넣어야 검색됨 (검색은 name 테이블만 봄)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminCompanyRepository: lockNames(normalizedNames, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT pg_advisory_xact_lock(hashtext('company:' || normalized))<br/>(정규화한 이름마다, 정렬 순서로)
    Note right of PostgreSQL: 현업자의 직접 입력(POST .../graduated/info)과 같은 잠금.<br/>정렬 순서로 잡아 교착 방지
    Service ->> AdminCompanyRepository: findNamesByNormalized(normalizedNames, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT cn.name, ca.name FROM company_name cn JOIN company_alias ca<br/>WHERE cn.normalized_name IN (...)
    PostgreSQL -->> AdminCompanyRepository: rows
    alt 이미 다른 회사에 등록된 이름이 있음
      Service --x Client: 409 Company name already registered: #lt;name#gt; (#lt;alias name#gt;)
    end
    Note right of Service: 한 표기는 한 회사에만. 기존 회사에 붙이려면 name 추가 또는 병합
    Service ->> AdminCompanyRepository: insertAlias(name, needsReview = false, tx)
    AdminCompanyRepository ->> PostgreSQL: INSERT company_alias (name, needs_review = false) RETURNING
    Service ->> AdminCompanyRepository: insertNames(aliasPk, names, tx)
    AdminCompanyRepository ->> PostgreSQL: INSERT company_name (alias_pk, name, normalized_name) × n
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "company.create", targetType: "company", targetId: alias.pk,<br/>after: { name, needs_review, logo_key, names } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81 · flow/admin-audit.md. 기록이 실패하면 변경도 rollback. 변경 전 · 후 값은 회사 이름 · 표기 · 로고 key만 (현업자 정보 제외)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Service -->> Controller: AdminCompanyDto
  Controller -->> Client: 201 { company_id, name, logo_url: null, needs_review: false,<br/>names: [{ name_id, name }], graduated_count: 0, created_at }
```
