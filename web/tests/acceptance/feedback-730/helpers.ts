// #730 A 묶음 인수 테스트의 손잡이. 셀렉터는 역할·접근 가능한 이름·글·계산된 스타일·그린 픽셀만 쓴다(README "구현이 맞춰야 할 것").
// 가짜 API와 단계 손잡이는 있는 것을 고치지 않고 쓴다: 시즌 만들기 ../flow-04, 말풍선 ../azit-bubble, 읽기 시트 ../flow-03, 아지트 ../azit-tab.
import { expect, type Locator, type Page } from '@playwright/test';

/** 화면 시험의 뷰포트 */
export const W390 = { width: 390, height: 844 } as const;
export const W360 = { width: 360, height: 740 } as const;

// ----- 시즌 이름 칸의 오류(flows 10 "시즌 이름 칸", "빈 이름 검사의 때") -----

/** 지금 문구(content-writer). ../create-polish/helpers.ts EMPTY_NAME_ERROR와 같다 */
export const EMPTY_NAME_ERROR = '시즌 이름을 적어 주세요.';

/** 시즌 이름 칸이 오류 상태가 아니다: aria-invalid가 없거나 "false", 오류 글이 화면에 없다 */
export async function expectNoNameError(page: Page, field: Locator, why: string): Promise<void> {
	await expect
		.poll(() => field.getAttribute('aria-invalid'), { message: `${why}: aria-invalid가 없다` })
		.not.toBe('true');
	const inv = await field.getAttribute('aria-invalid');
	expect(inv === null || inv === 'false', `${why}: aria-invalid가 없다(지금 ${String(inv)})`).toBe(true);
	await expect(page.getByText(EMPTY_NAME_ERROR), `${why}: 오류 줄이 없다`).toHaveCount(0);
	await expect(field, `${why}: 칸의 설명에 오류 글이 없다`).not.toHaveAccessibleDescription(/시즌 이름을 적어/);
}

/** 시즌 이름 칸이 오류 상태다: 오류 줄이 보이고, aria-invalid="true", 오류 줄이 칸의 설명(aria-describedby) */
export async function expectNameError(page: Page, field: Locator, why: string): Promise<void> {
	await expect(page.getByText(EMPTY_NAME_ERROR, { exact: true }), `${why}: 오류 줄이 보인다`).toBeVisible();
	await expect(field, `${why}: aria-invalid="true"`).toHaveAttribute('aria-invalid', 'true');
	await expect(field, `${why}: 오류 줄이 칸의 설명`).toHaveAccessibleDescription(/시즌 이름을 적어 주세요\./);
}

/** 칸의 네 변 테두리 색(포커스 없이 잰다) */
export async function borderColors(field: Locator): Promise<string[]> {
	return field.evaluate((el) => {
		const s = getComputedStyle(el);
		return [s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor];
	});
}

/** 지금 포커스를 받은 요소를 푼다 */
export async function blurAll(page: Page): Promise<void> {
	await page.evaluate(() => {
		const a = document.activeElement;
		if (a instanceof HTMLElement) a.blur();
	});
}

/** 지금 포커스를 받은 요소의 상자(없으면 null) */
export async function activeBox(page: Page): Promise<{ top: number; bottom: number; left: number; right: number } | null> {
	return page.evaluate(() => {
		const a = document.activeElement;
		if (!a || a === document.body) return null;
		const r = a.getBoundingClientRect();
		return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
	});
}

// ----- 시트 판 재기(flows 11 "쓰기 시트 높이 (12-23 #730)") -----

export interface Panel {
	top: number;
	bottom: number;
	height: number;
	/** 판이 내용만큼일 때의 높이: 판 자신의 높이 규칙(height·min-height·max-height·flex·top)을 풀고 잰 높이 */
	natural: number;
	/** 판 안 보이는 내용(글·단추·입력칸) 사이의 가장 큰 세로 빈틈 */
	maxGap: number;
}

/**
 * 시트 판: dialog 안에서 제목(이름 글)을 품고 위로 올라가며, 바탕색이 투명하지 않은 첫 요소. dialog 자신이 판이면 그것.
 * (../my-answer/sheet-height.e2e.ts sheetBox와 같은 규칙.)
 * natural: 판에 height:auto·min-height:0·max-height:none·flex:none을 잠깐 주고(위끝·아래끝을 둘 다 고정한 꼴이면 top:auto도) 잰 높이.
 * 내용 맞춤 시트는 지금 높이와 같다. "지금 높이(tall)"·최소 높이 시트는 이보다 크다.
 */
export async function panelOf(sheet: Locator): Promise<Panel> {
	return sheet.evaluate((d) => {
		const opaque = (e: Element) => {
			const c = getComputedStyle(e).backgroundColor;
			return c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c);
		};
		const title =
			d.querySelector("h1, h2, h3, [role='heading']") ??
			(d.getAttribute('aria-labelledby') ? document.getElementById(d.getAttribute('aria-labelledby') ?? '') : null) ??
			d;
		let panel: Element = title;
		while (panel !== d && !opaque(panel) && panel.parentElement) panel = panel.parentElement;
		if (!opaque(panel)) {
			let best: Element | null = null;
			for (const e of d.querySelectorAll('*')) {
				if (!e.contains(title) || !opaque(e)) continue;
				if (!best || e.contains(best)) best = e;
			}
			panel = best ?? d;
		}
		const p = panel.getBoundingClientRect();
		// 보이는 내용(잎 요소, 단추·입력칸)의 세로 구간
		const spans: [number, number][] = [];
		for (const e of panel.querySelectorAll('*')) {
			const leaf = e.children.length === 0 || e.matches('button, a, input, textarea, svg, canvas, img');
			if (!leaf) continue;
			const s = getComputedStyle(e);
			if (s.display === 'none' || s.visibility === 'hidden') continue;
			const b = e.getBoundingClientRect();
			if (b.width === 0 || b.height === 0) continue;
			if (b.height >= p.height * 0.9) continue;
			if (b.bottom <= p.top || b.top >= p.bottom) continue;
			spans.push([Math.max(b.top, p.top), Math.min(b.bottom, p.bottom)]);
		}
		spans.sort((a, b) => a[0] - b[0]);
		let maxGap = 0;
		let reach = spans[0]?.[1] ?? p.top;
		for (const [t, b] of spans) {
			if (t > reach) maxGap = Math.max(maxGap, t - reach);
			reach = Math.max(reach, b);
		}
		const el = panel as HTMLElement;
		const before = el.getAttribute('style');
		const cs = getComputedStyle(el);
		const pinnedBoth =
			(cs.position === 'absolute' || cs.position === 'fixed') && cs.top !== 'auto' && cs.bottom !== 'auto';
		el.style.setProperty('height', 'auto', 'important');
		el.style.setProperty('min-height', '0px', 'important');
		el.style.setProperty('max-height', 'none', 'important');
		el.style.setProperty('flex', 'none', 'important');
		if (pinnedBoth) el.style.setProperty('top', 'auto', 'important');
		const natural = el.getBoundingClientRect().height;
		if (before === null) el.removeAttribute('style');
		else el.setAttribute('style', before);
		return { top: p.top, bottom: p.bottom, height: p.height, natural, maxGap };
	});
}

/** 판 안 움직임(transition·animation)이 끝나고, 위끝이 두 번 잰 동안 같을 때까지 기다린 뒤 잰다 */
export async function settledPanel(sheet: Locator): Promise<Panel> {
	await expect(sheet).toBeVisible();
	await sheet.evaluate(async (el) => {
		for (let round = 0; round < 5; round += 1) {
			const running = document.getAnimations().filter((a) => {
				const t = (a.effect as KeyframeEffect | null)?.target;
				if (!(t instanceof Element)) return false;
				if (!(el.contains(t) || t.contains(el))) return false;
				const end = a.effect?.getComputedTiming().endTime;
				return a.playState === 'running' && end !== Infinity;
			});
			if (running.length === 0) break;
			await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
		}
		await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
	});
	let prev = '';
	await expect
		.poll(async () => {
			const b = await panelOf(sheet);
			const key = `${b.top.toFixed(1)}:${b.bottom.toFixed(1)}`;
			const same = key === prev;
			prev = key;
			return same;
		})
		.toBe(true);
	return panelOf(sheet);
}

// ----- 상자 -----

export type Box = { x: number; y: number; width: number; height: number };

export async function boxOf(l: Locator): Promise<Box> {
	const b = await l.boundingBox();
	if (!b) throw new Error('상자가 없다');
	return b;
}

export const centerOf = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
