# AGENTS.md

AI 에이전트(Claude Code, Codex 등)와 작업자가 이 저장소에서 따르는 규칙입니다. `CLAUDE.md`는 이 파일을 가리킵니다.

## 저장소 구조

NestJS 11, Bun, Drizzle/PostgreSQL 기반 API와 어드민 프런트엔드입니다.

- 도메인 모듈은 `src/<domain>/`, 공통 HTTP/설정/로깅은 `src/global/`, `src/config/`입니다.
- `src/manager/`는 어드민 API(`/api/manager/v1/...`)입니다. DB 조회가 필요하면 `src/admin-repository/`를 씁니다.
- `admin/`은 별도 Vite 앱입니다. 자체 의존성과 락파일이 있고 `bun run --cwd admin dev`로 실행합니다. 빌드 결과(`admin/dist`)는 백엔드가 `/admin`으로 서빙합니다.
- 테이블 정의는 `drizzle/schema/`, 마이그레이션 SQL은 `drizzle/`, 시퀀스 다이어그램은 `docs/sequence/`입니다.
- `docs/schema/`는 DB에서 생성하는 문서이므로 직접 고치지 않습니다. `dist/`도 고치지 않습니다.

```bash
bun install
bun run start:dev                  # API, http://localhost:3000
bun run lint:check                 # lint, format 은 파일을 고치므로 읽기만 할 때는 :check 를 씁니다
bun run format:check
bun run test
bun run test:e2e                   # 포트 55432 의 전용 Postgres 필요
```

## 코딩할 때

코드를 새로 짜거나 고치기 전에 [docs/coding-checklist.md](docs/coding-checklist.md)를 확인하세요. 질문에 답하거나 코드를 읽기만 할 때는 볼 필요 없습니다.

## 브랜치와 배포

규칙 전체와 예시는 [docs/branch-strategy.md](docs/branch-strategy.md)에 있습니다. 작업 전에 읽으세요.

- 일반 이슈: `develop`에서 `<이름>/crb-N`을 분기하고 `develop`으로 PR.
- 운영 중인 버전의 수정: `release/v{M.m}` 끝에서 `fix/<이름>/crb-N`을 분기하고 `release/v{M.m}`과 `develop` 양쪽으로 PR. `develop` PR이 충돌하면 `develop`에서 `<이름>/crb-N`을 분기해 `fix/` 브랜치를 merge합니다(cherry-pick 금지). `develop`에서 분기하면 미출시 커밋이 운영으로 섞입니다.
- `develop`에서 만든 수정이 운영에도 필요하면 브랜치를 머지하지 말고 cherry-pick합니다.
- 태그: `dev-v*`는 stg, `prod-v*`는 prod 배포입니다. `prod-v{M.m}.{p}`는 `release/v{M.m}`에 포함된 커밋에만 붙입니다. 태그는 사용자가 요청할 때만 만들고 push합니다.

## pre-push 훅 설치

저장소를 처음 받았거나 worktree를 새로 만들었으면 `git config core.hooksPath`를 확인하고, 비어 있으면 실행하세요.

```bash
git config core.hooksPath .githooks
```

- 훅이 push를 거부하면 `--no-verify`로 우회하지 마세요. 메시지대로 브랜치 이름, 분기 지점, 태그를 고칩니다.
- 훅은 로컬의 `origin/*` 정보를 쓰므로 push 전에 `git fetch`를 합니다.

## 이슈 작업 순서 (CRB)

Linear의 CRB 이슈는 구현 전에 시퀀스 다이어그램 승인을 받습니다.

1. 이슈를 끝까지 읽습니다. 대상 동작, 범위, 인수 조건이 모호하거나 빠져 있으면 설계를 정하거나 구현하기 전에 사용자에게 묻습니다.
2. 관련 코드와 기존 시퀀스 문서를 확인하고, `docs/sequence/` 아래 Mermaid 시퀀스 다이어그램(`.md` 파일 안의 ```mermaid 블록)을 의도한 흐름대로 고칩니다. 기존 다이어그램이 없으면 새로 추가하고, 관련 없는 다이어그램은 건드리지 않습니다. 파일 위치와 작성 규칙은 [docs/sequence/README.md](docs/sequence/README.md)를 따르고, 새 API 다이어그램은 그 README 목록에도 추가합니다.
3. 변경한 다이어그램을 사용자가 볼 수 있게 렌더링해 보여 주고 동작을 설명한 뒤 승인을 받습니다. 렌더링 방법은 `docs/sequence/README.md`의 "보기"를 따릅니다(GitHub이 바로 렌더링하므로 로컬 도구는 필요 없습니다). **승인 전에는 구현을 시작하지 않습니다.**
4. 승인된 흐름만 구현합니다. 구현 중 흐름이 크게 달라지면 다이어그램을 고치고 다시 승인을 받습니다.
5. 구현이 끝나면 승인된 다이어그램과 실제 코드를 맞춥니다. 구현이 최종 기준입니다.

## push 전 검사

`cheers-be` 백엔드 변경을 push하거나 PR을 만들기 직전에 `pre-push-check` 스킬(`.agents/skills/pre-push-check/SKILL.md`)을 실행합니다. 스킬을 쓸 수 없는 에이전트는 그 파일의 절차를 직접 따릅니다. 포맷터/린터(변경이 문서나 설정뿐이어도 `format`과 `format:check`는 건너뛰지 않습니다), 단위 테스트, e2e, CI `migration` job과 같은 DB 검사를 순서대로 실행하고, 통과했을 때만 push합니다. 실행하지 못한 검사는 통과했다고 말하지 말고 그대로 보고합니다.

## 커밋

- 메시지 형식은 `<type>: <message> (CRB-N)`입니다. 예: `feat: limit company alias names to 60 chars in admin (CRB-111)`
- 개인 설정이 형식을 덧붙이거나 바꾸라고 하면 그것을 따릅니다.
