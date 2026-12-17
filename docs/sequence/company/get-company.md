# GET /api/v1/company

CRB-68 · 현업자 프로필 입력창의 회사 실시간 검색 (company_name 으로 찾고 company_alias 로 묶어 반환)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as SignupStepGuard<br/>UserTypeGuard
  participant Pipe as ValidationPipe
  participant Controller as CompanyController
  participant Service as CompanyService
  participant CompanyRepository
  participant FileService
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/company?q=#lt;입력값#gt;<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "profile", allowActive: true })<br/>가입 중(추가 정보 입력 단계) · 가입 후(마이페이지 수정) 모두 호출<br/>@UserTypes("graduated")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch / User type not allowed
  Guard ->> Pipe: 통과
  alt query 검증 실패 (q 없음, 앞뒤 공백 제거 후 빈 문자열, 128자 초과)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: search(query)
  Controller ->> Service: search(q)
  Service ->> Service: normalized = normalizeCompanyName(q)
  Note right of Service: normalizeCompanyName: 앞뒤 공백 제거, 연속 공백 하나로, 소문자<br/>(저장할 때 company_name.normalized_name 과 같은 함수).<br/>LIKE 패턴용으로 % _ \ 이스케이프
  Service ->> CompanyRepository: search(normalized, limit = 10)
  CompanyRepository ->> PostgreSQL: SELECT ca.pk, ca.name, ca.logo_key, 매칭된 cn.name<br/>FROM company_name cn JOIN company_alias ca ON ca.pk = cn.alias_pk<br/>WHERE cn.normalized_name LIKE '%' || ? || '%'<br/>alias 하나당 가장 잘 맞는 name 한 줄 (DISTINCT ON ca.pk)<br/>ORDER BY 일치 순위, ca.name LIMIT 10
  Note right of PostgreSQL: 검색 대상은 company_name 만 (alias 이름도 name 에 들어 있음).<br/>일치 순위: 완전 일치 #gt; 앞부분 일치 #gt; 부분 일치.<br/>인덱스: normalized_name gin_trgm_ops (pg_trgm).<br/>1~2글자는 trigram 인덱스를 못 타고 순차 탐색 → 데이터가 적어 허용.<br/>needs_review(어드민 확인 전) alias 도 포함 — 숨기면 같은 회사가 계속 새로 생김
  PostgreSQL -->> CompanyRepository: rows
  CompanyRepository -->> Service: rows
  rect rgba(120, 120, 120, 0.12)
    Note over Service,FileService: logo_key 가 있는 alias
    Service ->> FileService: getPresignedUrls(logo_keys)
    Note right of FileService: key마다 한 번, 서버에서 서명만 계산 (S3 호출 없음)
  end
  Note right of Service: 트랜잭션 없음 (조회만)
  Service -->> Controller: CompanySearchItemDto[]
  Controller -->> Client: 200 [{ company_id, name, logo_url | null, matched_name }]
  Note right of Client: name = 공식 이름(alias), matched_name = 입력과 맞은 표기 (예: "마소" → Microsoft).<br/>원하는 회사가 없으면 입력값 그대로 저장 (POST .../graduated/info 의 company_name)
```
