# 공통 흐름: 파일 업로드 · 확정 · 조회 · 삭제

CRB-6, CRB-38 · src/file/ · presigned PUT · GET, private 버킷

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Feature as 기능 API<br/>(예: 명함 인증)
  participant Service as FileService
  participant PostgreSQL@{ "type": "database" }
  participant S3

  Note over Client,S3: ── 1. 업로드 URL 발급 · 업로드 — file/post-business-card-upload-url.md, file/post-attachment-upload-url.md ──
  Client ->> Service: POST /api/v1/file/business-card/upload-url (현업자, pending 가능)<br/>또는 POST /api/v1/file/attachment/upload-url (active 재학생)<br/>{ content_type, size }
  Service -->> Client: { url, key: tmp/..., headers }
  Client ->> S3: PUT #lt;url#gt; (파일)
  S3 -->> Client: 200
  Note over Client,S3: ── 2. 확정 — key를 받는 기능 API 안에서 ──
  Client ->> Feature: { key: tmp/#lt;directory#gt;/#lt;userPk#gt;/#lt;uuid#gt;.#lt;ext#gt; }
  Feature ->> Service: confirmUpload(userPk, purpose, key)<br/>purpose = "business_card" | "attachment"
  alt key가 tmp/#lt;directory#gt;/#lt;내 userPk#gt;/ 아래가 아님
    Service --x Client: 400 Invalid file key
  end
  Service ->> S3: HeadObject(key)
  alt 없음 (404)
    Service --x Client: 400 File not uploaded
  end
  S3 -->> Service: ContentLength, ContentType
  opt ContentLength #lt;= 정책 최대 크기
    Service ->> S3: GetObject(key, Range: bytes=0-11)
    S3 -->> Service: 앞 12바이트
    Service ->> Service: detectFileMimeType (magic bytes)
  end
  alt 크기 초과, 또는 실제 내용이 허용 형식이 아님 (HTML · SVG를 image/*로 올린 경우 등)
    Service ->> S3: DeleteObject(key)
    Service --x Client: 400 Uploaded file does not match the policy
  end
  Service ->> S3: CopyObject(key → #lt;directory#gt;/#lt;userPk#gt;/#lt;uuid#gt;.#lt;감지한 확장자#gt;)<br/>ContentType = 감지한 타입
  Service ->> S3: DeleteObject(key)
  Service -->> Feature: 최종 key
  Feature ->> PostgreSQL: 최종 key 저장 (예: graduated.business_card_key)
  opt 이전 파일이 있었음 (교체)
    Feature ->> Service: deleteFileQuietly(이전 key)
    Service ->> S3: DeleteObject
    Note right of Service: 실패해도 DB는 새 key를 가리키므로 로그만 남김
  end
  Note over Feature,S3: DB 저장이 실패해도 새 파일을 지우지 않음: COMMIT 직후 연결이 끊겨 예외가 나면 DB는 커밋됐는데 파일만 지워지기 때문.<br/>참조 없는 파일은 flow/s3-orphan-cleanup.md이 정리.<br/>재학생 첨부(student/post-info.md)는 이전 버전이 같은 파일을 참조할 수 있어 교체해도 이전 파일을 지우지 않음
  Note over Service,S3: S3 호출 실패는 로그 + 500 Internal Server Error<br/>최종 경로로 옮긴 뒤 남는 고아 파일 정리는 flow/s3-orphan-cleanup.md
  Note over Client,S3: ── 3. 조회 ──
  Client ->> Feature: 파일이 들어 있는 응답 요청 (예: GET /api/v1/user/info)
  Feature ->> Service: getPresignedUrl(key)
  Service ->> Service: getSignedUrl(GetObjectCommand)<br/>만료 S3_PRESIGNED_URL_EXPIRES_IN(기본 600초)
  Service -->> Feature: 조회 URL
  Feature -->> Client: { ..., url }
  Client ->> S3: GET #lt;url#gt; (img src · 링크, CORS 아님)
  S3 -->> Client: 파일
  Note over Client,S3: ── 4. 삭제 — 유형 변경 · 탈퇴(CRB-10), 교체 ──
  Feature ->> Service: deleteFileQuietly(key)
  Service ->> S3: DeleteObject
  Note right of Service: DB 커밋 뒤에 호출. 실패해도 로그만 남기고, 남은 파일은 flow/s3-orphan-cleanup.md이 정리
```
