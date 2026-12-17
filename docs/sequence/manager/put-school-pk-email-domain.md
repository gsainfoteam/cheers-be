# PUT /api/manager/v1/school/{schoolPk}/email-domain

CRB-43 · 학교의 허용 이메일 도메인 전체 교체 (superadmin 전용)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as ManagerGuard<br/>+ SuperAdminGuard
  participant Pipe as ValidationPipe
  participant Controller as SchoolDepartmentController
  participant Service as SchoolDepartmentService
  participant SchoolRepository as AdminSchoolRepository
  participant DomainRepository as AdminSchoolEmailDomainRepository
  participant StudentRepository as AdminStudentRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Client ->> Guard: PUT /api/manager/v1/school/{schoolPk}/email-domain<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ email_domains }
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt schoolPk가 양의 정수(int4 범위)가 아님
    Pipe --x Client: 400 Invalid pk
  else 빈 배열, 21개 이상, 형식이 도메인이 아니거나 128자 초과, 소문자 변환 후 중복
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: 항목마다 trim + 소문자 변환 (인증 이메일도 소문자로 저장해 비교)<br/>형식: 라벨(영문 소문자 · 숫자 · 하이픈, 앞뒤 하이픈 불가)을 점으로 이은 것,<br/>마지막 라벨은 영문 2자 이상. @ · 와일드카드 · 포트 · 한글 불가
  Pipe ->> Controller: replaceEmailDomains(schoolPk, req, manager)
  Controller ->> Service: replaceEmailDomains(schoolPk, req, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> SchoolRepository: findByPkForUpdate(schoolPk, tx)
    SchoolRepository ->> PostgreSQL: SELECT school WHERE pk = ? FOR UPDATE
    Note right of PostgreSQL: 같은 학교의 동시 변경을 직렬화해서<br/>학교의 도메인이 0개가 되지 않게 함
    PostgreSQL -->> SchoolRepository: row | 0행
    alt 학교 없음
      Service --x Client: 404 School not found.
    end
    Service ->> DomainRepository: findBySchoolPk(schoolPk, tx)
    DomainRepository ->> PostgreSQL: SELECT school_email_domain WHERE school_pk = ? ORDER BY pk
    PostgreSQL -->> DomainRepository: rows
    Service ->> Service: 현재 목록과 비교해 뺄 도메인 · 더할 도메인을 구함
    opt 뺄 도메인 있음
      Service ->> DomainRepository: deleteBySchoolPkAndDomains(schoolPk, 뺄 도메인, tx)
      DomainRepository ->> PostgreSQL: DELETE school_email_domain WHERE school_pk = ? AND domain IN (...)
      Note right of PostgreSQL: 검사보다 먼저 지움. 진행 중인 인증 완료(student/post-verify-code.md)는<br/>도메인 행을 FOR SHARE로 잡고 있어 DELETE가 그 커밋을 기다리므로 그 학생이 다음 검사에 보이고,<br/>이후의 인증 완료는 지워진 도메인을 보고 실패함
    end
    loop 뺄 도메인마다
      Service ->> StudentRepository: existsByEmailDomain(domain, tx)
      StudentRepository ->> PostgreSQL: SELECT 1 FROM student WHERE email LIKE '%@#lt;domain#gt;' LIMIT 1
      PostgreSQL -->> StudentRepository: 행 있음 | 없음
      alt 이 도메인으로 인증을 마친 재학생이 있음
        Service --x Client: 409 Email domain is in use by verified students: #lt;domain#gt;
        Note right of Service: rollback되어 지운 행이 되돌아감
      end
    end
    Note right of Service: 재학생의 학교는 이메일 도메인으로 정하므로 도메인이 빠지면<br/>그 학생은 학과 목록이 비고 프로필을 저장할 수 없음
    opt 더할 도메인 있음
      Service ->> DomainRepository: insertMany(schoolPk, 더할 도메인, tx)
      DomainRepository ->> PostgreSQL: INSERT school_email_domain (school_pk, domain)
      PostgreSQL -->> DomainRepository: 성공 | UNIQUE 위반
      alt UNIQUE (domain) 위반 (다른 학교의 도메인)
        Service --x Client: 409 Email domain is already used by another school.
      end
    end
    Service ->> DomainRepository: findBySchoolPk(schoolPk, tx)
    DomainRepository ->> PostgreSQL: SELECT school_email_domain WHERE school_pk = ? ORDER BY pk
    PostgreSQL -->> DomainRepository: rows (= after)
    opt 뺄 도메인 또는 더할 도메인이 있음 (바뀐 게 없으면 기록하지 않음)
      Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "school_email_domain.replace", targetType: "school_email_domain", targetId: schoolPk,<br/>before: { domains }, after: { domains } }, tx)
      AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
      Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
    end
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  Note right of Service: 인증번호를 받은 뒤 도메인이 빠진 경우는 인증번호 확인에서 거름<br/>(student/post-verify-code.md)
  Service -->> Controller: SchoolDto
  Controller -->> Client: 200 { pk, name, email_domains }
```
