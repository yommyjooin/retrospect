// 링크로 연 로그인을 마친 뒤: 계정에 따라 보이는 것(이슈 #262). 시작한 곳은 그 마당(`/i/{code}`)이다.
// 명세: docs/design/flows/01-entry.md 1-C "로그인 끝 × 계정" 표(함께한 사람 × 연출 안 봄/봄, 시즌 주인, 함께하지 않은 사람, 새 계정),
// 04-login.md 화면 순서 4(닉네임 짓기)·5(끝: 시작한 곳 + 토스트 "로그인했어요", 이 입구는 함께한 사람이 연출을 안 봤으면 연출·토스트 없음),
// "카카오 로그인" 돌아갈 곳 표 "그냥 로그인 × 공개 후 읽기 시트 링크", 06 연출(건너뛰기), 07 마당 구성·함께하지 않은 사람의 읽기 시트.
import { expect, test, type Page } from '@playwright/test';
import { BODY, ME, SEEN_AT, seedsWithoutMe, standardSeeds, q } from '../flow-03/fake-api';
import {
	answerCard,
	manageButton,
	outsiderTree,
	readSheet,
	readTree,
	revealedChip,
	unfold
} from '../flow-03/helpers';
import {
	KAKAO_FAILED,
	KAKAO_STATE,
	phoneLogin,
	anyLoginLinkTrace,
	appearsWithin,
	ensureReadSheet,
	expectOnYardPath,
	installReadSheetApi,
	isYardPath,
	kakaoLogin,
	laterButton,
	leaveWithName,
	loggedInToast,
	loginSheet,
	nicknameField,
	openGuestReadSheet,
	openLoginFromLink,
	outsiderLead,
	pathOf,
	phoneLoginInSheet,
	skipButton,
	startWithName,
	watchLoginToast
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 이 시즌 함께한 사람(털실), 연출 본 기록 있음 */
const PARTICIPANT_SEEN = { nickname: ME, seeds: standardSeeds(), revealSeenAt: SEEN_AT } as const;
/** 이 시즌 함께한 사람(털실), 연출 본 기록 없음 */
const PARTICIPANT_FRESH = { nickname: ME, seeds: standardSeeds(), revealSeenAt: null } as const;
/** 이 시즌 주인(털실, 답 없음), 연출 본 기록 있음 */
const OWNER_SEEN = { nickname: ME, viewerIsOwner: true, seeds: seedsWithoutMe(), revealSeenAt: SEEN_AT } as const;
/** 다른 계정: 이 시즌에 답이 없는 털실 */
const OTHER_ACCOUNT = { nickname: ME, seeds: seedsWithoutMe(), revealSeenAt: null } as const;
/** 새 계정: 닉네임 짓기 전, 이 시즌에 답 없음 */
const NEW_ACCOUNT = { nickname: null, isNewUser: true, seeds: seedsWithoutMe(), revealSeenAt: null } as const;

/** 처음 짓기에서 적는 닉네임(시드의 이름과 겹치지 않는다) */
const NEW_NAME = '새벽별';

/** 처음 온 사람으로 마당 → 읽기 시트 → 링크 → 번호 로그인까지 */
async function loginThroughTheLink(page: Page): Promise<void> {
	await openGuestReadSheet(page);
	await openLoginFromLink(page);
	await phoneLoginInSheet(page);
}

test.describe('participant who has not seen the reveal (1-C 함께한 사람 × 연출 안 봄)', () => {
	test('participant_who_has_not_seen_the_reveal_gets_the_reveal_on_the_yard_after_login', async ({ page }) => {
		await installReadSheetApi(page, PARTICIPANT_FRESH);
		await loginThroughTheLink(page);
		await expect(skipButton(page), '공개일 연출').toBeVisible({ timeout: 10_000 });
		await expectOnYardPath(page);
		await expect(loginSheet(page)).toHaveCount(0);
	});

	test('participant_who_has_not_seen_the_reveal_gets_no_logged_in_toast', async ({ page }) => {
		// 1-C: "토스트는 띄우지 않는다"(연출에 가린다). 연출을 끝내고 마당에 와도 뜨지 않는다
		const toasts = await watchLoginToast(page);
		await installReadSheetApi(page, PARTICIPANT_FRESH);
		await loginThroughTheLink(page);
		await expect(skipButton(page)).toBeVisible({ timeout: 10_000 });
		await skipButton(page).click();
		await expect(laterButton(page)).toBeVisible();
		await laterButton(page).click();
		await expect(readTree(page)).toBeVisible();
		await page.waitForTimeout(1500);
		expect(toasts(), '"로그인했어요"가 나타난 횟수').toBe(0);
		await expectOnYardPath(page);
	});
});

test.describe('participant who has seen the reveal (1-C 함께한 사람 × 연출 봄)', () => {
	test('participant_who_has_seen_the_reveal_lands_on_the_revealed_yard_with_the_toast', async ({ page }) => {
		await installReadSheetApi(page, PARTICIPANT_SEEN);
		await loginThroughTheLink(page);
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		await expect(loggedInToast(page)).toHaveCount(1);
		await expect(readTree(page)).toBeVisible();
		await expect(revealedChip(page)).toBeVisible();
		await expectOnYardPath(page);
		expect(await appearsWithin(skipButton(page), 1500), '연출 없음').toBe(false);
	});

	test('after_login_the_participant_reads_answers_and_the_link_is_gone', async ({ page }) => {
		await installReadSheetApi(page, PARTICIPANT_SEEN);
		await loginThroughTheLink(page);
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		await ensureReadSheet(page, readTree);
		await unfold(page, q(0));
		await expect(answerCard(page, '가람')).toContainText(BODY.garamQ0.slice(0, 8));
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});
});

test.describe('season owner (1-C 이 시즌 주인)', () => {
	test('season_owner_lands_on_the_owner_yard_with_the_toast', async ({ page }) => {
		await installReadSheetApi(page, OWNER_SEEN);
		await loginThroughTheLink(page);
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		await expect(manageButton(page), '주인 마당 머리 "관리"').toBeVisible();
		await expect(readTree(page)).toBeVisible();
		await expectOnYardPath(page);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});
});

test.describe('account that has not joined (1-C 함께하지 않은 사람)', () => {
	test('other_account_lands_on_the_logged_in_outsider_yard_with_the_toast', async ({ page }) => {
		await installReadSheetApi(page, OTHER_ACCOUNT);
		await loginThroughTheLink(page);
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		await expect(outsiderTree(page)).toBeVisible();
		await expect(readTree(page)).toHaveCount(0);
		await expectOnYardPath(page);
		expect(await appearsWithin(skipButton(page), 1500), '연출 없음').toBe(false);
	});

	test('other_account_read_sheet_has_no_link_and_no_answers_after_login', async ({ page }) => {
		// "아직 읽지 못한다. 링크는 사라진다."
		await installReadSheetApi(page, OTHER_ACCOUNT);
		await loginThroughTheLink(page);
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		await ensureReadSheet(page, outsiderTree);
		await expect(outsiderLead(page)).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
		const text = await readSheet(page).innerText();
		expect(text).not.toContain(BODY.garamQ0);
		expect(text).not.toContain(BODY.skyQ0);
	});
});

test.describe('new account (1-C 새 계정·닉네임 짓기 전)', () => {
	test('new_account_names_itself_with_start_button_then_lands_on_the_outsider_yard_with_the_toast', async ({
		page
	}) => {
		const api = await installReadSheetApi(page, NEW_ACCOUNT);
		await loginThroughTheLink(page);
		await expect(nicknameField(page), '닉네임 짓기').toBeVisible({ timeout: 10_000 });
		await expect(startWithName(page)).toBeVisible();
		await expect(leaveWithName(page)).toHaveCount(0);
		await nicknameField(page).fill(NEW_NAME);
		await startWithName(page).click();
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		await expect(outsiderTree(page)).toBeVisible();
		await expectOnYardPath(page);
		expect(api.nickname).toBe(NEW_NAME);
		await ensureReadSheet(page, outsiderTree);
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('new_account_gets_no_toast_before_the_name_is_made', async ({ page }) => {
		await installReadSheetApi(page, NEW_ACCOUNT);
		await loginThroughTheLink(page);
		await expect(nicknameField(page)).toBeVisible({ timeout: 10_000 });
		expect(await appearsWithin(loggedInToast(page), 1000)).toBe(false);
	});
});

test.describe('kakao from the link (04 카카오 돌아갈 곳 "그냥 로그인 × 공개 후 읽기 시트 링크")', () => {
	/** 돌아온 주소(/auth/kakao)가 이 탭에 들어설 때까지. 누르기 전에 부른다 */
	function cameBack(page: Page) {
		return page.waitForEvent('framenavigated', {
			predicate: (f) => f === page.mainFrame() && new URL(f.url()).pathname === '/auth/kakao',
			timeout: 10_000
		});
	}

	test('kakao_login_from_the_link_starts_plain_login_and_comes_back_to_the_yard_not_the_first_address', async ({
		page
	}) => {
		const api = await installReadSheetApi(page, PARTICIPANT_SEEN);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		const back = cameBack(page);
		await kakaoLogin(loginSheet(page)).click();
		await back;
		await page.waitForURL((u) => u.pathname !== '/auth/kakao', { timeout: 10_000 });
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		expect(pathOf(page), '시작한 곳은 그 마당').not.toBe('/');
		expect(pathOf(page)).not.toBe('/seasons');
		expect(isYardPath(pathOf(page)), `그 마당(지금 ${page.url()})`).toBe(true);
		expect(page.url()).not.toMatch(/code=|state=|error=/);
		await expect(readTree(page)).toBeVisible();
		expect(api.calls.filter((c) => c.path === '/auth/kakao/start').map((c) => c.body)).toEqual([
			{ purpose: 'login' }
		]);
		expect(api.calls.filter((c) => c.path === '/auth/kakao/login').map((c) => c.body)).toEqual([
			{ code: 'kakao-code-1', state: KAKAO_STATE }
		]);
	});

	test('kakao_login_from_the_link_for_a_participant_who_has_not_seen_the_reveal_shows_the_reveal_without_toast', async ({
		page
	}) => {
		const toasts = await watchLoginToast(page);
		await installReadSheetApi(page, PARTICIPANT_FRESH);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		const back = cameBack(page);
		await kakaoLogin(loginSheet(page)).click();
		await back;
		await expect(skipButton(page), '공개일 연출').toBeVisible({ timeout: 10_000 });
		await expectOnYardPath(page);
		await page.waitForTimeout(1000);
		expect(toasts()).toBe(0);
	});

	test('kakao_new_account_from_the_link_names_itself_with_start_button_then_lands_on_the_yard_with_the_toast', async ({
		page
	}) => {
		// 1-C "새 계정·닉네임 짓기 전": 닉네임 짓기 "이 이름으로 시작하기" → 로그인한 함께하지 않은 사람의 마당 + 토스트.
		// 04-login.md 돌아갈 곳 "그냥 로그인 × 공개 후 읽기 시트 링크"(닉네임 짓기 →) 그 마당, "어느 진입에서 어느 버튼인가"
		const api = await installReadSheetApi(page, NEW_ACCOUNT);
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		const back = cameBack(page);
		await kakaoLogin(loginSheet(page)).click();
		await back;
		await expect(nicknameField(page), '닉네임 짓기').toBeVisible({ timeout: 10_000 });
		await expect(startWithName(page)).toBeVisible();
		await expect(leaveWithName(page)).toHaveCount(0);
		expect(await appearsWithin(loggedInToast(page), 500), '닉네임 짓기 전 토스트 없음').toBe(false);
		await nicknameField(page).fill(NEW_NAME);
		await startWithName(page).click();
		await expect(loggedInToast(page)).toBeVisible({ timeout: 10_000 });
		await expect(loggedInToast(page)).toHaveCount(1);
		await expect(outsiderTree(page)).toBeVisible();
		await expectOnYardPath(page);
		expect(api.nickname).toBe(NEW_NAME);
		expect(api.calls.filter((c) => c.path === '/auth/kakao/start').map((c) => c.body)).toEqual([
			{ purpose: 'login' }
		]);
		await ensureReadSheet(page, outsiderTree);
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('kakao_cancel_from_the_link_reopens_the_login_sheet_on_the_yard_without_an_error_line', async ({ page }) => {
		// 04-login.md 카카오 분기표 "취소(error=access_denied)": 시작한 곳 + 로그인 시트가 다시 열린다. 오류 문장 없음.
		// 아무 계정도 생기지 않는다. 서버에 보내지 않는다
		const toasts = await watchLoginToast(page);
		const api = await installReadSheetApi(page, {
			...PARTICIPANT_SEEN,
			kakaoBack: { error: 'access_denied', error_description: 'User denied access', state: KAKAO_STATE }
		});
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		const back = cameBack(page);
		await kakaoLogin(loginSheet(page)).click();
		await back;
		await expect(phoneLogin(loginSheet(page)), '로그인 시트가 다시 열린다').toBeVisible({ timeout: 10_000 });
		await expect(kakaoLogin(loginSheet(page))).toBeVisible();
		await expectOnYardPath(page);
		await page.waitForTimeout(500);
		await expect(page.getByText(KAKAO_FAILED)).toHaveCount(0);
		await expect(loginSheet(page).getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
		expect(api.calls.filter((c) => c.path === '/auth/kakao/login')).toEqual([]);
		expect(api.loggedIn).toBe(false);
		expect(toasts()).toBe(0);
	});

	test('kakao_failure_from_the_link_reopens_the_login_sheet_on_the_yard_with_the_kakao_failed_line', async ({
		page
	}) => {
		// 04-login.md 카카오 분기표 "카카오 쪽 실패(그 밖의 error)": 시작한 곳 + 로그인 시트 + 시트 오류 자리 "카카오 실패 문장". 서버에 보내지 않는다
		const toasts = await watchLoginToast(page);
		const api = await installReadSheetApi(page, {
			...PARTICIPANT_SEEN,
			kakaoBack: { error: 'server_error', error_description: 'internal error', state: KAKAO_STATE }
		});
		await openGuestReadSheet(page);
		await openLoginFromLink(page);
		const back = cameBack(page);
		await kakaoLogin(loginSheet(page)).click();
		await back;
		await expect(phoneLogin(loginSheet(page)), '로그인 시트가 다시 열린다').toBeVisible({ timeout: 10_000 });
		await expect(loginSheet(page).getByText(KAKAO_FAILED, { exact: true }), '카카오 실패 문장').toBeVisible();
		await expectOnYardPath(page);
		expect(api.calls.filter((c) => c.path === '/auth/kakao/login')).toEqual([]);
		expect(api.loggedIn).toBe(false);
		expect(toasts()).toBe(0);
	});
});
