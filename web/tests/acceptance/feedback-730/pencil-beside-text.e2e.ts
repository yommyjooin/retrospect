// #730 14번(대표 12-23 원문 "14번: 기존연필을 더 작은 크기로 글자와 같은 크기로 해다시 그려줘", "14번: 말풍선편집 글자 옆에 제대로 위치시켜서 진행"):
// 글자 곁 연필은 16×16(8칸 × 칸 2px). 지우개 달린 연필(24px)은 없다. 연필과 글자는 세로 가운데가 같고(±1px), 연필 오른쪽 끝 ~ 글자 왼쪽 끝은 시안 간격.
// 쓰는 곳: 아지트 "말풍선 편집" 단추, 읽기 시트 "이 질문에 답 쓰기" 줄, 2A "질문 보고 쓰기" 알약.
// 값: design/current/feedback-730d.md "정함 기록" 표 "14 연필"(16×16), feedback-730d.html 14번·2번 절과 feedback-730d.md "알약 안쪽 여백·연필 간격"(d04d3620: .pill gap 6, 안쪽 여백 왼 12 · 오른 14(아이콘 쪽 광학 보정),
// 테두리 2 / .wline: gap 8, 안쪽 여백 0). planner 명세는 아직 없다(README "B 묶음 모호한 점").
// 재는 법: 그림 = 단추 안 img·svg·canvas·role=img·배경 그림(8–40px), 글자 = 보이는 글 마디의 Range 합, 알약 = 글자를 품은 테두리 있는 가장 작은 요소.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { useNormalBubbleEdition } from '../azit-bubble/hidden-edition';
import { editButton, openMine } from '../azit-bubble/world';
import { ME, installApi, q, seedsWithoutMe } from '../flow-03/fake-api';
import { openReadSheet, openYard, peopleTab, unfold, unfoldPerson, writeLines } from '../flow-03/helpers';
import { centerX, centerY, iconAndText, right, settleAnimations } from './measure-b';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

interface Place {
	id: string;
	/** 연필 오른쪽 끝 ~ 글자 왼쪽 끝 */
	gap: number;
	/** 알약이면 안쪽 여백: 테두리 안 끝 ~ 연필 왼쪽 끝 / 글자 오른쪽 끝 ~ 테두리 안 끝(바깥 끝에서 테두리 두께를 뺀다) */
	insets: { left: number; right: number } | null;
	open: (page: Page) => Promise<Locator>;
}

const PLACES: Place[] = [
	{
		id: 'azit_bubble_edit',
		gap: 6,
		insets: { left: 12, right: 14 },
		open: async (page) => {
			await useNormalBubbleEdition(page.context());
			await openMine(page, { bubbles: ['오늘은 뜨개 하는 날'], keepsakes: [] });
			await expect(editButton(page)).toBeVisible();
			return editButton(page);
		}
	},
	{
		id: 'read_sheet_write_line',
		gap: 8,
		insets: null,
		open: async (page) => {
			// 나(털실)는 질문 2에 답이 없다 → 펼치면 맨 아래 "이 질문에 답 쓰기" 줄
			await installApi(page);
			await openYard(page);
			await openReadSheet(page);
			await unfold(page, q(2));
			await expect(writeLines(page)).toHaveCount(1);
			return writeLines(page);
		}
	},
	{
		id: 'write_from_empty_pill',
		gap: 6,
		insets: { left: 12, right: 14 },
		open: async (page) => {
			await installApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe() });
			await openYard(page);
			await openReadSheet(page);
			await peopleTab(page).click();
			const panel = await unfoldPerson(page, ME);
			const b = panel.getByRole('button', { name: '질문 보고 쓰기', exact: true });
			await expect(b).toBeVisible();
			return b;
		}
	}
];

async function measure(page: Page, place: Place) {
	const button = await place.open(page);
	await button.scrollIntoViewIfNeeded();
	await settleAnimations(button);
	return iconAndText(button);
}

for (const place of PLACES) {
	test.describe(`pencil beside text: ${place.id} (#730 14)`, () => {
		test(`pencil_is_16px_square_and_the_only_picture_${place.id}`, async ({ page }) => {
			const m = await measure(page, place);
			expect(m.pictures.length, '그림은 연필 하나(지우개 연필 24px 없음)').toBe(1);
			const pen = m.pictures[0];
			if (!pen) return;
			expect(Math.abs(pen.width - 16), `연필 너비 ${pen.width}`).toBeLessThanOrEqual(0.5);
			expect(Math.abs(pen.height - 16), `연필 높이 ${pen.height}`).toBeLessThanOrEqual(0.5);
		});

		test(`pencil_and_text_share_a_vertical_center_within_1px_${place.id}`, async ({ page }) => {
			const m = await measure(page, place);
			const pen = m.pictures[0];
			expect(pen).toBeDefined();
			if (!pen) return;
			expect(
				Math.abs(centerY(pen) - centerY(m.text)),
				`연필 세로 가운데 ${centerY(pen).toFixed(2)}, 글자 ${centerY(m.text).toFixed(2)}`
			).toBeLessThanOrEqual(1);
		});

		test(`pencil_sits_${place.gap}px_left_of_the_text_${place.id}`, async ({ page }) => {
			const m = await measure(page, place);
			const pen = m.pictures[0];
			expect(pen).toBeDefined();
			if (!pen) return;
			const gap = m.text.x - right(pen);
			expect(Math.abs(gap - place.gap), `연필 ~ 글자 ${gap.toFixed(2)}px, 시안 ${place.gap}px`).toBeLessThanOrEqual(1);
		});

		const insets = place.insets;
		if (insets) {
			test(`pencil_and_text_sit_in_the_pill_with_design_insets_${place.id}`, async ({ page }) => {
				const m = await measure(page, place);
				const pen = m.pictures[0];
				expect(pen).toBeDefined();
				expect(m.face, '알약(테두리 있는 면)').not.toBeNull();
				if (!pen || !m.face) return;
				const left = pen.x - m.face.box.x - m.face.border;
				const rightGap = right(m.face.box) - right(m.text) - m.face.border;
				expect(Math.abs(left - insets.left), `테두리 안 왼끝 ~ 연필 ${left.toFixed(2)}, 정함 ${insets.left}`).toBeLessThanOrEqual(1);
				expect(Math.abs(rightGap - insets.right), `글자 ~ 테두리 안 오른끝 ${rightGap.toFixed(2)}, 정함 ${insets.right}`).toBeLessThanOrEqual(1);
				expect(Math.abs(centerY(pen) - centerY(m.face.box)), '연필은 알약 세로 가운데').toBeLessThanOrEqual(1);
				expect(Math.abs(centerX(m.face.box) - centerX(m.button)), '알약은 누르는 영역 가로 가운데').toBeLessThanOrEqual(1);
			});
		}
	});
}
