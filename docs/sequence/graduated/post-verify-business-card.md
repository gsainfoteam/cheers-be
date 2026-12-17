# POST /api/v1/user/graduated/verify/business-card

CRB-32 · 명함 사진 등록 = 즉시 인증. 다시 등록하면 이전 명함을 대체 (가입 후 마이페이지에서도)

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
  participant Controller as GraduatedController
  participant Service as GraduatedService
  participant FileService
  participant UserRepository
  participant GraduatedRepository
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Client ->> Guard: POST /api/v1/user/graduated/verify/business-card<br/>Authorization: Bearer #lt;access token#gt;<br/>{ key }
  Note over Client,Guard: ref: SignupStepGuard → UserTypeGuard — flow/auth-guards.md<br/>@SignupStep({ step: "verify", allowActive: true })<br/>pending: next_step = verify 일 때만 (현업자는 가입 중 verify 단계가 없어 사실상 호출 불가, CRB-107) / active: 항상 통과 (마이페이지 명함 교체, 인증 취소 후 재업로드)<br/>@UserTypes("graduated")<br/>401 Missing access token / Token expired / Invalid token / User not found<br/>403 Signup step mismatch / User type not allowed
  Guard ->> Pipe: 통과
  alt body 검증 실패 (key 없음 · 빈 문자열 · 문자열 아님 · 512자 초과)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: verifyBusinessCard(req, user)
  Controller ->> Service: verifyBusinessCard(userPk, key)
  Service ->> FileService: confirmUpload(userPk, "business_card", key)
  Note over FileService,S3: ref: flow/file-upload.md (2. 확정)<br/>key 가 tmp/business-card/#lt;userPk#gt;/ 아래인지 → HEAD → 크기 · magic bytes 확인<br/>→ tmp/ 밖으로 CopyObject → tmp 삭제
  alt key 가 내 것이 아님
    FileService --x Client: 400 Invalid file key
  else 업로드되지 않음
    FileService --x Client: 400 File not uploaded
  else 크기 초과 또는 실제 내용이 jpg · png · heic · heif 가 아님 (tmp 파일은 삭제)
    FileService --x Client: 400 Uploaded file does not match the policy
  end
  FileService -->> Service: 최종 key (business-card/#lt;userPk#gt;/...)
  Note right of Service: S3 호출은 트랜잭션 밖에서 먼저 함.<br/>DB 잠금을 S3 응답 시간만큼 잡지 않기 위해
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> UserRepository: findByPkForUpdate(userPk, tx)
    UserRepository ->> PostgreSQL: SELECT users WHERE pk = ? AND is_deleted = false<br/>AND withdraw_requested_at IS NULL FOR UPDATE
    PostgreSQL -->> UserRepository: row
    UserRepository -->> Service: user | null
    Note right of Service: 같은 유저의 로그인(가입 중 유형 변경 → graduated 삭제) · 탈퇴 요청 ·<br/>다른 기기의 동시 명함 등록과 직렬화. 이전 명함 key 를 잠근 상태에서 읽음
    alt 유저 없음 (가드 통과 직후 탈퇴 요청)
      Service --x Client: 401 User not found
    end
    Service ->> GraduatedRepository: findByUserPk(userPk, tx)
    GraduatedRepository ->> PostgreSQL: SELECT graduated WHERE user_pk = ?
    PostgreSQL -->> GraduatedRepository: row
    GraduatedRepository -->> Service: graduated | null
    alt graduated 없음 (가드 통과 직후 다른 기기에서 재학생으로 유형 변경)
      Service --x Client: 403 User type not allowed
    end
    Service ->> GraduatedRepository: updateBusinessCard(graduated.pk, 최종 key, tx)
    GraduatedRepository ->> PostgreSQL: UPDATE graduated SET business_card_key = ?,<br/>verified_at = now(), updated_at = now() WHERE pk = ?
    Note right of PostgreSQL: 별도 검수 없이 즉시 인증. 다시 등록하면 verified_at 도 새 시각으로
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  alt 트랜잭션 실패 (401 · 403 포함)
    Note right of Service: 새 파일을 지우지 않고 남김 (재학생 첨부와 같은 방식).<br/>COMMIT 직후 연결이 끊겨 예외가 나면 DB 는 커밋됐는데 파일만 지워지기 때문.<br/>참조가 없는 파일은 flow/s3-orphan-cleanup.md 이 정리.<br/>같은 key 로 다시 보내면 tmp/ 원본이 이미 이동돼 400 File not uploaded (새 업로드 URL 필요)
    Service --x Client: 원래 예외 (401 / 403 / 500)
  end
  opt 이전 명함 key 있음 (재등록. 인증 취소 뒤에는 key가 NULL이라 해당 없음: 취소된 파일은 고아 파일 정리가 지움)
    Service ->> FileService: deleteFileQuietly(이전 key)
    FileService ->> S3: DeleteObject
    Note right of Service: 커밋 뒤에 지움 (탈퇴 만료 처리와 같은 방식).<br/>실패해도 DB 는 새 key 를 가리키므로 로그만 남기고 성공 응답
  end
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 201 { result: "OK" }
  Note right of Client: 가입 중이면 다음 단계는 next_step = profile. 인증 취소 후 재업로드한 active 현업자는 바로 next_step = null<br/>(POST /api/v1/user/graduated/info)
```
