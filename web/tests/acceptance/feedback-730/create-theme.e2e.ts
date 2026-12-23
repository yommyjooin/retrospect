// #730 6번: 시즌 만들기 테마 칸 없앰(12-21 대표 #675 "테마 칸은 없애고 시즌 이름 미리 채우기는 넣어").
// 명세: docs/design/flows/10-season-manage.md 1단계 줄, "테마 칸 없앰 (12-21 #675, #730)" 표와 시험 문장,
// '요약 "이렇게 만들어요"' 줄 순서(시즌 이름 → 질문 → 공개일 → 누가). 계약 seasons POST /seasons `theme`(그대로).
// 테스트 시계: 서울 2026-12-08(../flow-04/fake-api.ts NOW).
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-04/fake-api';
import {
	STEP1,
	STEP3,
	addQuestion,
	createButton,
	lastCreateBody,
	linkCard,
	next,
	openStep1,
	seasonNameField,
	setCard,
	stepHeading,
	toStep2
} from '../flow-04/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const SETS = [
	{ id: 'year_end', set: '연말 회고' },
	{ id: 'relationship', set: '관계 회고' },
	{ id: 'custom', set: '직접 짓기' }
] as const;

/** 4단계 요약 dl */
const summary = (p: Page) => p.locator('dl').filter({ has: p.locator('dt', { hasText: '시즌 이름' }) });

/** 세트를 고르고 4단계(누가)까지. 시즌 이름은 미리 채운 값 그대로, 직접 짓기만 이름을 적는다 */
async function toStep4With(page: Page, set: string): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true });
	await toStep2(page, set);
	if (set === '직접 짓기') await addQuestion(page, '직접 지은 질문은?');
	await next(page).click();
	await expect(stepHeading(page, STEP3)).toBeVisible();
	if ((await seasonNameField(page).inputValue()).trim() === '') await seasonNameField(page).fill('우리 모임');
	await next(page).click();
	await expect(linkCard(page)).toBeVisible();
	return api;
}

test.describe('step 1 has no theme field (#730 6)', () => {
	test('step_1_has_no_theme_text_field', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await openStep1(page);
		await expect(page.getByRole('textbox'), '1단계에 글 입력칸이 없다(질문 세트 카드만)').toHaveCount(0);
		await expect(page.locator('input:not([type="radio"]):not([type="hidden"]), textarea')).toHaveCount(0);
		await expect(page.getByLabel(/테마|주제/), '테마·주제 이름표가 없다').toHaveCount(0);
		const text = await page.evaluate(() => document.body.innerText);
		expect(text, '1단계 화면에 "테마" 글자가 없다').not.toMatch(/테마/);
	});

	for (const { id, set } of SETS) {
		test(`choosing_the_${id}_set_shows_no_theme_field`, async ({ page }) => {
			await installApi(page, { loggedIn: true });
			await openStep1(page);
			await setCard(page, set).click();
			await expect(stepHeading(page, STEP1)).toBeVisible();
			await expect(page.getByRole('textbox'), '세트를 골라도 입력칸이 생기지 않는다').toHaveCount(0);
			await expect(page.getByLabel(/테마|주제/)).toHaveCount(0);
		});
	}
});

test.describe('step 4 summary has no theme row (#730 6)', () => {
	for (const { id, set } of SETS) {
		test(`summary_rows_are_name_questions_reveal_who_without_theme_for_${id}`, async ({ page }) => {
			await toStep4With(page, set);
			await expect(summary(page)).toHaveCount(1);
			const labels = (await summary(page).locator('dt').allInnerTexts()).map((x) => x.trim());
			expect(labels, '줄 순서: 시즌 이름 → 질문 → 공개일 → 누가(테마 줄 없음)').toEqual([
				'시즌 이름',
				'질문',
				'공개일',
				'누가'
			]);
			await expect(summary(page).locator('dt', { hasText: '테마' })).toHaveCount(0);
		});
	}
});

test.describe('create request sends theme null (#730 6)', () => {
	for (const { id, set } of SETS) {
		test(`create_request_body_has_theme_null_for_${id}`, async ({ page }) => {
			const api = await toStep4With(page, set);
			await createButton(page).click();
			await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
			const body = lastCreateBody(api) as unknown as Record<string, unknown>;
			expect(body, '"theme": null을 보낸다').toHaveProperty('theme', null);
		});
	}

	test('set_names_never_go_out_as_theme_after_switching_sets', async ({ page }) => {
		// 절대 일어나지 않는다: 만들기 요청에 세트 이름("연말 회고", "관계 회고")이 theme으로 간다.
		// 세트를 연말 회고 → 관계 회고 → 연말 회고로 바꿔 다녀도 같다.
		const api = await installApi(page, { loggedIn: true });
		await openStep1(page);
		for (const set of ['연말 회고', '관계 회고', '연말 회고', '관계 회고']) {
			await setCard(page, set).click();
			await expect(setCard(page, set)).toBeChecked();
		}
		await next(page).click();
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await next(page).click();
		await expect(linkCard(page)).toBeVisible();
		await createButton(page).click();
		await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
		const raw = JSON.stringify(api.callsTo('POST /seasons')[0]?.body ?? {});
		const body = JSON.parse(raw) as Record<string, unknown>;
		expect(body['theme'], 'theme은 null').toBeNull();
		expect(body['theme']).not.toBe('연말 회고');
		expect(body['theme']).not.toBe('관계 회고');
	});
});
