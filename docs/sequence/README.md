# API 시퀀스 다이어그램

각 API의 처리 흐름(가드, 요청 검증, 트랜잭션, 외부 호출, 비동기 알림, 에러 분기)을 Mermaid 시퀀스 다이어그램으로 남깁니다. 기준은 명세가 아니라 **실제 구현**입니다.

## 목록

| 파일                                                                                                                               | 내용                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [flow/auth-guards.md](flow/auth-guards.md)                                                                                         | 공통 인증 · 가입 단계 · 유형 가드                                        |
| [flow/graduated-signup-auto-verify.md](flow/graduated-signup-auto-verify.md)                                                       | 현업자 가입: 명함 인증 단계 생략, 가입 완료 시 자동 인증 (CRB-107)       |
| [flow/withdrawal-purge.md](flow/withdrawal-purge.md)                                                                               | 스케줄러: 탈퇴 유예기간 만료 처리                                        |
| [flow/cleanup-schedulers.md](flow/cleanup-schedulers.md)                                                                           | 스케줄러: 미완료 가입 · 만료 인증 데이터 정리                            |
| [flow/s3-orphan-cleanup.md](flow/s3-orphan-cleanup.md)                                                                             | 스케줄러: DB에서 참조하지 않는 S3 파일 정리                              |
| [flow/notification-retry.md](flow/notification-retry.md)                                                                           | 스케줄러: 커피챗 알림 재시도                                             |
| [flow/notification-delivery-sync.md](flow/notification-delivery-sync.md)                                                           | 스케줄러: 알림톡 최종 결과 동기화                                        |
| [flow/file-upload.md](flow/file-upload.md)                                                                                         | 파일 업로드 · 확정 · 조회 · 삭제                                         |
| [flow/jwt-signing-key-bootstrap.md](flow/jwt-signing-key-bootstrap.md)                                                             | 서버 기동 시 JWT 서명 키 로드 · 생성                                     |
| [flow/interest-cache-bootstrap.md](flow/interest-cache-bootstrap.md)                                                               | 관심 분야 메모리 캐시 (기동 로드 · 1분 주기 갱신)                        |
| [flow/k8s-probes.md](flow/k8s-probes.md)                                                                                           | K8s probe와 DB 장애 시 동작                                              |
| [flow/observability.md](flow/observability.md)                                                                                     | metrics 수집과 trace 전송                                                |
| [flow/admin-login.md](flow/admin-login.md)                                                                                         | 어드민 화면 로그인 (PKCE)                                                |
| [flow/admin-audit.md](flow/admin-audit.md)                                                                                         | 어드민 감사 로그 기록 (변경 전 · 후 값, 같은 트랜잭션)                   |
| [flow/alimtalk-template-lookup.md](flow/alimtalk-template-lookup.md)                                                               | 알림톡 발송 시 DB 템플릿 조회 (캐시)                                     |
| [flow/coffee-chat-notification-recipient-marker.md](flow/coffee-chat-notification-recipient-marker.md)                             | 커피챗 요청 알림의 선배 수신자 유형 marker                               |
| [flow/aligo-low-balance-alert.md](flow/aligo-low-balance-alert.md)                                                                 | 알리고 잔여량 부족 Slack 알림 스케줄러                                   |
| [flow/manager-guards.md](flow/manager-guards.md)                                                                                   | 매니저 가드                                                              |
| [flow/admin-company-logo-preview.md](flow/admin-company-logo-preview.md)                                                           | 어드민 회사 로고 수정 후 사원증 미리보기 (화면 안, 새 API 없음)          |
| [flow/swagger-dto-inheritance.md](flow/swagger-dto-inheritance.md)                                                                 | Swagger 문서: DTO 상속과 필드 타입 재정의 (새 API 없음)                  |
| [health/get-health.md](health/get-health.md)                                                                                       | `GET /health`                                                            |
| [health/get-health-ready.md](health/get-health-ready.md)                                                                           | `GET /health/ready`                                                      |
| [user/post-oauth-login.md](user/post-oauth-login.md)                                                                               | `POST /api/v1/user/oauth/login`                                          |
| [user/post-refresh.md](user/post-refresh.md)                                                                                       | `POST /api/v1/user/refresh`                                              |
| [user/get-info.md](user/get-info.md)                                                                                               | `GET /api/v1/user/info`                                                  |
| [user/post-logout.md](user/post-logout.md)                                                                                         | `POST /api/v1/user/logout`                                               |
| [user/post-withdraw.md](user/post-withdraw.md)                                                                                     | `POST /api/v1/user/withdraw`                                             |
| [consent/get-consent-list.md](consent/get-consent-list.md)                                                                         | `GET /api/v1/user/consent/list`                                          |
| [consent/post-consent.md](consent/post-consent.md)                                                                                 | `POST /api/v1/user/consent`                                              |
| [student/post-verify-send-code.md](student/post-verify-send-code.md)                                                               | `POST /api/v1/user/student/verify/send-code`                             |
| [student/post-verify-code.md](student/post-verify-code.md)                                                                         | `POST /api/v1/user/student/verify/code`                                  |
| [student/get-departments.md](student/get-departments.md)                                                                           | `GET /api/v1/user/student/departments`                                   |
| [student/get-interests.md](student/get-interests.md)                                                                               | `GET /api/v1/user/student/interests`                                     |
| [student/post-info.md](student/post-info.md)                                                                                       | `POST /api/v1/user/student/info`                                         |
| [file/post-business-card-upload-url.md](file/post-business-card-upload-url.md)                                                     | `POST /api/v1/file/business-card/upload-url`                             |
| [file/post-attachment-upload-url.md](file/post-attachment-upload-url.md)                                                           | `POST /api/v1/file/attachment/upload-url`                                |
| [graduated/post-verify-business-card.md](graduated/post-verify-business-card.md)                                                   | `POST /api/v1/user/graduated/verify/business-card`                       |
| [graduated/post-info.md](graduated/post-info.md)                                                                                   | `POST /api/v1/user/graduated/info`                                       |
| [graduated/get-nickname-check.md](graduated/get-nickname-check.md)                                                                 | `GET /api/v1/user/graduated/nickname/check`                              |
| [company/get-company.md](company/get-company.md)                                                                                   | `GET /api/v1/company`                                                    |
| [cheers/get-cheers.md](cheers/get-cheers.md)                                                                                       | `GET /api/v1/cheers`                                                     |
| [cheers/post-cheers-request.md](cheers/post-cheers-request.md)                                                                     | `POST /api/v1/cheers/request`                                            |
| [cheers/get-cheers-sent.md](cheers/get-cheers-sent.md)                                                                             | `GET /api/v1/cheers/sent`                                                |
| [cheers/get-cheers-sent-id.md](cheers/get-cheers-sent-id.md)                                                                       | `GET /api/v1/cheers/sent/{id}`                                           |
| [cheers/get-cheers-received.md](cheers/get-cheers-received.md)                                                                     | `GET /api/v1/cheers/received`                                            |
| [cheers/get-cheers-received-id.md](cheers/get-cheers-received-id.md)                                                               | `GET /api/v1/cheers/received/{id}`                                       |
| [cheers/post-cheers-received-id-share-contact.md](cheers/post-cheers-received-id-share-contact.md)                                 | `POST /api/v1/cheers/received/{id}/share-contact`                        |
| [cheers/post-cheers-sent-id-report.md](cheers/post-cheers-sent-id-report.md)                                                       | `POST /api/v1/cheers/sent/{id}/report`                                   |
| [cheers/post-cheers-received-id-report.md](cheers/post-cheers-received-id-report.md)                                               | `POST /api/v1/cheers/received/{id}/report`                               |
| [cheers/get-cheers-report-reasons.md](cheers/get-cheers-report-reasons.md)                                                         | `GET /api/v1/cheers/report-reasons`                                      |
| [manager/post-auth-login.md](manager/post-auth-login.md)                                                                           | `POST /api/manager/v1/auth/login`                                        |
| [manager/get-auth-me.md](manager/get-auth-me.md)                                                                                   | `GET /api/manager/v1/auth/me`                                            |
| [manager/get-admin-account.md](manager/get-admin-account.md)                                                                       | `GET /api/manager/v1/admin-account`                                      |
| [manager/post-admin-account.md](manager/post-admin-account.md)                                                                     | `POST /api/manager/v1/admin-account`                                     |
| [manager/patch-admin-account-pk.md](manager/patch-admin-account-pk.md)                                                             | `PATCH /api/manager/v1/admin-account/{pk}`                               |
| [manager/delete-admin-account-pk.md](manager/delete-admin-account-pk.md)                                                           | `DELETE /api/manager/v1/admin-account/{pk}`                              |
| [manager/get-audit-log.md](manager/get-audit-log.md)                                                                               | `GET /api/manager/v1/audit-log`                                          |
| [manager/get-dashboard-coffee-chat.md](manager/get-dashboard-coffee-chat.md)                                                       | `GET /api/manager/v1/dashboard/coffee-chat`                              |
| [manager/get-dashboard-member.md](manager/get-dashboard-member.md)                                                                 | `GET /api/manager/v1/dashboard/member`                                   |
| [manager/get-dashboard-demand.md](manager/get-dashboard-demand.md)                                                                 | `GET /api/manager/v1/dashboard/demand`                                   |
| [manager/get-dashboard-todo.md](manager/get-dashboard-todo.md)                                                                     | `GET /api/manager/v1/dashboard/todo`                                     |
| [manager/get-dashboard-coffee-chat-trend.md](manager/get-dashboard-coffee-chat-trend.md)                                           | `GET /api/manager/v1/dashboard/coffee-chat/trend`                        |
| [manager/get-dashboard-coffee-chat-message.md](manager/get-dashboard-coffee-chat-message.md)                                       | `GET /api/manager/v1/dashboard/coffee-chat/message`                      |
| [manager/get-dashboard-member-signup-trend.md](manager/get-dashboard-member-signup-trend.md)                                       | `GET /api/manager/v1/dashboard/member/signup-trend`                      |
| [manager/get-access-log.md](manager/get-access-log.md)                                                                             | `GET /api/manager/v1/access-log`                                         |
| [manager/get-user.md](manager/get-user.md)                                                                                         | `GET /api/manager/v1/user`                                               |
| [manager/get-user-pk.md](manager/get-user-pk.md)                                                                                   | `GET /api/manager/v1/user/{pk}`                                          |
| [manager/get-user-pk-contact.md](manager/get-user-pk-contact.md)                                                                   | `GET /api/manager/v1/user/{pk}/contact`                                  |
| [manager/get-business-card.md](manager/get-business-card.md)                                                                       | `GET /api/manager/v1/business-card`                                      |
| [manager/get-business-card-graduated-pk.md](manager/get-business-card-graduated-pk.md)                                             | `GET /api/manager/v1/business-card/{graduatedPk}`                        |
| [manager/post-business-card-graduated-pk-cancel-verification.md](manager/post-business-card-graduated-pk-cancel-verification.md)   | `POST /api/manager/v1/business-card/{graduatedPk}/cancel-verification`   |
| [manager/get-consent.md](manager/get-consent.md)                                                                                   | `GET /api/manager/v1/consent`                                            |
| [manager/post-consent.md](manager/post-consent.md)                                                                                 | `POST /api/manager/v1/consent`                                           |
| [manager/get-consent-type-version-status.md](manager/get-consent-type-version-status.md)                                           | `GET /api/manager/v1/consent/{type}/{version}/status`                    |
| [manager/get-interest.md](manager/get-interest.md)                                                                                 | `GET /api/manager/v1/interest`                                           |
| [manager/post-interest.md](manager/post-interest.md)                                                                               | `POST /api/manager/v1/interest`                                          |
| [manager/patch-interest-pk.md](manager/patch-interest-pk.md)                                                                       | `PATCH /api/manager/v1/interest/{pk}`                                    |
| [manager/delete-interest-pk.md](manager/delete-interest-pk.md)                                                                     | `DELETE /api/manager/v1/interest/{pk}`                                   |
| [manager/put-interest-order.md](manager/put-interest-order.md)                                                                     | `PUT /api/manager/v1/interest/order`                                     |
| [manager/get-coffee-chat-request.md](manager/get-coffee-chat-request.md)                                                           | `GET /api/manager/v1/coffee-chat/request`                                |
| [manager/get-coffee-chat-request-pk.md](manager/get-coffee-chat-request-pk.md)                                                     | `GET /api/manager/v1/coffee-chat/request/{pk}`                           |
| [manager/get-coffee-chat-aligo-status.md](manager/get-coffee-chat-aligo-status.md)                                                 | `GET /api/manager/v1/coffee-chat/aligo-status`                           |
| [manager/get-coffee-chat-alimtalk-template.md](manager/get-coffee-chat-alimtalk-template.md)                                       | `GET /api/manager/v1/coffee-chat/alimtalk-template`                      |
| [manager/patch-coffee-chat-alimtalk-template-event.md](manager/patch-coffee-chat-alimtalk-template-event.md)                       | `PATCH /api/manager/v1/coffee-chat/alimtalk-template/{event}`            |
| [manager/get-coffee-chat-aligo-status.md](manager/get-coffee-chat-aligo-status.md)                                                 | `GET /api/manager/v1/coffee-chat/aligo-status`                           |
| [manager/get-coffee-chat-alimtalk-template.md](manager/get-coffee-chat-alimtalk-template.md)                                       | `GET /api/manager/v1/coffee-chat/alimtalk-template`                      |
| [manager/patch-coffee-chat-alimtalk-template-event.md](manager/patch-coffee-chat-alimtalk-template-event.md)                       | `PATCH /api/manager/v1/coffee-chat/alimtalk-template/{event}`            |
| [manager/get-coffee-chat-notification-log.md](manager/get-coffee-chat-notification-log.md)                                         | `GET /api/manager/v1/coffee-chat/notification-log`                       |
| [manager/post-coffee-chat-notification-log-pk-delivery-lookup.md](manager/post-coffee-chat-notification-log-pk-delivery-lookup.md) | `POST /api/manager/v1/coffee-chat/notification-log/{pk}/delivery-lookup` |
| [manager/get-coffee-chat-report.md](manager/get-coffee-chat-report.md)                                                             | `GET /api/manager/v1/coffee-chat/report`                                 |
| [manager/get-coffee-chat-report-pk.md](manager/get-coffee-chat-report-pk.md)                                                       | `GET /api/manager/v1/coffee-chat/report/{pk}`                            |
| [manager/patch-coffee-chat-report-pk.md](manager/patch-coffee-chat-report-pk.md)                                                   | `PATCH /api/manager/v1/coffee-chat/report/{pk}`                          |
| [manager/get-school.md](manager/get-school.md)                                                                                     | `GET /api/manager/v1/school`                                             |
| [manager/get-school-pk-department.md](manager/get-school-pk-department.md)                                                         | `GET /api/manager/v1/school/{schoolPk}/department`                       |
| [manager/post-school-pk-department.md](manager/post-school-pk-department.md)                                                       | `POST /api/manager/v1/school/{schoolPk}/department`                      |
| [manager/patch-school-pk-department-pk.md](manager/patch-school-pk-department-pk.md)                                               | `PATCH /api/manager/v1/school/{schoolPk}/department/{departmentPk}`      |
| [manager/put-school-pk-email-domain.md](manager/put-school-pk-email-domain.md)                                                     | `PUT /api/manager/v1/school/{schoolPk}/email-domain`                     |
| [manager/get-dev-user.md](manager/get-dev-user.md)                                                                                 | `GET /api/manager/v1/dev/user`                                           |
| [manager/delete-dev-user-pk.md](manager/delete-dev-user-pk.md)                                                                     | `DELETE /api/manager/v1/dev/user/{userPk}`                               |
| [manager/get-company.md](manager/get-company.md)                                                                                   | `GET /api/manager/v1/company`                                            |
| [manager/get-company-search.md](manager/get-company-search.md)                                                                     | `GET /api/manager/v1/company/search`                                     |
| [manager/post-company.md](manager/post-company.md)                                                                                 | `POST /api/manager/v1/company`                                           |
| [manager/patch-company-pk.md](manager/patch-company-pk.md)                                                                         | `PATCH /api/manager/v1/company/{pk}`                                     |
| [manager/delete-company-pk.md](manager/delete-company-pk.md)                                                                       | `DELETE /api/manager/v1/company/{pk}`                                    |
| [manager/post-company-pk-name.md](manager/post-company-pk-name.md)                                                                 | `POST /api/manager/v1/company/{pk}/name`                                 |
| [manager/delete-company-pk-name-namepk.md](manager/delete-company-pk-name-namepk.md)                                               | `DELETE /api/manager/v1/company/{pk}/name/{namePk}`                      |
| [manager/post-company-pk-merge.md](manager/post-company-pk-merge.md)                                                               | `POST /api/manager/v1/company/{pk}/merge`                                |
| [manager/post-company-logo-upload-url.md](manager/post-company-logo-upload-url.md)                                                 | `POST /api/manager/v1/company/logo/upload-url`                           |
| [manager/put-company-pk-logo.md](manager/put-company-pk-logo.md)                                                                   | `PUT /api/manager/v1/company/{pk}/logo`                                  |

## 보기

GitHub이 파일 화면과 PR의 "Rich diff"에서 ` ```mermaid ` 블록을 그림으로 렌더링합니다. 별도 도구나 Docker 이미지는 필요 없습니다. 리뷰는 그림과 텍스트 diff를 같이 봅니다.

- IntelliJ: Markdown 미리보기(Mermaid 지원) 또는 Mermaid 플러그인
- 문법 오류가 의심되면 [mermaid.live](https://mermaid.live)에 코드 블록 안쪽을 붙여 넣어 확인. 로컬에서 한 번에 검사하려면 `bunx @mermaid-js/mermaid-cli -i <파일>.md -o /tmp/out.md` (저장소에는 추가하지 않음)
- 다이어그램이 길어 한눈에 안 들어오면 GitHub의 그림 확대 버튼을 사용

## PR 규칙

- API를 추가하거나 흐름을 바꾸는 PR은 해당 `.md`를 같이 추가 · 수정하고 위 목록에 한 줄 추가
- 올리기 전에 GitHub 미리보기나 mermaid.live에서 그림이 그려지는지 확인

## 파일 위치

- API 하나당 한 파일: `<명세 섹션>/<method>-<path slug>.md`
  - 섹션 디렉터리는 API 명세서 목차를 따름: `user`, `consent`, `student`, `graduated`, ...
  - 어드민 API(`/api/manager/v1/...`)는 `manager`
  - 예: `POST /api/v1/user/consent` → `consent/post-consent.md`, `GET /api/v1/user/info` → `user/get-info.md`
- 여러 API에 걸친 큰 흐름은 `flow/<name>.md`
  - 예: 회원가입(로그인 → 약관 동의 → 인증 → 추가 정보 입력)은 가입 API들이 들어올 때 `flow/signup.md`로 추가. API 하나하나의 내부는 각 API 파일에 두고, 플로우 파일은 API 사이의 순서 · 분기(`next_step`)만 그림

## 작성 규칙

### 머리말

파일마다 제목(H1), 한 줄 설명, ` ```mermaid ` 블록 하나로 구성합니다. 아래 블록을 그대로 복사해 씁니다. 스타일을 바꿀 때는 모든 파일을 같이 바꿉니다.

- `mirrorActors: false`(아래쪽 참여자 숨김)는 쓰지 않습니다. 켜면 긴 다이어그램에서 참여자 세로선이 중간에서 끊기는 Mermaid 버그가 있습니다.

````markdown
# POST /api/v1/user/consent

CRB-12 · 한 줄 설명

```mermaid
sequenceDiagram
  autonumber
```
````

- 제목은 `# <METHOD> <path>` (flow 파일은 흐름 이름), 한 줄 설명은 `CRB-N · 설명` 형식
- 들여쓰기는 2칸. `alt` · `opt` · `loop` · `par` · `rect` 안쪽은 2칸 더 들여씀

### 참여자

왼쪽에서 오른쪽으로 이 순서를 지키고, 이름은 실제 클래스명을 씁니다. 쓰지 않는 참여자는 빼도 됩니다.

| 순서 | 참여자                             | 선언                                                                          |
| ---- | ---------------------------------- | ----------------------------------------------------------------------------- |
| 1    | 클라이언트                         | `actor Client`                                                                |
| 2    | 가드                               | `participant Guard as UserGuard`                                              |
| 3    | 요청 검증 (body · query가 있을 때) | `participant Pipe as ValidationPipe`                                          |
| 4    | 컨트롤러                           | `participant Controller as ConsentController`                                 |
| 5    | 서비스 (여러 개면 호출 순서대로)   | `participant Service as ConsentService`                                       |
| 6    | 리포지토리                         | `participant ConsentRepository`                                               |
| 7    | DB                                 | `participant PostgreSQL@{ "type": "database" }`                               |
| 8    | 외부 시스템                        | `participant S3`, `participant IdP as Infoteam IdP`, `Aligo`, `SMTP`, `Slack` |

- 표시 이름에 줄바꿈이 필요하면 `participant Guard as UserGuard<br/>+ UserTypeGuard`

### 메시지 문자 처리

Mermaid는 메시지와 note 안의 일부 문자를 문법으로 읽으므로 아래처럼 바꿔 씁니다.

| 쓰고 싶은 것 | 쓰는 방법                                         |
| ------------ | ------------------------------------------------- |
| 줄바꿈       | `<br/>`                                           |
| `<` `>`      | `#lt;` `#gt;` (예: `Bearer #lt;access token#gt;`) |
| `;`          | `#59;`                                            |
| `#`          | `#35;`                                            |

### 가드

- API 파일에서는 가드를 한 단계로 줄이고 `Note over`로 [flow/auth-guards.md](flow/auth-guards.md)를 가리킴 (Mermaid에는 `ref`가 없어 `ref:`로 시작하는 note로 대신함). 이 API에서 나올 수 있는 401 · 403과 가드 옵션(`@SignupStep`, `@UserTypes`)만 적음

```mermaid
sequenceDiagram
  Client->>Guard: GET /api/v1/...<br/>Authorization: Bearer #lt;access token#gt;
  Note over Client,Guard: ref: UserGuard — flow/auth-guards.md<br/>401 ... / 403 Signup is not completed
  Guard->>Controller: ...
```

- 가드 동작 자체가 바뀌면 `flow/auth-guards.md`를 수정
- 어드민 API는 `ManagerGuard`(+ `SuperAdminGuard`)로, [flow/manager-guards.md](flow/manager-guards.md)를 가리킴

### 요청 검증

Nest 실행 순서상 가드 다음, 컨트롤러 앞입니다.

```mermaid
sequenceDiagram
  Guard->>Pipe: 통과
  alt body 검증 실패 (조건 요약)
    Pipe--xClient: 400 (class-validator 메시지)
  end
  Pipe->>Controller: ...
```

### 에러 분기

- `alt <조건>` ... `else` ... `end`, 에러 응답은 점선 X 화살표 `--x`로 예외를 던진 참여자에서 `Client`에게 (PlantUML의 빨간 화살표를 대신함)
- 메시지는 코드의 예외 메시지 그대로: `400 Duplicate consent type`. 값이 들어가는 부분은 `#lt;type#gt;`처럼 표기
- 응답 형식은 `AllExceptionsFilter`가 정함: `HttpException`이면 `{ statusCode, message }`, 그 외 예외는 500 `An unexpected error occurred.` + Slack 알림. 다이어그램에는 상태 코드와 메시지만 적음
- 설정 오류처럼 요청으로는 일어나지 않는 500은 note로만

### 트랜잭션

`DatabaseService.db.transaction` 범위를 `rect`로 감싸 배경색을 주고, 첫 줄에 범위를 설명하는 note를 둡니다. `tx`를 받는 호출은 모두 그 안에 둡니다. (Mermaid `rect`에는 제목이 없어 note가 제목 역할을 함)

```mermaid
sequenceDiagram
  rect rgba(120, 120, 120, 0.12)
    Note over Service,PostgreSQL: transaction (DatabaseService.db.transaction)
    Service->>UserRepository: ...(tx)
  end
  Note over Service,PostgreSQL: 트랜잭션 안의 예외는 전부 rollback 후 응답
```

### 구간 구분

PlantUML의 `== 제목 ==` 대신 전체 참여자에 걸친 note를 씁니다: `Note over Client,Controller: ── 커밋 뒤 ──`

### 선택 · 반복

- 조건에 따라 일어나는 단계: `opt <조건>` ... `end`
- 반복: `loop <대상>` ... `end`
- 병렬: `par <설명>` ... `and` ... `end`

### 비동기 (fire-and-forget)

알림톡 · 메일처럼 응답을 기다리지 않는 호출은 비동기 화살표 `-)`와 note로 표시하고, 트랜잭션 커밋 뒤에 일어나는지 분명히 둡니다.

```mermaid
sequenceDiagram
  Service-)NotificationService: notifyAsync(...)
  Note right of NotificationService: 응답을 기다리지 않음. 실패는 서비스 안에서 로그로 처리
```

- note 위치는 `Note right of <참여자>`, `Note left of <참여자>`, `Note over <참여자>[,<참여자>]`로 항상 참여자를 지정

### DB · 외부 호출

- SQL 전문 대신 요지만: `SELECT consent (type별 최신 버전) + 내 유효한 동의 여부`
- 판단에 중요한 조건(`ON CONFLICT DO NOTHING`, `revoked_at IS NULL` 등)과 그 이유는 note로
- 외부 호출은 실패했을 때의 처리(에러 응답 / 무시 / 재시도)를 `alt`로 같이 그림
