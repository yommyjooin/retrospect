// 로그인 표시 "로그인한 적 있음"을 적고 지우는 때(수용 기준 28–31, 37, 40)와 `/`가 그것을 쓰는 법(2, 26–28, 39).
// 명세: docs/design/flows/landing-120.md "로그인 표시", docs/architecture/web-client-auth.md 2-2.
// 27의 점 셋 자리는 waiting-dots.e2e.ts가 따로 본다.
import { expect, test, type Page } from '@playwright/test';
import { KAKAO_STATE, MY_NICKNAME, installApi, type FakeApi } from '../flow-01c/fake-api';
import {
	BROKEN_LINK,
	LANDING_WATCH,
	YARD_PATH,
	anyAlertText,
	codeLink,
	dialog,
	expectSeasonTab,
	kakaoLogin,
	landingSeen,
	nicknameField,
	otpField,
	pathOf,
	phoneLogin,
	phoneLoginFromLanding,
	tree
} from '../flow-01c/helpers';
import { logoutFromMore, logoutRow, logoutSheetConfirm, tab } from '../auth-late-check/helpers';
import { spokenHas, visibleTextsMatching } from '../feedback-714/helpers';
import { LOGIN_MARK_KEY, LOGIN_MARK_VALUE, expectLoginMark, loginMark, seedLoginMark } from '../login-mark';
import {
	CUT,
	ME,
	UNAUTHORIZED,
	UNAVAILABLE,
	drain,
	expectFirstScreen,
	freezeClock,
	picture,
	releaseAndDrain,
	title
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LOADING = /불러오는\s*중/;
const pageTitle = async (page: Page) => (await page.title()).trim();

/** 표시가 있을 때 세션 확인을 기다리는 모습(점의 자리는 보지 않는다) */
async function expectWaiting(page: Page): Promise<void> {
	await expect.poll(() => spokenHas(page, LOADING), '화면 읽기에 "불러오는 중"').toBe(true);
	await expect(title(page)).toHaveCount(0);
	await expect(picture(page)).toHaveCount(0);
	await expect(phoneLogin(page)).toHaveCount(0);
	await expect(kakaoLogin(page)).toHaveCount(0);
	await expect(codeLink(page)).toHaveCount(0);
	expect(await visibleTextsMatching(page, /\S/), '보이는 글 없음').toEqual([]);
	expect(await pageTitle(page)).toBe('Retrospect');
	expect(pathOf(page)).toBe('/');
}

test.describe('opening the first address', () => {
	test('without_the_mark_the_first_screen_is_shown_while_the_check_is_pending', async ({ page }) => {
		const api = await installApi(page);
		const me = api.hold(ME);
		await page.goto('/');
		await expect.poll(() => me.held).toBe(1);
		await expectFirstScreen(page);
		await expect.poll(() => pageTitle(page)).toBe('로그인 · Retrospect');
		expect(await loginMark(page)).toBeNull();
	});

	test('with_the_mark_nothing_of_the_first_screen_is_drawn_until_the_check_ends_logged_in', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await seedLoginMark(page);
		await page.addInitScript(LANDING_WATCH);
		const me = api.hold(ME);
		await page.goto('/');
		await expect.poll(() => me.held).toBe(1);
		await expectWaiting(page);
		await drain(page);
		await expectWaiting(page);
		me.release();
		await expectSeasonTab(page);
		expect(await landingSeen(page), '로그인 버튼이 한 번도 보이지 않는다').toEqual([]);
	});

	test('with_the_mark_a_401_shows_the_first_screen_and_removes_the_mark', async ({ page }) => {
		const api = await installApi(page);
		await seedLoginMark(page);
		const me = api.hold(ME);
		await page.goto('/');
		await expectWaiting(page);
		me.release(UNAUTHORIZED);
		await expectFirstScreen(page);
		await expectLoginMark(page, false, '401');
	});

	for (const [id, reply] of [['cut', CUT], ['status_503', UNAVAILABLE]] as const) {
		test(`with_the_mark_a_check_failure_${id}_shows_the_first_screen_and_keeps_the_mark`, async ({ page }) => {
			const api = await installApi(page, { loggedIn: true });
			await seedLoginMark(page);
			const me = api.hold(ME);
			await page.goto('/');
			await expectWaiting(page);
			me.release(reply);
			await expectFirstScreen(page);
			await drain(page);
			expect(await loginMark(page)).toBe(LOGIN_MARK_VALUE);
		});
	}

	test('with_the_mark_a_check_not_ended_in_20s_shows_the_first_screen_and_keeps_the_mark', async ({ page }) => {
		await freezeClock(page);
		const api = await installApi(page, { loggedIn: true });
		await seedLoginMark(page);
		const me = api.hold(ME);
		await page.goto('/');
		await expect.poll(() => me.held).toBe(1);
		await page.clock.runFor(19_000);
		await expectWaiting(page);
		await page.clock.runFor(1_100);
		await expectFirstScreen(page);
		expect(await loginMark(page)).toBe(LOGIN_MARK_VALUE);
	});

	for (const [id, value] of [
		['false', 'false'],
		['one', '1'],
		['empty', ''],
		['object', '{"v":1}'],
		['broken_json', '{']
	] as const) {
		test(`unknown_mark_value_${id}_is_the_same_as_no_mark`, async ({ page }) => {
			const api = await installApi(page);
			await seedLoginMark(page, value);
			const me = api.hold(ME);
			await page.goto('/');
			await expect.poll(() => me.held).toBe(1);
			await expectFirstScreen(page);
		});
	}

	test('changing_the_mark_after_opening_does_not_change_the_screen', async ({ page, context }) => {
		const api = await installApi(context);
		const me = api.hold(ME);
		await page.goto('/');
		await expect.poll(() => me.held).toBe(1);
		await expectFirstScreen(page);
		// 다른 문서가 적으면 이 문서에 storage 사건이 온다
		const other = await context.newPage();
		await seedLoginMark(other);
		await page.bringToFront();
		await drain(page);
		await expectFirstScreen(page);
	});

	for (const marked of [true, false]) {
		for (const [id, error] of [['cancel', 'access_denied'], ['failure', 'server_error']] as const) {
			test(`kakao_${id}_${marked ? 'with' : 'without'}_the_mark_shows_the_first_screen_without_waiting_again`, async ({
				page
			}) => {
				const api = await installApi(page);
				// 돌아온 주소가 확인을 마친다(끊김이라 표시가 남는다). 그 뒤의 확인에는 답하지 않는다: `/`가 기다리면 첫 화면이 없다
				let asked = 0;
				api.on(ME, () => {
					asked += 1;
					return asked === 1 ? CUT : new Promise<undefined>(() => undefined);
				});
				if (marked) await seedLoginMark(page);
				await page.goto(`/auth/kakao?error=${error}&state=${KAKAO_STATE}`);
				await expect.poll(() => pathOf(page)).toBe('/');
				await expectFirstScreen(page);
				expect(await spokenHas(page, LOADING)).toBe(false);
				expect(await loginMark(page), '취소·실패가 표시를 바꾸지 않는다').toBe(marked ? LOGIN_MARK_VALUE : null);
			});
		}
	}
});

test.describe('writing the mark', () => {
	for (const isNewUser of [false, true]) {
		const who = isNewUser ? 'new_account_before_naming' : 'existing_account';
		test(`phone_login_writes_the_mark_for_${who}`, async ({ page }) => {
			const api = await installApi(page, { isNewUser });
			await page.goto('/');
			await expectFirstScreen(page);
			expect(await loginMark(page)).toBeNull();
			await phoneLoginFromLanding(page, api);
			if (isNewUser) await expect(nicknameField(page)).toBeVisible();
			else await expectSeasonTab(page);
			await expectLoginMark(page, true, '번호 로그인');
		});

		test(`kakao_login_writes_the_mark_for_${who}`, async ({ page }) => {
			await installApi(page, { isNewUser });
			await page.goto('/');
			await kakaoLogin(page).click();
			if (isNewUser) await expect(nicknameField(page)).toBeVisible();
			else await expectSeasonTab(page);
			await expectLoginMark(page, true, '카카오 로그인');
		});
	}

	for (const [id, path] of [['season_tab', '/seasons'], ['yard', YARD_PATH]] as const) {
		test(`logged_in_check_on_the_${id}_writes_the_mark`, async ({ page }) => {
			await installApi(page, { loggedIn: true });
			await page.goto(path);
			if (id === 'yard') await expect(tree(page)).toBeVisible();
			else await expectSeasonTab(page);
			await expectLoginMark(page, true, path);
		});
	}

	test('logged_in_check_writes_the_mark_even_when_the_profile_fails', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		api.on('GET /me/profile', () => UNAVAILABLE);
		await page.goto('/seasons');
		await expect.poll(() => api.callsTo('GET /me/profile').length).toBeGreaterThan(0);
		await expectLoginMark(page, true, '프로필 503');
	});

	test('failed_check_on_the_season_tab_does_not_write_the_mark', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		api.on(ME, () => UNAVAILABLE);
		await page.goto('/seasons');
		await expect(page.getByRole('button', { name: /다시 시도/ }).first()).toBeVisible();
		expect(await loginMark(page)).toBeNull();
	});

	test('the_mark_is_one_key_with_the_same_value_for_two_accounts_and_is_never_sent', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false });
		await page.goto('/');
		await phoneLoginFromLanding(page, api);
		await expectSeasonTab(page);
		await expectLoginMark(page, true, '첫 계정');
		// 봄 표시(seen:*)는 로그아웃이 지우는 것이 있어 뺀다
		const keys = () =>
			page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('seen:')).sort());
		const firstKeys = await keys();
		await logoutFromMore(page);
		await expectLoginMark(page, false, '첫 계정 로그아웃');
		const second = { id: '7c1d2e3f-4a5b-4c6d-8e7f-901234567890', phone: '+8210****9999', login_method: 'phone' };
		api.nicknameAfterLogin = '귤껍질';
		api.on('POST /auth/otp/verify', (_c, a) => {
			a.loggedIn = true;
			a.nickname = '귤껍질';
			return { status: 200, body: { expires_at: '2099-01-01T00:00:00Z', user: second, is_new_user: false } };
		});
		api.on(ME, (_c, a) => (a.loggedIn ? { status: 200, body: { user: second } } : undefined));
		await phoneLoginFromLanding(page, api);
		await expectSeasonTab(page);
		// 값은 참뿐이다: 계정, 이름, 번호, 시각이 들어갈 자리가 없다
		await expectLoginMark(page, true, '둘째 계정');
		expect(await keys(), '계정마다 늘어나는 키가 없다').toEqual(firstKeys);
		for (const c of api.calls) expect(`${c.url} ${JSON.stringify(c.body)} ${JSON.stringify(c.headers)}`).not.toContain(LOGIN_MARK_KEY);
	});
});

/** 번호 계정이 /more/delete에서 인증번호를 다 친다 */
async function deleteAccount(page: Page, api: FakeApi): Promise<void> {
	await page.goto('/more/delete');
	await page.getByRole('button', { name: /^인증번호 받기/ }).click();
	await expect(otpField(page)).toBeVisible();
	await expectLoginMark(page, true, '계정 삭제 전');
	await otpField(page).pressSequentially(api.otp);
}

test.describe('removing the mark', () => {
	test('logout_removes_the_mark', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await page.goto('/seasons');
		await expectSeasonTab(page);
		await expectLoginMark(page, true, '로그아웃 전');
		await logoutFromMore(page);
		await expectFirstScreen(page);
		await expectLoginMark(page, false, '로그아웃 뒤');
	});

	test('account_deletion_removes_the_mark', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await deleteAccount(page, api);
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectFirstScreen(page);
		await expectLoginMark(page, false, '계정 삭제 뒤');
	});

	for (const [id, reply] of [['status_503', UNAVAILABLE], ['cut', CUT]] as const) {
		test(`failed_logout_${id}_keeps_the_mark`, async ({ page }) => {
			const api = await installApi(page, { loggedIn: true });
			const out = api.hold('POST /auth/logout');
			await page.goto('/seasons');
			await expectSeasonTab(page);
			await expectLoginMark(page, true, '로그아웃 전');
			await tab(page, '더보기').click();
			await logoutRow(page).click();
			await logoutSheetConfirm(page).click();
			await expect.poll(() => out.held).toBe(1);
			expect(await loginMark(page), '로그아웃이 끝나기 전').toBe(LOGIN_MARK_VALUE);
			await releaseAndDrain(page, '/auth/logout', () => out.release(reply));
			expect(await loginMark(page)).toBe(LOGIN_MARK_VALUE);
			expect(pathOf(page)).toBe('/more');
		});
	}

	test('401_check_on_the_season_tab_removes_the_mark', async ({ page }) => {
		await installApi(page);
		await seedLoginMark(page);
		await page.goto('/seasons');
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectFirstScreen(page);
		await expectLoginMark(page, false, '30일 만료');
	});

	for (const [id, end] of [
		['logout', (b: Page) => logoutFromMore(b)],
		['account_deletion', (b: Page, api: FakeApi) => deleteAccount(b, api)]
	] as const) {
		test(`${id}_in_another_tab_leaves_no_mark`, async ({ context }) => {
			const api = await installApi(context, { loggedIn: true });
			const a = await context.newPage();
			await a.goto('/seasons');
			await expectSeasonTab(a);
			await expectLoginMark(a, true, '전');
			const b = await context.newPage();
			await b.goto('/more');
			await expect(logoutRow(b)).toBeVisible();
			await end(b, api);
			await a.bringToFront();
			await expect.poll(() => pathOf(a)).toBe('/');
			await expectFirstScreen(a);
			await expectLoginMark(a, false, '뒤');
		});
	}

	// 40: 로그아웃 전에 보낸 확인의 늦은 200이 표시를 다시 적지 않는다
	for (const [id, key, path] of [
		['auth_me', ME, '/auth/me'],
		['profile', 'GET /me/profile', '/me/profile']
	] as const) {
		test(`late_${id}_200_sent_before_logout_does_not_bring_the_mark_back`, async ({ context }) => {
			const api = await installApi(context, { loggedIn: true });
			const b = await context.newPage();
			await b.goto('/more');
			await expect(logoutRow(b)).toBeVisible();
			await expectLoginMark(b, true, '로그아웃 전');
			const late = api.hold(key);
			const reply = {
				status: 200,
				body:
					key === ME
						? { user: api.user() }
						: { nickname: MY_NICKNAME, icon: api.icon, nickname_changeable: true, icon_changeable: true }
			};
			const a = await context.newPage();
			await a.goto('/');
			await expect.poll(() => late.held).toBeGreaterThan(0);
			api.off(key);
			await b.bringToFront();
			await logoutFromMore(b);
			await a.bringToFront();
			await expectFirstScreen(a);
			await expectLoginMark(a, false, '로그아웃 뒤');
			await releaseAndDrain(a, path, () => late.release(reply));
			await drain(a);
			expect(await loginMark(a), '늦은 200 뒤').toBeNull();
			await expectFirstScreen(a);
		});
	}
});

// #755(login-change-754.md, web-client-auth.md 2-2·2-4): 저장(쓰기)이 받은 401·409와 표시.
// 표시는 이 탭의 로그인 상태를 따른다. 버리는 늦은 응답은 표시도 바꾸지 않는다
test.describe('the mark follows what a write or a read learned about the session', () => {
	const OTP = 'POST /me/delete/otp';
	const askOtp = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });

	/** 로그인한 채 /more/delete의 "인증번호 받기"까지. 표시가 있다 */
	async function readyToWrite(page: Page): Promise<void> {
		await page.goto('/more/delete');
		await expect(askOtp(page)).toBeEnabled();
		await expectLoginMark(page, true, '누르기 전');
	}

	test('a_write_401_removes_the_mark', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await readyToWrite(page);
		api.on(OTP, (_c, a) => {
			a.loggedIn = false;
			return UNAUTHORIZED;
		});
		await askOtp(page).click();
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectFirstScreen(page);
		await expectLoginMark(page, false, '저장이 받은 401');
	});

	test('a_list_401_on_the_season_tab_removes_the_mark', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		const list = api.hold('GET /seasons');
		await page.goto('/seasons');
		await expect.poll(() => list.held).toBe(1);
		await expectLoginMark(page, true, '목록을 받기 전');
		api.loggedIn = false;
		list.release(UNAUTHORIZED);
		await expect.poll(() => pathOf(page)).toBe('/');
		await expectFirstScreen(page);
		await expectLoginMark(page, false, '읽기가 받은 401');
	});

	for (const [id, reply, kept] of [
		['other_account', undefined, true],
		['status_503', UNAVAILABLE, true],
		['unauthorized', UNAUTHORIZED, false]
	] as const) {
		test(`a_write_refused_as_account_changed_then_check_${id}_${kept ? 'keeps' : 'removes'}_the_mark`, async ({
			page
		}) => {
			const api = await installApi(page, { loggedIn: true });
			await readyToWrite(page);
			api.on(OTP, () => ({ status: 409, body: { error: 'account_changed' } }));
			const other = { id: '7c1d2e3f-4a5b-4c6d-8e7f-901234567890', phone: '+8210****9999', login_method: 'phone' };
			const me = api.hold(ME);
			await askOtp(page).click();
			await expect.poll(() => me.held).toBe(1);
			expect(await loginMark(page), '확인이 끝나기 전').toBe(LOGIN_MARK_VALUE);
			await releaseAndDrain(page, '/auth/me', () => me.release(reply ?? { status: 200, body: { user: other } }));
			if (kept) {
				if (id === 'other_account') await expect.poll(() => pathOf(page)).toBe('/seasons');
				expect(await loginMark(page)).toBe(LOGIN_MARK_VALUE);
			} else {
				await expectLoginMark(page, false, '확인이 받은 401');
			}
		});
	}

	test('a_late_write_401_from_before_another_login_keeps_the_mark', async ({ context }) => {
		const api = await installApi(context, { loggedIn: true, isNewUser: false });
		const a = await context.newPage();
		await readyToWrite(a);
		const late = api.hold(OTP);
		await askOtp(a).click();
		await expect.poll(() => late.held).toBe(1);
		const b = await context.newPage();
		await b.goto('/more');
		await expect(logoutRow(b)).toBeVisible();
		await logoutFromMore(b);
		await expect.poll(() => pathOf(a)).toBe('/');
		await expectLoginMark(a, false, '다른 탭 로그아웃');
		await phoneLoginFromLanding(b, api);
		await expectSeasonTab(b);
		await expectSeasonTab(a);
		await expectLoginMark(a, true, '다시 로그인');
		await releaseAndDrain(a, '/me/delete/otp', () => late.release(UNAUTHORIZED));
		expect(await loginMark(a), '버린 401은 표시를 바꾸지 않는다').toBe(LOGIN_MARK_VALUE);
		await expectSeasonTab(a);
	});
});

test.describe('storage that cannot be used', () => {
	const BROKEN = [
		{
			id: 'methods_throw',
			plant: () => {
				for (const name of ['getItem', 'setItem', 'removeItem'] as const) {
					const real: unknown = Reflect.get(Storage.prototype, name);
					Object.defineProperty(Storage.prototype, name, {
						configurable: true,
						value(this: Storage, ...args: string[]) {
							if (this === window.localStorage) throw new DOMException('blocked by test', 'SecurityError');
							return Reflect.apply(real as (...a: string[]) => unknown, this, args);
						}
					});
				}
			}
		},
		{
			id: 'access_throws',
			plant: () => {
				Object.defineProperty(window, 'localStorage', {
					configurable: true,
					get() {
						throw new DOMException('blocked by test', 'SecurityError');
					}
				});
			}
		}
	];
	for (const { id, plant } of BROKEN) {
		test(`storage_${id}_first_screen_login_and_logout_still_work_without_an_error_line`, async ({ page }) => {
			const api = await installApi(page, { isNewUser: false });
			await page.addInitScript(plant);
			const me = api.hold(ME);
			await page.goto('/');
			await expect.poll(() => me.held).toBe(1);
			await expectFirstScreen(page);
			await expect(anyAlertText(page)).toHaveCount(0);
			await releaseAndDrain(page, '/auth/me', () => me.release(UNAUTHORIZED));
			api.off(ME);
			await phoneLoginFromLanding(page, api);
			await expectSeasonTab(page);
			await expect(anyAlertText(page)).toHaveCount(0);
			await logoutFromMore(page);
			await expectFirstScreen(page);
			await expect(anyAlertText(page)).toHaveCount(0);
		});
	}
});

test('logged_in_person_without_the_mark_sees_the_first_screen_once_and_never_again', async ({ page }) => {
	const api = await installApi(page, { loggedIn: true });
	await page.addInitScript(LANDING_WATCH);
	// `/` 앞 페이지. 확인이 끊겨 표시를 적지 않는다
	api.on(ME, () => CUT);
	await page.goto(BROKEN_LINK);
	await expect(codeLink(page)).toBeVisible();
	const me = api.hold(ME);
	await page.goto('/');
	await expect.poll(() => me.held).toBe(1);
	await expectFirstScreen(page);
	me.release();
	await expectSeasonTab(page);
	await drain(page);
	await expect(page.getByRole('status').filter({ hasText: /\S/ }), '토스트 없음').toHaveCount(0);
	await expect(dialog(page)).toHaveCount(0);
	await page.goBack();
	await expect.poll(() => pathOf(page), '기록에 `/`가 없다').toBe(BROKEN_LINK);
	await page.goto('/');
	await expectSeasonTab(page);
	expect(await landingSeen(page), '다시 열면 로그인 버튼이 없다').toEqual([]);
});
