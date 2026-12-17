# DELETE /api/manager/v1/company/{pk}/name/{namePk}

CRB-68 · 회사의 표기(검색어) 삭제 (회사 이름 표기는 삭제 불가)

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
  participant Pipe as ParseCompanyPkPipe
  participant Controller as AdminCompanyController
  participant Service as AdminCompanyService
  participant AdminCompanyRepository
  participant AdminAuditLogRepository
  participant FileService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: DELETE /api/manager/v1/company/{pk}/name/{namePk}<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk · namePk 가 1~2147483647 정수가 아님
    Pipe --x Client: 400 pk must be a positive integer.
  end
  Pipe ->> Controller: removeName(pk, namePk, manager)
  Controller ->> Service: removeName(pk, namePk, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminCompanyRepository: findByPkForUpdate(pk, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_alias WHERE pk = ? FOR UPDATE
    alt 회사 없음
      Service --x Client: 404 Company not found
    end
    Service ->> AdminCompanyRepository: findName(pk, namePk, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_name WHERE pk = ? AND alias_pk = ?
    alt 표기가 없거나 다른 회사의 표기
      Service --x Client: 404 Company name not found
    else normalized_name 이 회사 이름의 정규화와 같음
      Service --x Client: 400 Cannot delete the company's own name
    end
    Note right of Service: 회사 이름 표기를 지우면 회사 이름으로 검색되지 않음 (검색은 company_name 만 봄)
    Service ->> AdminCompanyRepository: deleteName(namePk, tx)
    AdminCompanyRepository ->> PostgreSQL: DELETE company_name WHERE pk = ?
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "company_name.remove", targetType: "company_name", targetId: pk (회사),<br/>before: { company_id, names },<br/>after: { company_id, names } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81 · flow/admin-audit.md. 기록이 실패하면 변경도 rollback. 변경 전 · 후 값은 회사 이름 · 표기 · 로고 key만 (현업자 정보 제외)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Note right of Service: 이 표기로 저장한 현업자는 그대로 이 회사 (프로필은 회사 pk 를 가리킴)
  Service ->> AdminCompanyRepository: findDetail(pk)
  Service ->> FileService: getPresignedUrls([logo_key])
  Service -->> Controller: AdminCompanyDto
  Controller -->> Client: 200 { company_id, name, logo_url | null, needs_review,<br/>names, graduated_count, created_at }
```
