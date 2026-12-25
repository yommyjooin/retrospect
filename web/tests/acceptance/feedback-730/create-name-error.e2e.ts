// #730 7번: 시즌 이름 빈 칸 오류는 "다음"을 누를 때만(대표 12-23 "그 문구는 없어도 될 것 같아.. 자유롭게 수정할 수 있게 하면 되잖아?").
// 명세: docs/design/flows/10-season-manage.md "시즌 이름 칸" 동작 표 여섯 줄(3단계에 들어옴, 칸을 비움·포커스가 떠남, 빈 칸으로 "다음",
// 오류 뒤 보이는 글자, 오류 뒤 공백만, 오류 뒤 ← 갔다 옴, 빈 이름 × 지난 시각), "빈 이름 검사의 때"(A), 분기표 "3단계에 들어옴 × 빈 칸",
// "시즌 이름 빈 칸으로 다음". 계약 seasons title 앞뒤 공백 제거 뒤 1–40자(invalid_title). 테스트 시계: 서울 2026-12-08 10:00.
import fc from 'fast-check';
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from '../flow-04/fake-api';
import {
	STEP1,
	STEP2,
	STEP3,
	TODAY,
	addQuestion,
	alertWith,
	linkCard,
	next,
	openStep1,
	seasonNameField,
	setCard,
	setDateTime,
	stepHeading
} from '../flow-04/helpers';
import {
	EMPTY_NAME_ERROR,
	W390,
	activeBox,
	blurAll,
	borderColors,
	boxOf,
	expectNameError,
	expectNoNameError
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', viewport: W390 });

const field = seasonNameField;
const backButton = (p: Page) => p.getByRole('button', { name: '앞 단계로', exact: true });
const nameClear = (p: Page) => p.getByRole('button', { name: '시즌 이름 지우기', exact: true });

/** 2단계에서 3단계로(질문이 없으면 하나 더하고 간다) */
async function step2To3(page: Page): Promise<void> {
	await expect(stepHeading(page, STEP2)).toBeVisible();
	await next(page).click();
	const s3 = stepHeading(page, STEP3);
	await expect(s3.or(alertWith(page)).first()).toBeVisible();
	if (!(await s3.isVisible())) {
		await addQuestion(page, '직접 지은 질문은?');
		await next(page).click();
	}
	await expect(s3).toBeVisible();
}

/** 세트를 고르고 3단계까지 */
async function openStep3(page: Page, set: string): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true });
	await openStep1(page);
	await setCard(page, set).click();
	await next(page).click();
	await step2To3(page);
	return api;
}

/** 직접 짓기로 3단계까지(이름 칸이 빈 채로 들어온다) */
const openCustomStep3 = (page: Page) => openStep3(page, '직접 짓기');

/** 빈 이름으로 "다음"을 눌러 오류를 띄운다 */
async function showEmptyError(page: Page): Promise<void> {
	await next(page).click();
	await expectNameError(page, field(page), '빈 이름으로 다음');
}

test.describe('entering step 3 shows no error (#730 7)', () => {
	test('custom_set_enters_step_3_with_an_empty_name_and_no_error', async ({ page }) => {
		await openCustomStep3(page);
		await expect(field(page)).toHaveValue('');
		await expectNoNameError(page, field(page), '직접 짓기로 3단계에 들어옴');
		await expect(alertWith(page), '3단계에 들어올 때 오류 줄이 하나도 없다').toHaveCount(0);
	});

	test('the_empty_name_field_on_entry_has_the_normal_border_not_the_error_border', async ({ page }) => {
		await openCustomStep3(page);
		await blurAll(page);
		const onEntry = await borderColors(field(page));
		await field(page).fill('가');
		await blurAll(page);
		const normal = await borderColors(field(page));
		expect(onEntry, '들어올 때 칸 테두리 = 글이 있는 보통 칸 테두리(빨강 없음)').toEqual(normal);
	});

	test('a_name_cleared_then_coming_back_from_step_2_shows_no_error', async ({ page }) => {
		// 분기표 "3단계에 들어옴 × 시즌 이름 빈 칸(직접 짓기, 손댄 빈 이름)"
		await openStep3(page, '연말 회고');
		await nameClear(page).click();
		await expect(field(page)).toHaveValue('');
		await backButton(page).click();
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expect(field(page)).toHaveValue('');
		await expectNoNameError(page, field(page), '손댄 빈 이름으로 다시 들어옴');
	});

	test('a_custom_name_coming_back_from_step_1_shows_no_error', async ({ page }) => {
		await openCustomStep3(page);
		await backButton(page).click();
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await backButton(page).click();
		await expect(stepHeading(page, STEP1)).toBeVisible();
		await next(page).click();
		await step2To3(page);
		await expectNoNameError(page, field(page), '1단계까지 갔다 다시 들어옴');
	});
});

test.describe('emptying or leaving the field shows no error (#730 7)', () => {
	test('pressing_clear_on_the_prefilled_name_shows_no_error', async ({ page }) => {
		await openStep3(page, '연말 회고');
		await nameClear(page).click();
		await expect(field(page)).toHaveValue('');
		await expectNoNameError(page, field(page), '× 누름');
	});

	test('pressing_clear_then_moving_focus_out_shows_no_error', async ({ page }) => {
		await openStep3(page, '연말 회고');
		await nameClear(page).click();
		await expect(field(page)).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(field(page)).not.toBeFocused();
		await expectNoNameError(page, field(page), '× 누른 뒤 Tab으로 칸을 떠남');
	});

	test('deleting_every_letter_then_clicking_outside_shows_no_error', async ({ page }) => {
		await openStep3(page, '관계 회고');
		await field(page).click();
		await page.keyboard.press('End');
		const n = [...(await field(page).inputValue())].length;
		for (let i = 0; i < n; i += 1) await page.keyboard.press('Backspace');
		await expect(field(page)).toHaveValue('');
		await expectNoNameError(page, field(page), '글을 모두 지움');
		await stepHeading(page, STEP3).click();
		await expect(field(page)).not.toBeFocused();
		await expectNoNameError(page, field(page), '칸 밖을 누름');
	});

	test('focusing_the_empty_custom_field_and_leaving_shows_no_error', async ({ page }) => {
		await openCustomStep3(page);
		await field(page).focus();
		await blurAll(page);
		await expect(field(page)).not.toBeFocused();
		await expectNoNameError(page, field(page), '빈 칸에 들어갔다 나옴');
	});
});

test.describe('next with an empty name (#730 7)', () => {
	test('empty_name_next_stays_on_step_3_with_the_error_line_aria_invalid_and_focus_on_the_field', async ({ page }) => {
		const api = await openCustomStep3(page);
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expect(linkCard(page), '4단계로 가지 않는다').toHaveCount(0);
		await expectNameError(page, field(page), '빈 이름으로 다음');
		await expect(field(page), '포커스는 시즌 이름 칸').toBeFocused();
		const e = await boxOf(alertWith(page).filter({ hasText: EMPTY_NAME_ERROR }));
		const f = await boxOf(field(page));
		expect(e.y, '오류 줄은 칸 아래').toBeGreaterThanOrEqual(f.y + f.height - 1);
		expect(Math.abs(e.x - f.x), '오류 줄은 칸 왼쪽에 맞춘다').toBeLessThanOrEqual(8);
		expect(api.callsTo('POST /seasons')).toHaveLength(0);
	});

	const SPACES = [
		{ id: 'one_space', value: ' ' },
		{ id: 'three_spaces', value: '   ' },
		{ id: 'ideographic_space', value: '　' }
	];
	for (const { id, value } of SPACES) {
		test(`spaces_only_name_${id}_next_is_blocked_like_an_empty_name`, async ({ page }) => {
			await openStep3(page, '연말 회고');
			await field(page).fill(value);
			await next(page).click();
			await expect(stepHeading(page, STEP3)).toBeVisible();
			await expect(linkCard(page)).toHaveCount(0);
			await expectNameError(page, field(page), `공백만(${id})으로 다음`);
			await expect(field(page)).toBeFocused();
		});
	}

	test('pressing_next_after_scrolling_away_brings_the_field_into_view_with_focus', async ({ page }) => {
		await openCustomStep3(page);
		await page.evaluate(() => {
			window.scrollTo(0, document.documentElement.scrollHeight);
			for (const el of document.querySelectorAll('*')) {
				const s = getComputedStyle(el);
				if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight)
					el.scrollTop = el.scrollHeight;
			}
		});
		await next(page).click();
		await expect(field(page)).toBeFocused();
		await expect(field(page), '칸이 화면 안에 보인다').toBeInViewport();
		await expect(page.getByText(EMPTY_NAME_ERROR, { exact: true })).toBeInViewport();
	});

	test('a_one_letter_name_next_goes_to_step_4', async ({ page }) => {
		// 반례: 보이는 글자 하나면 막지 않는다(계약 1자)
		await openCustomStep3(page);
		await field(page).fill('가');
		await next(page).click();
		await expect(linkCard(page)).toBeVisible();
	});

	test('a_name_with_spaces_around_a_letter_next_goes_to_step_4', async ({ page }) => {
		await openCustomStep3(page);
		await field(page).fill('  가  ');
		await next(page).click();
		await expect(linkCard(page)).toBeVisible();
	});
});

test.describe('after the error is shown (#730 7)', () => {
	test('typing_one_visible_letter_removes_the_error_at_once_without_pressing_next', async ({ page }) => {
		await openCustomStep3(page);
		await showEmptyError(page);
		// 포커스 이동(6번)과 따로 보려고 칸을 눌러 들어간 뒤 적는다
		await field(page).click();
		await page.keyboard.type('우');
		await expect(field(page)).toHaveValue('우');
		await expectNoNameError(page, field(page), '보이는 글자를 하나 적음');
		await expect(stepHeading(page, STEP3), '3단계에 그대로').toBeVisible();
	});

	test('the_error_border_goes_back_to_normal_after_typing_a_letter', async ({ page }) => {
		await openCustomStep3(page);
		await field(page).fill('가');
		await blurAll(page);
		const normal = await borderColors(field(page));
		await field(page).fill('');
		await blurAll(page);
		await showEmptyError(page);
		await field(page).click();
		await page.keyboard.type('나');
		await blurAll(page);
		await expectNoNameError(page, field(page), '글자를 적음');
		expect(await borderColors(field(page)), '오류 모양이 사라진다(보통 칸 테두리)').toEqual(normal);
	});

	test('typing_only_spaces_after_the_error_keeps_the_error', async ({ page }) => {
		await openCustomStep3(page);
		await showEmptyError(page);
		await field(page).click();
		await page.keyboard.type('  ');
		await expect(field(page)).toHaveValue('  ');
		// 화면이 입력을 처리한 뒤(두 프레임)에도 오류가 남는다
		await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
		await expectNameError(page, field(page), '공백만 적음');
		// 반례: 그 뒤 보이는 글자를 적으면 사라진다
		await page.keyboard.type('a');
		await expectNoNameError(page, field(page), '공백 뒤 글자');
	});

	test('error_shown_then_back_to_step_2_and_next_returns_without_the_error', async ({ page }) => {
		await openCustomStep3(page);
		await showEmptyError(page);
		await backButton(page).click();
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
		await expect(field(page)).toHaveValue('');
		await expectNoNameError(page, field(page), '오류를 본 채 ← 갔다 "다음"으로 돌아옴');
	});

	test('error_comes_back_when_next_is_pressed_again_with_the_name_still_empty', async ({ page }) => {
		await openCustomStep3(page);
		await showEmptyError(page);
		await backButton(page).click();
		await expect(stepHeading(page, STEP2)).toBeVisible();
		await next(page).click();
		await expectNoNameError(page, field(page), '돌아옴');
		await next(page).click();
		await expectNameError(page, field(page), '다시 다음');
		await expect(field(page)).toBeFocused();
	});

	test('whether_the_error_shows_after_typing_follows_the_trimmed_value', async ({ page }) => {
		// 성질: 오류가 보인 뒤 아무 글을 적으면, 앞뒤 공백을 뺀 값이 비었을 때만 오류가 남는다
		test.setTimeout(120_000);
		await openCustomStep3(page);
		await fc.assert(
			fc.asyncProperty(
				fc.array(fc.constantFrom(' ', '가', 'a', '　', '🎄'), { minLength: 1, maxLength: 6 }),
				async (xs) => {
					const s = xs.join('');
					await field(page).fill('');
					await next(page).click();
					await expectNameError(page, field(page), '빈 이름으로 다음');
					await field(page).focus();
					await page.keyboard.insertText(s);
					await expect(field(page)).toHaveValue(s);
					if (s.trim() === '') await expectNameError(page, field(page), `"${s}" 적음`);
					else await expectNoNameError(page, field(page), `"${s}" 적음`);
				}
			),
			{ numRuns: 12, seed: 730, examples: [[[' ']], [['가']], [[' ', '가', ' ']], [['　', '　']]] }
		);
	});
});

test.describe('empty name together with a past time (#730 7)', () => {
	/** 오늘 9시(지금 10시보다 앞)와 빈 이름 */
	async function emptyAndPast(page: Page): Promise<void> {
		await openCustomStep3(page);
		await setDateTime(page, TODAY, '09:00');
		await expect(field(page)).toHaveValue('');
		await next(page).click();
		await expect(stepHeading(page, STEP3)).toBeVisible();
	}
	const pastError = (p: Page) => alertWith(p).filter({ hasNotText: EMPTY_NAME_ERROR });

	test('empty_name_and_a_past_time_show_both_errors_on_one_next', async ({ page }) => {
		await emptyAndPast(page);
		await expect(linkCard(page)).toHaveCount(0);
		await expectNameError(page, field(page), '빈 이름 × 지난 시각');
		await expect(pastError(page).first(), '지난 시각 오류도 함께 보인다').toBeVisible();
	});

	test('with_both_errors_focus_goes_to_the_upper_error_field', async ({ page }) => {
		await emptyAndPast(page);
		await expect(pastError(page).first()).toBeVisible();
		const nameErr = await boxOf(page.getByText(EMPTY_NAME_ERROR, { exact: true }));
		// 지난 시각 오류 줄도 글 줄로 잰다(두 줄의 위아래만 본다)
		const past = await boxOf(pastError(page).first());
		if (nameErr.y < past.y) {
			await expect(field(page), '이름 오류가 위: 포커스는 시즌 이름 칸').toBeFocused();
		} else {
			await expect(field(page), '지난 시각 오류가 위: 포커스는 시즌 이름 칸이 아니다').not.toBeFocused();
			const a = await activeBox(page);
			expect(a, '포커스가 어딘가에 있다').not.toBeNull();
			expect(a?.top ?? Infinity, '포커스 칸은 위 오류 줄보다 아래가 아니다').toBeLessThanOrEqual(past.y + 1);
		}
	});
});
