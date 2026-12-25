// 늦은 세션 확인 후속(#600, #599): 계약 web-client-auth.md 2-2 "늦은 세션 확인" 7·8. 작성: test-designer(2026-12-19).
// 구현이 고치지 않는다. 틀렸다고 생각하면 보고한다(docs/engineering/testing.md).
// 요청은 late-check.test.ts처럼 #lib/api send를 가짜로 바꾸고 응답을 시험이 정한 때에 보낸다.
// 계약 7의 20초는 가짜 시계로 잰다. vi.waitFor는 가짜 시계를 앞으로 돌리므로 쓰지 않고 마이크로태스크만 돌려 기다린다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

/** 계약 7의 기다림 한도(frontend.md "서버 오류·20초 시간 초과") */
const WAIT_MS = 20_000;

interface Pending {
	path: string;
	resolve: (v: unknown) => void;
}
let pending: Pending[] = [];
let auto = new Map<string, unknown>();

async function flush(rounds = 50): Promise<void> {
	for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}

/** 마이크로태스크만 돌려 조건이 참이 될 때까지(시계는 움직이지 않는다) */
async function until(pred: () => boolean): Promise<void> {
	for (let i = 0; i < 40; i += 1) {
		if (pred()) return;
		await flush();
	}
	expect(pred()).toBe(true);
}

const count = (path: string) => pending.filter((p) => p.path === path).length;

/** 보낸 요청 하나(path, 먼저 보낸 것부터)에 응답을 보낸다 */
async function respond(path: string, value: unknown): Promise<void> {
	await until(() => count(path) > 0);
	const i = pending.findIndex((p) => p.path === path);
	const [p] = pending.splice(i, 1);
	p?.resolve(value);
	await flush();
}

function autoRespond(path: string, value: unknown): void {
	auto.set(path, value);
}

function track(p: Promise<void>): { done: () => boolean } {
	let done = false;
	void p.then(() => (done = true));
	return { done: () => done };
}

const loginNotices = () => notify.mock.calls.filter((c) => c[0] === 'login').length;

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
	vi.useFakeTimers();
	vi.resetModules();
	s = await import('./state.svelte');
});

afterEach(() => {
	vi.useRealTimers();
});

/** 로그인 상태로 시작한다(u1, "솔방울") */
async function loggedIn(): Promise<void> {
	autoRespond('/me/profile', profile200('솔방울'));
	await s.markLoggedIn(user('u1'));
	auto.delete('/me/profile');
	expect(s.auth.status).toBe('in');
	emitLogin.mockReset();
	notify.mockReset();
}

function expectOut(): void {
	expect(s.auth.status).toBe('out');
	expect(s.auth.userId).toBeNull();
	expect(s.auth.nickname).toBeNull();
	expect(s.auth.icon).toBeNull();
}

/** 로그인을 시작하고, 그 프로필 읽기가 새 확인에 밀린 때(기다림이 시작된 때)까지 간다. 새 확인의 GET /auth/me는 답하지 않은 채 */
async function loginOvertakenByCheck() {
	const login = s.markLoggedIn(user('u1'));
	const state = track(login);
	await until(() => count('/me/profile') === 1);
	const check = s.recheckSession();
	await until(() => count('/auth/me') === 1);
	await respond('/me/profile', profile200('솔방울'));
	return { login, state, check };
}

describe('밀린 로그인의 기다림은 20초까지(계약 7)', () => {
	it('login_waiting_for_a_new_check_fails_after_20s_without_login_alerts', async () => {
		const { login, state } = await loginOvertakenByCheck();
		await vi.advanceTimersByTimeAsync(WAIT_MS - 1);
		await flush();
		expect(state.done()).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await flush();
		expect(state.done()).toBe(true);
		await login;
		expect(s.auth.status).not.toBe('in');
		expect(emitLogin).not.toHaveBeenCalled();
		expect(loginNotices()).toBe(0);
	});

	it('check_finishing_after_the_failed_login_still_applies_200_as_logged_in', async () => {
		const { login, state, check } = await loginOvertakenByCheck();
		await vi.advanceTimersByTimeAsync(WAIT_MS);
		await flush();
		expect(state.done()).toBe(true);
		await login;
		expect(s.auth.status).not.toBe('in');
		await respond('/auth/me', me200('u1'));
		await respond('/me/profile', profile200('솔방울'));
		await check;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u1');
		expect(s.auth.nickname).toBe('솔방울');
		// 실패로 끝난 로그인은 뒤늦게 다른 탭에 login을 알리지 않는다
		expect(loginNotices()).toBe(0);
	});

	it('being_overtaken_again_does_not_restart_the_20s', async () => {
		const { state } = await loginOvertakenByCheck();
		await vi.advanceTimersByTimeAsync(15_000);
		// 기다리던 확인의 GET /auth/me 200, 그 프로필 읽기 중 또 새 확인(다시 밀림)
		await respond('/auth/me', me200('u1'));
		await until(() => count('/me/profile') === 1);
		void s.recheckSession();
		await until(() => count('/auth/me') === 1);
		await respond('/me/profile', profile200('솔방울'));
		await vi.advanceTimersByTimeAsync(WAIT_MS - 15_000 - 1);
		await flush();
		expect(state.done()).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await flush();
		expect(state.done()).toBe(true);
		expect(s.auth.status).not.toBe('in');
		expect(emitLogin).not.toHaveBeenCalled();
		expect(loginNotices()).toBe(0);
	});

	it('time_before_the_overtake_does_not_count_toward_the_20s', async () => {
		const login = s.markLoggedIn(user('u1'));
		const state = track(login);
		await until(() => count('/me/profile') === 1);
		// 로그인 프로필 응답이 19초 늦는다(이때는 아직 새 확인을 기다리지 않는다)
		await vi.advanceTimersByTimeAsync(19_000);
		void s.recheckSession();
		await until(() => count('/auth/me') === 1);
		await respond('/me/profile', profile200('솔방울'));
		await vi.advanceTimersByTimeAsync(WAIT_MS - 1);
		await flush();
		expect(state.done()).toBe(false);
		await respond('/auth/me', me200('u1'));
		await respond('/me/profile', profile200('솔방울'));
		await login;
		expect(s.auth.status).toBe('in');
		expect(emitLogin.mock.calls).toEqual([['u1', 'this-tab']]);
		expect(loginNotices()).toBe(1);
	});

	it('check_finishing_within_20s_still_ends_the_login_as_success', async () => {
		const { login } = await loginOvertakenByCheck();
		await vi.advanceTimersByTimeAsync(WAIT_MS - 1);
		await respond('/auth/me', me200('u1'));
		await respond('/me/profile', profile200('솔방울'));
		await login;
		expect(s.auth.status).toBe('in');
		expect(emitLogin.mock.calls).toEqual([['u1', 'this-tab']]);
		expect(loginNotices()).toBe(1);
	});
});

describe('세션 확인·다시 읽기의 401은 로그아웃과 같다(계약 8)', () => {
	it('late_refresh_200_sent_before_a_refresh_401_does_not_fill_nickname', async () => {
		await loggedIn();
		const first = s.refreshProfile();
		await until(() => count('/me/profile') === 1);
		const second = s.refreshProfile();
		await until(() => count('/me/profile') === 2);
		// 나중에 보낸 다시 읽기가 먼저 401(세션 끝)
		const later = pending.filter((p) => p.path === '/me/profile')[1] as Pending;
		pending.splice(pending.indexOf(later), 1);
		later.resolve(r401);
		await second;
		expectOut();
		await respond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await first;
		await flush();
		expectOut();
	});

	it('late_login_profile_200_sent_before_a_refresh_401_does_not_set_in', async () => {
		const login = s.markLoggedIn(user('u1'));
		await until(() => count('/me/profile') === 1);
		const refresh = s.refreshProfile();
		await until(() => count('/me/profile') === 2);
		const later = pending.filter((p) => p.path === '/me/profile')[1] as Pending;
		pending.splice(pending.indexOf(later), 1);
		later.resolve(r401);
		await refresh;
		await respond('/me/profile', profile200('솔방울'));
		await login;
		await flush();
		expectOut();
		expect(emitLogin).not.toHaveBeenCalled();
		expect(loginNotices()).toBe(0);
	});

	it('late_check_profile_200_sent_before_a_refresh_401_does_not_set_in', async () => {
		await loggedIn();
		const check = s.recheckSession();
		await respond('/auth/me', me200('u1'));
		await until(() => count('/me/profile') === 1);
		const refresh = s.refreshProfile();
		await until(() => count('/me/profile') === 2);
		const later = pending.filter((p) => p.path === '/me/profile')[1] as Pending;
		pending.splice(pending.indexOf(later), 1);
		later.resolve(r401);
		await refresh;
		await respond('/me/profile', profile200('솔방울'));
		await check;
		await flush();
		expectOut();
	});

	it('late_refresh_200_sent_before_a_check_profile_401_does_not_fill_nickname', async () => {
		await loggedIn();
		const refresh = s.refreshProfile();
		await until(() => count('/me/profile') === 1);
		const check = s.recheckSession();
		await respond('/auth/me', me200('u1'));
		await until(() => count('/me/profile') === 2);
		// 확인의 프로필 읽기가 401(세션 끝)
		const later = pending.filter((p) => p.path === '/me/profile')[1] as Pending;
		pending.splice(pending.indexOf(later), 1);
		later.resolve(r401);
		await check;
		expectOut();
		await respond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await refresh;
		await flush();
		expectOut();
	});

	it('late_refresh_200_sent_after_a_check_started_does_not_fill_nickname_once_that_check_gets_401', async () => {
		// QA M3b: 확인 시작 → 다시 읽기 보냄 → 확인의 GET /auth/me 401 → 늦은 다시 읽기 200
		await loggedIn();
		const check = s.recheckSession();
		await until(() => count('/auth/me') === 1);
		const refresh = s.refreshProfile();
		await until(() => count('/me/profile') === 1);
		await respond('/auth/me', r401);
		await check;
		expectOut();
		await respond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await refresh;
		await flush();
		expectOut();
	});

	it('discarded_refresh_401_after_logout_and_new_login_changes_nothing', async () => {
		await loggedIn();
		const refresh = s.refreshProfile();
		await until(() => count('/me/profile') === 1);
		s.markLoggedOut();
		autoRespond('/me/profile', profile200('귤껍질', OTHER_ICON));
		await s.markLoggedIn(user('u2'));
		auto.delete('/me/profile');
		expect(s.auth.status).toBe('in');
		await respond('/me/profile', r401);
		await refresh;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.userId).toBe('u2');
		expect(s.auth.nickname).toBe('귤껍질');
	});

	it('discarded_check_401_after_a_newer_check_succeeded_changes_nothing', async () => {
		await loggedIn();
		const old = s.recheckSession();
		await until(() => count('/auth/me') === 1);
		autoRespond('/auth/me', me200('u1'));
		autoRespond('/me/profile', profile200('솔방울'));
		await s.recheckSession();
		auto.clear();
		expect(s.auth.status).toBe('in');
		await respond('/auth/me', r401);
		await old;
		await flush();
		expect(s.auth.status).toBe('in');
		expect(s.auth.nickname).toBe('솔방울');
	});
});

describe('닉네임·얼굴을 바꾼 응답은 보낸 때의 세대를 본다(계약 9·10)', () => {
	/** u1로 로그인해 보낼 때의 세대를 잡고, 로그아웃 뒤 u2("다른이", 변경권 둘 다 false)로 로그인한다 */
	async function sentThenOtherAccount(): Promise<number> {
		await loggedIn();
		const at = s.authGeneration();
		s.markLoggedOut();
		autoRespond('/me/profile', {
			ok: true,
			status: 200,
			data: { nickname: '다른이', icon: OTHER_ICON, nickname_changeable: false, icon_changeable: false }
		});
		await s.markLoggedIn(user('u2'));
		auto.delete('/me/profile');
		expect(s.auth.nickname).toBe('다른이');
		return at;
	}

	it('put_nickname_result_sent_before_logout_and_other_login_does_not_change_nickname', async () => {
		const at = await sentThenOtherAccount();
		s.markNickname('새이름', true, at);
		expect(s.auth.nickname).toBe('다른이');
		expect(s.auth.nicknameChangeable).toBe(false);
	});

	it('put_icon_result_sent_before_logout_and_other_login_does_not_change_icon', async () => {
		const at = await sentThenOtherAccount();
		s.markIcon(ICON, true, at);
		expect(s.auth.icon).toEqual(OTHER_ICON);
		expect(s.auth.iconChangeable).toBe(false);
	});

	it('post_profile_result_sent_before_logout_and_other_login_does_not_change_nickname_or_icon', async () => {
		const at = await sentThenOtherAccount();
		s.markProfile('첫이름', ICON, at);
		expect(s.auth.nickname).toBe('다른이');
		expect(s.auth.icon).toEqual(OTHER_ICON);
	});

	it('put_nickname_and_icon_results_with_the_current_generation_are_applied', async () => {
		await loggedIn();
		const at = s.authGeneration();
		s.markNickname('새이름', false, at);
		s.markIcon(OTHER_ICON, false, at);
		expect(s.auth.nickname).toBe('새이름');
		expect(s.auth.nicknameChangeable).toBe(false);
		expect(s.auth.icon).toEqual(OTHER_ICON);
		expect(s.auth.iconChangeable).toBe(false);
	});
});

describe('알림을 놓친 탭이 확인으로 다른 계정을 알게 됨(계약 10)', () => {
	it('put_nickname_and_icon_results_sent_before_a_check_found_another_account_do_not_change_memory', async () => {
		// QA M11: 다른 탭 logout 알림을 놓쳤다. 새 확인이 u2를 확인한다(서버에서는 로그아웃 뒤 다른 계정 로그인)
		await loggedIn();
		const at = s.authGeneration();
		autoRespond('/auth/me', me200('u2'));
		autoRespond('/me/profile', {
			ok: true,
			status: 200,
			data: { nickname: '다른이', icon: OTHER_ICON, nickname_changeable: false, icon_changeable: false }
		});
		await s.recheckSession();
		auto.clear();
		expect(s.auth.userId).toBe('u2');
		s.markNickname('새이름', true, at);
		s.markIcon(ICON, true, at);
		s.markProfile('첫이름', ICON, at);
		expect(s.auth.nickname).toBe('다른이');
		expect(s.auth.icon).toEqual(OTHER_ICON);
		expect(s.auth.nicknameChangeable).toBe(false);
		expect(s.auth.iconChangeable).toBe(false);
	});
});
