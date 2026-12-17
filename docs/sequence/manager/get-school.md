# GET /api/manager/v1/school

CRB-43 · 학교 목록과 학교별 허용 이메일 도메인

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
  participant Controller as SchoolDepartmentController
  participant Service as SchoolDepartmentService
  participant SchoolRepository as AdminSchoolRepository
  participant DomainRepository as AdminSchoolEmailDomainRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/school<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Controller: listSchools()
  Controller ->> Service: listSchools()
  par 동시에 조회
    Service ->> SchoolRepository: findAll()
    SchoolRepository ->> PostgreSQL: SELECT school ORDER BY pk
    PostgreSQL -->> SchoolRepository: rows
  and
    Service ->> DomainRepository: findAll()
    DomainRepository ->> PostgreSQL: SELECT school_email_domain ORDER BY pk
    PostgreSQL -->> DomainRepository: rows
  end
  Service ->> Service: 학교별로 도메인을 묶음
  Service -->> Controller: SchoolDto[]
  Controller -->> Client: 200 [{ pk, name, email_domains }]
```
