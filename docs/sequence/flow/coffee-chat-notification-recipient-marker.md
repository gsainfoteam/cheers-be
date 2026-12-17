# 커피챗 요청 알림의 수신자 유형 marker

CRB-100 · 선배 수신 링크에만 type=graduated를 전달

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Student as 재학생
  participant Service as CheersStudentService
  participant Builder as CheersNotificationBuilder
  participant Notification as NotificationService
  participant Mail as MailService
  participant Alimtalk as AlimtalkService
  participant SMTP
  participant Aligo
  actor Graduated as 선배
  participant Frontend as cheers-fe
  participant Api as Coffee-chat API<br/>UserGuard + UserTypeGuard

  Student ->> Service: POST /api/v1/cheers/request
  Note right of Service: 요청은 기존 권한 · 대상 검증 · 저장을 마친 뒤 커밋한다.<br/>marker는 이 API의 권한 판정이나 데이터 접근 제어에 쓰지 않는다.
  Service ->> Builder: requested(requestPk, graduated recipient)
  Builder ->> Builder: emailLink = WEB_BASE_URL/applications/{pk}?type=graduated
  Builder -->> Service: NotifyInput(email, alimtalk)
  Service -) Notification: notifyAsync(input)
  Notification ->> Mail: MailService.send(email)
  Mail ->> SMTP: 이메일 본문 · 버튼 URL = emailLink
  Notification ->> Alimtalk: send({ event: coffee_chat_requested, pk, ... })
  Alimtalk ->> Alimtalk: buttonLink = WEB_BASE_URL/applications/{pk}?type=graduated
  Alimtalk ->> Aligo: button_1.linkMo · linkPc = buttonLink
  Note right of Alimtalk: 알림톡 버튼 URL은 DB 템플릿이 아닌 백엔드 코드가 조립한다.<br/>이메일과 동일한 marker를 전달한다.
  Graduated ->> Frontend: 이메일 또는 알림톡 링크 열기
  Frontend ->> Frontend: type=graduated이면 선배용 화면/안내 선택
  Note right of Frontend: query marker는 안내 UI 선택 전용이다.<br/>클라이언트가 바꾸거나 추가해도 권한이 생기지 않는다.
  Frontend ->> Api: 기존 요청 상세 API 호출<br/>Authorization: Bearer #lt;access token#gt;
  Api ->> Api: 토큰의 실제 user type · 요청 소유/수신 관계로 권한 확인
  alt 권한이 없는 학생 토큰
    Api -->> Frontend: 기존 403/404 권한 결과
  else 권한이 있는 선배 토큰
    Api -->> Frontend: 요청 상세
  end
  Note over Builder,Alimtalk: 이번 범위 밖: 선배가 재학생에게 보내는 contact_shared 링크에는<br/>type=student를 추가하지 않고 기존 URL을 유지한다.
```
