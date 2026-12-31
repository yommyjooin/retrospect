// 로그인 방법 켜짐(#649, web-client-auth.md 2-7). 서버 `GET /auth/methods`의 결과를 문서가 살아 있는 동안 메모리에 둔다(기기에 저장하지 않는다).
// - 앱이 시작할 때 세션 확인과 함께 한 번 보낸다(`loadAuthMethods`, routes/+layout.ts). 같은 문서에서 다시 묻지 않는다.
// - 결과 전(`known` false)에는 화면이 카카오 버튼만 그린다(#120, login-buttons.svelte.ts). 번호 버튼·두 계정 안내·꺼짐 문장은 결과 뒤다.
// - 200이 아닌 응답·끊김·모양 다름·20초 시간 초과는 둘 다 켜짐으로 정한다. 20초 뒤 온 결과는 쓰지 않는다.
import { send, type AuthMethodsWire } from '#lib/api/index.js';
import { startSession } from './session';
import { SESSION_CHECK_TIMEOUT_MS } from './state.svelte';

class AuthMethodsState {
	/** 결과가 정해졌나(응답·실패·20초). false인 동안 화면은 카카오 버튼만 그린다 */
	known = $state(false);
	phone = $state(true);
	kakao = $state(true);
}

export const authMethods = new AuthMethodsState();

/** 본문 모양 검사: JSON 객체이고 `phone`·`kakao`가 둘 다 불리언이어야 한다. 다른 키는 무시한다. 아니면 null */
export function parseAuthMethods(body: unknown): AuthMethodsWire | null {
	if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
	const { phone, kakao } = body as Record<string, unknown>;
	if (typeof phone !== 'boolean' || typeof kakao !== 'boolean') return null;
	return { phone, kakao };
}

function settle(value: AuthMethodsWire | null): void {
	// 20초가 지나 정한 값은 늦은 결과로 바꾸지 않는다
	if (authMethods.known) return;
	authMethods.phone = value?.phone ?? true;
	authMethods.kakao = value?.kakao ?? true;
	authMethods.known = true;
}

let started = false;

/** 문서 하나에서 한 번만 보낸다. 20초 시계는 `setTimeout`이다(시험이 `page.clock`으로 흘린다) */
export function loadAuthMethods(): Promise<void> {
	if (started) return Promise.resolve();
	started = true;
	const controller = new AbortController();
	const timer = setTimeout(() => {
		settle(null);
		controller.abort();
	}, SESSION_CHECK_TIMEOUT_MS);
	return (async () => {
		try {
			const api = await startSession();
			const res = await send<unknown>(api, 'GET', '/auth/methods', { signal: controller.signal });
			settle(res.ok && res.status === 200 ? parseAuthMethods(res.data) : null);
		} catch {
			settle(null);
		} finally {
			clearTimeout(timer);
		}
	})();
}
