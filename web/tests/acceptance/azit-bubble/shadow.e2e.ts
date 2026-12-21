// 12-21 #644 1차(대표 "2. 말풍선 그림자는 1px로 하고") QA 권고: 아지트 말풍선의 그림자는 아래로 1px이다(시안 5차의 `0 3px 0`이 아니다).
// 내 아지트 말풍선·안내 말풍선·남의 방 말풍선 모두. 그림자는 말풍선 몸통(보이는 글을 품은 가까운 조상, 또는 그 ::before·::after)의
// box-shadow 또는 filter drop-shadow에서 처음 찾은 것의 세로 거리로 본다. 클래스 이름은 보지 않는다.
import { expect, test, type Page } from '@playwright/test';
import { received } from '../azit-tab/fake-api';
import { COPY } from './copy';
import { useNormalBubbleEdition } from './hidden-edition';
import { expectShown, openMine, openVisit } from './world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

/**
 * 보이는 글 text를 품은 가장 안쪽 요소에서 조상 5단계까지, 요소·::before·::after의 그림자 중 처음 찾은 것의 세로 거리(px).
 * 찾지 못하면 null. box-shadow "rgb(…) 0px 1px 0px 0px", filter "drop-shadow(rgb(…) 0px 1px 0px)"
 */
async function bubbleShadowY(page: Page, text: string): Promise<{ y: number | null; raw: string }> {
	return page.evaluate((t) => {
		const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
		const leaf = Array.from(document.querySelectorAll<HTMLElement>('body *')).find(
			(el) => norm(el.textContent) === t && !Array.from(el.children).some((c) => norm(c.textContent) === t) && el.getBoundingClientRect().height >= 8
		);
		if (!leaf) return { y: null, raw: '글을 찾지 못함' };
		const lengths = (s: string) =>
			s
				.replace(/rgba?\([^)]*\)/g, ' ')
				.replace(/#[0-9a-f]+/gi, ' ')
				.match(/-?[\d.]+px/g)
				?.map((x) => parseFloat(x)) ?? [];
		let n: HTMLElement | null = leaf;
		for (let i = 0; n && i <= 5; i += 1, n = n.parentElement) {
			for (const pseudo of [null, '::before', '::after']) {
				const cs = getComputedStyle(n, pseudo);
				if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
				if (cs.boxShadow && cs.boxShadow !== 'none') {
					const first = cs.boxShadow.split(/,(?![^(]*\))/)[0] ?? '';
					const l = lengths(first);
					return { y: l[1] ?? null, raw: `box-shadow ${cs.boxShadow}` };
				}
				const m = /drop-shadow\(([^()]*(\([^)]*\))?[^()]*)\)/.exec(cs.filter);
				if (m) {
					const l = lengths(m[1] ?? '');
					return { y: l[1] ?? null, raw: `filter ${cs.filter}` };
				}
			}
		}
		return { y: null, raw: '그림자 없음' };
	}, text);
}

async function expectOnePxShadow(page: Page, text: string, what: string): Promise<void> {
	const s = await bubbleShadowY(page, text);
	expect(s.y, `${what} 그림자(${s.raw})`).not.toBeNull();
	expect(Math.abs((s.y ?? 0) - 1), `${what} 그림자는 아래로 1px(${s.raw})`).toBeLessThan(0.26);
}

test.describe('bubble shadow (12-21 #644)', () => {
	test('my_azit_bubble_shadow_is_1px', async ({ page }) => {
		await openMine(page, { bubbles: ['오늘은 뜨개 하는 날'], keepsakes: [received(2025)] });
		await expectShown(page, ['오늘은 뜨개 하는 날'], '오늘은 뜨개 하는 날');
		await expectOnePxShadow(page, '오늘은 뜨개 하는 날', '내 아지트 말풍선');
	});

	test('my_guide_bubble_shadow_is_1px', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
		await expectShown(page, [COPY.writeGuide], COPY.writeGuide);
		await expectOnePxShadow(page, COPY.writeGuide, '안내 말풍선');
	});

	test('visited_azit_bubble_shadow_is_1px', async ({ page }) => {
		await openVisit(page, ['가람의 첫 말']);
		await expectShown(page, ['가람의 첫 말'], '가람의 첫 말');
		await expectOnePxShadow(page, '가람의 첫 말', '남의 방 말풍선');
	});
});
