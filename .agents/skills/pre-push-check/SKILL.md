---
name: pre-push-check
description: cheers-be 백엔드 변경을 push하거나 PR을 만들기 직전에 실행하는 검사(포맷터/린터, 단위 테스트, e2e, CI migration job과 같은 DB 검사). push, PR 생성, "푸시 전 검사"를 요청받았을 때 사용한다.
---

# push 전 검사

push나 PR 생성 직전에 아래를 **순서대로** 실행하고, 모두 통과했을 때만 push한다. 실행하지 못한 검사는 통과했다고 말하지 말고 어떤 검사를 왜 못 했는지 그대로 보고한다. 단계가 실패하면 원인을 고치고 그 단계부터 다시 실행한다.

저장소 루트(`cheers-be`)에서 실행한다. 시작 전에 `git status`로 의도하지 않은 변경이 없는지 본다.

## 1. 포맷터와 린터

```bash
bun run format
bun run format:check
bun run lint
```

**문서나 설정(`*.md`, JSON, YAML 등)만 바뀌어도 `bun run format`과 `bun run format:check`는 항상 실행한다.** 변경 종류를 이유로 건너뛰지 않는다. CI `Format` 단계는 문서만 바뀐 PR에서도 돈다.

바뀐 파일을 diff로 확인하고 변경에 포함한다. `admin/`을 바꿨다면 그 앱에 설정된 포매터/린터가 있는지 `admin/package.json`을 확인하고, 있으면 실행한다. 없으면 없다고 보고한다.

## 2. 단위 테스트

```bash
bun run test
```

## 3. e2e 테스트

포트 55432의 전용 Postgres가 필요하다. 임시로 띄우고, 끝나면(실패해도) 내린다.

```bash
docker run -d --rm --name cheers-e2e-db -e POSTGRES_USER=cheers -e POSTGRES_PASSWORD=password -e POSTGRES_DB=cheers_e2e -p 55432:5432 postgres:17
DATABASE_URL=postgresql://cheers:password@localhost:55432/cheers_e2e bun run db:migrate
bun run test:e2e
docker rm -f cheers-e2e-db
```

DB가 뜨지 않거나 포트 55432가 이미 사용 중이면 e2e는 실행하지 못한 것으로 보고한다.

## 4. DB 검사 (CI `migration` job과 같은 검사)

`drizzle/`이나 `docs/schema/`가 PR 대상 브랜치와 달라졌는지 먼저 확인한다. 둘 다 바뀌지 않았으면 이 단계는 건너뛰고 건너뛰었다고 보고한다.

```bash
git diff --name-only <PR 대상 브랜치>...HEAD -- drizzle docs/schema
```

바뀌었다면 **깨끗한** 임시 Postgres에서 실행한다. 다른 브랜치의 테이블이 섞이지 않게 매번 새로 띄운다.

```bash
docker run -d --rm --name cheers-schema-docs -e POSTGRES_USER=cheers -e POSTGRES_PASSWORD=password -e POSTGRES_DB=cheers -p 127.0.0.1:55433:5432 postgres:17
export DATABASE_URL=postgresql://cheers:password@localhost:55433/cheers
bun run db:migrate
bun run db:migrate        # 이미 적용된 마이그레이션을 다시 돌려도 no-op이어야 한다
bun run db:generate       # 실행 후 drizzle/ 에 변경이 생기면 마이그레이션이 빠진 것이다
git status --porcelain drizzle
bun run db:docs
bun run db:docs:check
docker rm -f cheers-schema-docs
```

- `db:generate` 뒤 `git status --porcelain drizzle`에 이 작업이 만들지 않은 변경이 나오면 마이그레이션을 커밋하지 않은 것이다. 생성된 파일을 커밋에 포함한다(직접 고치지 않는다).
- `db:docs`가 `docs/schema/`를 바꾸면 그 변경을 함께 커밋한다. 직접 고치지 않는다.

## 보고

각 단계의 결과(통과, 실패, 건너뜀과 이유)를 한 줄씩 정리해 보고한다.
