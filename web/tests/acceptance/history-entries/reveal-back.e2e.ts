// 공개 후 처음 남긴 직후 연출에서 브라우저 뒤로 가기(이슈 #411, Q6-289a B 정함 12-15 대표).
// 명세: docs/design/flows/06-reveal.md 연출 분기표 "브라우저 뒤로 가기(연출 중·끝 장면)"(건너뛰기와 같지 않다, 연출을 닫는다, 첫 연출은 다시 나오지 않는다)과
// "위 줄 × 처음 남긴 직후 연출"(연출을 닫고 공개 후 마당으로, 토스트 "남겼어요", 연출은 기록 하나로 연다), Q6-289a.
// "처음 남긴 직후 연출 × 끝 → '나중에…'"(마당 + 토스트 "남겼어요"), 04-login.md 화면 순서 5(연출로 가면 "남겼어요"는 연출이 끝난 뒤).
// features.json "web-history-entries" 1·2단계: 연출 중에는 "남겼어요"가 뜨지 않는다, 뒤로 가기 뒤 한 번 뜬다, 앞으로 가기로 연출이 다시 열리지 않는다,
// 로그인한 채·번호 로그인·카카오 로그인 경로 모두 같다.
// 반례(기존 동작 유지): 건너뛰기 → 끝 장면 "나중에…"는 마당 + 토스트 하나(../flow-03-reveal/reveal-once.e2e.ts가 로그인한 채 경로를 본다.
// 여기서는 세 경로 모두에서 토스트가 정확히 한 번인지와 앞으로 가기를 더 본다). 첫 진입 연출(기록을 쌓지 않음)은 reveal-once.e2e.ts
// "back_during_the_reveal_closes_it_and_returns_to_the_screen_before_the_yard"가 본다.
import { expect, test, type Page } from '@playwright/test';
import { q, seedsWithoutMe } from '../flow-03/fake-api';
import { leaveButton, openReadSheet, outsiderTree, paper, readTree, writeChip, YARD_PATH } from '../flow-03/helpers';
import {
	askStatus,
	endTitle,
	freeze,
	laterButton,
	myLightButton,
	replayButton,
	SEEN_POST,
	skipButton,
	stepUntil
} from '../flow-03-reveal/helpers';
import { expectOnYardPath, installReadSheetApi, kakaoLogin, loginSheet, phoneLoginInSheet } from '../read-sheet-login/helpers';
import { appearsWithin, statusExactly, watchStatusText } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LEFT = '남겼어요';
const BODY = '공개 뒤에 처음 남기는 답';
/** 남기기에서 연 로그인 시트의 한 줄(04-login.md 화면 순서 1) */
const LEAVE_LINE = '쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.';

/** 어떻게 남기나: 로그인한 채, 남기기에서 번호 로그인, 남기기에서 카카오 로그인 */
type Way = 'logged_in' | 'phone_login' | 'kakao_login';
const WAYS: readonly Way[] = ['logged_in', 'phone_login', 'kakao_login'];

type Api = Awaited<ReturnType<typeof installReadSheetApi>>;

/**
 * 함께하지 않은 사람(털실, 이 시즌에 답 없음, 연출 본 기록 없음)이 공개 후 마당 → 읽기 시트 → 질문 0 "쓰기" → 글 → "남기기".
 * 로그인 경로면 로그인 시트에서 로그인을 마친다(번호는 페이지 안, 카카오는 같은 출처 돌아온 주소를 거쳐 마당으로 돌아온다).
 * 남기기 요청 하나가 가고 연출(건너뛰기)이 보일 때까지.
 */
async function leaveFirstAnswer(page: Page, way: Way): Promise<Api> {
	const api = await installReadSheetApi(page, {
		loggedIn: way === 'logged_in',
		seeds: seedsWithoutMe(),
		revealSeenAt: null
	});
	await page.goto(YARD_PATH);
	await expect(outsiderTree(page)).toBeVisible();
	await openReadSheet(page, outsiderTree);
	await writeChip(page, q(0)).click();
	await expect(paper(page)).toBeVisible();
	await paper(page).fill(BODY);
	await leaveButton(page).click();
	if (way === 'phone_login') {
		await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
		await phoneLoginInSheet(page);
	} else if (way === 'kakao_login') {
		await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
		const cameBack = page.waitForEvent('framenavigated', {
			predicate: (f) => f === page.mainFrame() && new URL(f.url()).pathname === '/auth/kakao',
			timeout: 10_000
		});
		await kakaoLogin(loginSheet(page)).click();
		await cameBack;
	}
	await expect(skipButton(page), '남긴 직후 연출').toBeVisible({ timeout: 10_000 });
	expect(api.callsTo('POST /invites/{code}/answers'), '남기기 요청 하나').toHaveLength(1);
	return api;
}

/** 연출이 닫혔다: 건너뛰기·끝 장면 없음 */
async function expectRevealClosed(page: Page): Promise<void> {
	await expect(skipButton(page)).toBeHidden();
	await expect(laterButton(page)).toBeHidden();
	await expect(endTitle(page)).toHaveCount(0);
}

/** 공개 후 마당(같은 /i/{code}, 함께한 사람의 트리), 연출 없음, 글쓰기 없음 */
async function expectRevealedYard(page: Page): Promise<void> {
	await expectRevealClosed(page);
	await expectOnYardPath(page);
	await expect(readTree(page), '공개 후 마당(함께한 사람의 트리)').toBeVisible();
	await expect(paper(page), '글쓰기가 다시 열리지 않는다').toBeHidden();
}

/** 토스트가 사라진 뒤까지 기다리는 시간(토스트 기본 2초보다 길게). 늦게 한 번 더 뜨는 토스트도 센다 */
const AFTER_TOAST_MS = 3_500;

/** 토스트 "남겼어요"가 보이고, 토스트가 사라진 뒤까지 기다려도 센 수가 정확히 1이다 */
async function expectOneLeftToast(page: Page, leftSeen: () => number): Promise<void> {
	await expect(statusExactly(page, LEFT), '토스트 "남겼어요"').toBeVisible({ timeout: 10_000 });
	await page.waitForTimeout(AFTER_TOAST_MS);
	expect(leftSeen(), '"남겼어요"가 나온 횟수').toBe(1);
}

/** 연출이 열리지 않는다(실제 시간 2초 동안 건너뛰기·끝 장면이 나타나지 않음) */
async function expectNoRevealReopens(page: Page): Promise<void> {
	expect(await appearsWithin(skipButton(page), 2_000), '건너뛰기').toBe(false);
	await expect(endTitle(page)).toHaveCount(0);
	await expect(laterButton(page)).toHaveCount(0);
}

for (const way of WAYS) {
	test.describe(`first answer reveal after reveal day, ${way} (Q6-289a B)`, () => {
		test(`${way}_no_left_toast_shows_while_the_first_answer_reveal_is_open`, async ({ page }) => {
			const leftSeen = await watchStatusText(page, '__heLeftToast', LEFT);
			await leaveFirstAnswer(page, way);
			await page.waitForTimeout(1_000);
			expect(leftSeen(), '연출 중 "남겼어요"').toBe(0);
			await skipButton(page).click();
			await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
			await page.waitForTimeout(1_000);
			expect(leftSeen(), '끝 장면에서 "남겼어요"').toBe(0);
		});

		test(`${way}_back_during_the_first_answer_reveal_closes_it_onto_the_revealed_yard_with_one_left_toast`, async ({
			page
		}) => {
			const leftSeen = await watchStatusText(page, '__heLeftToast', LEFT);
			const api = await leaveFirstAnswer(page, way);
			expect(leftSeen(), '연출 중 "남겼어요"').toBe(0);
			await page.goBack();
			await expectRevealedYard(page);
			// 건너뛰기와 같지 않다: 끝 장면을 보이지 않는다
			expect(await appearsWithin(endTitle(page), 1_500), '끝 장면').toBe(false);
			await expectOneLeftToast(page, leftSeen);
			await expectRevealedYard(page);
			// 본 기록은 연출을 연 순간 한 번
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
			expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(1);
		});

		test(`${way}_back_on_the_end_scene_of_the_first_answer_reveal_closes_it_onto_the_revealed_yard_with_one_left_toast`, async ({
			page
		}) => {
			const leftSeen = await watchStatusText(page, '__heLeftToast', LEFT);
			const api = await leaveFirstAnswer(page, way);
			await skipButton(page).click();
			await expect(laterButton(page), '끝 장면').toBeVisible({ timeout: 10_000 });
			expect(leftSeen(), '끝 장면에서 "남겼어요"').toBe(0);
			await page.goBack();
			await expectRevealedYard(page);
			await expectOneLeftToast(page, leftSeen);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
		});

		test(`${way}_forward_after_closing_the_first_answer_reveal_with_back_does_not_reopen_it`, async ({ page }) => {
			const leftSeen = await watchStatusText(page, '__heLeftToast', LEFT);
			const api = await leaveFirstAnswer(page, way);
			await page.goBack();
			await expectRevealedYard(page);
			await expect(statusExactly(page, LEFT)).toBeVisible({ timeout: 10_000 });
			await page.goForward();
			await expectNoRevealReopens(page);
			await expectOnYardPath(page);
			await expect(readTree(page)).toBeVisible();
			await page.waitForTimeout(AFTER_TOAST_MS);
			expect(leftSeen(), '앞으로 가기 뒤에도 "남겼어요"는 한 번').toBe(1);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
		});

		test(`${way}_later_on_the_end_scene_still_returns_to_the_yard_with_exactly_one_left_toast_and_forward_does_not_reopen_it`, async ({
			page
		}) => {
			// 반례: 끝 버튼으로 닫는 기존 동작(마당 + 토스트 "남겼어요")은 바뀌지 않는다. 기록으로 연 뒤에도 토스트는 두 번 뜨지 않는다.
			// 첫 연출은 다시 나오지 않는다(다시 보기는 읽기 시트에서만)
			const leftSeen = await watchStatusText(page, '__heLeftToast', LEFT);
			const api = await leaveFirstAnswer(page, way);
			await skipButton(page).click();
			await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
			await laterButton(page).click();
			await expectRevealedYard(page);
			await expectOneLeftToast(page, leftSeen);
			await page.goForward();
			await expectNoRevealReopens(page);
			await expectOnYardPath(page);
			await expect(readTree(page)).toBeVisible();
			expect(leftSeen(), '"남겼어요"가 나온 횟수').toBe(1);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
		});

		test(`${way}_back_forward_back_after_the_first_answer_reveal_still_shows_the_left_toast_exactly_once`, async ({
			page
		}) => {
			// 미뤄 둔 토스트는 한 번만 띄운다. 뒤로 → 앞으로 → 뒤로를 지나도 두 번째 "남겼어요"는 없다(QA #411 1차 반려, 변형 a)
			const leftSeen = await watchStatusText(page, '__heLeftToast', LEFT);
			const api = await leaveFirstAnswer(page, way);
			await page.goBack();
			await expectRevealedYard(page);
			await expectOneLeftToast(page, leftSeen);
			await page.goForward();
			await expectNoRevealReopens(page);
			// 두 번째 뒤로 가기가 가는 곳은 명세에 없다(README "모호한 점" 2). 연출이 열리지 않고 토스트가 더 뜨지 않는 것만 본다
			// 가는 곳이 다른 문서(마당 앞 화면)일 수 있어 그 문서의 load를 기다리지 않는다(#443). 화면은 아래 검사가 기다린다
			await page.goBack({ waitUntil: 'commit' });
			await expectRevealClosed(page);
			// commit 직후에는 화면이 아직 그려지지 않아 위 검사가 바로 지날 수 있다. 연출이 뒤늦게 뜨지 않는지 기다려 본다(#443)
			expect(await appearsWithin(skipButton(page), 2_000), '건너뛰기').toBe(false);
			await page.waitForTimeout(AFTER_TOAST_MS);
			expect(leftSeen(), '뒤로·앞으로·뒤로 뒤 "남겼어요"가 나온 횟수').toBe(1);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
		});

		test(`${way}_replay_after_closing_the_first_answer_reveal_with_back_shows_no_second_left_toast`, async ({ page }) => {
			// 다시 보기(읽기 시트 "공개일 연출 다시 보기")를 뒤로 닫아도 "남겼어요"는 다시 뜨지 않는다. 다시 보기는 본 기록을 보내지 않는다
			const leftSeen = await watchStatusText(page, '__heLeftToast', LEFT);
			const api = await leaveFirstAnswer(page, way);
			await page.goBack();
			await expectRevealedYard(page);
			await expectOneLeftToast(page, leftSeen);
			await openReadSheet(page, readTree);
			await replayButton(page).click();
			await expect(skipButton(page), '다시 보기').toBeVisible({ timeout: 10_000 });
			await page.goBack();
			await expectRevealClosed(page);
			await expectOnYardPath(page);
			await page.waitForTimeout(AFTER_TOAST_MS);
			expect(leftSeen(), '다시 보기를 닫은 뒤 "남겼어요"가 나온 횟수').toBe(1);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
		});
	});
}

// #679 QA 반례: 공개 전 답이 없던 사람(함께하지 않던 사람)이 처음 남긴 직후 연출에는 4·5단계가 없다(reveal-spec 6-3).
// 로그인한 채 경로는 ../flow-03-reveal/reveal-once.e2e.ts가 본다. 여기서는 남기기에서 로그인한 두 길
for (const way of ['phone_login', 'kakao_login'] as const) {
	test(`newcomer_${way}_first_answer_reveal_has_no_ask_or_my_light`, async ({ page }) => {
		await leaveFirstAnswer(page, way);
		await freeze(page);
		const seenAsk: number[] = [];
		const t = await stepUntil(page, endTitle(page), 11_000, 100, async (ms) => {
			if ((await askStatus(page).isVisible()) || (await myLightButton(page).isVisible())) seenAsk.push(ms);
		});
		expect(t, '끝 장면').not.toBeNull();
		expect(seenAsk, '안내·내 불빛 버튼이 보인 때(ms)').toEqual([]);
	});
}
