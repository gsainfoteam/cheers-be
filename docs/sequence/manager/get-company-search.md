# GET /api/manager/v1/company/search

CRB-68 · 어드민 회사 화면의 검색 미리보기. 현업자 입력창 검색(GET /api/v1/company)과 같은 결과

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
  participant Service as CompanyService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/company/search?q=#lt;입력값#gt;<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt query 검증 실패 (q 없음, 앞뒤 공백 제거 후 빈 문자열, 128자 초과)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: search(query)
  Controller ->> Service: search(q)
  Note over Service,PostgreSQL: ref: company/get-company.md 의 검색과 같은 서비스 · 쿼리<br/>(company_name 부분 일치, 완전 #gt; 앞부분 #gt; 부분 일치 순, 최대 10개, 검토 대기 회사 포함, 로고 presigned URL)
  Service -->> Controller: CompanySearchItemDto[]
  Controller -->> Client: 200 [{ company_id, name, logo_url | null, matched_name }]
  Note right of Client: 어드민 화면은 입력을 멈추고 200ms 뒤 호출하고, 이전 요청의 결과는 버림.<br/>결과가 없으면 "현업자가 이대로 저장하면 새 회사로 등록 (검토 대기)" 안내
```
