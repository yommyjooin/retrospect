// 키보드 높이 --kb와 그것을 따르는 부품(web-client-ui.md 2-2·2-3, system.md 8-4).
// --kb = max(0, innerHeight − (visualViewport.height + visualViewport.offsetTop)), <html>에 적는다.
import { flushSync } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BottomAction from '#lib/ui/BottomAction.svelte';
import TabBar from '#lib/ui/TabBar.svelte';
import { watchKeyboard } from '#lib/ui/viewport.js';
import { cleanupStages, contrastViolations, html, isShown, smallText, smallTouchTargets, stage } from './helpers';

class FakeVisualViewport extends EventTarget {
	height = 844;
	offsetTop = 0;
	width = 390;
	offsetLeft = 0;
	pageTop = 0;
	pageLeft = 0;
	scale = 1;
	set(height: number, offsetTop = 0, type: 'resize' | 'scroll' = 'resize') {
		this.height = height;
		this.offsetTop = offsetTop;
		this.dispatchEvent(new Event(type));
	}
}

let vv: FakeVisualViewport;
let stops: (() => void)[] = [];

const kb = () => document.documentElement.style.getPropertyValue('--kb').trim() || getComputedStyle(document.documentElement).getPropertyValue('--kb').trim();

function watch() {
	const stop = watchKeyboard();
	stops.push(stop);
	return stop;
}

beforeEach(() => {
	vv = new FakeVisualViewport();
	vi.stubGlobal('visualViewport', vv);
	stops = [];
});

afterEach(() => {
	for (const s of stops) s();
	vi.unstubAllGlobals();
	cleanupStages();
});

describe('watchKeyboard: --kb 계산(2-2)', () => {
	it('no keyboard: --kb is 0px', () => {
		watch();
		expect(kb()).toBe('0px');
	});

	it('iOS keyboard: visual viewport shrinks to 508 → --kb 336px', () => {
		watch();
		vv.set(508);
		expect(kb()).toBe('336px');
	});

	it('page scrolled by focus (offsetTop 100) is subtracted: 408 + 100 → 336px', () => {
		watch();
		vv.set(408, 100, 'scroll');
		expect(kb()).toBe('336px');
	});

	it('never negative: a visual viewport taller than the layout gives 0px', () => {
		watch();
		vv.set(900);
		expect(kb()).toBe('0px');
	});

	it('layout that shrinks with the keyboard (Android, Capacitor) gives 0px', () => {
		vi.stubGlobal('innerHeight', 508);
		watch();
		vv.set(508);
		expect(kb()).toBe('0px');
	});

	it('keyboard closing returns --kb to 0px', () => {
		watch();
		vv.set(508);
		vv.set(844);
		expect(kb()).toBe('0px');
	});

	it('stops updating after the returned stop function is called', () => {
		const stop = watch();
		vv.set(508);
		stop();
		vv.set(844);
		expect(kb()).toBe('336px');
	});
});

describe('BottomAction: 키보드 위 12px(2-3)', () => {
	function fixedAncestor(el: Element): Element {
		for (let e: Element | null = el; e; e = e.parentElement) {
			const p = getComputedStyle(e).position;
			if (p === 'fixed' || p === 'sticky') return e;
		}
		throw new Error('BottomAction은 아래에 고정된 상자다');
	}

	it('sits 12px above the bottom when there is no keyboard', async () => {
		watch();
		const target = stage();
		const r = await render(BottomAction, { props: { children: html('<button type="button">인증번호 받기</button>') }, target });
		const box = fixedAncestor(r.container.querySelector('button')!).getBoundingClientRect();
		expect(Math.abs(innerHeight - box.bottom - 12)).toBeLessThan(1);
	});

	it('moves to 12px above the keyboard when --kb is 336px', async () => {
		watch();
		vv.set(508);
		const target = stage();
		const r = await render(BottomAction, { props: { children: html('<button type="button">인증번호 받기</button>') }, target });
		flushSync();
		const box = fixedAncestor(r.container.querySelector('button')!).getBoundingClientRect();
		expect(Math.abs(innerHeight - 336 - 12 - box.bottom)).toBeLessThan(1);
	});

	it('follows the keyboard when it opens after the screen is drawn', async () => {
		watch();
		const target = stage();
		const r = await render(BottomAction, { props: { children: html('<button type="button">확인</button>') }, target });
		vv.set(544);
		await expect
			.poll(() => innerHeight - fixedAncestor(r.container.querySelector('button')!).getBoundingClientRect().bottom)
			.toBeCloseTo(312, 0);
	});
});

describe('TabBar(2-3, rules 1-3)', () => {
	const items = [
		{ href: '/home', label: '아지트' },
		{ href: '/sky', label: '하늘' },
		{ href: '/more', label: '더보기' }
	];

	async function mountTabs(theme = 'theme-night') {
		const target = stage(`${theme} surface-theme`);
		return render(TabBar, { props: { items, current: '/home' }, target });
	}

	it('shows every tab label as a link', async () => {
		watch();
		const r = await mountTabs();
		for (const it of items) {
			const a = r.container.querySelector<HTMLAnchorElement>(`a[href="${it.href}"]`);
			expect(a?.textContent).toContain(it.label);
		}
	});

	it('marks the current tab with aria-current, not only color', async () => {
		watch();
		const r = await mountTabs();
		expect(r.container.querySelector('a[href="/home"]')?.getAttribute('aria-current')).toBe('page');
		expect(r.container.querySelector('a[href="/sky"]')?.hasAttribute('aria-current')).toBe(false);
	});

	it('every tab is at least 48x48px and labels at least 13px', async () => {
		watch();
		const r = await mountTabs();
		expect(smallTouchTargets(r.container)).toEqual([]);
		expect(smallText(r.container)).toEqual([]);
	});

	it.each([['night', 'theme-night'], ['fir', 'theme-fir']])('passes AA contrast on the %s theme', async (_id, theme) => {
		watch();
		const r = await mountTabs(theme);
		expect(await contrastViolations(r.container)).toEqual([]);
	});

	it('is visible without a keyboard and hidden while --kb > 0', async () => {
		watch();
		const r = await mountTabs();
		const nav = () => r.container.querySelector('a[href="/home"]');
		expect(isShown(nav())).toBe(true);
		vv.set(508);
		await expect.poll(() => isShown(nav())).toBe(false);
		vv.set(844);
		await expect.poll(() => isShown(nav())).toBe(true);
	});
});
