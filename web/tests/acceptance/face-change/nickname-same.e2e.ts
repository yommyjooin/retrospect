// 프로필 수정 닉네임 영역의 "닉네임 바꾸기" 버튼 보임(#551, Q12-542a B, PM 12-17): 칸 값을 계약 answers "닉네임 규칙"의 정리 1–4로
// 정리한 값과 지금 닉네임을 글자까지 비교한다. 같으면 버튼이 없고 다르면 보인다.
// 정리 1 NFKC, 정리 2 Zs 글자 → U+0020, 정리 3 앞뒤 U+0020 지우기, 정리 4 연속 U+0020 → 하나. 비교 키(소문자, 띄어쓰기 지우기)는 쓰지 않는다.
// 명세: docs/design/flows/12-more.md "버튼 보임과 빈 칸" 경계값 표 두 개와 "지 니" 문단.
// 반례(브리핑 12-18): 탭(U+0009)은 Zs가 아니고(Cc) 정리가 지우지 않는다. 서버는 금지 글자로 막는다(400). 그래서 버튼이 있어야 한다.
// 웹이 String.prototype.trim()(탭·줄바꿈·모든 공백을 지움)으로 비교하면 버튼이 사라져 틀린다.
import fc from 'fast-check';
import { expect, test, type Page } from '@playwright/test';
import { nicknameButton, nicknameField, openProfileEdit } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 명세 정리 1–4(12-more.md "비교(Q12-542a B)"). 테스트의 기대값 계산기다 */
function cleaned(v: string): string {
	return v
		.normalize('NFKC')
		.replace(/\p{Zs}/gu, ' ')
		.replace(/^ +| +$/g, '')
		.replace(/ {2,}/g, ' ');
}

async function expectButton(page: Page, shown: boolean, value: string): Promise<void> {
	await expect(nicknameField(page)).toHaveValue(value);
	if (shown) {
		await expect(nicknameButton(page), `칸 값 ${JSON.stringify(value)}: 버튼이 보여야 한다`).toBeVisible();
	} else {
		await expect(nicknameButton(page), `칸 값 ${JSON.stringify(value)}: 버튼이 없어야 한다`).toHaveCount(0);
	}
}

// [id(ASCII), 지금 닉네임, 칸 값, 버튼 보임]
const CASES: readonly (readonly [string, string, string, boolean])[] = [
	// 표 "털실"
	['same_exact', '털실', '털실', false],
	['trailing_ascii_space', '털실', '털실 ', false],
	['two_leading_ascii_spaces', '털실', '  털실', false],
	['trailing_ideographic_space_u3000', '털실', '털실　', false],
	['inner_space_added', '털실', '털 실', true],
	['two_inner_spaces_added', '털실', '털  실', true],
	// 표 "Gini"
	['fullwidth_latin', 'Gini', 'Ｇｉｎｉ', false],
	['case_only', 'Gini', 'gini', true],
	// "지 니" 문단
	['inner_double_space_collapses_to_the_stored_single', '지 니', '지  니', false],
	['inner_space_against_no_space', '지니', '지 니', true],
	// 반례: Zs인 U+00A0·U+2003은 정리 2로 U+0020이 되어 지워진다
	['trailing_no_break_space_u00a0', '털실', '털실 ', false],
	['leading_em_space_u2003', '털실', ' 털실', false],
	['inner_ideographic_space_is_a_space', '털 실', '털　실', false],
	// 반례: 탭(Cc)은 정리가 지우지 않는다 → 다르다 → 버튼이 있다(웹이 trim()으로 지우면 틀림)
	['trailing_tab_u0009', '털실', '털실\t', true],
	['leading_tab_u0009', '털실', '\t털실', true],
	// 반례: 폭 없는 공백 U+200B(Cf)도 정리가 지우지 않는다
	['trailing_zero_width_space_u200b', '털실', '털실​', true]
];

test.describe('nickname button compares the cleaned value (Q12-542a B)', () => {
	for (const [id, now, typed, shown] of CASES) {
		test(`button_${shown ? 'shows' : 'is_absent'}_when_${id}`, async ({ page }) => {
			// 계산기가 명세 표와 맞는지 먼저 본다
			expect(cleaned(typed) !== now, `정리한 값 ${JSON.stringify(cleaned(typed))}`).toBe(shown);
			await openProfileEdit(page, { nickname: now });
			await expect(nicknameButton(page)).toHaveCount(0);
			await nicknameField(page).fill(typed);
			await expectButton(page, shown, typed);
		});
	}

	test('typing_a_space_after_the_nickname_does_not_show_the_button', async ({ page }) => {
		await openProfileEdit(page, { nickname: '털실' });
		await nicknameField(page).focus();
		await page.keyboard.press('End');
		await page.keyboard.type(' ');
		await expectButton(page, false, '털실 ');
		await page.keyboard.type('a');
		await expectButton(page, true, '털실 a');
		await page.keyboard.press('Backspace');
		await expectButton(page, false, '털실 ');
	});

	test('blank_and_spaces_only_still_show_the_button', async ({ page }) => {
		await openProfileEdit(page, { nickname: '털실' });
		for (const v of ['', '   ', '　']) {
			await nicknameField(page).fill(v);
			await expectButton(page, true, v);
		}
	});

	test('button_shows_exactly_when_the_cleaned_value_differs_from_the_nickname', async ({ page }) => {
		await openProfileEdit(page, { nickname: '털 실' });
		const piece = fc.constantFrom('털', '실', ' ', '　', ' ', '\t', 'ｔ', 't', 'T');
		const values = fc.sample(fc.array(piece, { minLength: 0, maxLength: 7 }).map((a) => a.join('')), {
			numRuns: 25,
			seed: 551
		});
		// 표의 경계값도 늘 넣는다
		values.push('털 실', ' 털 실 ', '털　　실', '털\t실', '털실');
		for (const v of values) {
			await nicknameField(page).fill(v);
			await expectButton(page, cleaned(v) !== '털 실', v);
		}
	});
});
