# POST /api/manager/v1/consent

CRB-39 · 약관 새 버전 등록 (superadmin 전용). 기존 버전은 수정 · 삭제하지 않음

```mermaid
---
config:
  sequence:
    mirrorActors: false
---
sequenceDiagram
  autonumber
  actor Client
  participant Guard as ManagerGuard<br/>+ SuperAdminGuard
  participant Pipe as ValidationPipe
  participant Controller as ManagerConsentController
  participant Service as ManagerConsentService
  participant AdminConsentRepository
  participant AdminAuditLogRepository
  participant PostgreSQL@{ "type": "database" }

  Note over Client: 어드민 화면은 필수 약관 등록, 필수 → 선택 변경,<br/>처음 보는 종류, 최신보다 낮은 버전 번호일 때 확인 창을 먼저 띄움.<br/>서버 쪽 확인 절차는 없음
  Client ->> Guard: POST /api/manager/v1/consent<br/>Authorization: Bearer #lt;manager token#gt;<br/>{ type, version, is_required, url }
  Note over Client,Guard: ref: ManagerGuard + SuperAdminGuard — flow/manager-guards.md<br/>401 Missing access token / Token expired / Invalid token / Manager not found<br/>403 Superadmin privilege is required.
  Guard ->> Pipe: 통과
  alt body 검증 실패 (type · version 형식 · 길이, version이 영문 · 숫자로 시작하지 않음, is_required가 boolean이 아님, url이 http(s)가 아니거나 512자 초과)
    Pipe --x Client: 400 (class-validator 메시지)
  end
  Pipe ->> Controller: create(req, manager)
  Controller ->> Service: create(req, manager)
  rect rgba(120, 120, 120, 0.12)
    Note over Client,PostgreSQL: transaction (DatabaseService.db.transaction) — CRB-81, flow/admin-audit.md
    Service ->> AdminConsentRepository: insertIfAbsent({ type, version, isRequired, url }, tx)
    AdminConsentRepository ->> PostgreSQL: INSERT consent<br/>ON CONFLICT (type, version) DO NOTHING RETURNING
    Note right of PostgreSQL: 먼저 조회하지 않아 동시 요청이어도 500이 아니라 409.<br/>요청 하나에 한 행만 넣어 created_at이 겹치지 않음 (최신 버전 판정 기준)
    PostgreSQL -->> AdminConsentRepository: row | 0행
    alt 0행 (이미 있는 버전)
      Service --x Client: 409 This consent version already exists.
    end
    Service ->> AdminAuditLogRepository: insert({ adminEmail, action: "consent.create", targetType: "consent", targetId: "#lt;type#gt;:#lt;version#gt;" (64자 초과 시 자름),<br/>after: { type, version, is_required, url } }, tx)
    AdminAuditLogRepository ->> PostgreSQL: INSERT admin_audit_log
    Note right of AdminAuditLogRepository: 변경과 같은 트랜잭션 (flow/admin-audit.md). 기록이 실패하면 변경도 rollback
  end
  Service -->> Controller: ConsentVersionDto
  Controller -->> Client: 201 { type, version, is_required, url, created_at }
  Note over Client,PostgreSQL: is_required가 true면 이 버전에 동의하지 않은 active 사용자의 consent_required가<br/>다음 조회부터 true가 되고, 가입 중인 사용자는 next_step = consent로 돌아감
```
