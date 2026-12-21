// 계정 삭제 미리 보기 "지워지는 것"의 "아지트 말풍선" 한 줄(#552, 12-18 대표 질문 4 답, PM 해석: 넣는다, 개수 없음).
// 명세: docs/design/flows/12-more.md 12절 화면 순서 1 "아지트 말풍선"(늘 있는 줄, 숨김 판이면 없음), 분기 "내 답도 주인 시즌도 없음",
// 문구 docs/content/azit-bubble-copy.md 8절("내 답 모두" 줄 다음, 번호·카카오 계정 모두). 계약 azits "지우기"(preview에 새 키 없음).
// 가짜 API는 ../flow-04/fake-api.ts(시계 건드리지 않음, ../account-delete와 같다). 숨김 판은 hidden.e2e.ts.
import { expect, test, type Page } from '@playwright/test';
import { COPY } from './copy';
import { NOTHING, WITH_ANSWERS, bubbleRow, openDeletePreview } from './delete-preview';
import { useNormalBubbleEdition } from './hidden-edition';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 보통 판(#592): 상수 AZIT_BUBBLE_ENABLED와 상관없이, 앱보다 먼저 기기 키 dev:azit-bubble='on'을 적는다(hidden-edition.ts)
test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

/** "지워지는 것" 줄 글(위에서 아래). 아지트 말풍선 줄이 든 목록 */
async function goneRows(page: Page): Promise<string[]> {
	return bubbleRow(page).evaluate((li) =>
		Array.from(li.parentElement?.children ?? [])
			.filter((c) => c.tagName === 'LI' || c.getAttribute('role') === 'listitem')
			.map((c) => (c as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
	);
}

test.describe('account delete preview bubble row', () => {
	for (const method of ['phone', 'kakao'] as const) {
		test(`delete_preview_lists_the_azit_bubble_row_right_after_my_answers_row_${method}`, async ({ page }) => {
			await openDeletePreview(page, WITH_ANSWERS, method);
			await expect(bubbleRow(page)).toHaveCount(1);
			const rows = await goneRows(page);
			const at = rows.indexOf(COPY.deleteRow);
			expect(at, `줄: ${rows.join(' | ')}`).toBeGreaterThan(0);
			// 내 답 줄 글은 flows 12 "내가 남긴 답 모두"(copy 8절은 "내 답 모두"라 부른다)
			expect(rows[at - 1], '바로 앞 줄은 내 답 줄').toMatch(/^(내가 남긴 답|내 답)/);
		});
	}

	test('delete_preview_bubble_row_is_there_even_without_answers_or_seasons', async ({ page }) => {
		await openDeletePreview(page, NOTHING);
		await expect(bubbleRow(page)).toHaveCount(1);
	});

	test('delete_preview_bubble_row_has_no_count', async ({ page }) => {
		await openDeletePreview(page, WITH_ANSWERS);
		await expect(bubbleRow(page)).toHaveText(COPY.deleteRow);
		expect(await bubbleRow(page).innerText()).not.toMatch(/\d/);
	});

});
