# 공통 흐름: 어드민 화면 로그인 (PKCE)

CRB-35 · admin/ 화면과 API 사이의 순서. API 내부는 manager/post-auth-login.md

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Operator
  participant Admin as admin/ (브라우저)
  participant Static as ServeStaticModule
  participant Api as ManagerAuthController
  participant IdP as Infoteam IdP

  Operator ->> Admin: 어드민 페이지 접속
  Admin ->> Static: GET /admin/, /admin/assets/*
  Static -->> Admin: index.html, JS (Vite 빌드 결과)
  Note right of Static: IdP authorize URL · client ID는 이미지 빌드 인자로<br/>JS에 들어감. client secret은 넣지 않음
  alt localStorage에 매니저 토큰 있음
    Admin ->> Api: GET /api/manager/v1/auth/me
    Note over Admin,Api: ref: manager/get-auth-me.md
    alt 200
      Admin -->> Operator: 대시보드
    else 401 (만료, 계정 삭제)
      Admin ->> Admin: 토큰 삭제 후 /admin/login으로 이동
    end
  end
  Operator ->> Admin: 로그인 버튼
  Admin ->> Admin: code_verifier 생성,<br/>code_challenge = BASE64URL(SHA-256(code_verifier)) 계산
  alt crypto.subtle 없음 (HTTPS · localhost가 아닌 주소)
    Admin -->> Operator: 오류 안내 (plain으로 되돌아가지 않음)
  end
  Admin ->> Admin: code_verifier를 sessionStorage에 저장
  Admin ->> IdP: 리다이렉트 /authorize<br/>response_type=code, client_id, redirect_uri=#lt;서버 origin#gt;/admin/callback,<br/>scope=email, code_challenge, code_challenge_method=S256
  Operator ->> IdP: 로그인 · 동의
  IdP -->> Admin: 리다이렉트 /admin/callback?code=...
  Admin ->> Admin: sessionStorage에서 code_verifier를 꺼내고 삭제
  alt code 또는 code_verifier 없음 (직접 접속, 새로고침)
    Admin -->> Operator: 오류 안내 + 로그인으로 돌아가기
  end
  Admin ->> Api: POST /api/manager/v1/auth/login<br/>{ code, redirect_uri, code_verifier }
  Note over Admin,Api: ref: manager/post-auth-login.md
  alt 201
    Api -->> Admin: { access_token }
    Admin ->> Admin: localStorage에 저장
    Admin -->> Operator: 대시보드
  else 403 (admin_account에 없는 이메일)
    Admin -->> Operator: "권한이 없는 계정입니다"
  else 401 · 500
    Admin -->> Operator: 로그인 실패 안내
  end
  Note over Operator,IdP: ── 이후 API 호출 (lib/api.ts) ──
  Admin ->> Api: Authorization: Bearer #lt;manager token#gt;
  alt 401
    Admin ->> Admin: 토큰 삭제 후 /admin/login으로 이동
  end
  Note over Admin,Api: refresh token 없음. 1일 지나면 다시 로그인
```
