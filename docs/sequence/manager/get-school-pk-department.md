# GET /api/manager/v1/school/{schoolPk}/department

CRB-43 · 학교별 학과 목록 (비활성 학과 포함)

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
  participant Pipe as ParsePkPipe
  participant Controller as SchoolDepartmentController
  participant Service as SchoolDepartmentService
  participant SchoolRepository as AdminSchoolRepository
  participant DepartmentRepository as AdminDepartmentRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/manager/v1/school/{schoolPk}/department<br/>Authorization: Bearer #lt;manager token#gt;
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt schoolPk가 양의 정수(int4 범위)가 아님
    Pipe --x Client: 400 Invalid pk
  end
  Pipe ->> Controller: listDepartments(schoolPk)
  Controller ->> Service: listDepartments(schoolPk)
  Service ->> SchoolRepository: findByPk(schoolPk)
  SchoolRepository ->> PostgreSQL: SELECT school WHERE pk = ?
  PostgreSQL -->> SchoolRepository: row | 0행
  alt 학교 없음
    Service --x Client: 404 School not found.
  end
  Service ->> DepartmentRepository: findBySchoolPk(schoolPk)
  DepartmentRepository ->> PostgreSQL: SELECT department WHERE school_pk = ? ORDER BY pk
  PostgreSQL -->> DepartmentRepository: rows
  Note right of DepartmentRepository: 앱 API와 달리 비활성 학과도 포함
  Service -->> Controller: DepartmentAdminDto[]
  Controller -->> Client: 200 [{ pk, school_pk, name, is_active }]
```
