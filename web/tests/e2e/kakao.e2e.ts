// 카카오 로그인(#30): 남기기 → 로그인 시트 카카오 버튼 → (가짜 카카오: 돌아온 주소로 바로) → 돌아온 주소 처리.
// 명세: docs/design/flows.md 4절 "카카오 로그인 [12/25]" 화면 순서·돌아갈 곳·분기표, contracts/auth.md "카카오 로그인".
// 가짜 API는 흐름 01 인수 테스트의 것을 그대로 쓰고 카카오 엔드포인트만 덮는다. authorize_url은 같은 출처의 돌아온 주소다
// (카카오가 302로 돌려보내는 것과 같다).
import { expect, test, type Page } from '@playwright/test';
import { SAVED_ICON, installApi, type Call, type FakeApi } from '../acceptance/flow-01/fake-api';
import {
	YARD_PATH,
	alertExactly,
	dumpDeviceStorage,
	leaveButton,
	nicknameField,
	openWriter,
	paper,
	phoneLogin,
	statusWith
} from '../acceptance/flow-01/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const KAKAO_FAILED = '카카오 로그인이 잘 안 됐어요, 한 번 더 눌러 주세요.';
const ONE_METHOD = '처음 로그인한 방법으로 다시 들어와야 내 답이 보여요.';
const kakaoButton = (p: Page) => p.getByRole('button', { name: '카카오 로그인', exact: true });
const BODY = '카카오로 남기는 글';
const STATE = 'state-from-server-cookie';

type Back = Record<string, string>;

/** start → 돌아온 주소(쿼리 back), login → reply. 카카오 계정의 /auth/me */
function kakao(api: FakeApi, back: Back, login: (call: Call) => { status: number; body: unknown } | undefined) {
	api.overrides.set('POST /auth/kakao/start', (call) => {
		const u = new URL('/auth/kakao', call.headers['origin']);
		for (const [k, v] of Object.entries(back)) u.searchParams.set(k, v);
		return { status: 200, body: { authorize_url: u.toString() } };
	});
	api.overrides.set('POST /auth/kakao/login', (call) => login(call));
	api.overrides.set('GET /auth/me', () =>
		api.loggedIn ? { status: 200, body: { user: { id: api.userId, phone: null, login_method: 'kakao' } } } : undefined
	);
}

function loginOk(api: FakeApi, nickname: string | null) {
	return () => {
		api.loggedIn = true;
		api.nickname = nickname;
		api.icon = nickname === null ? null : SAVED_ICON;
		return {
			status: 200,
			body: {
				expires_at: '2027-01-08T00:00:00Z',
				user: { id: api.userId, phone: null, login_method: 'kakao' },
				is_new_user: nickname === null
			}
		};
	};
}

async function writeAndLogin(page: Page) {
	await page.goto(YARD_PATH);
	await openWriter(page);
	await paper(page).fill(BODY);
	await leaveButton(page).click();
	await expect(phoneLogin(page)).toBeVisible();
	await expect(page.getByText(ONE_METHOD, { exact: true })).toBeVisible();
	await kakaoButton(page).click();
	await page.waitForURL((u) => u.pathname === YARD_PATH);
	// 돌아온 주소의 code·state가 주소에 남지 않는다
	expect(page.url()).not.toMatch(/code=|state=|error=/);
}

const kakaoCalls = (api: FakeApi, path: string) => api.calls.filter((c) => c.path === path);

test('취소(error=access_denied): 시작한 곳 + 로그인 시트, 문장 없음, 쓴 글 그대로, 서버에 보내지 않음', async ({ page }) => {
	const api = await installApi(page);
	kakao(api, { error: 'access_denied', error_description: 'User denied access', state: STATE }, () => undefined);
	await writeAndLogin(page);
	await expect(kakaoButton(page)).toBeVisible();
	await expect(alertExactly(page, KAKAO_FAILED)).toHaveCount(0);
	expect(kakaoCalls(api, '/auth/kakao/login')).toEqual([]);
	expect(kakaoCalls(api, '/auth/kakao/start')[0]?.body).toEqual({ purpose: 'login' });
	// 로그인 시트를 닫으면 글쓰기, 글 그대로
	await page.getByRole('button', { name: '닫기', exact: true }).click();
	await expect(paper(page)).toHaveValue(BODY);
});

test('400 invalid_state: 로그인 시트 + 카카오 실패 문장, 로그인되지 않음', async ({ page }) => {
	const api = await installApi(page);
	kakao(api, { code: 'c-1', state: STATE }, () => ({ status: 400, body: { error: 'invalid_state' } }));
	await writeAndLogin(page);
	await expect(alertExactly(page, KAKAO_FAILED)).toBeVisible();
	expect(kakaoCalls(api, '/auth/kakao/login').map((c) => c.body)).toEqual([{ code: 'c-1', state: STATE }]);
	expect(api.loggedIn).toBe(false);
});

test('성공 × 쓰던 카카오 계정(닉네임 있음): 쓰던 글로 바로 남고 마당 + "남겼어요"', async ({ page }) => {
	const api = await installApi(page);
	kakao(api, { code: 'c-2', state: STATE }, loginOk(api, '귤빛'));
	await writeAndLogin(page);
	await expect(statusWith(page, '남겼어요')).toBeVisible();
	expect(api.mine.map((a) => a.body)).toEqual([BODY]);
	await expect(paper(page)).toHaveCount(0);
	// 탭·기기 저장소에 state·인가 코드·글 본문이 남지 않는다(쓰던 글은 남긴 뒤 지워졌다)
	const storage = await dumpDeviceStorage(page);
	expect(storage).not.toContain(STATE);
	expect(storage).not.toContain('c-2');
	expect(storage).not.toContain(BODY);
});

test('성공 × 새 카카오 계정: 닉네임 짓기부터(칸은 빈 칸)', async ({ page }) => {
	const api = await installApi(page);
	kakao(api, { code: 'c-3', state: STATE }, loginOk(api, null));
	await writeAndLogin(page);
	await expect(nicknameField(page)).toBeVisible();
	await expect(nicknameField(page)).toHaveValue('');
	expect(api.mine).toEqual([]);
});

test('start 실패(503): 페이지를 옮기지 않고 시트에 카카오 실패 문장', async ({ page }) => {
	const api = await installApi(page);
	api.overrides.set('POST /auth/kakao/start', () => ({ status: 503, body: { error: 'unavailable' } }));
	await page.goto(YARD_PATH);
	await openWriter(page);
	await paper(page).fill(BODY);
	await leaveButton(page).click();
	await kakaoButton(page).click();
	await expect(alertExactly(page, KAKAO_FAILED)).toBeVisible();
	expect(new URL(page.url()).pathname).toBe(YARD_PATH);
});
