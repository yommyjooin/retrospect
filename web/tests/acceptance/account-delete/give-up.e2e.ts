// 계정 삭제 "그만두기"와 머리 ←가 가는 곳(이슈 #338).
// 명세: docs/design/flows/12-more.md 화면 순서 1("그만두기"는 직전 화면, 12-15 대표), 카카오 화면 순서 1,
// "그만두기와 머리 ← (#338)"(머리 ←도 같은 곳, 직전 화면이 없거나 앱 밖이면 더보기 `/more` — PM 판단, 대표 확인 전),
// 분기표 #338 줄 다섯(그만두기, 머리 ←, 주소를 바로 엶, 카카오에서 돌아온 미리 보기, 불러오는 중·실패(추천)).
// 어느 길이든 아무것도 지워지지 않고 서버에 보내지 않는다.
// Q12-338a(정함 12-15 대표 B, 커밋 17802bf): 6자리 확인(POST /me/delete)을 보낸 뒤 결과 전에 ←를 누르면 결과를 기다린다(← 는 꺼지지 않음).
// 204면 끝(웹 첫 주소 + 끝 토스트), 아니면 직전 화면(없거나 앱 밖이면 /more).
// 들어오는 길은 더보기의 "계정 삭제" 링크뿐이다(flows 12 "직전 화면 = …보통 더보기"). 다른 앱 화면에서 들어오는 길은 없어 보지 않는다.
// 가짜 API는 ../flow-04/fake-api.ts(고치지 않음, 시계 건드리지 않음). 카카오는 tests/e2e/kakao-delete.e2e.ts처럼
// POST /auth/kakao/start가 같은 출처 /auth/kakao?…(돌아온 주소)를 주게 덮는다(카카오 화면을 건너뛴 것과 같다).
import { expect, test, type Page } from '@playwright/test';
import { installApi, type Call, type FakeApi, type Override, type Reply } from '../flow-04/fake-api';
import { anyStatusText, otpField } from '../flow-04/helpers';
import { EXPIRED_LINE, expectResendShown, NO_RESPONSE_LINE, resend } from '../flow-01/helpers';
import { accountDeleteLink, MORE_PATH, nicknameRow } from '../nickname-change/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DELETE_PATH = '/more/delete';
const STATE = 'state-from-server-cookie';
const PREVIEW = {
	answer_count: 37,
	seasons_to_delete: [
		{
			id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10',
			title: '시험 삼아 만든 시즌'
		}
	],
	seasons_to_keep: [
		{
			id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21',
			title: '우리들의 크리스마스'
		}
	]
};
/** docs/content/logout-sheet-copy.md 2절 */
const HEAD_BACK_NAME = '계정 삭제 그만두기';

const pathname = (p: Page) => new URL(p.url()).pathname;
const getCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
const kakaoConfirm = (p: Page) => p.getByRole('button', { name: '카카오로 확인하기', exact: true });
const giveUp = (p: Page) =>
	p.getByRole('button', { name: '그만두기', exact: true }).or(p.getByRole('link', { name: '그만두기', exact: true }));
const headBack = (p: Page) =>
	p
		.getByRole('button', { name: HEAD_BACK_NAME, exact: true })
		.or(p.getByRole('link', { name: HEAD_BACK_NAME, exact: true }));

type Method = 'phone' | 'kakao';

/** 계약 모양 GET /auth/me(auth.md "계정 모양"): 번호 계정은 가린 번호, 카카오 계정은 phone null */
function account(api: FakeApi, method: Method): void {
	api.on('GET /auth/me', (_c, a) =>
		a.loggedIn
			? {
					status: 200,
					body: {
						user: {
							id: a.userId,
							phone: method === 'kakao' ? null : '+8210****5678',
							login_method: method
						}
					}
				}
			: undefined
	);
}

/** 카카오 start → 같은 출처 돌아온 주소(쿼리 back) */
function kakaoReturns(api: FakeApi, back: Record<string, string>): void {
	api.on('POST /auth/kakao/start', (call) => {
		const u = new URL('/auth/kakao', call.headers['origin']);
		for (const [k, v] of Object.entries(back)) u.searchParams.set(k, v);
		return { status: 200, body: { authorize_url: u.toString() } };
	});
}

async function install(page: Page, method: Method = 'phone'): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, deletePreview: PREVIEW }, { clock: false });
	account(api, method);
	return api;
}

/** 미리 보기의 주 버튼(번호 계정 "인증번호 받기", 카카오 계정 "카카오로 확인하기") */
const mainButton = (p: Page, method: Method) => (method === 'kakao' ? kakaoConfirm(p) : getCode(p));

/** 더보기를 열고 "계정 삭제" 링크로 미리 보기까지(앱 안 이동) */
async function previewFromMore(page: Page, api: FakeApi, method: Method = 'phone'): Promise<void> {
	await page.goto(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
	await accountDeleteLink(page).click();
	await expect.poll(() => pathname(page)).toBe(DELETE_PATH);
	await expect(mainButton(page, method)).toBeVisible();
	expect(api.loggedIn).toBe(true);
}

/** 주소 /more/delete를 바로 연다(직전 앱 화면 없음) */
async function previewByAddress(page: Page, method: Method = 'phone'): Promise<void> {
	await page.goto(DELETE_PATH);
	await expect(mainButton(page, method)).toBeVisible();
}

/** 더보기에 와 있고 잠시 뒤에도 그대로다(다른 곳으로 다시 옮기지 않는다) */
async function expectOnMore(page: Page): Promise<void> {
	await expect.poll(() => pathname(page)).toBe(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
	await page.waitForTimeout(500);
	expect(pathname(page)).toBe(MORE_PATH);
}

/** 지우는 쪽 요청(POST /me/delete*)과 카카오 start */
const deleteCalls = (api: FakeApi): Call[] =>
	api.calls.filter((c) => c.method === 'POST' && (c.path.startsWith('/me/delete') || c.path === '/auth/kakao/start'));

function expectNothingDeleted(api: FakeApi, before: Call[] = []): void {
	expect(deleteCalls(api)).toEqual(before);
	expect(api.loggedIn).toBe(true);
}

test.describe('give up from the preview goes to the screen before', () => {
	for (const method of ['phone', 'kakao'] as const) {
		test(`give_up_on_the_preview_opened_from_more_returns_to_more_and_sends_nothing_${method}`, async ({ page }) => {
			const api = await install(page, method);
			await previewFromMore(page, api, method);
			await giveUp(page).click();
			await expectOnMore(page);
			expectNothingDeleted(api);
		});

		test(`head_back_on_the_preview_opened_from_more_returns_to_more_and_sends_nothing_${method}`, async ({ page }) => {
			const api = await install(page, method);
			await previewFromMore(page, api, method);
			await headBack(page).click();
			await expectOnMore(page);
			expectNothingDeleted(api);
		});
	}

	test('give_up_does_not_go_to_the_seasons_tab', async ({ page }) => {
		const api = await install(page);
		await previewFromMore(page, api);
		await giveUp(page).click();
		await expect.poll(() => pathname(page)).not.toBe(DELETE_PATH);
		expect(pathname(page)).not.toBe('/seasons');
	});
});

test.describe('head back on the code step goes to the screen before', () => {
	test('head_back_on_the_code_step_opened_from_more_returns_to_more_and_deletes_nothing', async ({ page }) => {
		const api = await install(page);
		await previewFromMore(page, api);
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		const before = deleteCalls(api);
		expect(before.map((c) => c.path)).toEqual(['/me/delete/otp']);
		await headBack(page).click();
		await expectOnMore(page);
		expectNothingDeleted(api, before);
	});

	test('head_back_on_the_code_step_with_some_digits_typed_returns_to_more_and_deletes_nothing', async ({ page }) => {
		const api = await install(page);
		await previewFromMore(page, api);
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await otpField(page).pressSequentially('12345');
		const before = deleteCalls(api);
		await headBack(page).click();
		await expectOnMore(page);
		expectNothingDeleted(api, before);
	});
});

test.describe('no screen before: opened by address', () => {
	for (const method of ['phone', 'kakao'] as const) {
		test(`give_up_on_the_preview_opened_by_address_goes_to_more_${method}`, async ({ page }) => {
			const api = await install(page, method);
			await previewByAddress(page, method);
			await giveUp(page).click();
			await expectOnMore(page);
			expectNothingDeleted(api);
		});

		test(`head_back_on_the_preview_opened_by_address_goes_to_more_${method}`, async ({ page }) => {
			const api = await install(page, method);
			await previewByAddress(page, method);
			await headBack(page).click();
			await expectOnMore(page);
			expectNothingDeleted(api);
		});
	}

	test('head_back_on_the_code_step_opened_by_address_goes_to_more', async ({ page }) => {
		const api = await install(page);
		await previewByAddress(page);
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		const before = deleteCalls(api);
		await headBack(page).click();
		await expectOnMore(page);
		expectNothingDeleted(api, before);
	});

	// 주소 칸에 /more/delete를 적어 연 것(새 문서)은 앞에 다른 앱 화면을 열었어도 "주소를 바로 엶"이다. 그 화면으로 돌아가지 않는다.
	for (const prev of ['/seasons', '/diary'] as const) {
		test(`give_up_on_the_preview_typed_in_after_${prev.slice(1)}_goes_to_more_not_back_to_that_page`, async ({
			page
		}) => {
			const api = await install(page);
			await page.goto(prev);
			await expect.poll(() => pathname(page)).toBe(prev);
			await previewByAddress(page);
			await giveUp(page).click();
			await expectOnMore(page);
			expectNothingDeleted(api);
		});
	}
});

test.describe('preview back from the kakao re-check', () => {
	/** 더보기 → 계정 삭제 → "카카오로 확인하기" → 카카오(건너뜀) → 돌아온 주소 → 미리 보기 */
	async function backFromKakao(
		page: Page,
		back: Record<string, string>,
		reply?: (call: Call) => Reply
	): Promise<FakeApi> {
		const api = await install(page, 'kakao');
		kakaoReturns(api, back);
		if (reply) api.on('POST /me/delete/kakao', (call) => reply(call));
		await previewFromMore(page, api, 'kakao');
		// 누르기 전 주소도 /more/delete라, 돌아온 주소(/auth/kakao)를 지난 것부터 기다린다(이동 경주를 막음)
		const leftForKakao = page.waitForURL((u) => u.pathname === '/auth/kakao');
		await kakaoConfirm(page).click();
		await leftForKakao;
		await expect.poll(() => api.callsTo('POST /auth/kakao/start').length).toBe(1);
		// 돌아온 주소에서 미리 보기로 다시 섰다: 주소 /more/delete, 문서 불러오기 끝, 미리 보기 주 버튼
		await page.waitForURL((u) => u.pathname === DELETE_PATH);
		await page.waitForLoadState('load');
		await expect(kakaoConfirm(page)).toBeVisible();
		return api;
	}

	const expectNoKakaoDelete = (api: FakeApi) => {
		expect(api.callsTo('POST /me/delete/kakao')).toHaveLength(0);
		expect(api.callsTo('POST /me/delete/otp')).toHaveLength(0);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
		// 그만두기·←가 카카오를 다시 열지 않는다
		expect(api.callsTo('POST /auth/kakao/start')).toHaveLength(1);
		expect(api.loggedIn).toBe(true);
	};

	test('give_up_on_the_preview_after_kakao_cancel_goes_to_more', async ({ page }) => {
		const api = await backFromKakao(page, {
			error: 'access_denied',
			state: STATE
		});
		await giveUp(page).click();
		await expectOnMore(page);
		expectNoKakaoDelete(api);
	});

	test('head_back_on_the_preview_after_kakao_cancel_goes_to_more', async ({ page }) => {
		const api = await backFromKakao(page, {
			error: 'access_denied',
			state: STATE
		});
		await headBack(page).click();
		await expectOnMore(page);
		expectNoKakaoDelete(api);
	});

	test('give_up_on_the_preview_after_kakao_error_without_code_goes_to_more', async ({ page }) => {
		// code가 빠진 돌아온 주소(오류): 보내지 않고 미리 보기(flows 12 카카오 화면 순서 4)
		const api = await backFromKakao(page, { state: STATE });
		await giveUp(page).click();
		await expectOnMore(page);
		expectNoKakaoDelete(api);
	});

	test('give_up_on_the_preview_after_kakao_mismatch_goes_to_more', async ({ page }) => {
		const api = await backFromKakao(page, { code: 'c-1', state: STATE }, () => ({
			status: 400,
			body: { error: 'kakao_mismatch' }
		}));
		await giveUp(page).click();
		await expectOnMore(page);
		// mismatch는 보낸 한 번뿐, 그 뒤 더 보내지 않는다
		expect(api.callsTo('POST /me/delete/kakao')).toHaveLength(1);
		expect(api.callsTo('POST /auth/kakao/start')).toHaveLength(1);
		expect(api.loggedIn).toBe(true);
	});

	test('head_back_on_the_preview_after_kakao_mismatch_goes_to_more', async ({ page }) => {
		const api = await backFromKakao(page, { code: 'c-1', state: STATE }, () => ({
			status: 400,
			body: { error: 'kakao_mismatch' }
		}));
		await headBack(page).click();
		await expectOnMore(page);
		expect(api.callsTo('POST /me/delete/kakao')).toHaveLength(1);
		expect(api.callsTo('POST /auth/kakao/start')).toHaveLength(1);
	});

	test('give_up_on_the_preview_after_kakao_cancel_and_reload_goes_to_more', async ({ page }) => {
		const api = await backFromKakao(page, {
			error: 'access_denied',
			state: STATE
		});
		expect(pathname(page)).toBe(DELETE_PATH);
		await page.reload();
		await expect.poll(() => pathname(page)).toBe(DELETE_PATH);
		await expect(kakaoConfirm(page)).toBeVisible();
		await giveUp(page).click();
		await expectOnMore(page);
		expectNoKakaoDelete(api);
	});
});

test.describe('preview loading or failed', () => {
	// 분기표 "그만두기·← × 미리 보기 불러오는 중·실패": 추천(위 규칙을 그대로 씀). 머리 ←는 모든 단계에 하나.
	test('head_back_while_the_preview_is_loading_returns_to_more_and_stays_there_after_the_reply', async ({ page }) => {
		const api = await install(page);
		api.on('GET /me/delete/preview', () => ({
			status: 200,
			body: PREVIEW,
			delayMs: 2500
		}));
		await page.goto(MORE_PATH);
		await expect(nicknameRow(page)).toBeVisible();
		await accountDeleteLink(page).click();
		await expect.poll(() => pathname(page)).toBe(DELETE_PATH);
		await expect(getCode(page)).toHaveCount(0);
		await headBack(page).click();
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		// 늦게 온 미리 보기 응답이 화면을 되돌리지 않는다(불러오기 요청은 버린다)
		await page.waitForTimeout(3000);
		expect(pathname(page)).toBe(MORE_PATH);
		await expect(nicknameRow(page)).toBeVisible();
		await expect(getCode(page)).toHaveCount(0);
		expectNothingDeleted(api);
	});

	test('head_back_after_the_preview_failed_to_load_returns_to_more', async ({ page }) => {
		const api = await install(page);
		api.on('GET /me/delete/preview', () => ({
			status: 503,
			body: { error: 'unavailable' }
		}));
		await page.goto(MORE_PATH);
		await expect(nicknameRow(page)).toBeVisible();
		await accountDeleteLink(page).click();
		await expect(page.getByRole('button', { name: '다시 시도하기', exact: true })).toBeVisible();
		await headBack(page).click();
		await expectOnMore(page);
		expectNothingDeleted(api);
	});

	test('head_back_after_the_preview_failed_to_load_by_address_goes_to_more', async ({ page }) => {
		const api = await install(page);
		api.on('GET /me/delete/preview', () => ({
			status: 503,
			body: { error: 'unavailable' }
		}));
		await page.goto(DELETE_PATH);
		await expect(page.getByRole('button', { name: '다시 시도하기', exact: true })).toBeVisible();
		await headBack(page).click();
		await expectOnMore(page);
		expectNothingDeleted(api);
	});
});

test.describe('browser history after give up', () => {
	// 흐름은 그만두기 뒤 브라우저 뒤로 가기가 미리 보기를 다시 여는지 정하지 않았다(모호한 점). 여기서는 어느 쪽이든 지워지지 않는 것만 본다.
	test('browser_back_and_forward_after_give_up_delete_nothing', async ({ page }) => {
		const api = await install(page);
		await previewFromMore(page, api);
		await giveUp(page).click();
		await expectOnMore(page);
		await page.goBack();
		await page.waitForTimeout(500);
		await page.goForward();
		await page.waitForTimeout(500);
		expectNothingDeleted(api);
	});
});

test.describe('head back while the six digit check is in flight (Q12-338a B)', () => {
	const RESULT_DELAY = 2500;

	/** 인증번호 화면에서 6자리를 적고, 늦게 오는 확인 결과(reply)를 기다리는 동안 머리 ←를 누른다 */
	async function backWhileChecking(page: Page, api: FakeApi, reply: Reply, deletes = false): Promise<void> {
		api.on('POST /me/delete', (_c, a) => {
			if (deletes) a.loggedIn = false;
			return { ...reply, delayMs: RESULT_DELAY };
		});
		await getCode(page).click();
		await expect(otpField(page)).toBeVisible();
		await otpField(page).pressSequentially('123456');
		await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
		// 버튼은 끄지 않는다
		await expect(headBack(page)).toBeEnabled();
		await headBack(page).click();
		// 결과 전에는 직전 화면으로 가지 않는다(받아 두고 기다린다)
		await page.waitForTimeout(800);
		expect(pathname(page)).not.toBe(MORE_PATH);
	}

	test('head_back_before_a_204_waits_and_ends_on_the_first_address_with_the_end_toast', async ({ page }) => {
		const api = await install(page);
		await previewFromMore(page, api);
		await backWhileChecking(page, api, { status: 204 }, true);
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(anyStatusText(page).first()).toBeVisible();
		await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
		expect(api.loggedIn).toBe(false);
		// 같은 6자리를 다시 보내지 않는다
		expect(api.callsTo('POST /me/delete')).toHaveLength(1);
	});

	for (const [name, reply] of [
		['503', { status: 503, body: { error: 'unavailable' } }],
		['400', { status: 400, body: { error: 'invalid_code' } }]
	] as const) {
		test(`head_back_before_a_${name}_waits_then_returns_to_more_and_deletes_nothing`, async ({ page }) => {
			const api = await install(page);
			await previewFromMore(page, api);
			await backWhileChecking(page, api, reply);
			await expectOnMore(page);
			expect(api.callsTo('POST /me/delete')).toHaveLength(1);
			expect(api.loggedIn).toBe(true);
		});
	}

	test('head_back_before_a_503_on_the_code_step_opened_by_address_returns_to_more', async ({ page }) => {
		const api = await install(page);
		await previewByAddress(page);
		await backWhileChecking(page, api, { status: 503, body: { error: 'unavailable' } });
		await expectOnMore(page);
		expect(api.callsTo('POST /me/delete')).toHaveLength(1);
		expect(api.loggedIn).toBe(true);
	});

	test('head_back_before_a_204_on_the_code_step_opened_by_address_ends_on_the_first_address', async ({ page }) => {
		const api = await install(page);
		await previewByAddress(page);
		await backWhileChecking(page, api, { status: 204 }, true);
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(anyStatusText(page).first()).toBeVisible();
		expect(api.loggedIn).toBe(false);
	});
});

// QA 3차(#338): Q12-338a B의 "결과를 기다림"은 6자리 확인(POST /me/delete)을 보낸 뒤에만이다.
// 인증번호 받기·다시 받기(POST /me/delete/otp)가 오가는 사이의 ←·그만두기는 "그만두기와 머리 ←" 그대로 바로 나간다.
// 떠난 뒤 늦게 온 202는 화면을 움직이지 않는다(분기표 "그만두기·← × 미리 보기 불러오는 중·실패"의 "요청은 버린다"를 따름, 흐름이 따로 정하지 않음).
// 늦게 온 401은 세션이 정말 끝난 것이라, 흐름 분기표의 다른 401처럼 웹 첫 주소 `/`(로그인 화면)로 간다(PM 결정 12-15 #338 QA 3차).
test.describe('leaving while a code request is in flight does not wait', () => {
	const LATE = 3000;
	/** 누른 뒤 이 안에 /more에 서야 "바로"다(늦은 응답 LATE보다 짧다) */
	const QUICK = 1500;
	const LATE_REPLIES: readonly (readonly ['202' | '401', Reply, string])[] = [
		['202', { status: 202, body: { expires_in: 180, resend_after: 60 } }, 'stays_there'],
		['401', { status: 401, body: { error: 'unauthorized' } }, 'goes_to_the_first_address']
	];

	/** 바로 /more에 선다. 늦은 202 뒤에는 그대로 /more, 늦은 401 뒤에는 웹 첫 주소 `/`(로그인 화면). 어느 쪽이든 지우지 않는다 */
	async function expectLeftAtOnceThen(page: Page, api: FakeApi, late: '202' | '401'): Promise<void> {
		await expect.poll(() => pathname(page), { timeout: QUICK }).toBe(MORE_PATH);
		await expect(nicknameRow(page)).toBeVisible();
		if (late === '202') {
			await page.waitForTimeout(LATE + 500);
			expect(pathname(page)).toBe(MORE_PATH);
			await expect(nicknameRow(page)).toBeVisible();
		} else {
			await expect.poll(() => pathname(page), { timeout: LATE + 5000 }).toBe('/');
			await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
		}
		await expect(otpField(page)).toHaveCount(0);
		expect(api.callsTo('POST /me/delete')).toHaveLength(0);
	}

	/** 늦은 응답. 401이면 서버 세션도 끝난 것으로 둔다(그 뒤 요청도 401) */
	const lateReply =
		(reply: Reply, name: '202' | '401'): Override =>
		(_c, a) => {
			if (name === '401') a.loggedIn = false;
			return { ...reply, delayMs: LATE };
		};

	for (const [name, reply, then] of LATE_REPLIES) {
		test(`head_back_while_resend_after_0_00_is_in_flight_leaves_to_more_at_once_and_after_a_late_${name}_${then}`, async ({
			page
		}) => {
			const api = await installApi(page, { loggedIn: true, deletePreview: PREVIEW });
			account(api, 'phone');
			await previewFromMore(page, api);
			await getCode(page).click();
			await expect(otpField(page)).toBeVisible();
			await page.clock.fastForward(181_000);
			await expect(page.getByText(EXPIRED_LINE, { exact: true })).toBeVisible();
			await expectResendShown(page, '0:00');
			api.on('POST /me/delete/otp', lateReply(reply, name));
			await resend(page).first().click();
			await expect.poll(() => api.callsTo('POST /me/delete/otp').length).toBe(2);
			await headBack(page).click();
			await expectLeftAtOnceThen(page, api, name);
			if (name === '202') expect(api.loggedIn).toBe(true);
		});

		for (const [how, button] of [
			['give_up', giveUp],
			['head_back', headBack]
		] as const) {
			test(`${how}_while_get_code_is_in_flight_leaves_to_more_at_once_without_the_code_step_and_after_a_late_${name}_${then}`, async ({
				page
			}) => {
				const api = await install(page);
				await previewFromMore(page, api);
				api.on('POST /me/delete/otp', lateReply(reply, name));
				await getCode(page).click();
				await expect.poll(() => api.callsTo('POST /me/delete/otp').length).toBe(1);
				await button(page).click();
				await expectLeftAtOnceThen(page, api, name);
			});
		}
	}
});

// QA 4차(#338): 6자리 확인(POST /me/delete)이 실패로 끝난 뒤의 ←는 기다릴 것이 없어 바로 직전 화면으로 간다.
// 근거: flows 12 "그만두기와 머리 ←"(←는 직전 화면), Q12-338a B는 확인 요청이 나가 있는 동안만 기다린다.
// 실패 뒤 보이는 것: 400 → 칸 아래 오류 줄(4절 오류 표), 503 → "아직 아무것도 지워지지 않았어요." + "다시 확인"(12-07), 끊김 → 27번 줄(#362).
test.describe('head back after the six digit check failed leaves at once', () => {
	const QUICK = 1500;
	for (const [name, reply, shown] of [
		[
			'400_invalid_code',
			{ status: 400, body: { error: 'invalid_code' } },
			'문자로 온 인증번호와 같은지 다시 확인해 주세요.'
		],
		['503', { status: 503, body: { error: 'unavailable' } }, '아직 아무것도 지워지지 않았어요.'],
		['network_cut', { status: 0, abort: true }, NO_RESPONSE_LINE]
	] as const) {
		test(`head_back_after_a_${name}_check_returns_to_more_at_once_and_sends_the_check_only_once`, async ({ page }) => {
			const api = await install(page);
			api.on('POST /me/delete', () => reply);
			await previewFromMore(page, api);
			await getCode(page).click();
			await expect(otpField(page)).toBeVisible();
			await otpField(page).pressSequentially('123456');
			await expect.poll(() => api.callsTo('POST /me/delete').length).toBe(1);
			await expect(page.getByRole('alert').filter({ hasText: shown })).toBeVisible();
			if (name === '503') await expect(page.getByRole('button', { name: '다시 확인', exact: true })).toBeVisible();
			await headBack(page).click();
			await expect.poll(() => pathname(page), { timeout: QUICK }).toBe(MORE_PATH);
			await page.waitForTimeout(500);
			expect(pathname(page)).toBe(MORE_PATH);
			await expect(nicknameRow(page)).toBeVisible();
			await expect(otpField(page)).toHaveCount(0);
			expect(api.callsTo('POST /me/delete')).toHaveLength(1);
			expect(api.loggedIn).toBe(true);
		});
	}
});
