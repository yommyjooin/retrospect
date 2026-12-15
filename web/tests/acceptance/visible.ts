// "정말 보인다" 검사(이슈 #309). Playwright `toBeVisible`은 요소 상자의 크기와 visibility만 본다.
// 조상의 overflow에 잘리거나(#260 반려: 높이 0인 장면 안의 말풍선) 다른 요소에 덮인 것은 보지 못한다.
// 이 검사는 화면 글의 줄마다 점 셋을 잡아, 그 점이 뷰포트 안이고, 잘라 내는 조상의 안쪽이고,
// `document.elementFromPoint`가 그 요소나 그 자손을 돌려주는지 본다. 공용 도우미라 흐름 폴더 밖에 둔다.
//
// 잡는 것: 뷰포트 밖, overflow 조상에 잘림, 다른 요소에 덮임, 조상까지 곱한 opacity가 낮음.
// 대상이나 조상의 clip-path로 잘린 점은 elementFromPoint(hit-test)가 그 요소를 돌려주지 않아 잡힌다.
//
// 한계(알고 쓴다):
// - 덮은 요소가 `pointer-events: none`이면 elementFromPoint가 그것을 건너뛴다. 그런 덮개(장식 층 등)는 보지 못한다.
// - 글자 색은 보지 않는다. `color: transparent`와 글자·배경이 같은 색은 통과한다. 대비는 axe `color-contrast`로 본다.
// - `filter`(blur, brightness(0) 등)와 mask로 흐리거나 지운 것은 보지 않는다.
// - canvas 그림 위의 겹침은 보지 않는다. canvas는 요소 하나라 그 안의 그림을 나누지 못한다.
// - 대상 요소와 그 자손은 검사하는 동안만 `pointer-events: auto`로 둔다(누름이 아래로 지나가는 말풍선도 잴 수 있게). 같은 동기 실행 안에서 되돌린다.
import { expect, type Locator } from '@playwright/test';

export interface ReallyVisibleOptions {
	/** 재시도 한도(ms). 애니메이션 중 순간 실패를 넘긴다. */
	timeout?: number;
	/** 요소 상자 넓이 중 잘리지 않고 보여야 하는 몫(0–1). 기본 0.5 */
	minVisibleShare?: number;
	/** 조상까지 곱한 opacity의 최소값. 기본 0.2 */
	minOpacity?: number;
}

interface ProbeArgs {
	minVisibleShare: number;
	minOpacity: number;
}

/**
 * 요소가 정말 보이면 null, 아니면 무엇이 막았는지 적은 문장.
 * 요소가 하나로 정해지지 않으면 그것도 문장으로 돌려준다.
 */
export async function reallyVisibleProblem(
	locator: Locator,
	options: Pick<ReallyVisibleOptions, 'minVisibleShare' | 'minOpacity'> = {}
): Promise<string | null> {
	const count = await locator.count();
	if (count !== 1) return `요소가 하나가 아니다: ${count}개`;
	const args: ProbeArgs = {
		minVisibleShare: options.minVisibleShare ?? 0.5,
		minOpacity: options.minOpacity ?? 0.2
	};
	try {
		return await locator.evaluate(probe, args, { timeout: 2_000 });
	} catch (e) {
		return `검사를 실행하지 못했다: ${(e as Error).message.split('\n')[0]}`;
	}
}

/** 정말 보일 때까지 기다린다(expect.poll). 실패 메시지에 막은 것(잘린 조상, 덮은 요소)이 들어간다. */
export async function expectReallyVisible(locator: Locator, options: ReallyVisibleOptions = {}): Promise<void> {
	const { timeout = 5_000, ...rest } = options;
	await expect
		.poll(() => reallyVisibleProblem(locator, rest), {
			timeout,
			message: `정말 보여야 한다: ${locator.toString()}`
		})
		.toBeNull();
}

/** 브라우저 안에서 도는 검사. 밖의 이름을 쓰지 않는다(직렬화되어 넘어간다). */
function probe(el: Element, args: ProbeArgs): string | null {
	type Box = { left: number; top: number; right: number; bottom: number };
	const describe = (n: Element | null): string => {
		if (!n) return '(없음)';
		const tag = n.tagName.toLowerCase();
		const id = n.id ? `#${n.id}` : '';
		const cls =
			typeof n.className === 'string' && n.className.trim()
				? '.' + n.className.trim().split(/\s+/).slice(0, 3).join('.')
				: '';
		const label = n.getAttribute('aria-label');
		const text = (n.textContent ?? '').trim().slice(0, 30);
		return `<${tag}${id}${cls}>${label ? ` aria-label="${label.slice(0, 30)}"` : ''}${text ? ` "${text}"` : ''}`;
	};
	const fmt = (b: Box) =>
		`(${Math.round(b.left)},${Math.round(b.top)})-(${Math.round(b.right)},${Math.round(b.bottom)})`;
	const intersect = (a: Box, b: Box): Box => ({
		left: Math.max(a.left, b.left),
		top: Math.max(a.top, b.top),
		right: Math.min(a.right, b.right),
		bottom: Math.min(a.bottom, b.bottom)
	});
	const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
	const inside = (b: Box, x: number, y: number) => x >= b.left && x < b.right && y >= b.top && y < b.bottom;

	const problems: string[] = [];
	const style = getComputedStyle(el);
	if (style.visibility !== 'visible') problems.push(`visibility: ${style.visibility}`);

	let opacity = 1;
	for (let n: Element | null = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
	if (opacity < args.minOpacity) problems.push(`조상까지 곱한 opacity ${opacity.toFixed(2)} < ${args.minOpacity}`);

	const r = el.getBoundingClientRect();
	const rect: Box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
	if (r.width <= 0 || r.height <= 0) {
		problems.push(`요소 크기가 0이다: ${r.width}x${r.height}`);
		return problems.join('; ');
	}

	// 잘라 내는 상자: 뷰포트 + overflow가 visible이 아닌 조상(포함 블록 사슬을 따른다)
	const viewport: Box = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
	let clip: Box = intersect(rect, viewport);
	if (area(clip) <= 0) problems.push(`뷰포트 밖이다: 요소 ${fmt(rect)}, 뷰포트 ${fmt(viewport)}`);
	const clippers: string[] = [];
	const makesContainingBlock = (s: CSSStyleDeclaration) =>
		s.position !== 'static' || s.transform !== 'none' || s.filter !== 'none' || /paint|layout|strict|content/.test(s.contain);
	let position = style.position;
	for (let n: Element | null = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
		if (position === 'fixed') break;
		const s = getComputedStyle(n);
		if (position === 'absolute' && !makesContainingBlock(s)) continue;
		const clips = s.overflowX !== 'visible' || s.overflowY !== 'visible';
		if (clips) {
			const b = n.getBoundingClientRect();
			const he = n as HTMLElement;
			const pad: Box = {
				left: b.left + he.clientLeft,
				top: b.top + he.clientTop,
				right: b.left + he.clientLeft + he.clientWidth,
				bottom: b.top + he.clientTop + he.clientHeight
			};
			const next = intersect(clip, pad);
			if (area(next) < area(clip) - 0.5) {
				clippers.push(`${describe(n)} overflow ${s.overflowX}/${s.overflowY} 안쪽 ${fmt(pad)} (${Math.round(pad.right - pad.left)}x${Math.round(pad.bottom - pad.top)})`);
			}
			clip = next;
		}
		position = s.position;
	}
	const share = area(clip) / area(rect);
	if (share < args.minVisibleShare) {
		problems.push(
			`보이는 넓이가 ${(share * 100).toFixed(0)}%다(요소 ${fmt(rect)})` +
				(clippers.length ? `. 잘라 낸 조상: ${clippers.join(' > ')}` : '')
		);
	}

	// 잴 점: 글 줄마다 25%·50%·75% 세 점. 글이 없으면 요소 상자에서 같은 세 점
	const lines: Box[] = [];
	const range = document.createRange();
	range.selectNodeContents(el);
	for (const lr of Array.from(range.getClientRects())) {
		if (lr.width > 1 && lr.height > 1) lines.push({ left: lr.left, top: lr.top, right: lr.right, bottom: lr.bottom });
	}
	if (lines.length === 0) lines.push(rect);
	const points: [number, number][] = [];
	for (const b of lines) {
		const y = (b.top + b.bottom) / 2;
		for (const f of [0.25, 0.5, 0.75]) points.push([b.left + (b.right - b.left) * f, y]);
	}

	const touched: { node: HTMLElement | SVGElement; value: string; priority: string }[] = [];
	const lift = (node: Element) => {
		if (!(node instanceof HTMLElement || node instanceof SVGElement)) return;
		touched.push({
			node,
			value: node.style.getPropertyValue('pointer-events'),
			priority: node.style.getPropertyPriority('pointer-events')
		});
		node.style.setProperty('pointer-events', 'auto', 'important');
	};
	lift(el);
	el.querySelectorAll('*').forEach(lift);
	try {
		for (const [x, y] of points) {
			if (!inside(clip, x, y)) {
				problems.push(`점 (${Math.round(x)},${Math.round(y)})이 잘린 상자 ${fmt(clip)} 밖이다` + (clippers.length ? `. 잘라 낸 조상: ${clippers.join(' > ')}` : ''));
				break;
			}
			const hit = document.elementFromPoint(x, y);
			if (!hit || !(hit === el || el.contains(hit))) {
				problems.push(`점 (${Math.round(x)},${Math.round(y)})을 다른 요소가 덮는다: ${describe(hit)}`);
				break;
			}
		}
	} finally {
		for (const t of touched) {
			if (t.value) t.node.style.setProperty('pointer-events', t.value, t.priority);
			else t.node.style.removeProperty('pointer-events');
		}
	}
	return problems.length ? `${describe(el)}: ${problems.join('; ')}` : null;
}
