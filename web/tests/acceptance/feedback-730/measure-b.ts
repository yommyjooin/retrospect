// #730 B 묶음(3b-1·4A·8B·2A·14)이 함께 쓰는 재기 손잡이. 구현의 클래스 이름을 가정하지 않는다.
// 글 상자는 Range(글자 칸), 그림은 img·svg·canvas·role=img·배경 그림, 보이는 면은 테두리가 있는 가장 작은 요소로 잰다.
// 재는 법은 README "B 묶음 재는 법".
import type { Locator } from '@playwright/test';
import type { Box } from './helpers';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const centerY = (b: Box) => b.y + b.height / 2;
export const centerX = (b: Box) => b.x + b.width / 2;
export const right = (b: Box) => b.x + b.width;
export const bottom = (b: Box) => b.y + b.height;

/** 시트·화면의 움직임(끝이 있는 애니메이션)이 끝나고 두 프레임 지날 때까지 */
export async function settleAnimations(l: Locator): Promise<void> {
	await l.evaluate(async () => {
		for (let round = 0; round < 5; round += 1) {
			const running = document
				.getAnimations()
				.filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity);
			if (running.length === 0) break;
			await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
		}
		await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
	});
}

export interface IconAndText {
	/** 단추 안 그림들(8–40px, svg 안의 조각은 세지 않는다) */
	pictures: Box[];
	/** 보이는 글자(aria-hidden 밖 글 마디)의 Range 상자 합 */
	text: Box;
	/** 보이는 글자 */
	label: string;
	/** 글자를 품은 요소의 글자 크기·굵기 */
	fontSize: number;
	fontWeight: number;
	/** 글자를 품고 테두리가 있는 가장 작은 요소(단추 자신 포함). 없으면 null */
	face: { box: Box; border: number; color: string } | null;
	/** 단추(누르는 영역) 상자 */
	button: Box;
}

/** 글자 곁 그림이 있는 단추를 잰다 */
export async function iconAndText(button: Locator): Promise<IconAndText> {
	return button.evaluate((btn) => {
		const toBox = (r: DOMRect) => ({ x: r.left, y: r.top, width: r.width, height: r.height });
		const isPicture = (e: Element) => {
			if (e.parentElement?.closest('svg')) return false;
			if (e.matches('img, canvas, svg')) return true;
			if (e.getAttribute('role') === 'img') return true;
			const bg = getComputedStyle(e).backgroundImage;
			return bg !== 'none' && bg !== '' && !bg.startsWith('linear-gradient') && !bg.startsWith('radial-gradient');
		};
		const pictures = [btn, ...Array.from(btn.querySelectorAll('*'))]
			.filter((e) => isPicture(e))
			.map((e) => e.getBoundingClientRect())
			.filter((r) => r.width >= 8 && r.height >= 8 && r.width <= 40 && r.height <= 40)
			.map(toBox);
		const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
		const nodes: Text[] = [];
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			const t = n as Text;
			if (!t.data.trim()) continue;
			if (t.parentElement?.closest('[aria-hidden="true"]')) continue;
			if (t.parentElement && getComputedStyle(t.parentElement).visibility === 'hidden') continue;
			nodes.push(t);
		}
		const first = nodes[0];
		if (!first) throw new Error('단추에 보이는 글자가 없다');
		let x0 = Infinity;
		let y0 = Infinity;
		let x1 = -Infinity;
		let y1 = -Infinity;
		for (const t of nodes) {
			const rg = document.createRange();
			rg.selectNodeContents(t);
			for (const r of Array.from(rg.getClientRects())) {
				if (r.width === 0) continue;
				x0 = Math.min(x0, r.left);
				y0 = Math.min(y0, r.top);
				x1 = Math.max(x1, r.right);
				y1 = Math.max(y1, r.bottom);
			}
		}
		const holder = first.parentElement ?? btn;
		const fs = getComputedStyle(holder);
		const containsText = (e: Element) => nodes.every((t) => e.contains(t));
		const bordered = [btn, ...Array.from(btn.querySelectorAll('*'))].filter((e) => {
			if (!containsText(e)) return false;
			const s = getComputedStyle(e);
			const w = Math.max(
				parseFloat(s.borderTopWidth) || 0,
				parseFloat(s.borderBottomWidth) || 0,
				parseFloat(s.borderLeftWidth) || 0,
				parseFloat(s.borderRightWidth) || 0
			);
			const transparent = /rgba\([^)]*,\s*0\)$/.test(s.borderTopColor) || s.borderTopColor === 'transparent';
			return w >= 1 && s.borderTopStyle !== 'none' && !transparent;
		});
		bordered.sort((a, b) => {
			const ra = a.getBoundingClientRect();
			const rb = b.getBoundingClientRect();
			return ra.width * ra.height - rb.width * rb.height;
		});
		const f = bordered[0];
		const face = f
			? {
					box: toBox(f.getBoundingClientRect()),
					border: parseFloat(getComputedStyle(f).borderTopWidth) || 0,
					color: getComputedStyle(f).borderTopColor
				}
			: null;
		return {
			pictures,
			text: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
			label: nodes
				.map((t) => t.data)
				.join('')
				.replace(/\s+/g, ' ')
				.trim(),
			fontSize: parseFloat(fs.fontSize),
			fontWeight: Number(fs.fontWeight),
			face,
			button: toBox(btn.getBoundingClientRect())
		};
	});
}

/** 페이지 안 한 CSS 변수의 rgb 값(요소 안에서 color로 풀어 본다) */
export async function tokenRgb(l: Locator, token: string): Promise<[number, number, number] | null> {
	return l.evaluate((el, tk) => {
		const probe = document.createElement('span');
		probe.style.color = `var(${tk})`;
		el.appendChild(probe);
		const c = getComputedStyle(probe).color;
		probe.remove();
		const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c);
		return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
	}, token);
}
