# POST /api/v1/user/student/info

CRB-31, CRB-52, CRB-38, CRB-43 · 재학생 추가 정보 저장 · 수정 (바뀌었을 때만 새 버전), 이름은 첫 저장 때 입력 후 수정 불가, 연락 설정, 가입 완료 시 토큰 재발급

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
  participant Controller as StudentController
  participant Service as StudentService
  participant FileService
  participant AuthService
  participant UserRepository
  participant StudentRepository
  participant DepartmentRepository
  participant ProfileRepository as StudentProfileRepository
  participant AttachmentRepository as StudentProfileAttachmentRepository
  participant ContactRepository as CoffeeChatContactRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Client ->> Guard: POST /api/v1/user/student/info<br/>Authorization: Bearer #lt;access token#gt;<br/>{ name?, department_id, interests, activities?, attachments?, contact }
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "profile", allowActive: true })<br/>pending: next_step = profile 일 때만 / active: 항상 통과 (마이페이지 수정)<br/>@UserTypes("student")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch / User type not allowed
  Guard ->> Pipe: 통과
  alt body 검증 실패
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Note right of Pipe: name 1~64자 / department_id 정수<br/>interests(string[]) 1~20개 / activities 0~20개: 항목마다 trim 후 1~50자, 중복 불가<br/>interests 는 GET /interests 목록 밖의 값(사용자가 직접 입력)도 받음<br/>attachments 최대 10개: kind cv | portfolio, source link | file<br/>link: url http(s) 2048자 이하<br/>file: key 1024자 이하, file_name 1~255자<br/>contact: email_enabled · kakao_enabled boolean, email 형식,<br/>phone 은 "-" · 공백 제거 후 01로 시작하는 10~11자리
  Pipe ->> Controller: saveInfo(req, user)
  Controller ->> Service: saveInfo(userPk, req)
  alt contact.email_enabled = false 이고 kakao_enabled = false
    Service --x Client: 400 At least one contact method is required
  else email_enabled 인데 contact.email 없음
    Service --x Client: 400 Contact email is required
  else kakao_enabled 인데 contact.phone 없음
    Service --x Client: 400 Contact phone is required
  end
  Note right of Service: 재학생은 "희망하지 않음"(둘 다 false)을 고를 수 없음
  Service ->> Service: classifyFileKeys(userPk, attachments)
  alt link 인데 key 또는 file_name 이 있음
    Service --x Client: 400 Link attachment cannot have a file
  else 같은 file key 를 두 번 보냄
    Service --x Client: 400 Duplicate file key
  else file key 가 tmp/attachment/#lt;내 userPk#gt;/ 도 attachment/#lt;내 userPk#gt;/ 도 아님
    Service --x Client: 400 Invalid file key
  end
  Note right of Service: 내 정보 조회의 첨부를 그대로 보낼 수 있게 null 은 없는 값으로 보고,<br/>file 의 url(presigned)은 무시. 남의 key · 다른 용도의 key 는 여기서 걸러져 S3 를 부르지 않음
  opt tmp/ key 가 있음 (새로 올린 파일)
    rect rgba(120, 120, 120, 0.12)
      Note over Client,PostgreSQL: 사전 검사 (잠금 없음) — findCurrentForSave(userPk, department_id, 기존 key)
      Service ->> StudentRepository: findByUserPkWithLatestProfile(userPk)
      Service ->> DepartmentRepository: findByPkAndEmailDomain(department_id, student.email 의 @ 뒤)
      alt 재학생 행 없음
        Service --x Client: 403 User type not allowed
      else student.email 없음
        Service --x Client: 404 Verified student email not found
      else 없는 학과이거나 다른 학교의 학과
        Service --x Client: 400 Department does not belong to your school
      else 비활성 학과이고 현재 프로필의 학과가 아님
        Service --x Client: 400 Department is no longer available
      else 기존 key 가 내 현재 첨부가 아님
        Service --x Client: 400 Invalid file key
      end
    end
    Note right of Service: S3 이동은 되돌리지 않으므로 실패할 요청이면 옮기기 전에 거름. 트랜잭션 안에서 다시 검사
    loop tmp/ key 마다 (순서대로)
      Service ->> FileService: confirmUpload(userPk, "attachment", key)
      Note over FileService,S3: ref: 확정 — flow/file-upload.md 2번<br/>400 Invalid file key / File not uploaded / Uploaded file does not match the policy
      FileService -->> Service: 최종 key (attachment/#lt;userPk#gt;/#lt;uuid#gt;.pdf)
    end
  end
  Note right of Service: S3 확인 · 이동은 트랜잭션 밖에서 먼저 해서 DB 행 잠금을 S3 호출 동안 잡지 않음<br/>(graduated/post-verify-business-card.md 과 같은 순서)<br/>뒤쪽 파일이 실패하면 앞쪽 파일은 이미 이동된 채 남음 (정리는 flow/s3-orphan-cleanup.md)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> UserRepository: findByPkForUpdate(userPk, tx)
    UserRepository ->> PostgreSQL: SELECT users WHERE pk = ? AND is_deleted = false<br/>AND withdraw_requested_at IS NULL FOR UPDATE
    PostgreSQL -->> UserRepository: row
    UserRepository -->> Service: user | null
    alt 유저 없음 (가드 통과 직후 탈퇴 요청)
      Service --x Client: 401 User not found
    end
    Note right of Service: 같은 유저의 동시 저장을 직렬화해서 같은 version 을 두 번 insert 하지 않게 하고,<br/>가입 완료(pending → active) 여부를 잠근 행 기준으로 판단
    alt user.name = null 이고 요청에 name 없음
      Service --x Client: 400 Name is required
    end
    Note right of Service: OAuth 에서 이름을 받지 않으므로 가입 중에는 항상 null → 첫 저장에 필수
    Service ->> StudentRepository: findByUserPkWithLatestProfile(userPk, tx)
    StudentRepository ->> PostgreSQL: SELECT student + 가장 큰 version 의 student_profile<br/>+ 학과 + 첨부(sort_order 순)
    PostgreSQL -->> StudentRepository: row
    StudentRepository -->> Service: { student, latest | null } | null
    alt 재학생 행 없음 (가드 통과 뒤 다른 기기에서 현업자로 유형 변경)
      Service --x Client: 403 User type not allowed
    else student.email 없음
      Service --x Client: 404 Verified student email not found
    end
    Service ->> DepartmentRepository: findByPkAndEmailDomain(department_id, student.email 의 @ 뒤, tx)
    DepartmentRepository ->> PostgreSQL: SELECT d.* FROM department d JOIN school_email_domain sd ON sd.school_pk = d.school_pk<br/>WHERE d.pk = ? AND sd.domain = ?
    PostgreSQL -->> DepartmentRepository: row
    DepartmentRepository -->> Service: department | null
    alt 없는 학과이거나 다른 학교의 학과
      Service --x Client: 400 Department does not belong to your school
    else 비활성 학과이고 latest 의 학과가 아님 (새로 고를 수 없음)
      Service --x Client: 400 Department is no longer available
    end
    Note right of Service: 이미 고른 학과가 비활성화돼도 학과를 그대로 두고 다른 항목을 수정할 수 있음
    Service ->> Service: tmp/ 가 아닌 file key 가 latest.attachments 의 file key 중 하나인지 확인
    alt 내 현재 첨부가 아닌 key (이미 지나간 버전의 파일 · 임의 key)
      Service --x Client: 400 Invalid file key
    end
    Note right of Service: 마이페이지에서 다른 항목만 고칠 때 기존 파일을 유지하는 방법:<br/>GET /api/v1/user/info 가 내려주는 file 첨부의 key 를 그대로 다시 보냄<br/>(그래서 AttachmentDto 에 key 를 추가 — get-info.md)<br/>이 경우 새 파일이 없으니 key · file_name 이 같으면 "바뀐 내용 없음"
    alt latest = null (첫 저장) 또는 학과 · interests · activities · attachments 중 하나라도 다름
      Note right of Service: 비교 기준: interests · attachments 는 순서까지 같아야 같음,<br/>activities 는 없음 = 빈 배열, attachment 는 kind · source · url(file 이면 최종 key) · file_name<br/>방금 확정한 파일은 key 가 새로 만들어지므로 항상 "다름" → 새 버전
      Service ->> ProfileRepository: insert({ studentPk, version: (latest?.version ?? 0) + 1,<br/>departmentPk, interests, activities }, tx)
      ProfileRepository ->> PostgreSQL: INSERT student_profile RETURNING pk
      Note right of PostgreSQL: UNIQUE (student_pk, version)
      opt attachments 있음
        Service ->> AttachmentRepository: insertMany(profilePk, attachments, tx)
        AttachmentRepository ->> PostgreSQL: INSERT student_profile_attachment<br/>(sort_order = 배열 순서, file: url = 최종 key + file_name)
      end
    else 바뀐 내용 없음
      Note over Service: 새 버전을 만들지 않음
    end
    Note right of Service: 이전 버전은 커피챗 요청이 참조하므로 수정 · 삭제하지 않음
    Service ->> ContactRepository: upsert(toContactRow(userPk, contact), tx)
    ContactRepository ->> PostgreSQL: INSERT coffee_chat_contact ...<br/>ON CONFLICT (user_pk) DO UPDATE SET ..., updated_at = now()
    Note right of PostgreSQL: 연락 설정은 버전 관리 안 함.<br/>끈 방법의 email / phone은 보내도 null로 저장.<br/>CHECK(kakao → phone, email → email)
    opt user.name = null
      Service ->> UserRepository: fillName(userPk, name, tx)
      UserRepository ->> PostgreSQL: UPDATE users SET name = COALESCE(name, ?)
      Note right of PostgreSQL: 한 번 저장한 이름은 수정 불가 (이후 보낸 name 은 무시)
    end
    opt user.status = pending (이번 호출로 가입 완료)
      Service ->> UserRepository: activate(userPk, tx)
      UserRepository ->> PostgreSQL: UPDATE users SET status = 'active', updated_at = now()
      Service ->> AuthService: issueTokens({ ...user, status: "active" }, tx)
      AuthService ->> PostgreSQL: INSERT refresh_token, UPDATE users.last_active_at
      AuthService -->> Service: { accessToken, refreshToken }
      Note right of AuthService: 기존 refresh token 은 폐기하지 않음 (갱신 때 DB 의 status 로<br/>클레임을 다시 만듦). 클라이언트는 새 토큰으로 교체
    end
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  opt 트랜잭션 실패 (위 확정으로 최종 경로에 옮긴 새 파일이 있었음)
    Note over Service,S3: 새 파일을 지우지 않고 남김 (정리는 flow/s3-orphan-cleanup.md).<br/>COMMIT 직후 연결이 끊겨 예외가 나면 DB 는 커밋됐는데 파일만 지워지는 문제(CRB-32 리뷰 4번)를 피하려는 선택.<br/>같은 요청을 다시 보내려면 새 업로드 URL 이 필요 (tmp/ 원본은 이미 이동됨)
  end
  Note over Service,S3: 이전 버전이 같은 파일을 참조할 수 있어 파일을 바꾸거나 첨부를 지워도 S3 파일은 지우지 않음
  alt 가입 완료
    Service -->> Controller: { result: "OK", access_token, refresh_token }
    Controller -->> Client: 201 { result: "OK", access_token, refresh_token }
  else 마이페이지 수정 (이미 active)
    Service -->> Controller: BaseResultDto.OK
    Controller -->> Client: 201 { result: "OK" }
  end
```
