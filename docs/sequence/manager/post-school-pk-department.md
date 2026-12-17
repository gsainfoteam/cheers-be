# POST /api/manager/v1/school/{schoolPk}/department

CRB-43 · 학과 추가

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
  participant Controller as SchoolDepartmentController
  participant Service as SchoolDepartmentService
  participant SchoolRepository as AdminSchoolRepository
  participant DepartmentRepository as AdminDepartmentRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: POST /api/manager/v1/school/{schoolPk}/department<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ name }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt schoolPk가 양의 정수(int4 범위)가 아님
    Pipe --x Client: 400 Invalid pk
  else name이 trim 후 1~64자가 아님
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: createDepartment(schoolPk, req, manager)
  Controller ->> Service: createDepartment(schoolPk, req, manager)
  Service ->> SchoolRepository: findByPk(schoolPk)
  SchoolRepository ->> PostgreSQL: SELECT school WHERE pk = ?
  PostgreSQL -->> SchoolRepository: row | 0행
  alt 학교 없음
    Service --x Client: 404 School not found.
  end
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction) — CRB-81, flow/admin-audit.md
    Service ->> DepartmentRepository: insertIfAbsent(schoolPk, name, tx)
    DepartmentRepository ->> PostgreSQL: INSERT department (school_pk, name)<br/>ON CONFLICT (school_pk, name) DO NOTHING RETURNING *
    Note right of PostgreSQL: pk는 identity로 생성, is_active 기본값 true
    PostgreSQL -->> DepartmentRepository: row | 0행
    alt 0행 (같은 학교에 같은 이름, 비활성 학과 포함)
      Service --x Client: 409 Department name already exists in this school.
    end
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "school_department.create", targetType: "school_department", targetId: pk,<br/>after: { school_pk, name, is_active } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
  end
  Service -->> Controller: DepartmentAdminDto
  Controller -->> Client: 201 { pk, school_pk, name, is_active }
```
