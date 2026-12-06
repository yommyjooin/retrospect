// 인수 테스트 공용 도구(브라우저 안에서 돈다). 실제 렌더를 잰다.
import axe from 'axe-core';
import { createRawSnippet, type Snippet } from 'svelte';

/** 고정 크기 무대. 부품이 position:fixed든 absolute든 같은 390×844 안에 놓인다. */
export function stage(className = 'theme-night surface-theme'): HTMLElement {
	const host = document.createElement('div');
	host.className = className;
	host.style.cssText = 'position:fixed;inset:0;';
	document.body.append(host);
	return host;
}

/** 종이 위(시트·폼 바탕) 무대. */
export function paperStage(theme = 'theme-night'): HTMLElement {
	const host = stage(`${theme} surface-paper`);
	host.style.background = 'var(--paper)';
	host.style.color = 'var(--tx)';
	return host;
}

export function cleanupStages(): void {
	for (const el of document.body.querySelectorAll(':scope > div[style*="position: fixed"]')) {
		el.remove();
	}
	document.documentElement.style.removeProperty('--kb');
}

/** HTML 조각을 Svelte 스니펫으로(children 자리에 넣는다). */
export function html(markup: string): Snippet {
	return createRawSnippet(() => ({ render: () => markup }));
}

const TOUCH =
	'button, a[href], input, textarea, select, [role=button], [role=tab], [tabindex="0"]';

/** web-client-rules.md 1-3: 보이는 누르는 것은 48×48px 이상. 걸린 것의 설명을 돌려준다. */
export function smallTouchTargets(root: ParentNode = document): string[] {
	const out: string[] = [];
	for (const el of root.querySelectorAll<HTMLElement>(TOUCH)) {
		const r = el.getBoundingClientRect();
		const cs = getComputedStyle(el);
		if (!r.width || cs.visibility === 'hidden' || el.closest('[aria-hidden=true]')) continue;
		if (r.width < 47.5 || r.height < 47.5) {
			const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim();
			out.push(`${name.slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`);
		}
	}
	return out;
}

/** 보이는 글이 13px 미만이거나, 입력칸이 16px 미만인 것. */
export function smallText(root: Element = document.body): string[] {
	const out: string[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		const text = n.textContent?.trim() ?? '';
		const el = n.parentElement;
		if (!text || !el || el.closest('svg,[aria-hidden=true]')) continue;
		const cs = getComputedStyle(el);
		if (cs.visibility === 'hidden' || cs.display === 'none') continue;
		const fs = parseFloat(cs.fontSize);
		if (fs < 12.95) out.push(`${text.slice(0, 15)} ${fs}px`);
	}
	for (const el of root.querySelectorAll<HTMLElement>('input, textarea, select')) {
		const fs = parseFloat(getComputedStyle(el).fontSize);
		if (fs < 15.95) out.push(`<${el.tagName.toLowerCase()}> ${fs}px`);
	}
	return out;
}

/** axe color-contrast(wcag2aa) 위반. 대상 요소 설명 목록. */
export async function contrastViolations(root: Element): Promise<string[]> {
	const res = await axe.run(root, {
		runOnly: { type: 'rule', values: ['color-contrast'] },
		resultTypes: ['violations']
	});
	return res.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 80)}`));
}

/** 보이는지: 화면 안에 있고 display·visibility로 숨지 않았다. */
export function isShown(el: Element | null): boolean {
	if (!el) return false;
	const r = el.getBoundingClientRect();
	const cs = getComputedStyle(el);
	if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
	if (r.width === 0 || r.height === 0) return false;
	return r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0;
}

/**
 * el이 쓰는 웹 글꼴을 el의 글자(와 extra)에 대해 실제로 내려받을 때까지 기다린다(#110).
 * 글꼴이 늦게 올라오면 잰 뒤에 대체 글꼴에서 웹 글꼴로 바뀌어 폭이 달라진다.
 * 기다린 뒤, 첫 글꼴 이름(예: Gothic A1)의 같은 굵기 face가 실제로 loaded인지 돌려준다.
 * fake timers와 함께 써도 된다(글꼴 로딩은 타이머가 아니라 네트워크·Promise로 끝난다).
 */
export async function fontLoaded(el: Element, extra = ''): Promise<boolean> {
	const cs = getComputedStyle(el);
	const text = (el.textContent ?? '') + extra;
	// cs.font(축약형)는 font-variant-numeric 같은 값이 섞이면 빈 문자열이라 직접 만든다.
	const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
	await document.fonts.load(font, text);
	const family = (cs.fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '');
	const weight = cs.fontWeight;
	const faces = [...document.fonts].filter(
		(f) => f.family.replace(/^["']|["']$/g, '') === family && f.weight === weight
	);
	return faces.some((f) => f.status === 'loaded') && document.fonts.check(font, text);
}

export const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
