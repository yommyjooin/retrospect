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

/**
 * 로그인을 끈 뒤(`markLoggedOut`) 부른다. 마당이 떠 있으면 마당의 규칙, 로그인이 필요한 화면이면 웹 첫 주소로 replace,
 * 그 밖(웹 첫 주소의 로그인 시트 등)은 그대로다. 여러 요청이 함께 불러도 이동은 한 번이다.
 */
export function followRequestLogout(): void {
	if (leaving) return;
	const taken = yard?.();
	if (taken === true || (taken === undefined && !needsLogin(page.url.pathname))) return;
	leaving = true;
	void goto(resolve('/'), { replaceState: true }).finally(() => {
		leaving = false;
	});
}
