# POST /api/v1/file/attachment/upload-url

CRB-6 · 이력서 · 포트폴리오 PDF를 S3에 직접 올릴 presigned PUT URL 발급 (가입 중인 재학생도 호출 — CRB-85)

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as AnyStatusGuard<br/>+ UserTypeGuard
  participant Pipe as ValidationPipe
  participant Controller as FileController
  participant Service as FileService
  participant S3

  Client ->> Guard: POST /api/v1/file/attachment/upload-url<br/>Authorization: Bearer #lt;access token#gt;<br/>{ content_type, size }
  Note over Client,Guard: ref: AnyStatusGuard, UserTypeGuard — flow/auth-guards.md<br/>@UserTypes(["student"]). 가입 중(pending)에도 통과 (재학생 추가 정보 입력 단계에서 호출)<br/>401 Missing access token / Token expired / Invalid token<br/>403 User type not allowed (현업자)
  Guard ->> Pipe: 통과
  alt body 검증 실패 (content_type 빈 문자열, size가 양의 정수가 아님)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: createAttachmentUploadUrl(req, user)
  Controller ->> Service: createUploadUrl(userPk, "attachment", content_type, size)
  Note right of Service: 정책: FILE_UPLOAD_POLICIES.attachment<br/>application/pdf, 20MB
  alt content_type이 application/pdf가 아님
    Service --x Client: 400 Unsupported file type: #lt;content_type#gt;
  else size #gt; 20MB
    Service --x Client: 413 Payload Too Large
  end
  Service ->> Service: key = tmp/attachment/#lt;userPk#gt;/#lt;uuid#gt;.pdf
  Service ->> Service: getSignedUrl(PutObjectCommand)<br/>Content-Type · Content-Length 서명, 만료 S3_UPLOAD_URL_EXPIRES_IN(기본 300초)
  Note right of Service: 서명은 서버 자격증명으로 로컬에서 계산.<br/>S3 호출 없음
  Service -->> Controller: { url, key, headers, expiresIn }
  Controller -->> Client: 201 { url, method: "PUT", key, headers: { Content-Type }, expires_in }
  Note over Client,S3: ── 업로드 (브라우저 → S3, 백엔드 거치지 않음) ──
  Client ->> S3: PUT #lt;url#gt;<br/>Content-Type: application/pdf<br/>#lt;파일 바이너리#gt;
  alt 서명과 다른 Content-Type · 크기, 또는 URL 만료
    S3 --x Client: 403 SignatureDoesNotMatch / AccessDenied
  end
  S3 -->> Client: 200
  Note over Client,S3: CORS: 버킷 allowed_origins에서 온 PUT만 브라우저가 통과<br/>확정 전 tmp/ 파일은 버킷 lifecycle이 1일 뒤 삭제<br/>확정은 재학생 추가 정보 API(CRB-38)에서 — flow/file-upload.md
```
