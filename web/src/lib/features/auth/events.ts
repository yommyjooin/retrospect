// 로그인·로그아웃 알림(같은 탭 안). 쓰던 글 저장소가 듣는다(web-client-parts.md 2-5).
/** 로그인을 알게 된 길: 이 탭의 로그인(번호·카카오), 다른 탭의 로그인 알림, 그 밖의 세션 확인(시작·다시 확인·늦은 확인). #754 */
export type LoginFrom = 'this-tab' | 'other-tab' | 'check';
type Listener = (userId: string, from: LoginFrom) => void;
const loginListeners = new Set<Listener>();
const logoutListeners = new Set<() => void>();

/** 로그인 성공 때 부른다(쓰던 글 onLogin 등). 돌려준 함수를 부르면 그만 받는다 */
export function onLogin(listener: Listener): () => void {
	loginListeners.add(listener);
	return () => void loginListeners.delete(listener);
}

/** 로그아웃 때 부른다(쓰던 글 clearAll 등) */
export function onLogout(listener: () => void): () => void {
	logoutListeners.add(listener);
	return () => void logoutListeners.delete(listener);
}

export function emitLogin(userId: string, from: LoginFrom): void {
	for (const l of loginListeners) l(userId, from);
}

export function emitLogout(): void {
	for (const l of logoutListeners) l();
}
