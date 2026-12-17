# POST /api/manager/v1/company/logo/upload-url

CRB-68 · 회사 로고를 S3에 직접 올릴 presigned PUT URL 발급 (어드민)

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
  participant Controller as AdminCompanyController
  participant Service as FileService
  participant S3

  Client ->> Guard: POST /api/manager/v1/company/logo/upload-url<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ content_type, size }
  Note over Client,Guard: ref: ManagerGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found
  Guard ->> Pipe: 통과
  alt body 검증 실패 (content_type 빈 문자열, size가 양의 정수가 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: createLogoUploadUrl(req, manager)
  Controller ->> Service: createUploadUrl(manager.pk, "company_logo", content_type, size)
  Note right of Service: 정책: FILE_UPLOAD_POLICIES.company_logo<br/>png · jpeg · webp, 2MB (SVG 는 스크립트를 담을 수 있어 제외)
  alt 허용되지 않은 content_type
    Service --x Client: 400 Unsupported file type: #lt;content_type#gt;
  else size #gt; 2MB
    Service --x Client: 413 Payload Too Large
  end
  Service ->> Service: key = tmp/company-logo/#lt;adminAccountPk#gt;/#lt;uuid#gt;.#lt;ext#gt;
  Note right of Service: 업로드한 어드민 pk 로 경로를 나눔 → 확정 때 같은 어드민이 올린 파일인지 확인.<br/>서명은 로컬 계산 (S3 호출 없음), 만료 S3_UPLOAD_URL_EXPIRES_IN(기본 300초)
  Service -->> Controller: { url, key, headers, expiresIn }
  Controller -->> Client: 201 { url, method: "PUT", key, headers: { Content-Type }, expires_in }
  Note over Client,S3: ── 업로드 (브라우저 → S3, 백엔드 거치지 않음) ──
  Client ->> S3: PUT #lt;url#gt;<br/>Content-Type: #lt;content_type#gt;<br/>#lt;파일 바이너리#gt;
  alt 서명과 다른 Content-Type · 크기, 또는 URL 만료
    S3 --x Client: 403 SignatureDoesNotMatch / AccessDenied
  end
  S3 -->> Client: 200
  Note over Client,S3: CORS: 어드민 origin 이 버킷 allowed_origins 에 있어야 함 (icarus-infra 확인 필요)<br/>확정 전 tmp/ 파일은 버킷 lifecycle이 1일 뒤 삭제<br/>확정은 PUT /api/manager/v1/company/{pk}/logo
```
