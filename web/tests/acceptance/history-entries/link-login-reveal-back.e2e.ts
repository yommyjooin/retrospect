// 공개 후 읽기 시트의 로그인 링크로 로그인한 끝의 연출에서 브라우저 뒤로 가기(이슈 #430, Q6-430b B 정함 12-16 대표)와
// 그 연출의 본 기록 요청 횟수(이슈 #440).
// 명세: docs/design/flows/06-reveal.md 연출 분기표 "위 줄 × 읽기 시트 로그인 끝의 연출"(Q6-430b B):
// 연출은 기록 하나로 연다. 뒤로 가기는 연출을 닫고 공개 후 마당으로 간다. 토스트는 없다(04 돌아갈 곳 "그냥 로그인 × 공개 후 읽기 시트 링크",
// "토스트 없음은 추천"). 번호·카카오 두 길이 같다. 카카오는 돌아와 마당에 들어올 때 연출이 떠도 이 줄대로 연다.
// 끝 장면에서 뒤로 가기도 같다. 앞으로 가기로 연출이 다시 열리지 않는다. 건너뛰기는 끝 장면으로 간다(87줄).
// 끝 장면 "나중에 트리에서 골라 읽을게요"는 마당으로 간다. 토스트 없음.
// 본 기록: 06 "본 기록은 연출을 연 순간 남는다"(12-06 12차). 연출을 한 번 열면 본 기록 요청은 한 번이다(#440: 카카오 길에서 두 번 갈 수 있다).
// 누구: 처음 온 사람이 공개 후 마당 → 읽기 시트 → 로그인 링크 → 번호 또는 카카오로 로그인. 그 계정은 이 시즌 함께한 사람(털실), 연출 본 기록 없음.
// 연출이 열린 뒤에 뜨면 안 되는 토스트: "남겼어요"(남긴 것이 없다), "로그인했어요"(1-C 함께한 사람 × 연출 안 봄).
import { expect, test, type Page } from '@playwright/test';
import { ME, standardSeeds } from '../flow-03/fake-api';
import { readTree } from '../flow-03/helpers';
import { endTitle, laterButton, SEEN_POST, skipButton } from '../flow-03-reveal/helpers';
import {
	expectOnYardPath,
	installReadSheetApi,
	kakaoLogin,
	loginSheet,
	openGuestReadSheet,
	openLoginFromLink,
	phoneLoginInSheet
} from '../read-sheet-login/helpers';
import { appearsWithin, expectSameDocument, markDocument, pathOf, watchStatusText } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LEFT = '남겼어요';
const LOGGED_IN = '로그인했어요';
const ANSWER_POST = 'POST /invites/{code}/answers';

/** 링크로 연 로그인 시트에서 어떻게 로그인하나 */
type Way = 'phone_login' | 'kakao_login';
const WAYS: readonly Way[] = ['phone_login', 'kakao_login'];

type Api = Awaited<ReturnType<typeof installReadSheetApi>>;

/** 두 토스트를 센다. 페이지보다 먼저 심는다 */
interface Toasts {
	left: () => number;
	loggedIn: () => number;
}

async function watchToasts(page: Page): Promise<Toasts> {
	const left = await watchStatusText(page, '__heLinkLeft', LEFT);
	const loggedIn = await watchStatusText(page, '__heLinkLoggedIn', LOGGED_IN);
	return { left, loggedIn };
}

function expectNoToast(t: Toasts, when: string): void {
	expect(t.left(), `${when}: "남겼어요"가 나온 횟수`).toBe(0);
	expect(t.loggedIn(), `${when}: "로그인했어요"가 나온 횟수`).toBe(0);
}

/**
 * 처음 온 사람으로 공개 후 마당 → 읽기 시트 → 로그인 링크 → 로그인 시트에서 로그인.
 * 번호는 페이지 안에서, 카카오는 같은 출처 돌아온 주소(/auth/kakao)를 거쳐 마당으로 돌아온다.
 * 로그인한 계정은 이 시즌 함께한 사람(털실, 연출 본 기록 없음)이다. 연출(건너뛰기)이 보일 때까지.
 */
async function participantLogsInFromTheLink(page: Page, way: Way): Promise<Api> {
	const api = await installReadSheetApi(page, {
		loggedIn: false,
		nickname: ME,
		seeds: standardSeeds(),
		revealSeenAt: null
	});
	await openGuestReadSheet(page);
	await openLoginFromLink(page);
	if (way === 'phone_login') {
		await phoneLoginInSheet(page);
	} else {
		const cameBack = page.waitForEvent('framenavigated', {
			predicate: (f) => f === page.mainFrame() && new URL(f.url()).pathname === '/auth/kakao',
			timeout: 10_000
		});
		await kakaoLogin(loginSheet(page)).click();
		await cameBack;
	}
	await expect(skipButton(page), '읽기 시트 로그인 끝의 연출').toBeVisible({ timeout: 10_000 });
	await expectOnYardPath(page);
	return api;
}

/** 연출이 닫혔다: 건너뛰기·끝 장면 없음 */
async function expectRevealClosed(page: Page): Promise<void> {
	await expect(skipButton(page)).toBeHidden();
	await expect(laterButton(page)).toBeHidden();
	await expect(endTitle(page)).toHaveCount(0);
}

/** 공개 후 마당(같은 /i/{code}, 함께한 사람의 트리), 연출 없음. 카카오 돌아온 주소의 쿼리가 남지 않는다 */
async function expectRevealedYard(page: Page): Promise<void> {
	await expectRevealClosed(page);
	await expectOnYardPath(page);
	expect(pathOf(page), '카카오 돌아온 주소가 아니다').not.toBe('/auth/kakao');
	expect(page.url()).not.toMatch(/code=|state=|error=/);
	await expect(readTree(page), '공개 후 마당(함께한 사람의 트리)').toBeVisible();
}

/** 늦게 뜨는 토스트·늦게 가는 요청까지 기다리는 시간(토스트 기본 2초보다 길게) */
const SETTLE_MS = 3_500;

/** 연출이 열리지 않는다(실제 시간 2초 동안 건너뛰기·끝 장면이 나타나지 않음) */
async function expectNoRevealReopens(page: Page): Promise<void> {
	expect(await appearsWithin(skipButton(page), 2_000), '건너뛰기').toBe(false);
	await expect(endTitle(page)).toHaveCount(0);
	await expect(laterButton(page)).toHaveCount(0);
}

for (const way of WAYS) {
	test.describe(`participant who has not seen the reveal logs in from the read sheet link with ${way} (06 Q6-430b row)`, () => {
		test(`link_${way}_reveal_opens_on_the_yard_and_no_toast_shows_during_it_or_on_the_end_scene`, async ({
			page
		}) => {
			const toasts = await watchToasts(page);
			const api = await participantLogsInFromTheLink(page, way);
			await page.waitForTimeout(1_000);
			expectNoToast(toasts, '연출 중');
			// 반례: 건너뛰기는 끝 장면으로 간다(87줄)
			await skipButton(page).click();
			await expect(endTitle(page), '끝 장면').toBeVisible({ timeout: 10_000 });
			await expect(laterButton(page)).toBeVisible();
			await expectOnYardPath(page);
			await page.waitForTimeout(1_000);
			expectNoToast(toasts, '끝 장면');
			// 남긴 것이 없다
			expect(api.callsTo(ANSWER_POST)).toHaveLength(0);
		});

		test(`link_${way}_back_during_the_reveal_closes_it_onto_the_revealed_yard_without_toast`, async ({ page }) => {
			const toasts = await watchToasts(page);
			const api = await participantLogsInFromTheLink(page, way);
			const mark = await markDocument(page);
			await page.goBack();
			// 카카오 길도 뒤로 한 번은 이 마당에 머문다(카카오 화면·마당 앞 화면으로 가지 않는다)
			await expectRevealedYard(page);
			// 06 93줄: 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
			// 건너뛰기와 같지 않다: 끝 장면을 보이지 않는다
			expect(await appearsWithin(endTitle(page), 1_500), '끝 장면').toBe(false);
			await page.waitForTimeout(SETTLE_MS);
			await expectRevealedYard(page);
			expectNoToast(toasts, '뒤로 가기로 연출을 닫은 뒤');
			expect(api.callsTo(SEEN_POST), '본 기록 요청').toHaveLength(1);
		});

		test(`link_${way}_back_on_the_end_scene_closes_it_onto_the_revealed_yard_without_toast`, async ({ page }) => {
			const toasts = await watchToasts(page);
			const api = await participantLogsInFromTheLink(page, way);
			const mark = await markDocument(page);
			await skipButton(page).click();
			await expect(laterButton(page), '끝 장면').toBeVisible({ timeout: 10_000 });
			await page.goBack();
			await expectRevealedYard(page);
			// 06 93줄: 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
			await page.waitForTimeout(SETTLE_MS);
			await expectRevealedYard(page);
			expectNoToast(toasts, '끝 장면에서 뒤로 가기 뒤');
			expect(api.callsTo(SEEN_POST), '본 기록 요청').toHaveLength(1);
		});

		test(`link_${way}_forward_after_closing_the_reveal_with_back_does_not_reopen_it`, async ({ page }) => {
			const toasts = await watchToasts(page);
			const api = await participantLogsInFromTheLink(page, way);
			const mark = await markDocument(page);
			await page.goBack();
			await expectRevealedYard(page);
			// 06 93줄: 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
			await page.goForward();
			await expectNoRevealReopens(page);
			await expectOnYardPath(page);
			await expect(readTree(page)).toBeVisible();
			await page.waitForTimeout(SETTLE_MS);
			expectNoToast(toasts, '뒤로 다음 앞으로 가기 뒤');
			expect(api.callsTo(SEEN_POST), '본 기록 요청').toHaveLength(1);
		});

		test(`link_${way}_back_forward_back_does_not_reopen_the_reveal_and_shows_no_toast`, async ({ page }) => {
			const toasts = await watchToasts(page);
			const api = await participantLogsInFromTheLink(page, way);
			const mark = await markDocument(page);
			await page.goBack();
			await expectRevealedYard(page);
			// 06 93줄: 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
			await page.goForward();
			await expectNoRevealReopens(page);
			// 두 번째 뒤로 가기가 가는 곳은 명세에 없다(README "모호한 점" 2). 연출이 열리지 않고 토스트가 없는 것만 본다
			// 가는 곳이 다른 문서(마당 앞 화면)일 수 있어 그 문서의 load를 기다리지 않는다(#443). 화면은 아래 검사가 기다린다
			await page.goBack({ waitUntil: 'commit' });
			await expectRevealClosed(page);
			expect(await appearsWithin(skipButton(page), 2_000), '건너뛰기').toBe(false);
			await page.waitForTimeout(SETTLE_MS);
			expectNoToast(toasts, '뒤로·앞으로·뒤로 뒤');
			expect(api.callsTo(SEEN_POST), '본 기록 요청').toHaveLength(1);
		});

		test(`link_${way}_later_on_the_end_scene_returns_to_the_yard_without_toast_and_forward_does_not_reopen_it`, async ({
			page
		}) => {
			// 반례: 끝 장면 버튼으로 닫으면 마당, 토스트 없음. 첫 연출은 다시 나오지 않는다
			const toasts = await watchToasts(page);
			const api = await participantLogsInFromTheLink(page, way);
			await skipButton(page).click();
			await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
			await laterButton(page).click();
			await expectRevealedYard(page);
			await page.waitForTimeout(SETTLE_MS);
			expectNoToast(toasts, '"나중에…" 뒤');
			await page.goForward();
			await expectNoRevealReopens(page);
			await expectOnYardPath(page);
			await expect(readTree(page)).toBeVisible();
			await page.waitForTimeout(SETTLE_MS);
			expectNoToast(toasts, '"나중에…" 다음 앞으로 가기 뒤');
			expect(api.callsTo(SEEN_POST), '본 기록 요청').toHaveLength(1);
		});

		test(`link_${way}_reveal_after_login_sends_the_reveal_seen_request_exactly_once`, async ({ page }) => {
			// #440: 본 기록은 연출을 연 순간 한 번 남는다. 연출이 보이는 동안과 닫은 뒤에도 요청은 한 번이다
			const api = await participantLogsInFromTheLink(page, way);
			await expect.poll(() => api.callsTo(SEEN_POST).length, '연출을 연 순간 본 기록 요청').toBe(1);
			await page.waitForTimeout(SETTLE_MS);
			expect(api.callsTo(SEEN_POST), '연출 중 본 기록 요청').toHaveLength(1);
			await skipButton(page).click();
			await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
			await laterButton(page).click();
			await expectRevealedYard(page);
			await page.waitForTimeout(SETTLE_MS);
			expect(api.callsTo(SEEN_POST), '연출을 닫은 뒤 본 기록 요청').toHaveLength(1);
		});
	});
}
