// 프로필 수정 화면의 요청이 늦게 왔을 때(#599, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 9·10). 작성: test-designer(2026-12-20).
// 구현이 고치지 않는다. 틀렸다고 생각하면 보고한다(docs/engineering/testing.md).
// 공개 함수(loadEditProfile·changeNickname·changeIcon)로 요청을 보내고, 응답을 붙잡은 채 로그아웃 → 다른 계정 로그인 → 응답을 놓는다.
// 10: 앞 계정이 보낸 요청의 늦은 응답으로 앞 계정의 닉네임·아이콘이 메모리에 들어가지 않는다.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/index.js', () => ({ send: sendMock, clearLists: vi.fn(), AccountBinding: class {} }));
vi.mock('../auth/session', () => ({ startSession: () => Promise.resolve({}) }));
vi.mock('#lib/platform/index.js', () => ({ getPlatform: () => Promise.resolve({ session: { notify: vi.fn() } }) }));
vi.mock('../auth/events', () => ({ emitLogin: vi.fn(), emitLogout: vi.fn(), onLogin: vi.fn(), onLogout: vi.fn() }));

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
const ok = (data: unknown) => ({ ok: true, status: 200, data });

interface Pending {
	path: string;
	resolve: (v: unknown) => void;
}
let pending: Pending[] = [];
let auto = new Map<string, unknown>();

async function flush(): Promise<void> {
	for (let i = 0; i < 50; i += 1) await Promise.resolve();
}

/** 보낸 요청 하나(path)를 꺼낸다 */
async function take(path: string): Promise<Pending> {
	await vi.waitFor(() => expect(pending.some((p) => p.path === path)).toBe(true));
	const i = pending.findIndex((p) => p.path === path);
	return pending.splice(i, 1)[0] as Pending;
}

let auth: typeof import('#lib/features/auth/index.js');
let profile: typeof import('./profile');
let nickname: typeof import('./nickname');
let face: typeof import('./face');

/** 쓰기 요청이 받는 계정 묶음(`send`는 이 시험에서 가짜라 값은 쓰이지 않는다) */
const binding = {} as import('#lib/api/index.js').AccountBinding;

beforeEach(async () => {
	pending = [];
	auto = new Map();
	sendMock.mockReset();
	sendMock.mockImplementation((_api: unknown, _method: string, path: string) =>
		auto.has(path) ? Promise.resolve(auto.get(path)) : new Promise((resolve) => pending.push({ path, resolve }))
	);
	vi.resetModules();
	auth = await import('#lib/features/auth/index.js');
	profile = await import('./profile');
	nickname = await import('./nickname');
	face = await import('./face');
});

/** u1("솔방울", 변경권 둘 다 true)로 로그인한 탭(세션 확인으로) */
async function loginU1(): Promise<void> {
	auto.set('/auth/me', ok({ user: user('u1') }));
	auto.set('/me/profile', ok({ nickname: '솔방울', icon: ICON, nickname_changeable: true, icon_changeable: true }));
	await auth.recheckSession();
	auto.clear();
	expect(auth.auth.status).toBe('in');
	expect(auth.auth.nickname).toBe('솔방울');
}

/** 로그아웃 뒤 u2("다른이", OTHER_ICON, 변경권 둘 다 false)로 로그인(다른 탭 로그인 알림 → 새 확인과 같은 길) */
async function logoutThenU2(): Promise<void> {
	auth.markLoggedOut();
	auto.set('/auth/me', ok({ user: user('u2') }));
	auto.set('/me/profile', ok({ nickname: '다른이', icon: OTHER_ICON, nickname_changeable: false, icon_changeable: false }));
	await auth.recheckSession();
	auto.clear();
	expect(auth.auth.userId).toBe('u2');
}

function expectU2(): void {
	expect(auth.auth.userId).toBe('u2');
	expect(auth.auth.nickname).toBe('다른이');
	expect(auth.auth.icon).toEqual(OTHER_ICON);
	expect(auth.auth.nicknameChangeable).toBe(false);
	expect(auth.auth.iconChangeable).toBe(false);
}

describe('프로필 수정 화면의 늦은 응답(계약 9·10)', () => {
	it('late_edit_profile_read_from_previous_account_does_not_reach_the_next_account', async () => {
		await loginU1();
		const read = profile.loadEditProfile();
		const held = await take('/me/profile');
		await logoutThenU2();
		held.resolve(ok({ nickname: '솔방울', icon: ICON, nickname_changeable: true, icon_changeable: true }));
		await read;
		await flush();
		expectU2();
	});

	it('late_edit_profile_read_before_naming_from_previous_account_does_not_clear_next_account_tickets', async () => {
		await loginU1();
		const read = profile.loadEditProfile();
		const held = await take('/me/profile');
		await logoutThenU2();
		// 짓기 전 응답(닉네임·아이콘 없음)
		held.resolve(ok({ nickname: null, icon: null, nickname_changeable: false, icon_changeable: false }));
		await read;
		await flush();
		expectU2();
	});

	it('late_put_nickname_from_previous_account_applied_with_its_sent_at_does_not_reach_the_next_account', async () => {
		await loginU1();
		const sent = nickname.changeNickname('새이름', binding);
		const held = await take('/me/nickname');
		await logoutThenU2();
		held.resolve(ok({ nickname: '새이름', nickname_changeable: true }));
		const res = await sent;
		expect(res.kind).toBe('ok');
		if (res.kind === 'ok') auth.markNickname(res.nickname, res.changeable, res.sentAt);
		expectU2();
	});

	it('late_put_icon_from_previous_account_applied_with_its_sent_at_does_not_reach_the_next_account', async () => {
		await loginU1();
		const sent = face.changeIcon(ICON, binding);
		const held = await take('/me/icon');
		await logoutThenU2();
		held.resolve(ok({ icon: ICON, icon_changeable: true }));
		const res = await sent;
		expect(res.kind).toBe('ok');
		if (res.kind === 'ok') auth.markIcon(res.icon, res.changeable, res.sentAt);
		expectU2();
	});
});
