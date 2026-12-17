# GET /api/manager/v1/company

CRB-68 · 회사(alias) 목록. 검토가 필요한 회사(needs_review)가 맨 위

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
  participant FileService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/company?q=&page=&size=<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt query 검증 실패 (q 128자 초과, page #lt; 1, size #lt; 1 또는 #gt; 100)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 기본값 page = 1, size = 20. q 없으면 전체 (병합 대상 고르기에서 씀)
  Pipe ->> Controller: list(query)
  Controller ->> Service: list(query)
  par 동시에 조회 — 같은 조건
    Service ->> AdminCompanyRepository: findPage({ q, offset, limit })
    AdminCompanyRepository ->> PostgreSQL: SELECT ca.*, names(json_agg: pk, name),<br/>(SELECT count(*) FROM graduated_profile WHERE company_alias_pk = ca.pk) AS graduated_count<br/>FROM company_alias ca<br/>WHERE (q 가 있으면 EXISTS company_name LIKE '%q%')<br/>ORDER BY ca.needs_review DESC, ca.created_at DESC, ca.pk DESC<br/>LIMIT size OFFSET offset
    Note right of PostgreSQL: q 검색은 사용자 검색과 같은 정규화 · company_name 기준.<br/>graduated_count: 탈퇴 유예 등 상태와 관계없이 이 회사를 가리키는 프로필 수<br/>(병합 · 삭제 판단용)
    AdminCompanyRepository -->> Service: rows
  and
    Service ->> AdminCompanyRepository: (count)
    AdminCompanyRepository ->> PostgreSQL: SELECT count(*) (같은 WHERE)
    AdminCompanyRepository -->> Service: total
  end
  Service ->> FileService: getPresignedUrls(logo_keys)
  Note right of FileService: key마다 한 번, 서버에서 서명만 계산 (S3 호출 없음)
  Note right of Service: 트랜잭션 없음 (조회만)
  Service -->> Controller: { items, page, size, total }
  Controller -->> Client: 200 { items: [{ company_id, name, logo_url | null, needs_review,<br/>names: [{ name_id, name }], graduated_count, created_at }], page, size, total }
```
