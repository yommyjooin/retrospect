// 카카오 계정의 계정 삭제 다시 확인과 시즌 만들기의 카카오 로그인(#30).
// 명세: docs/design/flows.md 12절 "카카오 계정의 다시 확인"(화면 순서·분기표), 4절 "카카오 로그인" 돌아갈 곳 표의 시즌 만들기 줄,
// 계약 accounts-delete.md "POST /me/delete/kakao", auth.md "카카오 로그인", 문구 docs/content/kakao-login-copy.md.
// 가짜 API는 흐름 04 인수 테스트의 것을 그대로 쓰고 카카오 엔드포인트와 GET /auth/me만 덮는다.
// authorize_url은 같은 출처의 돌아온 주소다(카카오가 302로 돌려보내는 것과 같다).
import { expect, test, type Page } from '@playwright/test';
import { watchStatusText } from '../acceptance/history-entries/helpers';
import { installApi, OWNER_ICON, type Call, type FakeApi, type Reply } from '../acceptance/flow-04/fake-api';
import {
	alertWith,
	anyStatusText,
	nicknameField,
	startWithName,
	STEP1,
	stepHeading
} from '../acceptance/flow-04/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const STATE = 'state-from-server-cookie';
const PREVIEW = {
	answer_count: 3,
	seasons_to_delete: [{ id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10', title: '시험 삼아 만든 시즌' }],
	seasons_to_keep: []
};
const NOT_DELETED = '아직 아무것도 지워지지 않았어요.';
const MISMATCH = '다른 카카오 계정이라서, 지우지 않았어요.';
const KAKAO_FAILED = '카카오 로그인이 실패했어요. 다시 시도해 주세요.';

const kakaoConfirm = (p: Page) => p.getByRole('button', { name: '카카오로 확인하기', exact: true });
const getCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
const giveUp = (p: Page) => p.getByRole('button', { name: '그만두기', exact: true });
const kakaoLogin = (p: Page) => p.getByRole('button', { name: '카카오 로그인', exact: true });

/** start → 돌아온 주소(쿼리 back) */
function kakaoStart(api: FakeApi, back: Record<string, string>) {
	api.on('POST /auth/kakao/start', (call) => {
		const u = new URL('/auth/kakao', call.headers['origin']);
		for (const [k, v] of Object.entries(back)) u.searchParams.set(k, v);
		return { status: 200, body: { authorize_url: u.toString() } };
	});
}

/** 카카오 계정(phone null, login_method kakao) */
function kakaoAccount(api: FakeApi) {
	api.on('GET /auth/me', (_c, a) =>
		a.loggedIn ? { status: 200, body: { user: { id: a.userId, phone: null, login_method: 'kakao' } } } : undefined
	);
}

async function openKakaoPreview(page: Page, back: Record<string, string>, reply?: (call: Call) => Reply) {
	const api = await installApi(page, { loggedIn: true, deletePreview: PREVIEW }, { clock: false });
	kakaoAccount(api);
	kakaoStart(api, back);
	if (reply) api.on('POST /me/delete/kakao', (call) => reply(call));
	await page.goto('/more/delete');
	await expect(kakaoConfirm(page)).toBeVisible();
	return api;
}

test.describe('계정 삭제: 카카오 계정', () => {
	test('미리 보기: 카카오용 한 줄, 인증번호 버튼 없이 "카카오로 확인하기" + "그만두기", 지워지는 것 첫 항목은 "카카오 로그인"', async ({
		page
	}) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE });
		await expect(getCode(page)).toHaveCount(0);
		await expect(giveUp(page)).toBeVisible();
		// 미리 보기 한 줄은 카카오용 하나만(같은 뜻의 설명 한 줄이 두 번 보이지 않는다, PM 12-09)
		await expect(page.getByText('카카오에서 확인되면 바로 지워지고, 되돌릴 수 없어요.', { exact: true })).toBeVisible();
		await expect(page.getByText('카카오에서 확인되면 바로 지워져요.')).toHaveCount(0);
		await expect(page.getByText('인증번호를 적으면', { exact: false })).toHaveCount(0);
		await expect(page.getByRole('listitem').first()).toHaveText('카카오 로그인');
		await expect(page.getByText('휴대폰 번호(로그인 정보)')).toHaveCount(0);
		await expect(page.getByText('시험 삼아 만든 시즌')).toBeVisible();
		expect(api.callsTo('POST /me/delete/otp')).toEqual([]);
	});

	test('같은 카카오 계정(204): 로그아웃 상태로 웹 첫 주소 + 끝 토스트, 주소에 code·state가 남지 않음', async ({ page }) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => {
			api.loggedIn = false;
			return { status: 204 };
		});
		await kakaoConfirm(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		await expect(anyStatusText(page).filter({ hasText: '계정을 지웠어요' })).toBeVisible();
		expect(page.url()).not.toMatch(/code=|state=/);
		expect(api.callsTo('POST /auth/kakao/start').map((c) => c.body)).toEqual([{ purpose: 'account_delete' }]);
		expect(api.callsTo('POST /me/delete/kakao').map((c) => c.body)).toEqual([{ code: 'c-1', state: STATE }]);
		// 탭 저장소에 돌아갈 곳이 남지 않는다
		expect(await page.evaluate(() => sessionStorage.getItem('kakaoReturn'))).toBeNull();
	});

	test('응답이 늦어도(지우기 + 연결 끊기) 돌아온 주소의 기다림이 떠 있다', async ({ page }) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => {
			api.loggedIn = false;
			return { status: 204, delayMs: 1500 };
		});
		await kakaoConfirm(page).click();
		await expect(page.locator('main[aria-busy="true"]')).toBeVisible();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
	});

	test('보낸 뒤 끊김 → 돌아온 주소 새로고침(보냄 표시 있음, 이미 지워져 세션 없음): 다시 보내지 않고 웹 첫 주소 + 끝 토스트', async ({
		page
	}) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE });
		api.loggedIn = false;
		await page.evaluate(() =>
			sessionStorage.setItem('kakaoReturn', JSON.stringify({ v: 1, action: 'account_delete', from: '/more/delete', sent: true }))
		);
		await page.goto('/auth/kakao?code=c-1&state=' + STATE);
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		await expect(anyStatusText(page).filter({ hasText: '계정을 지웠어요' })).toBeVisible();
		expect(api.callsTo('POST /me/delete/kakao')).toEqual([]);
	});

	test('보낸 뒤 끊김 → 새로고침했는데 /auth/me도 503: 토스트 없이 "아직 아무것도 지워지지 않았어요."(지워졌다고 하지 않는다)', async ({
		page
	}) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE });
		await page.evaluate(() =>
			sessionStorage.setItem('kakaoReturn', JSON.stringify({ v: 1, action: 'account_delete', from: '/more/delete', sent: true }))
		);
		// 앱 시작의 확인과 돌아온 주소의 확인 두 번이 503, 그 뒤 살아난다
		let down = 2;
		api.on('GET /auth/me', (_c, a) =>
			down-- > 0
				? { status: 503, body: { error: 'unavailable' } }
				: { status: 200, body: { user: { id: a.userId, phone: null, login_method: 'kakao' } } }
		);
		await page.goto('/auth/kakao?code=c-1&state=' + STATE);
		await expect(alertWith(page).filter({ hasText: NOT_DELETED })).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/more/delete');
		await expect(anyStatusText(page).filter({ hasText: '계정을 지웠어요' })).toHaveCount(0);
		expect(api.callsTo('POST /me/delete/kakao')).toEqual([]);
		expect(api.loggedIn).toBe(true);
	});

	test('보내기 전부터 세션이 없음(401): 웹 첫 주소, 끝 토스트 없음', async ({ page }) => {
		// 미리 보기를 연 뒤, 카카오로 가기 전에 세션이 끝났다(30일, 다른 탭 로그아웃, 다른 기기에서 삭제).
		// 실제 서버에서 세션이 없으면 삭제 요청만이 아니라 GET /auth/me도 401이다(auth.md "웹 세션", accounts-delete.md 인증 순서).
		// 그래서 삭제 요청만 401로 답하지 않고 세션 자체를 없앤다(#579). POST /auth/kakao/start는 세션을 보지 않는다.
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => ({
			status: 401,
			body: { error: 'unauthorized' },
			headers: { 'www-authenticate': 'Bearer' }
		}));
		api.loggedIn = false;
		await kakaoConfirm(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		// 처음 온 사람의 `/`: 웹 첫 주소 화면(코드 칸이 아니라 로그인 버튼, flows 1-C)
		await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
		await expect(anyStatusText(page).filter({ hasText: '계정을 지웠어요' })).toHaveCount(0);
		// 로그아웃이 확인된 뒤에는 보내지 않는다(#755)
		expect(api.callsTo('POST /me/delete/kakao')).toEqual([]);
	});

	test('보낸 삭제 요청이 401(보내는 사이 세션이 끝남): 웹 첫 주소, 끝 토스트 없음', async ({ page }) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => {
			api.loggedIn = false;
			return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
		});
		await kakaoConfirm(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
		await expect(anyStatusText(page).filter({ hasText: '계정을 지웠어요' })).toHaveCount(0);
		expect(api.callsTo('POST /me/delete/kakao')).toHaveLength(1);
	});

	test('로그인 확인을 기다리는 중 새로고침 + 세션 없음: 보낸 적이 없으니 끝 토스트 없이 웹 첫 주소', async ({ page }) => {
		const doneSeen = await watchStatusText(page, '__kakaoDone', '계정을 지웠어요');
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE });
		// 돌아온 문서의 첫 확인은 답이 오지 않는다. 새로고침 뒤의 확인은 세션 없음(401)
		let asked = 0;
		api.on('GET /auth/me', (_c, a) => {
			asked += 1;
			if (asked === 1) return { status: 200, body: { user: { id: a.userId, phone: null, login_method: 'kakao' } }, delayMs: 15_000 };
			a.loggedIn = false;
			return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
		});
		await kakaoConfirm(page).click();
		await page.waitForURL((u) => u.pathname === '/auth/kakao' && u.search === '');
		await expect.poll(() => asked).toBe(1);
		// 돌아온 주소의 처리가 확인을 기다리는 자리까지 가게 둔다
		await page.waitForTimeout(500);
		// 아직 보내지 않았다: 여기서 문서가 죽어도 남는 기록에 "보냄"이 없다
		expect(await page.evaluate(() => sessionStorage.getItem('kakaoReturn') ?? '')).not.toContain('"sent"');
		await page.reload();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
		// 떠 있다 사라진 토스트도 센다
		await page.waitForTimeout(500);
		expect(doneSeen(), '"계정을 지웠어요"가 나온 횟수').toBe(0);
		expect(api.callsTo('POST /me/delete/kakao')).toEqual([]);
	});

	test('삭제 요청의 응답 전에 새로고침(서버는 이미 지움): 다시 보내지 않고 웹 첫 주소 + 끝 토스트', async ({ page }) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => {
			api.loggedIn = false;
			return { status: 204, delayMs: 15_000 };
		});
		await kakaoConfirm(page).click();
		await expect.poll(() => api.callsTo('POST /me/delete/kakao').length).toBe(1);
		await page.reload();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		await expect(anyStatusText(page).filter({ hasText: '계정을 지웠어요' })).toBeVisible();
		expect(api.callsTo('POST /me/delete/kakao')).toHaveLength(1);
	});

	test('삭제 요청이 끊긴 뒤(지운 것 없음) 세션이 끝나고 돌아온 주소가 다시 열림: 끝 토스트 없음', async ({ page }) => {
		const doneSeen = await watchStatusText(page, '__kakaoDone', '계정을 지웠어요');
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => ({ status: 0, abort: true }));
		await kakaoConfirm(page).click();
		await expect(alertWith(page).filter({ hasText: NOT_DELETED })).toBeVisible();
		// 살아 있는 문서가 미리 보기에 섰다: 탭에 "보냄" 기록이 남지 않는다
		await expect.poll(() => page.evaluate(() => sessionStorage.getItem('kakaoReturn'))).toBeNull();
		// 세션이 끝난 뒤 카카오 화면에서 "계속하기"를 다시 누른 것과 같은 주소
		api.loggedIn = false;
		await page.goto('/auth/kakao?code=c-1&state=' + STATE);
		await expect.poll(() => new URL(page.url()).pathname).not.toBe('/auth/kakao');
		await page.waitForTimeout(500);
		expect(doneSeen(), '"계정을 지웠어요"가 나온 횟수').toBe(0);
	});

	test('다른 카카오 계정(400 kakao_mismatch): 미리 보기 + 그 문장, 세션 그대로', async ({ page }) => {
		const api = await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => ({
			status: 400,
			body: { error: 'kakao_mismatch' }
		}));
		await kakaoConfirm(page).click();
		await expect(alertWith(page).filter({ hasText: MISMATCH })).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/more/delete');
		await expect(kakaoConfirm(page)).toBeEnabled();
		expect(api.loggedIn).toBe(true);
	});

	test('503: 미리 보기 + "아직 아무것도 지워지지 않았어요.", "다시 확인" 없음', async ({ page }) => {
		await openKakaoPreview(page, { code: 'c-1', state: STATE }, () => ({ status: 503, body: { error: 'unavailable' } }));
		await kakaoConfirm(page).click();
		await expect(alertWith(page).filter({ hasText: NOT_DELETED })).toBeVisible();
		await expect(page.getByRole('button', { name: '다시 확인', exact: true })).toHaveCount(0);
	});

	test('취소(error=access_denied): 문장 없이 미리 보기, 서버에 보내지 않음', async ({ page }) => {
		const api = await openKakaoPreview(page, { error: 'access_denied', state: STATE });
		await kakaoConfirm(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/more/delete');
		await expect(kakaoConfirm(page)).toBeVisible();
		await expect(alertWith(page)).toHaveCount(0);
		expect(api.callsTo('POST /me/delete/kakao')).toEqual([]);
	});

	test('start 실패(503): 옮기지 않고 "아직 아무것도 지워지지 않았어요."', async ({ page }) => {
		const api = await openKakaoPreview(page, {});
		api.on('POST /auth/kakao/start', () => ({ status: 503, body: { error: 'unavailable' } }));
		await kakaoConfirm(page).click();
		await expect(alertWith(page).filter({ hasText: NOT_DELETED })).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/more/delete');
	});
});

test.describe('시즌 만들기: 카카오 로그인', () => {
	async function openCreateSheet(page: Page, back: Record<string, string>, login?: (api: FakeApi) => Reply) {
		const api = await installApi(page, {}, { clock: false });
		kakaoAccount(api);
		kakaoStart(api, back);
		if (login) api.on('POST /auth/kakao/login', (_c, a) => login(a));
		// 처음 온 사람의 `/`에는 "새 시즌 만들기"가 없다(flows 1-C). /seasons/new가 `/` 위에 만들기용 로그인 시트를 연다
		await page.goto('/seasons/new');
		await expect(kakaoLogin(page)).toBeVisible();
		return api;
	}

	const loginOk = (nickname: string | null) => (api: FakeApi) => {
		api.loggedIn = true;
		api.nickname = nickname;
		api.icon = nickname === null ? null : OWNER_ICON;
		return {
			status: 200,
			body: {
				expires_at: '2027-01-08T00:00:00Z',
				user: { id: api.userId, phone: null, login_method: 'kakao' },
				is_new_user: nickname === null
			}
		};
	};

	test('쓰던 카카오 계정(닉네임 있음): 시즌 만들기 1단계로 이어 간다', async ({ page }) => {
		const api = await openCreateSheet(page, { code: 'c-2', state: STATE }, loginOk('귤빛'));
		await kakaoLogin(page).click();
		await expect(stepHeading(page, STEP1)).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/seasons/new');
		expect(api.callsTo('POST /auth/kakao/start').map((c) => c.body)).toEqual([{ purpose: 'login' }]);
		expect(api.callsTo('POST /auth/kakao/login').map((c) => c.body)).toEqual([{ code: 'c-2', state: STATE }]);
	});

	test('새 카카오 계정: 만들기용 닉네임 짓기("이 이름으로 시작하기")부터', async ({ page }) => {
		await openCreateSheet(page, { code: 'c-3', state: STATE }, loginOk(null));
		await kakaoLogin(page).click();
		await expect(nicknameField(page)).toBeVisible();
		await expect(nicknameField(page)).toHaveValue('');
		await expect(startWithName(page)).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/');
	});

	test('카카오 실패(400 invalid_state): 웹 첫 주소 + 만들기용 로그인 시트 + 카카오 실패 문장', async ({ page }) => {
		const api = await openCreateSheet(page, { code: 'c-4', state: STATE }, () => ({
			status: 400,
			body: { error: 'invalid_state' }
		}));
		await kakaoLogin(page).click();
		await expect(alertWith(page).filter({ hasText: KAKAO_FAILED })).toBeVisible();
		await expect(kakaoLogin(page)).toBeVisible();
		expect(new URL(page.url()).pathname).toBe('/');
		expect(api.loggedIn).toBe(false);
	});

	test('취소: 만들기용 로그인 시트, 문장 없음', async ({ page }) => {
		const api = await openCreateSheet(page, { error: 'access_denied', state: STATE });
		await kakaoLogin(page).click();
		await expect(kakaoLogin(page)).toBeVisible();
		await expect(alertWith(page)).toHaveCount(0);
		expect(api.callsTo('POST /auth/kakao/login')).toEqual([]);
	});
});
