# PATCH /api/manager/v1/company/{pk}

CRB-68 · 회사 이름 변경 · 검토 완료(승인)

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

  Client ->> Guard: PATCH /api/manager/v1/company/{pk}<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ name?, needs_review? }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk 가 1~2147483647 정수가 아님
    Pipe --x Client: 400 pk must be a positive integer.
  else body 검증 실패 (name 이 trim 후 비었거나 30자 초과 · 보이지 않는 문자만, needs_review 가 boolean 이 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 승인 = { needs_review: false }
  Pipe ->> Controller: update(pk, req, manager)
  Controller ->> Service: update(pk, req, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminCompanyRepository: findByPkForUpdate(pk, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_alias WHERE pk = ? FOR UPDATE
    Note right of PostgreSQL: 병합 · 삭제 · 동시 수정과 직렬화
    alt 회사 없음
      Service --x Client: 404 Company not found
    end
    opt name 변경
      Service ->> AdminCompanyRepository: lockNames([normalized], tx)
      AdminCompanyRepository ->> PostgreSQL: SELECT pg_advisory_xact_lock(hashtext('company:' || normalized))
      Note right of PostgreSQL: 현업자의 직접 입력 · 다른 어드민 등록과 같은 잠금
      Service ->> AdminCompanyRepository: findNamesByNormalized([normalized], tx)
      AdminCompanyRepository ->> PostgreSQL: SELECT company_name JOIN company_alias<br/>WHERE normalized_name = ?
      alt 다른 회사에 등록된 표기
        Service --x Client: 409 Company name already registered: #lt;name#gt; (#lt;회사 이름#gt;)
      else 등록되지 않은 표기
        Service ->> AdminCompanyRepository: insertNames(pk, [{ name, normalizedName }], tx)
        AdminCompanyRepository ->> PostgreSQL: INSERT company_name
        Note right of PostgreSQL: 새 이름도 검색되도록 표기에 추가. 예전 이름 표기는 남김 (어드민이 따로 삭제)
      end
    end
    Service ->> AdminCompanyRepository: updateAlias(pk, { name?, needsReview? }, tx)
    AdminCompanyRepository ->> PostgreSQL: UPDATE company_alias SET name, needs_review, updated_at = now()
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "company.update", targetType: "company", targetId: pk,<br/>before: { name, needs_review, logo_key, names },<br/>after: { name, needs_review, logo_key, names } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81 · flow/admin-audit.md. 기록이 실패하면 변경도 rollback. 변경 전 · 후 값은 회사 이름 · 표기 · 로고 key만 (현업자 정보 제외)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Service ->> AdminCompanyRepository: findDetail(pk)
  AdminCompanyRepository ->> PostgreSQL: SELECT company_alias + 표기 목록 + 현업자 수
  Service ->> FileService: getPresignedUrls([logo_key])
  Service -->> Controller: AdminCompanyDto
  Controller -->> Client: 200 { company_id, name, logo_url | null, needs_review,<br/>names, graduated_count, created_at }
  Note right of Client: 화면 · 검색 결과의 회사 이름은 바로 바뀜 (프로필은 pk 로 가리킴)
```
