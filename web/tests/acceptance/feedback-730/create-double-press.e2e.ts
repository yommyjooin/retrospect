// #730 QA: 시즌 만들기 아래 주 버튼의 이어진 누름(dblclick)은 새 단계의 단추 일로 치지 않는다.
// 명세: docs/design/flows/10-season-manage.md "시즌 이름 칸" 동작 표 "2단계 '다음'을 두 번 눌러(dblclick) 들어옴" 줄,
// "이어진 누름 (12-23 #730 QA, PM 판단)" 표 다섯 줄과 시험 1–3(명세 커밋 e4fb65f3).
// 이어진 누름 = click 이벤트의 detail이 2 이상인 누름. 키보드 Enter·Space(detail 0)는 규칙 밖.
// 전제(12-23 확인): Playwright dblclick은 click detail 1, 2를 차례로 준다. 첫 누름으로 단추 요소가 새로 그려져도
// 두 번째 click은 새 요소에 detail 2로 간다(chromium·webkit, page.mouse.dblclick·locator.dblclick 같음).
// 기다림은 화면 상태로만 한다(단계 제목, 오류 줄, 초대 시트, 화면이 그려진 두 프레임). 테스트 시계: 서울 2026-12-08 10:00(가짜 API).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-04/fake-api';
import {
	STEP2,
	STEP3,
	addQuestion,
	createButton,
	inviteSheet,
	linkCard,
	next,
	openStep1,
	seasonNameField,
	setCard,
	stepHeading
} from '../flow-04/helpers';
import { W390, expectNameError, expectNoNameError } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', viewport: W390 });

const field = seasonNameField;
const posts = (api: FakeApi) => api.callsTo('POST /seasons').length;

/** 누름이 남긴 화면 바뀜이 다 그려질 때까지: 두 프레임(타이머가 아니라 화면 그리기를 기다린다) */
async function settled(page: Page): Promise<void> {
	await page.evaluate(
		() =>
			new Promise<void>((done) => {
				requestAnimationFrame(() => requestAnimationFrame(() => done()));
			})
	);
}

/** 사람이 한 자리를 빠르게 두 번 누름: 단추 가운데에 mouse dblclick(click detail 1, 2) */
async function doublePress(page: Page, button: Locator): Promise<void> {
	await expect(button).toBeVisible();
	const box = await button.boundingBox();
	if (!box) throw new Error('단추 상자가 없다');
	await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
	await settled(page);
}

/** 지금 포커스가 시즌 이름 칸인가 */
const nameFieldHasFocus = (page: Page) => field(page).evaluate((el) => el === document.activeElement);

/** 연말 회고 기본 질문 그대로 2단계까지 */
async function yearEndStep2(page: Page): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true });
	await openStep1(page);
	await setCard(page, '연말 회고').click();
	await next(page).click();
	await expect(stepHeading(page, STEP2)).toBeVisible();
	return api;
}

/** 직접 짓기로 2단계까지(질문 하나를 더해 "다음"이 3단계로 가게 한다) */
async function customStep2(page: Page): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true });
	await openStep1(page);
	await setCard(page, '직접 짓기').click();
	await next(page).click();
	await expect(stepHeading(page, STEP2)).toBeVisible();
	await addQuestion(page, '올해 가장 오래 남은 장면은?');
	return api;
}

/** 이름이 바른 3단계까지(연말 회고는 이름이 미리 채워진다. 공개일은 기본 값 그대로 바르다) */
async function validStep3(page: Page): Promise<FakeApi> {
	const api = await yearEndStep2(page);
	await next(page).click();
	await expect(stepHeading(page, STEP3)).toBeVisible();
	await field(page).fill('우리 연말');
	return api;
}

test.describe('a double press counts once: the second press is not the next step button (#730 QA)', () => {
	test('double_pressing_step_2_next_shows_step_3_with_an_empty_name_and_no_error', async ({ page }) => {
		await customStep2(page);
		await doublePress(page, next(page));
		await expect(stepHeading(page, STEP3), '첫 누름이 3단계를 연다').toBeVisible();
		await expect(field(page)).toHaveValue('');
		await expectNoNameError(page, field(page), '2단계 "다음" dblclick으로 3단계에 들어옴');
		expect(await nameFieldHasFocus(page), '두 번째 누름이 검사하지 않으니 포커스가 이름 칸으로 옮겨지지 않는다').toBe(
			false
		);
	});

	test('after_a_double_press_into_step_3_one_press_on_next_with_an_empty_name_shows_the_error', async ({ page }) => {
		await customStep2(page);
		await doublePress(page, next(page));
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expectNoNameError(page, field(page), 'dblclick으로 들어옴');
		await next(page).click();
		await expect(stepHeading(page, STEP3), '빈 이름이면 3단계에 머문다').toBeVisible();
		await expectNameError(page, field(page), '따로 한 번 누름(detail 1)은 3단계 "다음"의 일을 한다');
	});

	test('double_pressing_step_3_next_with_a_valid_name_shows_step_4_and_creates_nothing', async ({ page }) => {
		const api = await validStep3(page);
		await doublePress(page, next(page));
		await expect(linkCard(page), '첫 누름이 4단계를 연다').toBeVisible();
		await expect(createButton(page), '4단계에 머문다(두 번째 누름이 시즌을 만들지 않았다)').toBeVisible();
		await expect(inviteSheet(page)).toHaveCount(0);
		expect(posts(api), 'dblclick 뒤 POST /seasons 0번').toBe(0);
		// 늦게 온 요청까지 가린다: 따로 한 번 눌러 만든 뒤 요청이 정확히 하나
		await createButton(page).click();
		await expect(inviteSheet(page)).toBeVisible();
		expect(posts(api), '따로 한 번 누른 "시즌 만들기"의 요청 하나뿐').toBe(1);
	});

	test('double_pressing_step_1_next_shows_step_2_and_stays_there', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await openStep1(page);
		await setCard(page, '연말 회고').click();
		await doublePress(page, next(page));
		await expect(stepHeading(page, STEP2), '첫 누름이 2단계를 연다').toBeVisible();
		await expect(stepHeading(page, STEP3), '두 번째 누름이 2단계 "다음"으로 3단계를 열지 않는다').toHaveCount(0);
		// 따로 한 번 누르면 2단계 "다음"의 일을 한다
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
	});

	test('double_pressing_create_season_on_step_4_sends_one_create_request', async ({ page }) => {
		const api = await validStep3(page);
		await next(page).click();
		await expect(linkCard(page)).toBeVisible();
		await doublePress(page, createButton(page));
		await expect(inviteSheet(page), '첫 누름이 시즌을 만든다(링크 시즌 → 마당 + 초대 시트)').toBeVisible();
		await settled(page);
		expect(posts(api), '"시즌 만들기" dblclick에 POST /seasons 1번').toBe(1);
	});

	test('double_pressing_step_3_next_with_an_empty_name_is_the_same_as_one_press', async ({ page }) => {
		await customStep2(page);
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expectNoNameError(page, field(page), '한 번 눌러 들어옴');
		await doublePress(page, next(page));
		await expect(stepHeading(page, STEP3), '3단계에 머문다').toBeVisible();
		await expectNameError(page, field(page), '첫 누름이 검사해 오류를 보인다');
		await expect(page.getByText('시즌 이름을 적어 주세요.', { exact: true }), '오류 줄은 하나').toHaveCount(1);
		// 포커스는 보지 않는다: 두 번째 mousedown이 단추로 포커스를 옮기는 것은 브라우저 기본 동작이라(보고 "모호한 점") 명세 줄에 없다
	});
});

for (const key of ['Enter', 'Space'] as const) {
	test(`keyboard_${key.toLowerCase()}_on_each_step_button_does_its_job_every_time`, async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		const press = async (button: Locator) => {
			await button.focus();
			await page.keyboard.press(key);
			await settled(page);
		};
		await openStep1(page);
		await setCard(page, '직접 짓기').click();
		await press(next(page));
		await expect(stepHeading(page, STEP2), `1단계 "다음"에 ${key}(detail 0)`).toBeVisible();
		await addQuestion(page, '올해 가장 오래 남은 장면은?');
		await press(next(page));
		await expect(stepHeading(page, STEP3), `2단계 "다음"에 ${key}`).toBeVisible();
		await expectNoNameError(page, field(page), '3단계에 들어옴');
		await press(next(page));
		await expectNameError(page, field(page), `3단계 빈 이름 "다음"에 ${key}: 검사한다`);
		await press(next(page));
		await expectNameError(page, field(page), `3단계 빈 이름 "다음"에 ${key} 한 번 더: 그대로 검사한다`);
		await field(page).fill('우리 연말');
		await press(next(page));
		await expect(linkCard(page), `3단계 바른 이름 "다음"에 ${key}`).toBeVisible();
		await press(createButton(page));
		await expect(inviteSheet(page), `4단계 "시즌 만들기"에 ${key}`).toBeVisible();
		expect(posts(api)).toBe(1);
	});
}
