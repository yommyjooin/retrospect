import type { SessionAdapter } from '../types';

const CHANNEL = 'retrospect-session';

/**
 * 웹 세션: 토큰 없음(D-1). 세션은 API가 준 HttpOnly 쿠키라 JS가 읽지 못한다.
 * 로그인·로그아웃은 BroadcastChannel로 다른 탭에 알린다. 저장소를 쓰지 않는다.
 */
export function createWebSession(): SessionAdapter {
	const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
	return {
		credentials: 'include',
		client: 'web',
		authorization: () => Promise.resolve(null),
		notify(change) {
			channel?.postMessage(change);
		},
		onChange(listener) {
			if (!channel) return () => {};
			const handler = (event: MessageEvent<unknown>) => {
				if (event.data === 'login' || event.data === 'logout') listener(event.data);
			};
			channel.addEventListener('message', handler);
			return () => channel.removeEventListener('message', handler);
		}
	};
}
