// 늦은 세션 확인(#583): 계약 web-client-auth.md 2-2 "늦은 세션 확인" 2–5. 작성: test-designer(2026-12-19).
// 구현이 고치지 않는다. 틀렸다고 생각하면 보고한다(docs/engineering/testing.md).
// e2e(tests/acceptance/auth-late-check)로 화면에 드러나지 않는 메모리 상태(닉네임·아이콘·userId·로그인 방법·로그인 알림)를 여기서 본다.
// 요청은 기존 auth 단위 시험(session-epoch.test.ts)처럼 #lib/api send를 가짜로 바꾸고, 응답을 시험이 정한 때에 보낸다.
// markLoggedIn은 index에서 내보내지 않아 state.svelte에서 가져온다(session-epoch.test.ts와 같다).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.hoisted(() => vi.fn());
const emitLogin = vi.hoisted(() => vi.fn());
const notify = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/index.js', () => ({ send: sendMock, clearLists: vi.fn() }));
vi.mock('./session', () => ({ startSession: () => Promise.resolve({}) }));
vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve({ session: { notify } }) }));
vi.mock('./events', () => ({ emitLogin, emitLogout: vi.fn() }));

type State = typeof import('./state.svelte');

const ICON = {
	skin: 1,
	hair_style: 0,
	hair_color: 2,
	headwear: 0,
	headwear_color: 3,
	accessory: 0,
	accessory_color: 4,
	outfit_color: 5,
	scarf_color: 6
};
const OTHER_ICON = { ...ICON, skin: 4 };
const user = (id: string) => ({ id, login_method: 'phone' as const, phone: '+8210****5678' });
const me200 = (id: string) => ({ ok: true, status: 200, data: { user: user(id) } });
const profile200 = (nickname: string, icon = ICON) => ({
	ok: true,
	status: 200,
	data: { nickname, icon, nickname_changeable: true, icon_changeable: true }
});
const r401 = { ok: false, status: 401, data: { error: 'unauthorized' } };

interface Pending {
	path: string;
	resolve: (v: unknown) => void;
}
let pending: Pending[] = [];
let auto = new Map<string, unknown>();

/** 보낸 요청 하나(path)가 올 때까지 기다렸다가 그 응답을 보낸다 */
async function respond(path: string, value: unknown): Promise<void> {
	await vi.waitFor(() => expect(pending.some((p) => p.path === path)).toBe(true));
	const i = pending.findIndex((p) => p.path === path);
	const [p] = pending.splice(i, 1);
	p?.resolve(value);
}

/** 앞으로 오는 path 요청에는 바로 이 응답을 준다 */
function autoRespond(path: string, value: unknown): void {
	auto.set(path, value);
}

/** 기다리던 일이 모두 끝날 만큼 마이크로태스크를 돌린다 */
async function flush(): Promise<void> {
	for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

let s: State;

beforeEach(async () => {
	pending = [];
	auto = new Map();
	sendMock.mockReset();
	emitLogin.mockReset();
	notify.mockReset();
	sendMock.mockImplementation((_api: unknown, _method: string, path: string) =>
		auto.has(path) ? Promise.resolve(auto.get(path)) : new Promise((resolve) => pending.push({ path, resolve }))
	);
	vi.resetModules();
	s = await import('./state.svelte');
});

/** 로그인 상태로 시작한다(닉네임 "솔방울") */
async function loggedIn(): Promise<void> {
	autoRespond('/me/profile', profile200('솔방울'));
	await s.markLoggedIn(user('u1'));
	auto.delete('/me/profile');
	expect(s.auth.status).toBe('in');
	expect(s.auth.nickname).toBe('솔방울');
	emitLogin.mockReset();
	notify.mockReset();
}

function expectOut(): void {
	expect(s.auth.status).toBe('out');
	expect(s.auth.userId).toBeNull();
	expect(s.auth.nickname).toBeNull();
	expect(s.auth.icon).toBeNull();
	expect(s.auth.loginMethod).toBeNull();
	expect(s.auth.maskedPhone).toBeNull();
}

describe('늦은 세션 확인 — 로그아웃 뒤(계약 2·3)', () => {
	it('late_profile_200_of_check_after_logout_does_not_fill_nickname_or_icon', async () => {
		const check = s.checkSession();
		await respond('/auth/me', me200('u1'));
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/me/profile')).toBe(true));
		s.markLoggedOut();
		await respond('/me/profile', profile200('솔방울'));
		await check;
		await flush();
		expectOut();
		expect(emitLogin).not.toHaveBeenCalled();
	});

	it('late_auth_me_200_after_logout_does_not_set_user_or_status', async () => {
		const check = s.checkSession();
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/auth/me')).toBe(true));
		s.markLoggedOut();
		// 프로필 요청이 나가도 200을 준다(응답 순서가 바뀐 경우까지 본다)
		autoRespond('/me/profile', profile200('솔방울'));
		await respond('/auth/me', me200('u1'));
		await check;
		await flush();
		expectOut();
		expect(emitLogin).not.toHaveBeenCalled();
	});

	it('late_profile_200_of_recheck_after_logout_does_not_fill_nickname', async () => {
		await loggedIn();
		const check = s.recheckSession();
		await respond('/auth/me', me200('u1'));
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/me/profile')).toBe(true));
		s.markLoggedOut();
		await respond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await check;
		await flush();
		expectOut();
	});

	it('logout_during_profile_read_of_login_does_not_fill_nickname_or_set_in', async () => {
		const login = s.markLoggedIn(user('u1'));
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/me/profile')).toBe(true));
		s.markLoggedOut();
		await respond('/me/profile', profile200('솔방울'));
		await login;
		await flush();
		expectOut();
		expect(emitLogin).not.toHaveBeenCalled();
	});

	it('logout_during_refresh_profile_is_not_applied', async () => {
		await loggedIn();
		const refresh = s.refreshProfile();
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/me/profile')).toBe(true));
		s.markLoggedOut();
		await respond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await refresh;
		await flush();
		expectOut();
	});
});

describe('늦은 세션 확인 — 로그인 뒤(계약 2·4)', () => {
	it('late_401_of_check_sent_before_login_does_not_log_out', async () => {
		const check = s.checkSession();
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/auth/me')).toBe(true));
		autoRespond('/me/profile', profile200('솔방울'));
		await s.markLoggedIn(user('u1'));
		expect(s.auth.status).toBe('in');
		await respond('/auth/me', r401);
		await check;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u1');
		expect(s.auth.nickname).toBe('솔방울');
	});

	it('late_401_of_check_sent_before_a_newer_check_does_not_log_out', async () => {
		const old = s.checkSession();
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/auth/me')).toBe(true));
		const fresh = s.recheckSession();
		await vi.waitFor(() => expect(pending.filter((p) => p.path === '/auth/me')).toHaveLength(2));
		// 새 확인(나중에 보낸 것)이 먼저 200으로 끝난다
		const second = pending.filter((p) => p.path === '/auth/me')[1];
		pending.splice(pending.indexOf(second as Pending), 1);
		second?.resolve(me200('u1'));
		await respond('/me/profile', profile200('솔방울'));
		await fresh;
		expect(s.auth.status).toBe('in');
		await respond('/auth/me', r401);
		await old;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.nickname).toBe('솔방울');
	});
});

describe('로그아웃 뒤 새 세션 확인(계약 5)', () => {
	it('new_check_after_logout_200_logs_back_in_with_profile', async () => {
		await loggedIn();
		s.markLoggedOut();
		expectOut();
		autoRespond('/auth/me', me200('u1'));
		autoRespond('/me/profile', profile200('솔방울'));
		await s.recheckSession();
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u1');
		expect(s.auth.nickname).toBe('솔방울');
		expect(s.auth.icon).toEqual(ICON);
	});

	it('new_check_after_logout_applies_while_an_older_check_is_still_late', async () => {
		const old = s.checkSession();
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/auth/me')).toBe(true));
		s.markLoggedOut();
		autoRespond('/me/profile', profile200('솔방울'));
		const fresh = s.recheckSession();
		await vi.waitFor(() => expect(pending.filter((p) => p.path === '/auth/me')).toHaveLength(2));
		const second = pending.filter((p) => p.path === '/auth/me')[1];
		pending.splice(pending.indexOf(second as Pending), 1);
		second?.resolve(me200('u1'));
		await fresh;
		expect(s.auth.status).toBe('in');
		await respond('/auth/me', r401);
		await old;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.nickname).toBe('솔방울');
	});

	it('logout_then_login_then_new_profile_read_applies', async () => {
		await loggedIn();
		s.markLoggedOut();
		autoRespond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await s.markLoggedIn(user('u2'));
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u2');
		expect(s.auth.nickname).toBe('귤껍질');
		expect(s.auth.icon).toEqual(OTHER_ICON);
	});
});

/** 이 탭이 다른 탭에 login을 알린 횟수(platform session.notify('login')) */
const loginNotices = () => notify.mock.calls.filter((c) => c[0] === 'login').length;
const profileCalls = () => pending.filter((p) => p.path === '/me/profile').length;

/** 프로미스가 끝났는지 본다(끝날 때 표시) */
function track(p: Promise<void>): { done: () => boolean } {
	let done = false;
	void p.then(() => (done = true));
	return { done: () => done };
}

describe('새 확인에 밀린 로그인(계약 6)', () => {
	it('login_superseded_by_new_check_waits_for_it_then_succeeds_with_one_login_alert', async () => {
		const login = s.markLoggedIn(user('u1'));
		const state = track(login);
		await vi.waitFor(() => expect(profileCalls()).toBe(1));
		const check = s.recheckSession();
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/auth/me')).toBe(true));
		// 로그인의 프로필 응답이 먼저 온다: 새 확인 때문에 버려진다
		await respond('/me/profile', profile200('솔방울'));
		await flush();
		expect(state.done()).toBe(false);
		await respond('/auth/me', me200('u1'));
		await flush();
		expect(state.done()).toBe(false);
		await respond('/me/profile', profile200('솔방울'));
		await login;
		// 로그인이 돌아온 때: 성공(in), 같은 계정 알림 꼭 한 번, 다른 탭에 login
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u1');
		expect(s.auth.nickname).toBe('솔방울');
		expect(emitLogin.mock.calls).toEqual([['u1', 'this-tab']]);
		expect(loginNotices()).toBe(1);
		await check;
		await flush();
		expect(emitLogin.mock.calls).toEqual([['u1', 'this-tab']]);
		expect(loginNotices()).toBe(1);
	});

	it('login_profile_arriving_between_the_new_check_steps_still_waits_for_the_check', async () => {
		const login = s.markLoggedIn(user('u1'));
		const state = track(login);
		await vi.waitFor(() => expect(profileCalls()).toBe(1));
		const check = s.recheckSession();
		await respond('/auth/me', me200('u1'));
		// 새 확인의 프로필 요청이 나간 뒤 로그인의 프로필 응답이 온다(먼저 보낸 것이 먼저 온다)
		await vi.waitFor(() => expect(profileCalls()).toBe(2));
		await respond('/me/profile', profile200('솔방울'));
		await flush();
		expect(state.done()).toBe(false);
		await respond('/me/profile', profile200('솔방울'));
		await login;
		expect(s.auth.status).toBe('in');
		expect(emitLogin.mock.calls).toEqual([['u1', 'this-tab']]);
		expect(loginNotices()).toBe(1);
		await check;
		await flush();
		expect(emitLogin.mock.calls).toEqual([['u1', 'this-tab']]);
	});

	it('login_superseded_by_new_check_of_another_account_alerts_only_that_account', async () => {
		const login = s.markLoggedIn(user('u1'));
		await vi.waitFor(() => expect(profileCalls()).toBe(1));
		const check = s.recheckSession();
		await respond('/me/profile', profile200('솔방울'));
		await respond('/auth/me', me200('u2'));
		await respond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await login;
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u2');
		expect(s.auth.nickname).toBe('귤껍질');
		expect(emitLogin.mock.calls).toEqual([['u2', 'check']]);
		expect(loginNotices()).toBe(1);
		await check;
		await flush();
		expect(emitLogin.mock.calls).toEqual([['u2', 'check']]);
	});

	it('login_discarded_by_logout_ends_without_changing_state_or_alerting', async () => {
		const login = s.markLoggedIn(user('u1'));
		await vi.waitFor(() => expect(profileCalls()).toBe(1));
		s.markLoggedOut();
		await respond('/me/profile', profile200('솔방울'));
		await login;
		await flush();
		expectOut();
		expect(emitLogin).not.toHaveBeenCalled();
		expect(loginNotices()).toBe(0);
	});
});

describe('버려진 응답은 로그인 알림을 보내지 않는다(계약 2, QA R2)', () => {
	it('check_profile_discarded_by_new_login_sends_no_login_alert_and_does_not_set_in', async () => {
		const old = s.checkSession();
		await respond('/auth/me', me200('u1'));
		await vi.waitFor(() => expect(profileCalls()).toBe(1));
		const login = s.markLoggedIn(user('u2'));
		await vi.waitFor(() => expect(profileCalls()).toBe(2));
		// 옛 확인의 프로필 응답(먼저 보낸 것)이 온다: 버려진다
		await respond('/me/profile', profile200('솔방울'));
		await old;
		await flush();
		expect(emitLogin).not.toHaveBeenCalled();
		expect(s.auth.status).not.toBe('in');
		expect(s.auth.nickname).toBeNull();
		await respond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await login;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u2');
		expect(emitLogin.mock.calls).toEqual([['u2', 'this-tab']]);
	});

	it('check_profile_discarded_by_new_check_sends_no_login_alert_and_does_not_set_in', async () => {
		const old = s.checkSession();
		await respond('/auth/me', me200('u1'));
		await vi.waitFor(() => expect(profileCalls()).toBe(1));
		const fresh = s.recheckSession();
		await vi.waitFor(() => expect(pending.some((p) => p.path === '/auth/me')).toBe(true));
		await respond('/me/profile', profile200('솔방울'));
		await old;
		await flush();
		expect(emitLogin).not.toHaveBeenCalled();
		expect(s.auth.status).not.toBe('in');
		expect(s.auth.nickname).toBeNull();
		await respond('/auth/me', me200('u1'));
		await respond('/me/profile', profile200('솔방울'));
		await fresh;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.nickname).toBe('솔방울');
	});
});
