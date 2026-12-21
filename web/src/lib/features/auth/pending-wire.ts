// 서버 OpenAPI에 아직 없는 이름(#649). 서버 `GET /auth/methods`(contracts/auth.md)가 머지돼 `npm run api:types`로 생성 타입에 올라오면
// 이 파일을 지우고 `wire.ts`의 `S['AuthMethods']` 별칭으로 바꾼다(그때 `auth-methods.svelte.ts`의 `as ApiPath` 캐스트도 뺀다).

/** `GET /auth/methods` 200 본문. 다른 키는 무시한다 */
export interface AuthMethodsWire {
	readonly phone: boolean;
	readonly kakao: boolean;
}
