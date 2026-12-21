# #649 로그인 방법 켜짐 — 웹 (feat/auth-methods-web)

> 서버 쪽 노트는 `progress/2026-12-21-649-auth-methods.md`(서버 에이전트). 이 파일은 웹만.

## 한 일
- `features/auth/auth-methods.svelte.ts`: `loadAuthMethods`(문서당 한 번, 20초 `setTimeout` 고정, `200`만 결과, 본문 모양 검사, 실패·시간 초과는 둘 다 켜짐, 20초 뒤 결과 버림)와 `authMethods` 상태. `routes/+layout.ts`가 `checkSession`과 함께 부른다.
- `Landing`·`LoginSheet` 처음 단계: 결과 전 버튼·두 계정 안내·꺼짐 문장 없음. 둘 다 꺼짐은 "지금은 로그인할 수 없어요."(`messages.loginUnavailable`).
- 모의 API `src/mocks/auth-methods.ts`(`setMockAuthMethods`), `features/auth/auth-methods.test.ts`(모양 검사).
- 계정 삭제 다시 확인은 손대지 않음(2-7 6).

## 결정과 이유
- 응답 타입: 처음에는 `pending-wire.ts` 손 타입이었다. 서버 머지 뒤 `npm run api:types`로 다시 생성하고 `wire.ts`의 `AuthMethodsWire = S['Methods']`로 바꿨다. `pending-wire.ts`·`as ApiPath` 캐스트는 지웠다.

## 남은 일
- (끝) 타입 재생성과 pending-wire 삭제.
- flows 04-login 4-1 문장 고침(PM 몫, 보고에 제안).

## 다음 시작점
- `web/src/lib/features/auth/auth-methods.svelte.ts`
