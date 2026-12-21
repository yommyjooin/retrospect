// 12-21 #644 1차(PR #651) QA 권고: 아지트 머리. 내 아지트 h1은 "나의 아지트" 하나, 남의 아지트 머리 ←는 바탕 위 글자색(--on-bg, 흰색).
// 명세: docs/design/flows/11-azit-diary.md "방 화면 공통 배치" 표 "머리(12-21 #644)" 줄, requirements/azit.md "아지트 탭 머리 제목은 '나의 아지트'다.
// 남의 아지트 머리 ←는 흰색(--on-bg)이다". 시즌 색·주인 색을 따르지 않는다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { received } from '../azit-tab/fake-api';
import { AZIT_TAB_ON, openAzit, waitRoom } from '../azit-tab/helpers';
import { openVisit } from '../azit-bubble/world';
import { backArrow } from '../azit-visit/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 이 페이지에서 var(--on-bg)가 계산된 색(rgb 글자) */
async function onBg(page: Page): Promise<string> {
	return page.evaluate(() => {
		const probe = document.createElement('span');
		probe.style.color = 'var(--on-bg)';
		document.body.appendChild(probe);
		const c = getComputedStyle(probe).color;
		probe.remove();
		const raw = getComputedStyle(document.documentElement).getPropertyValue('--on-bg').trim();
		return raw === '' ? '' : c;
	});
}

/** [←의 글자색, 안 그림(svg)의 칠·선 색 중 없음·투명이 아닌 것들…] */
async function arrowColors(arrow: Locator): Promise<string[]> {
	return arrow.evaluate((el) => {
		const out = [getComputedStyle(el).color];
		for (const g of Array.from(el.querySelectorAll('svg, svg *'))) {
			const cs = getComputedStyle(g);
			for (const v of [cs.fill, cs.stroke]) {
				if (!v || v === 'none' || v === 'transparent' || /rgba\([^)]*,\s*0\)/.test(v)) continue;
				if (v.startsWith('url(')) continue;
				out.push(v);
			}
		}
		return out;
	});
}

function luminance(rgb: string): number {
	const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
	if (!m) return NaN;
	const [r, g, b] = [m[1], m[2], m[3]].map((x) => Number(x) / 255);
	return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

test.describe('azit head (12-21 #644)', () => {
	test('my_azit_has_exactly_one_h1_and_it_reads_my_azit', async ({ page }) => {
		test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');
		await openAzit(page, { keepsakes: [received(2025)] });
		await waitRoom(page);
		await expect(page.locator('h1')).toHaveCount(1);
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
		await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('나의 아지트');
		expect((await page.locator('h1').innerText()).replace(/\s+/g, ' ').trim()).toBe('나의 아지트');
	});

	test('visited_azit_back_arrow_is_the_on_bg_text_color_white', async ({ page }) => {
		await openVisit(page, []);
		const arrow = await backArrow(page);
		await expect(arrow).toBeVisible();
		const token = await onBg(page);
		expect(token, '토큰 --on-bg가 정의되어 있다').not.toBe('');
		expect(luminance(token), `--on-bg는 흰색(${token})`).toBeGreaterThan(0.85);
		const [own, ...paints] = await arrowColors(arrow);
		expect(own, '←의 글자색(color)').toBe(token);
		// 그림(svg)이면 칠·선 중 하나 이상이 --on-bg다(먹 그림자·테두리 같은 다른 색이 함께 있어도 된다: system.md 그림 위 헤더 "← (흰색, 그림자)")
		if (paints.length > 0) expect(paints, `← 그림 색 ${paints.join(', ')}`).toContain(token);
	});
});
