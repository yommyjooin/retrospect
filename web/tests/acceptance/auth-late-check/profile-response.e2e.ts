// 닉네임·얼굴을 바꾼 응답도 상태 세대를 따른다(#599, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 9·10).
// 9: POST /me/profile·PUT /me/nickname·PUT /me/icon을 보낸 뒤 그 응답이 오기 전에 로그아웃·로그인이 있었으면 메모리의 닉네임·아이콘·변경권을 바꾸지 않는다.
// 10: 로그아웃 뒤 다른 계정으로 로그인한 탭의 메모리에, 앞 계정이 보낸 요청의 늦은 응답으로 앞 계정의 닉네임이 들어가지 않는다.
// 화면으로 보는 방법: 늦은 응답을 놓은 뒤, 새로고침 없이 더보기로 간다. 더보기의 프로필 다시 읽기는 붙잡아 두고 메모리로 그린 닉네임을 본다.
// 얼굴(PUT /me/icon)은 화면에서 어느 얼굴인지 가리기 어려워 여기서 보지 않는다(README "모호한 점").
// 9의 "새 확인만 있었으면 적용"은 화면으로 가릴 수 없다(README "모호한 점").
import { expect, test, type Page } from '@playwright/test';
import { nicknameButton, nicknameField as profileNicknameField, sheet, sheetConfirm, waitProfileReady } from '../face-change/helpers';
import { nicknameField, startWithName } from '../flow-04/helpers';
import { testIcon, type FakeApi } from '../flow-04/fake-api';
import {
	clientNavigate,
	holdNext,
	installSharedApi,
	loginByPhone,
	logoutFromMore,
	otpField,
	pathname,
	phoneField,
	phoneLogin,
	releaseAndSettle,
	requestCode,
	tab,
	trackApi,
	wholeText
} from './helpers';
import { API_ORIGIN } from '../flow-04/fake-api';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const OTHER_ID = '7c1d2e3f-4a5b-4c6d-8e7f-901234567890';
const OTHER_NAME = '귤껍질';

/** PUT /me/nickname(계약 answers): 응답은 도착한 때의 세션으로 정한다 */
function nicknameEndpoint(api: FakeApi): void {
	api.on('PUT /me/nickname', (call, a) => {
		if (!a.loggedIn) return undefined;
		const raw = (call.body as Record<string, unknown> | null)?.['nickname'];
		const v = typeof raw === 'string' ? raw.trim() : '';
		a.nickname = v;
		return { status: 200, body: { nickname: v, nickname_changeable: false } };
	});
}

/** 서버에서 다른 계정(OTHER_ID, 닉네임 OTHER_NAME)으로 로그인하게 한다 */
function nextLoginIsOtherAccount(api: FakeApi): void {
	api.nickname = OTHER_NAME;
	api.icon = testIcon(7);
	const u = { id: OTHER_ID, phone: '+8210****9999', login_method: 'phone' };
	api.on('GET /auth/me', (_c, a) => (a.loggedIn ? { status: 200, body: { user: u } } : undefined));
	api.on('POST /auth/otp/verify', (_c, a) => {
		a.loggedIn = true;
		return { status: 200, body: { expires_at: '2027-01-08T00:00:00Z', user: u, is_new_user: false } };
	});
}

/** 탭 A가 다른 탭 로그인 알림으로 새 확인을 마칠 때까지: B가 로그인하고 A가 GET /me/profile 응답을 받는다 */
async function otherTabLogsIn(a: Page, b: Page): Promise<void> {
	const aProfile = a.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/profile` && r.status() === 200);
	await loginByPhone(b);
	await (await aProfile).finished();
}

/**
 * 새로고침 없이 더보기로 간다. 더보기가 여는 GET /me/profile 응답은 붙잡아 둔 채, 메모리의 닉네임으로 그린 화면을 본다
 * (서버가 다시 준 값이 메모리 값을 가리지 않게). 지금 계정의 닉네임이 보이고 앞 계정이 보낸 닉네임은 어디에도 없다.
 */
async function expectMemoryShowsOnly(
	api: FakeApi,
	a: Page,
	tracker: ReturnType<typeof trackApi>,
	shown: string,
	absent: string
) {
	const refresh = holdNext(api, 'GET /me/profile', { page: a });
	await clientNavigate(a, '/more', { inFlight: () => Math.max(0, tracker.inFlight() - 1), navigations: tracker.navigations });
	expect(pathname(a)).toBe('/more');
	await expect(a.getByText(shown, { exact: true }).first()).toBeVisible();
	expect(await wholeText(a)).not.toContain(absent);
	refresh.release();
}

test.describe('late nickname responses after logout and another login (contract 9, 10)', () => {
	test('late_put_nickname_200_from_previous_account_does_not_reach_the_next_account', async ({ context }) => {
		const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
		nicknameEndpoint(api);
		const b = await context.newPage();
		await b.goto('/more');
		await expect(tab(b, '시즌')).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		await a.goto('/more/profile');
		await waitProfileReady(a);
		const held = holdNext(api, 'PUT /me/nickname', { page: a });
		await profileNicknameField(a).fill('새이름');
		await nicknameButton(a).click();
		await expect(sheet(a)).toBeVisible();
		await sheetConfirm(a).click();
		expect((await held.arrived).status).toBe(200);
		await logoutFromMore(b);
		nextLoginIsOtherAccount(api);
		await otherTabLogsIn(a, b);
		await releaseAndSettle(a, held, '/me/nickname', { inFlight: () => tracker.inFlight() }, 'PUT');
		await expectMemoryShowsOnly(api, a, tracker, OTHER_NAME, '새이름');
	});

	test('late_post_profile_201_from_previous_account_does_not_reach_the_next_account', async ({ context }) => {
		const api = await installSharedApi(context, { loggedIn: false, nickname: null, isNewUser: true, seasons: [] });
		const b = await context.newPage();
		await b.goto('/');
		await expect(phoneLogin(b)).toBeVisible();
		const a = await context.newPage();
		const tracker = trackApi(a);
		await a.goto('/');
		await phoneLogin(a).click();
		await phoneField(a).fill('01012345678');
		await requestCode(a).click();
		await otpField(a).fill('123456');
		// 새 계정: 닉네임 짓기(flows 1-C 화면 순서 3)
		await expect(nicknameField(a)).toBeVisible();
		const held = holdNext(api, 'POST /me/profile', { page: a });
		await nicknameField(a).fill('첫이름');
		await startWithName(a).click();
		expect((await held.arrived).status).toBe(201);
		// B는 A의 로그인 알림으로 시즌 탭에 있다. B가 로그아웃하고 다른 계정으로 로그인한다
		await b.bringToFront();
		await expect.poll(() => pathname(b)).toBe('/seasons');
		await logoutFromMore(b);
		nextLoginIsOtherAccount(api);
		await otherTabLogsIn(a, b);
		await a.bringToFront();
		const response = a.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/profile` && r.request().method() === 'POST');
		held.release();
		await (await response).finished();
		await expectMemoryShowsOnly(api, a, tracker, OTHER_NAME, '첫이름');
	});
});
