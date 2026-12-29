# cheers

## Description

[tbls](https://github.com/k1LoW/tbls)로 생성한 문서입니다. 직접 고치지 말고 `.tbls.yml`이나 `drizzle/schema/`를 고친 뒤 `bun run db:docs`로 다시 생성하세요.  
  
FK는 모두 `ON DELETE NO ACTION`입니다. 부모 행을 지우기 전에 백엔드가 같은 트랜잭션에서 자식 행을 먼저 지웁니다.  
  
서비스 로직으로 지키는 규칙:  
  
- `users.type`과 `student` / `graduated` 행이 일치함. 유형은 가입 중에만 바꿀 수 있음  
- `pending` 유저는 가입 절차 API만 호출할 수 있음  
- 가입 후 · 마지막 활동 후 24시간이 지난 `pending` 유저는 스케줄러가 삭제함  
- 필수 약관은 철회할 수 없음  
- 재학생 학과는 인증한 학교 이메일 도메인의 학교 소속이어야 함  
- 학교에는 허용 이메일 도메인이 1개 이상 있어야 하고, 인증을 마친 재학생이 있는 도메인은 뺄 수 없음  
- 재학생의 `coffee_chat_contact`는 두 플래그 중 하나 이상이 true여야 함 (현업자는 둘 다 false 가능)  
- `student_profile`과 첨부는 프로필 수정 때 insert만 함. 지우는 경우는 가입 중 유형 변경과 탈퇴 처리뿐임  
- `graduated.verified_at`이 null인 현업자는 `active`여도 재학생에게 보이지 않고 커피챗 요청을 받거나 처리할 수 없음 (어드민의 명함 인증 취소)  


## Tables

| Name | Columns | Comment | Type |
| ---- | ------- | ------- | ---- |
| [public.coffee_chat_contact](public.coffee_chat_contact.md) | 7 | 커피챗 연락수단 (재학생 · 현업자 공통). 희망하지 않음 = 두 플래그 모두 false | BASE TABLE |
| [public.coffee_chat_request](public.coffee_chat_request.md) | 12 | 커피챗 요청. 같은 현업자에게 중복 요청 가능. 진행 단계(현업자 확인 → 연락처 공유 → 재학생 확인)는 처음 했을 때 시각만 기록 | BASE TABLE |
| [public.consent](public.consent.md) | 5 | 약관 버전 기준 데이터. 새 버전은 행을 수정하지 말고 어드민에서 새로 등록 (POST /api/manager/v1/consent) | BASE TABLE |
| [public.department](public.department.md) | 4 | 학과 기준 데이터. 어드민에서 추가 · 수정. 학과명이 바뀌면 같은 행의 name만 수정 (버전 관리 안 함). 학생 프로필이 참조하므로 지우지 않고 비활성화함 | BASE TABLE |
| [public.graduated_profile](public.graduated_profile.md) | 9 | 현업자 추가 정보. 알림 수단 · 공유할 연락처는 coffee_chat_contact | BASE TABLE |
| [public.graduated](public.graduated.md) | 6 | 현업자 | BASE TABLE |
| [public.notification_log](public.notification_log.md) | 16 | 이메일 · 카카오 알림톡 전송 로그 (channel로 구분). 시도마다 새 행. 실패한 행에 next_retry_at이 있으면 재시도 스케줄러가 처리하고 비움 (CRB-75). 접수된 알림톡은 결과 동기화 스케줄러가 알리고에서 카카오 최종 결과를 가져와 delivery_*에 남김 (CRB-77) | BASE TABLE |
| [public.refresh_token](public.refresh_token.md) | 4 | 리프레시 토큰 | BASE TABLE |
| [public.school](public.school.md) | 3 | 학교 기준 데이터 (seed로 pk를 고정해서 넣음) | BASE TABLE |
| [public.student_email_verification](public.student_email_verification.md) | 6 | 진행 중인 학교 이메일 인증. 학생당 1개, 재요청 시 upsert, 인증 성공 시 행 삭제 | BASE TABLE |
| [public.student_profile_attachment](public.student_profile_attachment.md) | 7 | CV · 포트폴리오. 이전 버전이 참조하므로 프로필 수정 때는 S3 파일을 지우지 않음. 행과 파일은 탈퇴 만료 처리 때 지움 | BASE TABLE |
| [public.student_profile](public.student_profile.md) | 7 | 재학생 추가 정보 버전. 수정하면 새 버전, 현재 값 = 가장 큰 version | BASE TABLE |
| [public.student](public.student.md) | 6 | 재학생 | BASE TABLE |
| [public.user_consent](public.user_consent.md) | 6 | 동의 이력. 철회하면 revoked_at 기록, 재동의는 새 행 | BASE TABLE |
| [public.user_oauth_account](public.user_oauth_account.md) | 6 | 유저에 연동된 OAuth 계정 | BASE TABLE |
| [public.users](public.users.md) | 11 | 모든 유저의 공통 정보. 유형별 정보는 student / graduated | BASE TABLE |
| [public.jwt_signing_key](public.jwt_signing_key.md) | 4 | 서버 전체에서 하나인 JWT 서명 키. replica가 각자 다른 키를 넣지 못하도록 행을 1개로 제한 | BASE TABLE |
| [public.student_email_send_log](public.student_email_send_log.md) | 5 | 학교 이메일 인증번호 전송 기록 (전송마다 새 행). 최근 24시간 전송 상한 · 누적 실패 상한에 씀. 유형을 바꾸면 student 행이 새로 만들어져 횟수가 초기화되므로 user_pk 기준 | BASE TABLE |
| [public.interest](public.interest.md) | 3 | 재학생이 고를 수 있는 고정 관심 분야 기준 데이터. 목록 수정은 어드민에서 하며(이미 저장된 student_profile.interests는 바꾸지 않음), 서버는 기동 때 읽어 메모리에 두고 쓰기 직후 · 1분마다 다시 읽음 | BASE TABLE |
| [public.admin_account](public.admin_account.md) | 5 | 어드민 페이지에 로그인할 수 있는 이메일 목록. 앱 유저(users)와 관계없음 | BASE TABLE |
| [public.admin_access_log](public.admin_access_log.md) | 5 | 어드민의 개인정보 열람 기록. insert만 함. 탈퇴 삭제(purge)를 막지 않도록 다른 테이블로 FK를 걸지 않음 | BASE TABLE |
| [public.school_email_domain](public.school_email_domain.md) | 3 | 학교 이메일 인증 시 허용 도메인. 재학생의 학교를 정하는 기준이라 한 도메인은 한 학교에만 속함. 변경은 superadmin만 할 수 있음 | BASE TABLE |
| [public.company_alias](public.company_alias.md) | 6 | 회사 (공식 이름). 현업자 목록 등 화면에는 이 이름과 로고가 나가며, 사람마다 다른 표기는 company_name에 묶임 | BASE TABLE |
| [public.company_name](public.company_name.md) | 5 | 회사 이름 표기. 회사 검색은 이 테이블만 봄 (회사 이름도 여기에 들어 있음). 한 표기는 한 회사에만 속함 | BASE TABLE |
| [public.admin_audit_log](public.admin_audit_log.md) | 8 | 어드민의 데이터 변경 기록 (변경 전 · 후 값). 변경과 같은 트랜잭션에서 insert만 함. 대상이 지워져도 남도록 다른 테이블로 FK를 걸지 않음 | BASE TABLE |
| [public.aligo_alert_state](public.aligo_alert_state.md) | 2 |  | BASE TABLE |
| [public.alimtalk_template](public.alimtalk_template.md) | 6 |  | BASE TABLE |
| [public.coffee_chat_report](public.coffee_chat_report.md) | 10 |  | BASE TABLE |
| [public.report_reason](public.report_reason.md) | 3 |  | BASE TABLE |

## Stored procedures and functions

| Name | ReturnType | Arguments | Type |
| ---- | ------- | ------- | ---- |
| public.set_limit | float4 | real | FUNCTION |
| public.show_limit | float4 |  | FUNCTION |
| public.show_trgm | _text | text | FUNCTION |
| public.similarity | float4 | text, text | FUNCTION |
| public.similarity_op | bool | text, text | FUNCTION |
| public.word_similarity | float4 | text, text | FUNCTION |
| public.word_similarity_op | bool | text, text | FUNCTION |
| public.word_similarity_commutator_op | bool | text, text | FUNCTION |
| public.similarity_dist | float4 | text, text | FUNCTION |
| public.word_similarity_dist_op | float4 | text, text | FUNCTION |
| public.word_similarity_dist_commutator_op | float4 | text, text | FUNCTION |
| public.gtrgm_in | gtrgm | cstring | FUNCTION |
| public.gtrgm_out | cstring | gtrgm | FUNCTION |
| public.gtrgm_consistent | bool | internal, text, smallint, oid, internal | FUNCTION |
| public.gtrgm_distance | float8 | internal, text, smallint, oid, internal | FUNCTION |
| public.gtrgm_compress | internal | internal | FUNCTION |
| public.gtrgm_decompress | internal | internal | FUNCTION |
| public.gtrgm_penalty | internal | internal, internal, internal | FUNCTION |
| public.gtrgm_picksplit | internal | internal, internal | FUNCTION |
| public.gtrgm_union | gtrgm | internal, internal | FUNCTION |
| public.gtrgm_same | internal | gtrgm, gtrgm, internal | FUNCTION |
| public.gin_extract_value_trgm | internal | text, internal | FUNCTION |
| public.gin_extract_query_trgm | internal | text, internal, smallint, internal, internal, internal, internal | FUNCTION |
| public.gin_trgm_consistent | bool | internal, smallint, text, integer, internal, internal, internal, internal | FUNCTION |
| public.gin_trgm_triconsistent | char | internal, smallint, text, integer, internal, internal, internal | FUNCTION |
| public.strict_word_similarity | float4 | text, text | FUNCTION |
| public.strict_word_similarity_op | bool | text, text | FUNCTION |
| public.strict_word_similarity_commutator_op | bool | text, text | FUNCTION |
| public.strict_word_similarity_dist_op | float4 | text, text | FUNCTION |
| public.strict_word_similarity_dist_commutator_op | float4 | text, text | FUNCTION |
| public.gtrgm_options | void | internal | FUNCTION |

## Enums

| Name | Values |
| ---- | ------- |
| public.admin_access_target_type | business_card, dev_user_hard_delete, user_contact |
| public.admin_account_role | admin, superadmin |
| public.attachment_kind | cv, portfolio |
| public.attachment_source | file, link |
| public.notification_channel | email, kakao_alimtalk |
| public.notification_delivery_status | delivered, failed, pending, unknown |
| public.notification_event | coffee_chat_requested, contact_shared |
| public.notification_status | failed, sent |
| public.oauth_provider | apple, google, naver |
| public.report_status | dismissed, pending, resolved |
| public.user_status | active, pending |
| public.user_type | graduated, student |

## Relations

```mermaid
erDiagram

"public.coffee_chat_contact" |o--|| "public.users" : ""
"public.coffee_chat_request" }o--|| "public.graduated" : ""
"public.coffee_chat_request" }o--|| "public.student_profile" : ""
"public.coffee_chat_request" }o--|| "public.student" : ""
"public.department" }o--|| "public.school" : ""
"public.graduated_profile" |o--|| "public.graduated" : ""
"public.graduated_profile" }o--|| "public.company_alias" : ""
"public.graduated" |o--|| "public.users" : ""
"public.notification_log" }o--|| "public.coffee_chat_request" : ""
"public.refresh_token" }o--|| "public.users" : ""
"public.student_email_verification" |o--|| "public.student" : ""
"public.student_profile_attachment" }o--|| "public.student_profile" : ""
"public.student_profile" }o--|| "public.department" : ""
"public.student_profile" }o--|| "public.student" : ""
"public.student" |o--|| "public.users" : ""
"public.user_consent" }o--|| "public.consent" : ""
"public.user_consent" }o--|| "public.users" : ""
"public.user_oauth_account" }o--|| "public.users" : ""
"public.student_email_send_log" }o--|| "public.users" : ""
"public.school_email_domain" }o--|| "public.school" : ""
"public.company_name" }o--|| "public.company_alias" : ""
"public.coffee_chat_report" }o--|| "public.coffee_chat_request" : ""
"public.coffee_chat_report" }o--|| "public.users" : ""
"public.coffee_chat_report" }o--|| "public.users" : ""
"public.coffee_chat_report" }o--|| "public.report_reason" : ""

"public.coffee_chat_contact" {
  uuid user_pk FK
  boolean kakao_enabled
  boolean email_enabled
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  varchar_20_ phone
  varchar_255_ email
}
"public.coffee_chat_request" {
  uuid *pk
  uuid graduated_pk FK
  uuid student_pk FK
  uuid student_profile_pk FK
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  timestamp_with_time_zone graduated_viewed_at
  timestamp_with_time_zone contact_shared_at
  timestamp_with_time_zone student_viewed_at
  text message
  varchar_20_ shared_phone
  varchar_255_ shared_email
}
"public.consent" {
  varchar_64_ type
  varchar_32_ version
  boolean is_required
  timestamp_with_time_zone created_at
  varchar_512_ url
}
"public.department" {
  integer *pk
  integer school_pk FK
  varchar_64_ name
  boolean is_active
}
"public.graduated_profile" {
  uuid graduated_pk FK
  varchar_32_ nickname
  varchar_128_ department
  varchar_128_ job
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  text__ hashtags
  text__ links
  integer company_alias_pk FK
}
"public.graduated" {
  uuid *pk
  uuid user_pk FK
  timestamp_with_time_zone verified_at
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  text business_card_key
}
"public.notification_log" {
  uuid *pk
  uuid coffee_chat_request_pk FK
  notification_event event
  notification_channel channel
  notification_status status
  timestamp_with_time_zone created_at
  varchar_128_ provider_message_id
  varchar_255_ recipient
  text error
  smallint attempt
  timestamp_with_time_zone next_retry_at
  notification_delivery_status delivery_status
  varchar_32_ delivery_code
  text delivery_message
  timestamp_with_time_zone delivery_reported_at
  timestamp_with_time_zone delivery_next_check_at
}
"public.refresh_token" {
  text opaque_hash
  uuid user_pk FK
  timestamp_with_time_zone expires_at
  timestamp_with_time_zone created_at
}
"public.school" {
  integer *pk
  varchar_64_ name
  varchar_128_ email_domain
}
"public.student_email_verification" {
  uuid student_pk FK
  smallint attempt_count
  varchar_64_ code
  timestamp_with_time_zone expires_at
  timestamp_with_time_zone created_at
  varchar_255_ email
}
"public.student_profile_attachment" {
  uuid *pk
  uuid profile_pk FK
  attachment_kind kind
  attachment_source source
  smallint sort_order
  text url
  varchar_255_ file_name
}
"public.student_profile" {
  uuid *pk
  uuid student_pk FK
  integer version
  integer department_pk FK
  text__ interests
  text__ activities
  timestamp_with_time_zone created_at
}
"public.student" {
  uuid *pk
  uuid user_pk FK
  varchar_255_ email
  timestamp_with_time_zone verified_at
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
}
"public.user_consent" {
  uuid *pk
  uuid user_pk FK
  varchar_64_ consent_type FK
  varchar_32_ consent_version FK
  timestamp_with_time_zone agreed_at
  timestamp_with_time_zone revoked_at
}
"public.user_oauth_account" {
  oauth_provider provider
  varchar_255_ provider_sub
  uuid user_pk FK
  timestamp_with_time_zone created_at
  timestamp_with_time_zone last_login_at
  varchar_255_ email
}
"public.users" {
  uuid *pk
  boolean is_deleted
  user_status status
  user_type type
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  timestamp_with_time_zone last_active_at
  varchar_64_ name
  varchar_255_ email
  timestamp_with_time_zone withdraw_requested_at
  varchar_2048_ picture_url
}
"public.jwt_signing_key" {
  smallint id
  text private_key
  text public_key
  timestamp_with_time_zone created_at
}
"public.student_email_send_log" {
  uuid *pk
  uuid user_pk FK
  smallint failed_attempt_count
  timestamp_with_time_zone created_at
  varchar_255_ email
}
"public.interest" {
  integer *pk
  varchar_50_ name
  integer sort_order
}
"public.admin_account" {
  uuid *pk
  varchar_64_ email
  admin_account_role role
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
}
"public.admin_access_log" {
  uuid *pk
  varchar_64_ admin_email
  admin_access_target_type target_type
  varchar_64_ target_id
  timestamp_with_time_zone created_at
}
"public.school_email_domain" {
  integer *pk
  integer school_pk FK
  varchar_128_ domain
}
"public.company_alias" {
  integer *pk
  varchar_128_ name
  text logo_key
  boolean needs_review
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
}
"public.company_name" {
  integer *pk
  integer alias_pk FK
  varchar_128_ name
  varchar_128_ normalized_name
  timestamp_with_time_zone created_at
}
"public.admin_audit_log" {
  uuid *pk
  varchar_64_ admin_email
  varchar_64_ action
  varchar_32_ target_type
  varchar_64_ target_id
  jsonb before
  jsonb after
  timestamp_with_time_zone created_at
}
"public.aligo_alert_state" {
  smallint *pk
  timestamp_with_time_zone alerted_at
}
"public.alimtalk_template" {
  notification_event event
  varchar_64_ tpl_code
  varchar_50_ title
  text message
  varchar_14_ button_name
  timestamp_with_time_zone updated_at
}
"public.coffee_chat_report" {
  uuid *pk
  uuid coffee_chat_request_pk FK
  uuid reporter_user_pk FK
  uuid reported_user_pk FK
  varchar_64_ reason_code FK
  varchar_150_ detail
  report_status status
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  varchar_500_ admin_memo
}
"public.report_reason" {
  varchar_64_ code
  varchar_100_ label
  integer sort_order
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
