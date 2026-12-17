# PUT /api/manager/v1/company/{pk}/logo

CRB-68 · 업로드한 로고를 확정하고 회사에 연결 (이전 로고 대체)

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
  participant FileService
  participant AdminCompanyRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Client ->> Guard: PUT /api/manager/v1/company/{pk}/logo<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ key }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk 가 양의 정수가 아님, key 빈 문자열
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: updateLogo(pk, req, manager)
  Controller ->> Service: updateLogo(pk, key, manager)
  Service ->> FileService: confirmUpload(manager.pk, "company_logo", key)
  Note right of FileService: 트랜잭션 밖에서 먼저 (DB 잠금을 오래 잡지 않음) — flow/file-upload.md<br/>key 가 tmp/company-logo/#lt;adminAccountPk#gt;/ 아래가 아니면 400 Invalid file key<br/>S3 에 없으면 400 File not found<br/>파일 앞부분으로 형식 재확인, 다르면 tmp 삭제 후 400 Unsupported file type
  FileService ->> S3: HeadObject / GetObject(Range) / CopyObject → company-logo/#lt;uuid#gt;.#lt;ext#gt; / DeleteObject(tmp)
  FileService -->> Service: 확정 key
  alt confirmUpload 실패
    FileService --x Client: 400 Invalid file key / File not found / Unsupported file type
  end
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminCompanyRepository: findByPkForUpdate(pk, tx)
    AdminCompanyRepository ->> PostgreSQL: SELECT company_alias WHERE pk = ? FOR UPDATE
    Note right of PostgreSQL: 병합 · 삭제 · 동시 로고 변경과 직렬화
    PostgreSQL -->> AdminCompanyRepository: row | 없음
    alt 회사 없음 (병합 · 삭제됨)
      Service --x Client: 404 Company not found
    end
    Note right of Service: 확정한 새 파일은 지우지 않음 (커밋 직후 연결이 끊긴 경우 대비).<br/>참조 없는 파일은 OrphanFileService 가 정리
    Service ->> AdminCompanyRepository: updateLogo(pk, key, tx)
    AdminCompanyRepository ->> PostgreSQL: UPDATE company_alias SET logo_key = ?, updated_at = now()
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "company.logo_update", targetType: "company", targetId: pk,<br/>before: { logo_key },<br/>after: { logo_key } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81 · flow/admin-audit.md. 기록이 실패하면 변경도 rollback. 변경 전 · 후 값은 회사 이름 · 표기 · 로고 key만 (현업자 정보 제외)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  opt 이전 로고가 있었음
    Service ->> FileService: deleteFileQuietly(previousKey)
    FileService ->> S3: DeleteObject
    Note right of S3: 커밋 뒤에 지움. 실패하면 로그만
  end
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 200 { result: "OK" }
  Note right of Client: OrphanFileService(flow/s3-orphan-cleanup.md) 에 company-logo/ 디렉터리 추가:<br/>company_alias.logo_key 가 참조하지 않는 파일 정리
```
