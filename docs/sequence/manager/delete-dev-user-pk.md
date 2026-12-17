# DELETE /api/manager/v1/dev/user/{userPk}

CRB-72 · 개발용 회원 완전탈퇴 (superadmin 전용). 유예 없이 유저와 하위 데이터를 지워 같은 계정으로 바로 다시 가입할 수 있게 함. DEV_USER_DELETE_ENABLED=true인 환경(staging)에서만 열림

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as DevUserDeleteEnabledGuard<br/>+ ManagerGuard<br/>+ SuperAdminGuard
  participant Pipe as ParseUUIDPipe
  participant Controller as DevUserController
  participant Service as DevUserService
  participant AdminDevUserRepository
  participant AdminAccessLogRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }
  participant FileService
  participant S3

  Client ->> Guard: DELETE /api/manager/v1/dev/user/{userPk}<br/>Authorization: Bearer #lt;manager token#gt;
  alt DEV_USER_DELETE_ENABLED가 true가 아님 (기본 꺼짐)
    Guard --x Client: 404 Cannot DELETE /api/manager/v1/dev/user/{userPk}
    Note right of Guard: 매니저 가드보다 먼저 봐서 토큰 없이도 없는 경로와 같은 응답
  end
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt userPk가 UUID가 아님
    Pipe --x Client: 400 (ParseUUIDPipe 메시지)
  end
  Pipe ->> Controller: delete(userPk, manager)
  Controller ->> Service: delete(userPk, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service ->> AdminDevUserRepository: hardDelete(userPk, tx)
    AdminDevUserRepository ->> PostgreSQL: SELECT pk, type, status, name, email, ... FROM users WHERE pk = ? FOR UPDATE
    Note right of PostgreSQL: 로그인 · 탈퇴 요청 · 탈퇴 만료 처리와 같은 유저 행 잠금으로 직렬화
    alt 유저 없음
      AdminDevUserRepository -->> Service: null
      Service --x Client: 404 User not found
    end
    AdminDevUserRepository ->> PostgreSQL: SELECT pk FROM student WHERE user_pk = ?<br/>SELECT pk FROM graduated WHERE user_pk = ?
    Note right of PostgreSQL: 유형을 바꾼 유저는 student · graduated 행이 둘 다 있을 수 있어 type과 상관없이 둘 다 지움
    AdminDevUserRepository ->> PostgreSQL: DELETE notification_log WHERE coffee_chat_request_pk IN<br/>(이 유저가 보냈거나 받은 coffee_chat_request)
    AdminDevUserRepository ->> PostgreSQL: DELETE coffee_chat_request<br/>WHERE student_pk IN (?) OR graduated_pk IN (?)
    Note right of PostgreSQL: 상대방 쪽 요청 기록도 같이 사라짐 (개발용이라 허용)
    AdminDevUserRepository ->> PostgreSQL: DELETE student_profile_attachment<br/>WHERE profile_pk IN (이 학생의 student_profile)<br/>RETURNING source, url
    AdminDevUserRepository ->> PostgreSQL: DELETE student_profile, student_email_verification<br/>WHERE student_pk IN (?)<br/>DELETE student WHERE user_pk = ?
    AdminDevUserRepository ->> PostgreSQL: DELETE graduated_profile WHERE graduated_pk IN (?)<br/>DELETE graduated WHERE user_pk = ? RETURNING business_card_key
    AdminDevUserRepository ->> PostgreSQL: DELETE user_consent, user_oauth_account, refresh_token,<br/>coffee_chat_contact, student_email_send_log WHERE user_pk = ?
    AdminDevUserRepository ->> PostgreSQL: DELETE users WHERE pk = ?
    Note right of PostgreSQL: FK가 모두 NO ACTION이라 자식 테이블부터 지움.<br/>user_oauth_account가 지워져 같은 Google 계정으로 새로 가입됨
    AdminDevUserRepository -->> Service: { user (지우기 전 행), studentPks, graduatedPks,<br/>fileKeys (명함 key + source = file인 첨부 url) }
    Service ->> AdminAccessLogRepository: insert({ adminEmail, targetType: "dev_user_hard_delete", targetId: userPk }, tx)
    AdminAccessLogRepository ->> PostgreSQL: INSERT admin_access_log
    Note right of PostgreSQL: admin_access_log는 users로 FK가 없어 지운 유저 pk를 그대로 남길 수 있음.<br/>기록 저장이 실패하면 삭제도 rollback
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "dev_user.hard_delete", targetType: "user", targetId: userPk,<br/>before: { type, status, name, email, ..., student_pks, graduated_pks } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of PostgreSQL: CRB-81, flow/admin-audit.md. 개발용 API(prod에는 없음)라 이름 · 이메일까지 지운 행을 그대로 남김.<br/>접근 로그는 기존대로 같이 기록. 기록이 실패하면 삭제도 rollback
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
  loop fileKeys (커밋 뒤, 동시에)
    Service ->> FileService: deleteFileQuietly(key)
    FileService ->> S3: DeleteObject
    alt S3 삭제 실패
      FileService ->> FileService: 경고 로그만 남김
      Note right of FileService: DB에 참조가 없으므로 다음 고아 파일 정리가 지움<br/>(flow/s3-orphan-cleanup.md, S3_ORPHAN_DELETE_ENABLED=true일 때)
    end
  end
  Note right of Service: 탈퇴 만료 처리(flow/withdrawal-purge.md)와 같은 방식: DB를 먼저 커밋하고 파일은 나중에 지움.<br/>tmp/에 올리고 확정하지 않은 파일은 DB에 없어 S3 lifecycle에 맡김
  Service ->> Service: 로그 (user pk, manager pk, 지운 파일 수)
  Service -->> Controller: BaseResultDto.OK
  Controller -->> Client: 200 { result: "OK" }
```
