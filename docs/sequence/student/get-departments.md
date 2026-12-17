# GET /api/v1/user/student/departments

CRB-31, CRB-43 · 인증한 이메일 도메인의 학교 학과 목록 (비활성 학과 제외)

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
  participant Controller as StudentController
  participant Service as StudentService
  participant StudentRepository
  participant DepartmentRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: GET /api/v1/user/student/departments<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "profile", allowActive: true })<br/>pending: next_step = profile 일 때만 (이메일 인증 이후) / active: 항상 통과 (마이페이지 수정)<br/>@UserTypes("student")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch / User type not allowed
  Guard ->> Controller: getDepartments(user)
  Controller ->> Service: getDepartments(userPk)
  Service ->> StudentRepository: findByUserPk(userPk)
  StudentRepository ->> PostgreSQL: SELECT student WHERE user_pk = ?
  PostgreSQL -->> StudentRepository: row
  StudentRepository -->> Service: student | null
  alt 재학생 행 없음 (가드 통과 뒤 다른 기기에서 현업자로 유형 변경)
    Service --x Client: 403 User type not allowed
  end
  alt student.email 없음
    Service --x Client: 404 Verified student email not found
  end
  Note right of Service: 정상 흐름에서는 항상 있음<br/>(profile 단계 = verified_at 있음, active = 인증 완료)
  Service ->> DepartmentRepository: findByEmailDomain(student.email 의 @ 뒤)
  DepartmentRepository ->> PostgreSQL: SELECT d.pk, d.name FROM department d<br/>JOIN school_email_domain sd ON sd.school_pk = d.school_pk<br/>WHERE sd.domain = ? AND d.is_active ORDER BY d.pk
  PostgreSQL -->> DepartmentRepository: rows
  DepartmentRepository -->> Service: { pk, name }[]
  Note right of DepartmentRepository: 비활성 학과는 숨김. 이미 고른 학생의 현재 학과는 GET /api/v1/user/info로 표시.<br/>인증을 마친 재학생이 있는 도메인은 어드민에서 뺄 수 없음 (manager/put-school-pk-email-domain.md)
  Service -->> Controller: { departments: [{ id, name }] }
  Controller -->> Client: 200 { departments: [{ id, name }] }
```
