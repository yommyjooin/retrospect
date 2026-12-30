// 요청의 401이 로그인을 끈 뒤 어디로 갈지(web-client-auth.md 2-2 13·15). 요청을 낸 컴포넌트는 정하지 않는다:
// 그 컴포넌트는 응답이 올 때 이미 사라졌을 수 있다. 응답이 온 때 **지금 떠 있는 화면**이 정한다.
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';

const NEEDS_LOGIN = /^\/(seasons|diary|more|azit)(\/|$)|^\/i\/[^/]+\/manage\/?$/;
/** 로그인 없이는 그릴 수 없는 화면의 주소다 */
export const needsLogin = (pathname: string): boolean => NEEDS_LOGIN.test(pathname);

/** 마당의 규칙. true: 마당이 처리했다. false: 웹 첫 주소로 간다 */
type YardLogout = () => boolean;
let yard: YardLogout | null = null;

/** 떠 있는 마당이 자기 규칙을 건다. 돌려준 함수를 마당이 사라질 때 부른다 */
export function setYardLogout(take: YardLogout): () => void {
	yard = take;
	return () => {
		if (yard === take) yard = null;
	};
}

let leaving = false;
/** 401로 웹 첫 주소로 가는 중이다. 마당은 그 이동을 기록 되돌리기로 덮지 않는다(계약 13) */
export const leavingForFirstAddress = (): boolean => leaving;

let screen = 0;
/** 다른 주소의 화면으로 옮겼다(레이아웃이 부른다) */
export const noteScreenChange = (): void => void (screen += 1);
export function markScreen(): () => boolean {
	const at = screen;
	return () => screen === at;
}

function toFirstAddress(): void {
	if (leaving) return;
	leaving = true;
	void goto(resolve('/'), { replaceState: true }).finally(() => {
		leaving = false;
	});
}

/**
 * 떠난 화면이 보낸 쓰기의 401: 로그인이 필요한 화면이면 웹 첫 주소로 간다. 마당은 로그아웃을 보고 스스로 로그인 전 모습이 된다
 * (마당에는 "보낸 쪽이 옮긴다"가 걸리지 않는다: `markLoggedOut(false)`)
 */
export function followLeftLogout(): void {
	if (needsLogin(page.url.pathname)) toFirstAddress();
}

/**
 * 로그인을 끈 뒤(`markLoggedOut`) 부른다. 마당이 떠 있으면 마당의 규칙, 로그인이 필요한 화면이면 웹 첫 주소로 replace,
 * 그 밖(웹 첫 주소의 로그인 시트 등)은 그대로다. 여러 요청이 함께 불러도 이동은 한 번이다.
 */
export function followRequestLogout(): void {
	if (leaving) return;
	const taken = yard?.();
	if (taken === true || (taken === undefined && !needsLogin(page.url.pathname))) return;
	toFirstAddress();
}
