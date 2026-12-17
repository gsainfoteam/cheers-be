# POST /api/manager/v1/company/{pk}/merge

CRB-68 · 회사 병합: {pk}(원본)의 이름 · 현업자를 target 으로 옮기고 원본 삭제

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
  participant S3

  Client ->> Guard: POST /api/manager/v1/company/{pk}/merge<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ target_id }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk · target_id 가 양의 정수가 아님
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: merge(pk, req, manager)
  Controller ->> Service: merge(sourcePk, targetPk, manager)
  alt sourcePk = targetPk
    Service --x Client: 400 Cannot merge a company into itself
  end
  Note right of Service: 예: 사용자가 직접 입력해 생긴 "마이크로소프트"(needs_review) 를<br/>어드민이 등록한 "Microsoft" 로 병합
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminCompanyRepository: findByPksForUpdate([source, target], tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_alias WHERE pk IN (?, ?)<br/>ORDER BY pk FOR UPDATE
    Note right of PostgreSQL: pk 순서로 잠가 교착 방지.<br/>사용자 프로필 저장의 FOR KEY SHARE 와 직렬화<br/>→ 병합 중 원본을 고른 저장은 커밋 뒤 404 Company not found
    PostgreSQL -->> AdminCompanyRepository: rows
    alt 둘 중 하나라도 없음
      Service --x Client: 404 Company not found
    end
    Service ->> AdminCompanyRepository: moveNames(source, target, tx)
    AdminCompanyRepository ->> PostgreSQL: UPDATE company_name SET alias_pk = target WHERE alias_pk = source
    Note right of PostgreSQL: 원본 이름("마이크로소프트" 등)도 target 의 name 으로 남음 → 이후 입력 · 검색은 Microsoft
    Service ->> AdminCompanyRepository: moveProfiles(source, target, tx)
    AdminCompanyRepository ->> PostgreSQL: UPDATE graduated_profile SET company_alias_pk = target<br/>WHERE company_alias_pk = source
    opt target 에 로고가 없고 원본에 로고가 있음
      Service ->> AdminCompanyRepository: updateLogo(target, source.logo_key, tx)
      AdminCompanyRepository ->> PostgreSQL: UPDATE company_alias SET logo_key = ?, updated_at = now()
      Note right of PostgreSQL: 원본 로고를 넘겨받음 (지울 파일 없음)
    end
    Service ->> AdminCompanyRepository: delete(source, tx)
    AdminCompanyRepository ->> PostgreSQL: DELETE company_alias WHERE pk = source
    Note right of PostgreSQL: FK 는 NO ACTION. 자식(name · profile)을 먼저 옮겼으므로 통과
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "company.merge", targetType: "company", targetId: source pk,<br/>before: { source: { name, needs_review, logo_key, names }, target: { ... } },<br/>after: { target: { ... }, moved_graduated_count } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81 · flow/admin-audit.md. 기록이 실패하면 변경도 rollback. 변경 전 · 후 값은 회사 이름 · 표기 · 로고 key만 (현업자 정보 제외)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  opt 원본 로고를 넘겨받지 않음 (target 에 이미 로고가 있음)
    Service ->> FileService: deleteFileQuietly(source.logo_key)
    FileService ->> S3: DeleteObject
    Note right of S3: 커밋 뒤에 지움. 실패하면 로그만 (OrphanFileService 가 나중에 정리)
  end
  Service -->> Controller: AdminCompanyDto (target)
  Controller -->> Client: 200 { company_id, name, logo_url | null, needs_review,<br/>names, graduated_count, created_at }
  Note right of Client: target 의 needs_review 는 그대로 둠
```
