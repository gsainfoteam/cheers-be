# 브랜치 전략

운영 서버는 stg, prod 두 개뿐이고 운영 중인 버전은 항상 하나다. 새 버전(1.4)을 개발하는 동안에도 운영 중인 버전(1.3)을 패치할 수 있어야 한다.

## 1. 브랜치

| 브랜치             | 수명 | 역할                                                                                 |
| ------------------ | ---- | ------------------------------------------------------------------------------------ |
| `develop`          | 영구 | 다음 버전 개발 통합. 이슈 브랜치가 여기로 머지된다.                                  |
| `release/v{M.m}`   | 영구 | 해당 minor 버전의 운영 코드. 최초 배포 후에도 그 버전의 수정은 계속 여기로 모인다.   |
| `<user>/crb-N`     | 단기 | 일반 이슈 작업. `develop`에서 분기해 `develop`으로 머지.                             |
| `fix/<user>/crb-N` | 단기 | 운영 중인 버전의 수정. `release/v{M.m}` 끝에서 분기해 release와 develop 양쪽에 반영. |

`fix/` 접두사가 "release에서 분기했다"는 표시다. 이 접두사로 PR 대상 브랜치를 워크플로에서 검사한다. (5장)

- `release/v1.4`는 minor 단위다. 패치(1.4.1, 1.4.2 ...)는 브랜치가 아니라 태그로 구분한다.
- 새 minor 버전이 출시되면 이전 `release/v*` 브랜치는 동결한다(삭제하지 않고 더는 패치하지 않음).
- `main` 브랜치는 두지 않는다. 운영 코드는 가장 최신 `release/v*`다.

## 2. 태그와 배포

| 태그              | 배포 대상 | 붙일 수 있는 곳                         |
| ----------------- | --------- | --------------------------------------- |
| `dev-v{M.m}.{p}`  | stg       | 어느 브랜치의 어느 커밋이든 가능        |
| `prod-v{M.m}.{p}` | prod      | `release/v{M.m}` 브랜치에 포함된 커밋만 |

- 패치 번호(`p`)는 dev와 prod가 서로 독립이다. (예: `dev-v1.4.7` 확인 후 `prod-v1.4.2`)
- prod 태그의 minor는 포함된 release 브랜치의 minor와 같아야 한다. (`prod-v1.4.2` → `release/v1.4`)
- 이 규칙은 사람이 지키는 것이 아니라 `production.yml`이 검사하고, 어긋나면 배포를 실패시킨다. (6장)
- stg는 하나뿐이므로 마지막에 찍은 dev 태그가 stg를 차지한다.

```mermaid
flowchart LR
  D["dev-v* 태그 push"] --> SW["staging.yml"] --> STG[(stg)]
  P["prod-v* 태그 push"] --> PW["production.yml"] --> CHK{"검사<br/>1) 태그 형식<br/>2) release/v(minor) 존재<br/>3) 커밋이 그 브랜치에 포함"}
  CHK -- 통과 --> PROD[(prod)]
  CHK -- 실패 --> X["배포 중단"]
```

## 3. 상황별 예시

### 3-1. 일반 이슈 작업 (1.5 개발)

`develop`에서 분기해서 `develop`으로 머지한다. 개발 서버에서 확인하고 싶으면 아무 커밋에나 dev 태그를 붙인다.

```mermaid
%%{init: {'gitGraph': {'mainBranchName': 'develop'}}}%%
gitGraph
  commit id: "기존 작업"
  branch "yhkim13/crb-201"
  checkout "yhkim13/crb-201"
  commit id: "기능 구현" tag: "dev-v1.4.5"
  checkout develop
  merge "yhkim13/crb-201"
  commit id: "다른 작업"
```

### 3-2. 새 버전 출시 (release/v1.4 만들기)

1. 출시할 기능이 `develop`에 모이면 그 지점에서 `release/v1.4`를 분기한다.
2. 분기 이후에도 `develop`은 다음 버전(1.5) 작업을 계속 받는다.
3. 출시 전 QA에서 발견된 버그는 3-3과 같은 방식으로 수정한다.
4. stg에서 확인이 끝난 커밋에 prod 태그를 붙여 배포한다.

```mermaid
%%{init: {'gitGraph': {'mainBranchName': 'develop'}}}%%
gitGraph
  commit id: "기능 A"
  commit id: "기능 B"
  branch "release/v1.4"
  checkout "release/v1.4"
  commit id: "v1.4 분기" tag: "dev-v1.4.0"
  checkout develop
  commit id: "1.5 기능 C"
  checkout "release/v1.4"
  branch "fix/yhkim13/crb-210"
  checkout "fix/yhkim13/crb-210"
  commit id: "QA 버그 수정" tag: "dev-v1.4.1"
  checkout "release/v1.4"
  merge "fix/yhkim13/crb-210" tag: "prod-v1.4.0"
  checkout develop
  merge "fix/yhkim13/crb-210"
```

### 3-3. 운영 중인 버전 수정 (v1.4 운영 중, develop은 1.5 진행 중)

- **반드시 `release/v1.4` 끝에서 분기한다.** `develop`에서 분기하면 아직 출시되지 않은 1.5 커밋이 같이 딸려 들어간다.
- dev 태그로 stg에서 확인하고, 문제가 없으면 release와 develop **양쪽에 머지**한다.
- release 쪽 머지 커밋에 prod 태그(패치 번호만 올림)를 붙여 배포한다.
- develop 쪽 PR이 충돌하면 아래 "develop PR이 충돌할 때"를 따른다.

```mermaid
%%{init: {'gitGraph': {'mainBranchName': 'develop'}}}%%
gitGraph
  commit id: "기능 A"
  branch "release/v1.4"
  checkout "release/v1.4"
  commit id: "v1.4.0" tag: "prod-v1.4.0"
  checkout develop
  commit id: "1.5 기능 C"
  checkout "release/v1.4"
  branch "fix/yhkim13/crb-220"
  checkout "fix/yhkim13/crb-220"
  commit id: "운영 버그 수정" tag: "dev-v1.4.8"
  checkout "release/v1.4"
  merge "fix/yhkim13/crb-220" tag: "prod-v1.4.1"
  checkout develop
  merge "fix/yhkim13/crb-220"
```

머지 후 prod 태그가 찍히는 커밋은 stg에서 확인한 커밋과 같은 트리여야 한다.

- 분기한 이후 `release/v1.4`에 다른 변경이 없었다면 머지 결과의 트리는 stg에서 확인한 것과 같다. 이 경우 그대로 prod 태그를 붙인다.
- 그 사이 `release/v1.4`가 움직였다면 머지 후 한 번 더 dev 태그로 확인하고 prod 태그를 붙인다.

#### develop PR이 충돌할 때

`fix/` 브랜치에서 `develop`으로 바로 올린 PR이 충돌하면, `develop`에서 `<이름>/crb-N`을 분기해 `fix/` 브랜치를 merge하고 거기서 충돌을 푼 뒤 `develop`으로 PR을 올린다. 충돌한 PR은 닫는다.

```bash
git fetch
git switch -c <이름>/crb-N origin/develop --no-track
git merge --no-ff origin/fix/<이름>/crb-N   # 충돌 해결 후 커밋
```

- `develop`을 `fix/` 브랜치에 merge하지 않는다(GitHub의 "Resolve conflicts" 버튼 포함). 미출시 커밋이 `fix/`에 섞인다.
- cherry-pick하지 않는다. 같은 변경이 다른 커밋으로 양쪽에 들어가면 다음 PR에서 또 충돌한다.
- PR은 "Create a merge commit"으로 머지한다. squash와 rebase는 같은 문제를 만든다.

### 3-4. develop에서 만든 수정이 운영에도 필요할 때 (cherry-pick)

`develop`에서 작업한 뒤 운영에도 필요해진 경우, 브랜치를 release로 머지하지 않고 **해당 커밋만 cherry-pick**한다. 머지하면 develop의 다른 미출시 커밋이 같이 따라간다.

```mermaid
%%{init: {'gitGraph': {'mainBranchName': 'develop'}}}%%
gitGraph
  commit id: "기능 A"
  branch "release/v1.4"
  checkout "release/v1.4"
  commit id: "v1.4.0" tag: "prod-v1.4.0"
  checkout develop
  branch "yhkim13/crb-230"
  checkout "yhkim13/crb-230"
  commit id: "버그 수정 X"
  checkout develop
  merge "yhkim13/crb-230"
  checkout "release/v1.4"
  cherry-pick id: "버그 수정 X" tag: "dev-v1.4.9 → prod-v1.4.1"
```

cherry-pick한 커밋에 dev 태그로 stg 확인 후, 같은 커밋에 prod 태그를 붙인다.

### 3-5. 다음 버전 출시 (release/v1.5 만들기)

3-2를 다시 한다. `release/v1.5`를 분기한 뒤부터 `release/v1.4`는 동결한다. 운영 수정은 `release/v1.5` 끝에서 분기한다.

### 3-6. 종합 예시 (v1.4 출시 → 운영 수정 → v1.5 출시 → 운영 수정)

앞의 상황들이 한 흐름에서 이어지는 모습이다. 가장 위가 시작이고 아래로 시간이 흐른다. `develop`은 쉬지 않고 다음 버전 작업을 받는다.

```mermaid
%%{init: {'gitGraph': {'mainBranchName': 'develop'}}}%%
gitGraph
  commit id: "1.4 기능 A"
  commit id: "1.4 기능 B"
  branch "release/v1.4"
  checkout "release/v1.4"
  commit id: "v1.4 분기" tag: "dev-v1.4.0"
  checkout develop
  commit id: "1.5 기능 C"
  checkout "release/v1.4"
  branch "fix/yhkim13/crb-301"
  checkout "fix/yhkim13/crb-301"
  commit id: "QA 버그 수정" tag: "dev-v1.4.1"
  checkout "release/v1.4"
  merge "fix/yhkim13/crb-301" tag: "prod-v1.4.0"
  checkout develop
  merge "fix/yhkim13/crb-301"
  commit id: "1.5 기능 D"
  branch "yhkim13/crb-302"
  checkout "yhkim13/crb-302"
  commit id: "버그 수정 X" tag: "dev-v1.5.1"
  checkout develop
  merge "yhkim13/crb-302"
  checkout "release/v1.4"
  cherry-pick id: "버그 수정 X" tag: "dev-v1.4.2 → prod-v1.4.1"
  checkout develop
  commit id: "1.5 기능 E"
  branch "release/v1.5"
  checkout "release/v1.5"
  commit id: "v1.5 분기" tag: "dev-v1.5.2"
  checkout develop
  commit id: "1.6 기능 F"
  checkout "release/v1.5"
  branch "fix/yhkim13/crb-303"
  checkout "fix/yhkim13/crb-303"
  commit id: "QA 버그 수정 2" tag: "dev-v1.5.3"
  checkout "release/v1.5"
  merge "fix/yhkim13/crb-303" tag: "prod-v1.5.0"
  checkout develop
  merge "fix/yhkim13/crb-303"
  checkout "release/v1.5"
  branch "fix/yhkim13/crb-304"
  checkout "fix/yhkim13/crb-304"
  commit id: "운영 버그 수정" tag: "dev-v1.5.4"
  checkout "release/v1.5"
  merge "fix/yhkim13/crb-304" tag: "prod-v1.5.1"
  checkout develop
  merge "fix/yhkim13/crb-304"
```

| 단계 | 상황                                | 무엇을 했나                                                                                                                  | stg    | prod        |
| ---- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------ | ----------- |
| 1    | 1.4 기능이 모임                     | `develop`에서 `release/v1.4` 분기, `dev-v1.4.0` 태그                                                                         | v1.4.0 | (이전 버전) |
| 2    | 1.4 QA에서 버그 발견                | `release/v1.4` 끝에서 `fix/yhkim13/crb-301` 분기, 수정 후 `dev-v1.4.1`로 확인                                                | v1.4.1 | (이전 버전) |
| 3    | 1.4 출시                            | `fix`를 `release/v1.4`와 `develop`에 머지, release 쪽 커밋에 `prod-v1.4.0`                                                   | v1.4.1 | **v1.4.0**  |
| 4    | 1.5 개발 중 develop에서 발견한 버그 | `develop`에서 `yhkim13/crb-302`로 수정, `develop`에 머지, `dev-v1.5.1`로 확인                                                | v1.5.1 | v1.4.0      |
| 5    | 그 버그가 운영(1.4)에도 있음        | `release/v1.4`에 해당 커밋만 cherry-pick (PR은 `fix/`로 시작하는 브랜치로), `dev-v1.4.2`로 확인 후 같은 커밋에 `prod-v1.4.1` | v1.4.2 | **v1.4.1**  |
| 6    | 1.5 기능이 모임                     | `develop`에서 `release/v1.5` 분기, `dev-v1.5.2` 태그. 이후 `release/v1.4`는 동결                                             | v1.5.2 | v1.4.1      |
| 7    | 1.5 QA에서 버그 발견                | `release/v1.5` 끝에서 `fix/yhkim13/crb-303` 분기, `dev-v1.5.3`으로 확인. 그동안 `develop`은 1.6 작업(기능 F)을 계속 받는다   | v1.5.3 | v1.4.1      |
| 8    | 1.5 출시                            | `fix`를 `release/v1.5`와 `develop`에 머지, `prod-v1.5.0`                                                                     | v1.5.3 | **v1.5.0**  |
| 9    | 운영(1.5) 버그                      | `release/v1.5` 끝에서 `fix/yhkim13/crb-304` 분기, `dev-v1.5.4`로 확인, 양쪽에 머지, `prod-v1.5.1`                            | v1.5.4 | **v1.5.1**  |

이 흐름에서 확인할 것:

- `release/v1.4`는 6단계 이후 건드리지 않는다. 9단계의 운영 수정은 `release/v1.5` 끝에서 분기한다.
- 같은 minor 안에서 dev 태그와 prod 태그의 패치 번호가 달라도 된다. (`dev-v1.5.4` 확인 → `prod-v1.5.1`)
- 운영에 반영하는 수정은 항상 `release/*`에서 분기해 `develop`에도 머지하거나(2, 7, 9단계), `develop`에서 만든 수정을 cherry-pick한다(5단계). `develop`에서 분기한 브랜치를 release에 머지하는 경우는 없다.
- prod 태그(3, 5, 8, 9단계)는 모두 `release/v{M.m}`의 커밋이고 태그의 minor와 브랜치의 minor가 같다.
- 도식의 cherry-pick은 단순화한 것이다. 실제로는 `fix/<이름>/crb-N` 브랜치에 cherry-pick한 뒤 PR로 `release/v1.4`에 머지한다.

## 4. 머지/분기 규칙 요약

| 하려는 일                    | 분기                | 머지 대상                      | 태그              |
| ---------------------------- | ------------------- | ------------------------------ | ----------------- |
| 일반 이슈                    | `develop`           | `develop`                      | (선택) dev        |
| 운영 버전 수정               | `release/v{M.m}` 끝 | `release/v{M.m}` + `develop`   | dev로 확인 → prod |
| develop 수정이 운영에도 필요 | -                   | `release/v{M.m}`에 cherry-pick | dev로 확인 → prod |
| 새 minor 출시                | `develop`           | -                              | dev → prod (`.0`) |

## 5. 브랜치 보호

- `develop`, `release/**`: PR 필수, CI 통과 필수, force push와 삭제 금지.
- `prod-v*` 태그: 생성 권한을 관리자로 제한한다. (GitHub Tag ruleset)
- CI(`ci.yml`)는 `develop`과 `release/**`를 대상으로 하는 PR에서 실행한다.
- PR 브랜치 검사(`ci.yml`의 `branch rule` job, 필수 상태 체크로 지정):
  - 머지 대상이 `release/**`이면 PR 브랜치 이름이 `fix/<이름>/crb-N`이어야 한다. 일반 이슈 브랜치를 실수로 release에 머지하는 것을 막는다.
  - `fix/` 브랜치는 `develop` 또는 `release/**`로만 머지할 수 있다. (운영 수정은 두 곳에 머지하므로 `develop`도 허용)
  - `fix/` 브랜치 이름은 `fix/<이름>/crb-N` 형식이어야 한다.

로컬 훅은 우회할 수 있으므로 위 서버 규칙이 실제 강제 수단이다. 훅(8장)은 실수를 push 전에 알려 주는 용도다.

## 6. 워크플로 검사 (prod 태그 강제)

`production.yml`에서 이미지를 빌드하기 전에 아래를 확인하고, 하나라도 어긋나면 실패시킨다.

1. 태그가 `prod-v{M}.{m}.{p}` 형식이다.
2. `origin/release/v{M.m}` 브랜치가 존재한다.
3. 태그된 커밋이 그 브랜치에 포함돼 있다. (`git merge-base --is-ancestor $GITHUB_SHA origin/release/v{M.m}`)

체크아웃은 `fetch-depth: 0`이 필요하다. 이 검사는 `production.yml`의 `verify-tag` job이고, `build`와 `deploy`는 이 job이 성공한 뒤에만 실행된다.

알려진 한계: 3번은 "포함 여부"만 보므로, release 브랜치를 분기하기 이전의 develop 커밋에도 prod 태그가 통과한다. 필요해지면 "태그 커밋이 release 브랜치의 선두일 것"으로 조인다.

CI는 `fix/` 브랜치에 develop의 미출시 커밋이 섞였는지는 검사하지 않는다. 운영 수정을 develop에 먼저 머지하면 그 커밋이 develop에도 있게 되어 "develop 커밋이 섞였다"와 구분되지 않기 때문이다. 이 검사는 로컬 pre-push 훅(8장)이 맡는다.

## 7. 도입 절차 (기존 `release`, `v1.0.0` 정리)

`release`(파일)와 `release/v1.0`(디렉터리)은 이름이 충돌해 공존할 수 없으므로 이름을 바꾸는 방식으로 옮긴다.

1. GitHub 저장소 설정의 브랜치 이름 변경으로 `release`를 `release/v1.0`으로 바꾼다. (열린 PR과 보호 규칙이 따라간다.)
2. 로컬은 `git fetch --prune` 후 `git branch -m release release/v1.0`, `git branch -u origin/release/v1.0`을 실행한다.
3. `ci.yml`의 대상 브랜치를 `release/**`로 바꾸고 `production.yml`에 6장의 검사를 추가한다.
4. `release/**` 브랜치 보호와 `prod-v*` 태그 규칙을 설정한다.
5. 용도가 끝난 `v1.0.0` 브랜치를 삭제한다.

## 8. pre-push 훅 설치 (작업자와 AI 에이전트 모두 필수)

[`.githooks/pre-push`](../.githooks/pre-push)는 push 전에 아래를 검사하고, 어긋나면 push를 중단한다.

- 브랜치 이름: `develop`, `release/v{M.m}`, `<이름>/crb-N`, `fix/<이름>/crb-N`만 허용.
- `fix/*` 브랜치에 `develop`의 미출시 커밋이 섞여 있지 않은지 (최신 `origin/release/v*` 기준).
- 태그 이름: `dev-v{M.m}.{p}[-접미사]`, `prod-v{M.m}.{p}`만 허용.
- `prod-v{M.m}.{p}` 태그가 가리키는 커밋이 `origin/release/v{M.m}`에 포함되어 있는지.

검사는 로컬에 있는 `origin/*` 정보를 쓰므로 push 전에 `git fetch`를 해 두어야 정확하다.

### 설치 (저장소를 받은 뒤 한 번만)

```bash
git config core.hooksPath .githooks
```

파일을 복사해서 쓰려면 아래도 된다. 이 경우 훅이 바뀌어도 자동으로 따라가지 않으므로 위 방법을 권장한다.

```bash
cp .githooks/pre-push .git/hooks/pre-push && chmod +x .git/hooks/pre-push
```

설치 확인: `git config core.hooksPath`가 `.githooks`를 출력해야 한다.

### 에이전트(Claude Code, Codex 등) 지침

같은 내용을 `AGENTS.md`에도 적어 두었다. (`CLAUDE.md`는 `AGENTS.md`를 가리킨다.)

- 이 저장소에서 처음 작업을 시작할 때 `git config core.hooksPath`를 확인한다. 비어 있으면 위 설치 명령을 실행한 뒤 작업을 이어간다.
- worktree를 새로 만든 경우에도 확인한다. `core.hooksPath`는 저장소 설정이라 공유되지만, 설정이 비어 있을 수 있다.
- 훅이 push를 거부하면 `--no-verify`로 우회하지 말고, 메시지대로 브랜치 이름, 분기 지점, 태그를 고친다.
- `fix/` 브랜치의 develop PR이 충돌하면 3-3의 "develop PR이 충돌할 때"를 따른다.
- 브랜치를 만들 때 규칙: 일반 이슈는 `develop`에서 `<이름>/crb-N`, 운영 중인 버전의 수정은 `release/v{M.m}` 끝에서 `fix/<이름>/crb-N`.
- 운영 코드(release)에 반영해야 할 develop의 수정은 브랜치를 머지하지 않고 cherry-pick한다.
