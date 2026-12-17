# PATCH /api/manager/v1/school/{schoolPk}/department/{departmentPk}

CRB-43 · 학과 이름 수정 · 비활성화 · 재활성화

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

  Client ->> Guard: PATCH /api/manager/v1/school/{schoolPk}/department/{departmentPk}<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ name?, is_active? }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt pk가 양의 정수(int4 범위)가 아님
    Pipe --x Client: 400 Invalid pk
  else name이 trim 후 1~64자가 아님, is_active가 boolean이 아님
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: updateDepartment(schoolPk, departmentPk, req, manager)
  Controller ->> Service: updateDepartment(schoolPk, departmentPk, req, manager)
  alt name · is_active 둘 다 없음
    Service --x Client: 400 Nothing to update.
  end
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    opt is_active = false
      Service ->> SchoolRepository: findByPkForUpdate(schoolPk, tx)
      SchoolRepository ->> PostgreSQL: SELECT school WHERE pk = ? FOR UPDATE
      Note right of PostgreSQL: 같은 학교의 동시 비활성화를 직렬화해서<br/>활성 학과가 0개가 되지 않게 함
    end
    Service ->> DepartmentRepository: findByPkForUpdate(schoolPk, departmentPk, tx)
    DepartmentRepository ->> PostgreSQL: SELECT department WHERE pk = ? AND school_pk = ? FOR UPDATE
    PostgreSQL -->> DepartmentRepository: row (= before) | 0행
    alt 0행 (없는 학과이거나 다른 학교의 학과)
      Service --x Client: 404 Department not found.
    end
    Service ->> DepartmentRepository: update(schoolPk, departmentPk, { name?, isActive? }, tx)
    DepartmentRepository ->> PostgreSQL: UPDATE department SET ...<br/>WHERE pk = ? AND school_pk = ? RETURNING *
    PostgreSQL -->> DepartmentRepository: row (= after) | UNIQUE 위반
    alt UNIQUE (school_pk, name) 위반
      Service --x Client: 409 Department name already exists in this school.
    end
    opt is_active = false
      Service ->> DepartmentRepository: existsActiveBySchoolPk(schoolPk, tx)
      DepartmentRepository ->> PostgreSQL: SELECT pk FROM department WHERE school_pk = ? AND is_active LIMIT 1
      alt 남은 활성 학과 없음
        Service --x Client: 409 At least one active department is required.
      end
      Note right of Service: 활성 학과가 없으면 가입 중인 재학생이 프로필 단계를 끝낼 수 없음
    end
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "school_department.update", targetType: "school_department", targetId: departmentPk,<br/>before: { school_pk, name, is_active }, after: { school_pk, name, is_active } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Note right of Service: 행을 지우지 않으므로 이미 고른 학생의 프로필 · 내 정보 조회 · 커피챗 표시는 그대로.<br/>이름을 바꾸면 이전 프로필 버전의 표시 이름도 함께 바뀜 (버전 관리 안 함).<br/>비활성화 후 앱 동작: student/get-departments.md, student/post-info.md
  Service -->> Controller: DepartmentAdminDto
  Controller -->> Client: 200 { pk, school_pk, name, is_active }
```
