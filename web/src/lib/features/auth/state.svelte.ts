// 로그인 상태(web-client-auth.md 2-2). 메모리에만 둔다. 기기 저장소에 쓰지 않는다.
// 앱이 시작할 때 GET /auth/me: 200이면 로그인, 401이면 로그인 전. 로그인했으면 GET /me/profile로 닉네임과 아이콘을 안다
// (둘 다 null이면 처음 짓기 전, web-client-scene.md 3-4).
// 웹은 토큰을 읽지도 저장하지도 않는다(세션은 API 쿠키). 로그인 응답 본문의 token도 읽지 않는다.
import { send, type CurrentUserWire, type IconWire, type MyProfileWire } from '#lib/api/index.js';
import { getPlatform } from '#lib/platform/index.js';
import { emitLogin, emitLogout } from './events';
import { startSession } from './session';

export type AuthStatus = 'unknown' | 'out' | 'in';

class AuthState {
	status = $state<AuthStatus>('unknown');
	/** 로그인한 계정 id. 쓰던 글의 주인(ownerUserId)에만 쓴다. 화면에 보이지 않는다 */
	userId = $state<string | null>(null);
	/** 내 닉네임. null이면 닉네임 짓기 전(또는 로그인 전) */
	nickname = $state<string | null>(null);
	/** 내 사람 아이콘. 닉네임과 함께 있거나 함께 null */
	icon = $state<IconWire | null>(null);
}

/** 화면이 읽는 로그인 상태 */
export const auth = new AuthState();


function setOut(): void {
	auth.status = 'out';
	auth.userId = null;
	auth.nickname = null;
	auth.icon = null;
}

/** GET /me/profile. 읽었으면 true(401이면 로그인 전으로 바꾼다) */
async function readProfile(): Promise<boolean> {
	const api = await startSession();
	const res = await send<MyProfileWire>(api, 'GET', '/me/profile');
	if (res.ok) {
		const both = res.data.nickname !== null && res.data.icon !== null;
		auth.nickname = both ? res.data.nickname : null;
		auth.icon = both ? res.data.icon : null;
		return true;
	}
	if (res.status === 401) setOut();
	return false;
}

let checking: Promise<void> | null = null;

async function check(): Promise<void> {
	const api = await startSession();
	const res = await send<CurrentUserWire>(api, 'GET', '/auth/me');
	if (!res.ok) {
		// 401: 로그인 전. 끊김: 로그인 전으로 보고, 남길 때 다시 묻는다(서버가 401로 바로잡는다).
		setOut();
		return;
	}
	const before = auth.userId;
	auth.userId = res.data.user.id;
	await readProfile();
	if (auth.userId !== null) auth.status = 'in';
	if (before !== auth.userId && auth.userId !== null) emitLogin(auth.userId);
}

/** GET /auth/me로 세션을 확인한다. 한 번만 보낸다(다시 보려면 recheckSession) */
export function checkSession(): Promise<void> {
	checking ??= check();
	return checking;
}

/** 다른 탭의 로그인·로그아웃 알림을 받으면 다시 확인한다(web-client-auth.md 2-4) */
export function recheckSession(): Promise<void> {
	checking = check();
	return checking;
}

/** 인증번호 확인 성공 뒤(서버가 쿠키를 줬다). 닉네임을 다시 읽는다 */
export async function markLoggedIn(userId: string): Promise<void> {
	auth.userId = userId;
	auth.nickname = null;
	auth.icon = null;
	checking = Promise.resolve();
	await readProfile();
	if (auth.userId === null) return;
	auth.status = 'in';
	emitLogin(userId);
	(await getPlatform()).session.notify('login');
}

/** 401을 받았다: 메모리 상태를 끈다. 쓰던 글은 남는다(web-client-auth.md 2-3) */
export function markLoggedOut(): void {
	setOut();
	checking = Promise.resolve();
}

/** 처음 짓기를 저장했다(POST /me/profile 201·200의 응답 값) */
export function markProfile(nickname: string, icon: IconWire): void {
	auth.nickname = nickname;
	auth.icon = icon;
}

/** 프로필을 다시 읽는다(profile_exists: 다른 기기에서 이미 지었다). 읽었으면 true */
export function rereadProfile(): Promise<boolean> {
	return readProfile();
}

/** 로그아웃: 서버 세션을 끝내고 이 기기의 쓰던 글을 지운다(D-8). 화면(더보기)은 다음 이슈 */
export async function logout(): Promise<void> {
	const api = await startSession();
	await send(api, 'POST', '/auth/logout');
	markLoggedOut();
	emitLogout();
	(await getPlatform()).session.notify('logout');
}

let watching = false;

/** 다른 탭의 로그인·로그아웃을 따라간다. 앱 시작 때 한 번 */
export async function watchSessionChanges(): Promise<void> {
	if (watching) return;
	watching = true;
	const platform = await getPlatform();
	platform.session.onChange((change) => {
		if (change === 'logout') {
			markLoggedOut();
			emitLogout();
		} else void recheckSession();
	});
}
