# 코딩 체크리스트

코드를 짜거나 고칠 때 확인하는 규칙이다. 에이전트는 코드를 변경하기 전에 읽는다. 질문에 답하거나 코드를 읽기만 할 때는 볼 필요 없다.

## DTO와 Swagger

Swagger 문서는 `nest-cli.json`의 `@nestjs/swagger` 플러그인이 DTO 필드 타입을 읽어 만든다.

### 상속한 DTO에서 부모 필드의 타입을 다시 선언하지 않기

- 자식 DTO에서 부모와 같은 이름의 필드를 다시 선언하지 않는다. `declare`, `override`, 타입만 바꾼 재선언 모두 해당한다.
- 이유: 부모 DTO가 문서에 먼저 올라오면 Swagger가 부모의 필드 메타데이터를 자식에게도 있는 것으로 보고 자식의 타입을 버린다. 목록 API(`SentRequestDto`)가 상세 API보다 먼저 등록되어 있어서, 상세 DTO가 `declare graduated: RequestGraduatedDetailDto`로 타입을 바꿔도 문서에는 부모의 `RequestGraduatedDto`가 나왔다 (CRB-105). 문서가 읽히는 순서에 따라 결과가 달라져, DTO 하나만 따로 띄워 보면 재현되지 않는다.
- 대신 공통 필드만 담은 베이스 클래스를 만들고, 타입이 다른 필드는 각 클래스가 자기 것으로 선언한다.

```ts
// 나쁜 예
export class SentRequestDto {
  graduated: RequestGraduatedDto;
}
export class SentRequestDetailDto extends SentRequestDto {
  declare graduated: RequestGraduatedDetailDto;
}

// 좋은 예: graduated를 베이스에 두지 않음
export class SentRequestBaseDto {
  id: string;
}
export class SentRequestDto extends SentRequestBaseDto {
  graduated: RequestGraduatedDto;
}
export class SentRequestDetailDto extends SentRequestBaseDto {
  graduated: RequestGraduatedDetailDto;
}
```

- 필드를 추가만 하는 상속(`CoffeeChatRequestDetailDto extends CoffeeChatRequestDto` 등)과 `PickType` · `OmitType`은 괜찮다.
- `src/global/swagger/swagger.config.spec.ts`의 `DTO inheritance` 테스트가 모든 `*.dto.ts`에서 부모와 같은 이름의 필드를 선언한 자식을 찾아 실패시킨다.
- 상세 응답에 새 DTO를 쓰게 되면, 같은 스펙 파일에서 문서에 그 타입이 실제로 나오는지도 확인한다.

관련 흐름: [docs/sequence/README.md](sequence/README.md) 목록의 "Swagger 문서: DTO 상속과 필드 타입 재정의" 다이어그램

## 변경 종류별 확인

| 변경                   | 확인할 것                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| API 추가, 흐름 변경    | 해당 `docs/sequence/` 다이어그램을 같이 수정하고 `docs/sequence/README.md` 목록에 반영                               |
| `drizzle/schema/` 변경 | `bun run db:generate`로 마이그레이션 생성(생성된 파일을 직접 고치지 않음), `bun run db:docs`로 `docs/schema/` 재생성 |
| 어드민 화면 변경       | 짝이 되는 `src/manager/` API와 필요하면 `src/admin-repository/`도 확인                                               |
| DTO 상속               | 위 "DTO와 Swagger"                                                                                                   |
