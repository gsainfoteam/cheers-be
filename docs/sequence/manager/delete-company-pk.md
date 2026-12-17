# DELETE /api/manager/v1/company/{pk}

CRB-68 · 회사 삭제 (고른 현업자가 없을 때만. 있으면 병합으로 처리)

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
  participant S3

  Client ->> Guard: DELETE /api/manager/v1/company/{pk}<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk 가 1~2147483647 정수가 아님
    Pipe --x Client: 400 pk must be a positive integer.
  end
  Pipe ->> Controller: remove(pk, manager)
  Controller ->> Service: remove(pk, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminCompanyRepository: findByPkForUpdate(pk, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_alias WHERE pk = ? FOR UPDATE
    Note right of PostgreSQL: 현업자 프로필 저장의 FOR KEY SHARE 와 직렬화.<br/>삭제 중 이 회사를 고른 저장은 커밋 뒤 404 Company not found
    alt 회사 없음
      Service --x Client: 404 Company not found
    end
    Service ->> AdminCompanyRepository: countProfiles(pk, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT count(*) FROM graduated_profile WHERE company_alias_pk = ?
    alt 고른 현업자가 있음 (탈퇴 · 유예기간 포함)
      Service --x Client: 409 Company in use. Merge it into another company instead
    end
    Service ->> AdminCompanyRepository: deleteAlias(pk, tx)
    AdminCompanyRepository ->> PostgreSQL: DELETE company_name WHERE alias_pk = ?<br/>DELETE company_alias WHERE pk = ?
    Note right of PostgreSQL: FK 는 NO ACTION. 표기를 먼저 지움
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "company.delete", targetType: "company", targetId: pk,<br/>before: { name, needs_review, logo_key, names } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81 · flow/admin-audit.md. 기록이 실패하면 변경도 rollback. 변경 전 · 후 값은 회사 이름 · 표기 · 로고 key만 (현업자 정보 제외)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  opt 로고가 있었음
    Service ->> FileService: deleteFileQuietly(logo_key)
    FileService ->> S3: DeleteObject
    Note right of S3: 커밋 뒤에 지움. 실패하면 로그만 (OrphanFileService 가 나중에 정리)
  end
  Service -->> Controller: (void)
  Controller -->> Client: 200 { result: "OK" }
```
