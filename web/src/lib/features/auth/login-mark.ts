// 기기 표시 "로그인한 적 있음"(#120, flows landing-120.md "로그인 표시"). `/`를 열 때 세션 확인을 기다릴지 고르는 데만 쓴다.
// 적고 지우는 자리는 state.svelte.ts뿐이다. 실패해도 알리지 않는다: 로그인과 로그아웃은 그대로 끝난다.
import { getPlatform } from '#lib/platform/index.js';

export function writeLoginMark(): void {
	void getPlatform()
		.then((p) => p.storage.set('hasLoggedIn', true))
		.catch(() => undefined);
}

export function removeLoginMark(): void {
	void getPlatform()
		.then((p) => p.storage.remove('hasLoggedIn'))
		.catch(() => undefined);
}

/** 참이 아니면(없음, 읽기 오류, 모르는 값) false */
export async function readLoginMark(): Promise<boolean> {
	try {
		return (await (await getPlatform()).storage.get('hasLoggedIn')) === true;
	} catch {
		return false;
	}
}
