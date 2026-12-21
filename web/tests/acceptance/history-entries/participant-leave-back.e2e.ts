// 연출을 안 본 함께한 사람이 공개 후 로그인 전에 쓰고 "남기기"에서 로그인해 남긴 직후 연출의 브라우저 뒤로 가기(이슈 #430(a)).
// 명세: docs/design/flows/06-reveal.md 연출 분기표 "위 줄 × 연출을 안 본 함께한 사람이 공개 후 남긴 직후 연출"(#430, Q6-289a B를 넓힘):
// 바로 위 줄("처음 남긴 직후 연출")과 같다. 연출은 남긴 뒤에 연다(04 화면 순서 5). 연출은 기록 하나로 연다.
// 뒤로 가기는 연출을 닫고 공개 후 마당 + 토스트 "남겼어요" 한 번. 앞으로 가기로 연출이 다시 열리지 않는다.
// 누구: 로그인 전에 쓰고 "남기기"에서 로그인한 사람. 그 계정이 이 시즌 함께한 사람이고 연출을 안 봤다. 번호·카카오 두 길 모두.
// "처음 남긴 직후 연출 × 끝 → '나중에…'"(마당 + 토스트 "남겼어요")는 이 경우에도 같다(반례, "남겼어요"는 두 번 뜨지 않는다).
// 읽기 시트 로그인 링크로 로그인한 끝의 연출(Q6-430b B, 12-16 대표)은 ./link-login-reveal-back.e2e.ts가 본다.
// 연출 중 새로고침(Q6-433a A, 12-16 대표: 지금 동작 그대로)은 테스트하지 않는다. README "#430(a)" 절.
// 함께하지 않은 사람의 같은 동작은 ./reveal-back.e2e.ts가 본다.
import { expect, test, type Page } from '@playwright/test';
import { ME, q, standardSeeds } from '../flow-03/fake-api';
import { leaveButton, openReadSheet, outsiderTree, paper, readTree, writeChip, YARD_PATH } from '../flow-03/helpers';
import { askStatus, endTitle, freeze, laterButton, myLightButton, SEEN_POST, skipButton, stepUntil } from '../flow-03-reveal/helpers';
import { expectOnYardPath, installReadSheetApi, kakaoLogin, loginSheet, phoneLoginInSheet } from '../read-sheet-login/helpers';
import { appearsWithin, expectSameDocument, markDocument, statusExactly, watchStatusText } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LEFT = '남겼어요';
const BODY = '연출을 보기 전에 공개 뒤 새 질문에 남기는 답';
/** 남기기에서 연 로그인 시트의 한 줄(04-login.md 화면 순서 1) */
const LEAVE_LINE = '쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.';
const ANSWER_POST = 'POST /invites/{code}/answers';

/** 남기기에서 어떻게 로그인하나 */
type Way = 'phone_login' | 'kakao_login';
const WAYS: readonly Way[] = ['phone_login', 'kakao_login'];

type Api = Awaited<ReturnType<typeof installReadSheetApi>>;

/**
 * 처음 온 사람으로 공개 후 마당 → 읽기 시트 → 질문 2 "쓰기" → 글 → "남기기" → 로그인 시트에서 로그인.
 * 로그인한 계정은 이 시즌 함께한 사람(털실, 질문 0·1에 답, 질문 2에 답 없음, 연출 본 기록 없음)이다.
 * 번호는 페이지 안에서, 카카오는 같은 출처 돌아온 주소(/auth/kakao)를 거쳐 마당으로 돌아온다.
 * 남기기 요청 하나가 가고 연출(건너뛰기)이 보일 때까지.
 */
async function participantLeavesAfterLogin(page: Page, way: Way): Promise<Api> {
	const api = await installReadSheetApi(page, {
		loggedIn: false,
		nickname: ME,
		seeds: standardSeeds(),
		revealSeenAt: null
	});
	await page.goto(YARD_PATH);
	await expect(outsiderTree(page), '로그인 전: 질문 보기 트리').toBeVisible();
	await openReadSheet(page, outsiderTree);
	await writeChip(page, q(2)).click();
	await expect(paper(page)).toBeVisible();
	await paper(page).fill(BODY);
	await leaveButton(page).click();
	await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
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
	await expect(skipButton(page), '남긴 직후 연출').toBeVisible({ timeout: 10_000 });
	// 연출은 남긴 뒤에 연다(06 #430 줄, 04 화면 순서 5): 연출이 보일 때 남기기 요청은 이미 갔다
	expect(api.callsTo(ANSWER_POST), '남기기 요청 하나').toHaveLength(1);
	expect(api.callsTo(ANSWER_POST)[0]?.body).toEqual({ question_id: q(2).id, body: BODY });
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
	test.describe(`participant who has not seen the reveal leaves after ${way} (06 #430 row)`, () => {
		test(`participant_${way}_walks_in_and_gets_the_ask_and_my_light_in_the_reveal_after_leaving`, async ({ page }) => {
			// #679 QA: 공개 전에 답을 남긴 함께한 사람은 연출에 내 사람이 있다(reveal-spec 1절 "내 사람이 있으면" 4·5단계).
			// 로그인 전에 쓰고 남기기에서 로그인해도 같다. 처음 남긴 사람(../reveal-back.e2e.ts 반례)과 다르다
			await participantLeavesAfterLogin(page, way);
			await freeze(page);
			expect(await stepUntil(page, askStatus(page), 10_000), '4단계 안내').not.toBeNull();
			await expect(myLightButton(page)).toBeVisible();
		});

		test(`participant_${way}_no_left_toast_shows_while_the_reveal_after_leaving_is_open`, async ({ page }) => {
			const leftSeen = await watchStatusText(page, '__heParticipantLeft', LEFT);
			await participantLeavesAfterLogin(page, way);
			await page.waitForTimeout(1_000);
			expect(leftSeen(), '연출 중 "남겼어요"').toBe(0);
			await skipButton(page).click();
			await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
			await page.waitForTimeout(1_000);
			expect(leftSeen(), '끝 장면에서 "남겼어요"').toBe(0);
		});

		test(`participant_${way}_back_during_the_reveal_after_leaving_closes_it_onto_the_revealed_yard_with_one_left_toast`, async ({
			page
		}) => {
			const leftSeen = await watchStatusText(page, '__heParticipantLeft', LEFT);
			const api = await participantLeavesAfterLogin(page, way);
			const mark = await markDocument(page);
			expect(leftSeen(), '연출 중 "남겼어요"').toBe(0);
			await page.goBack();
			await expectRevealedYard(page);
			// 06 92줄(#430): 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
			// 건너뛰기와 같지 않다: 끝 장면을 보이지 않는다
			expect(await appearsWithin(endTitle(page), 1_500), '끝 장면').toBe(false);
			await expectOneLeftToast(page, leftSeen);
			await expectRevealedYard(page);
			// 본 기록은 연출을 연 순간 한 번, 남기기는 한 번
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
			expect(api.callsTo(ANSWER_POST)).toHaveLength(1);
		});

		test(`participant_${way}_back_on_the_end_scene_of_the_reveal_after_leaving_closes_it_onto_the_revealed_yard_with_one_left_toast`, async ({
			page
		}) => {
			const leftSeen = await watchStatusText(page, '__heParticipantLeft', LEFT);
			const api = await participantLeavesAfterLogin(page, way);
			const mark = await markDocument(page);
			await skipButton(page).click();
			await expect(laterButton(page), '끝 장면').toBeVisible({ timeout: 10_000 });
			expect(leftSeen(), '끝 장면에서 "남겼어요"').toBe(0);
			await page.goBack();
			await expectRevealedYard(page);
			// 06 92줄(#430): 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
			await expectOneLeftToast(page, leftSeen);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
		});

		test(`participant_${way}_forward_after_closing_the_reveal_after_leaving_with_back_does_not_reopen_it`, async ({
			page
		}) => {
			const leftSeen = await watchStatusText(page, '__heParticipantLeft', LEFT);
			const api = await participantLeavesAfterLogin(page, way);
			const mark = await markDocument(page);
			await page.goBack();
			await expectRevealedYard(page);
			// 06 92줄(#430): 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
			await expect(statusExactly(page, LEFT)).toBeVisible({ timeout: 10_000 });
			await page.goForward();
			await expectNoRevealReopens(page);
			await expectOnYardPath(page);
			await expect(readTree(page)).toBeVisible();
			await page.waitForTimeout(AFTER_TOAST_MS);
			expect(leftSeen(), '앞으로 가기 뒤에도 "남겼어요"는 한 번').toBe(1);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
		});

		test(`participant_${way}_back_forward_back_after_the_reveal_after_leaving_still_shows_the_left_toast_exactly_once`, async ({
			page
		}) => {
			const leftSeen = await watchStatusText(page, '__heParticipantLeft', LEFT);
			const api = await participantLeavesAfterLogin(page, way);
			const mark = await markDocument(page);
			await page.goBack();
			await expectRevealedYard(page);
			// 06 92줄(#430): 연출은 기록 하나로 연다. 뒤로 가기는 문서를 다시 불러오지 않고 그 기록만 돌아간다
			await expectSameDocument(page, mark, '뒤로 가기');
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

		test(`participant_${way}_later_on_the_end_scene_returns_to_the_yard_with_exactly_one_left_toast_and_forward_does_not_reopen_it`, async ({
			page
		}) => {
			// 반례: 끝 장면 버튼으로 닫아도 마당 + "남겼어요" 정확히 한 번(두 번 뜨지 않는다). 첫 연출은 다시 나오지 않는다
			const leftSeen = await watchStatusText(page, '__heParticipantLeft', LEFT);
			const api = await participantLeavesAfterLogin(page, way);
			await skipButton(page).click();
			await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
			await laterButton(page).click();
			await expectRevealedYard(page);
			await expectOneLeftToast(page, leftSeen);
			await page.goForward();
			await expectNoRevealReopens(page);
			await expectOnYardPath(page);
			await expect(readTree(page)).toBeVisible();
			await page.waitForTimeout(AFTER_TOAST_MS);
			expect(leftSeen(), '"남겼어요"가 나온 횟수').toBe(1);
			expect(api.callsTo(SEEN_POST)).toHaveLength(1);
			expect(api.callsTo(ANSWER_POST)).toHaveLength(1);
		});
	});
}
