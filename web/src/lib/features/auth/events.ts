// 로그인·로그아웃 알림(같은 탭 안). 쓰던 글 저장소가 듣는다(web-client-parts.md 2-5).
type Listener = (userId: string) => void;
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

export function emitLogin(userId: string): void {
	for (const l of loginListeners) l(userId);
}

export function emitLogout(): void {
	for (const l of logoutListeners) l();
}
