// Sheet 틀(web-client-parts.md 1-1·1-3, proto-yard.md "질문 시트 두 높이", system.md 6절).
// 끌기·뒤로 가기·움직임 줄이기는 데모 페이지 e2e(sheet.e2e.ts)가 본다.
// 무대 390×844. 공개 전 기본 위끝 = max(56, 844 − 620) = 224px. 공개 후(tall) = 844 × 15% = 126.6px.
import { flushSync } from 'svelte';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Sheet from '#lib/ui/sheet/Sheet.svelte';
import { cleanupStages, contrastViolations, html, smallText, smallTouchTargets, stage } from './helpers';

const H = 844;
const BASE = Math.max(56, H - 620);
const TALL = H * 0.15;

afterEach(() => {
	cleanupStages();
	document.querySelectorAll('[data-outside]').forEach((e) => e.remove());
});

type Props = { tall?: boolean; size?: 'base' | 'full'; onclose?: () => void };

async function mount(p: Props = {}) {
	const target = stage();
	const onclose = p.onclose ?? vi.fn();
	const r = await render(Sheet, {
		props: {
			title: '질문에 답하기',
			sizable: true,
			tall: p.tall ?? false,
			size: p.size ?? 'base',
			onclose,
			children: html('<ul><li><button type="button">올해 처음 해 본 것은?</button></li></ul>')
		},
		target
	});
	flushSync();
	const dialog = r.container.querySelector<HTMLElement>('[role=dialog]')!;
	return { ...r, dialog, onclose, target };
}

const top = (el: Element) => el.getBoundingClientRect().top;
const handleOf = (d: HTMLElement) =>
	[...d.querySelectorAll<HTMLButtonElement>('button')].find((b) => /크게 보기|원래 크기로/.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!;
const closeOf = (d: HTMLElement) =>
	[...d.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === '닫기')!;
const nameOf = (b: HTMLElement) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim();

describe('Sheet: 접근성(1-3 접근성)', () => {
	it('is a modal dialog named by its title', async () => {
		const { dialog } = await mount();
		expect(dialog).not.toBeNull();
		expect(dialog.getAttribute('aria-modal')).toBe('true');
		const labelled = dialog.getAttribute('aria-labelledby');
		const name = labelled ? document.getElementById(labelled)?.textContent?.trim() : dialog.getAttribute('aria-label');
		expect(name).toBe('질문에 답하기');
	});

	it('focuses the close button when opened', async () => {
		const { dialog } = await mount();
		await expect.poll(() => document.activeElement).toBe(closeOf(dialog));
	});

	it('tab order: handle, then close, then the list', async () => {
		const { dialog } = await mount();
		await expect.poll(() => document.activeElement).toBe(closeOf(dialog));
		await userEvent.tab({ shift: true });
		expect(document.activeElement).toBe(handleOf(dialog));
		await userEvent.tab();
		expect(document.activeElement).toBe(closeOf(dialog));
		await userEvent.tab();
		expect(document.activeElement?.textContent).toBe('올해 처음 해 본 것은?');
	});

	it('the screen behind is inert while the sheet is open', async () => {
		const outside = document.createElement('button');
		outside.textContent = '뒤 화면 버튼';
		outside.dataset.outside = '';
		document.body.prepend(outside);
		await mount();
		outside.focus();
		expect(document.activeElement).not.toBe(outside);
	});

	it('returns focus to the opener when it closes', async () => {
		const opener = document.createElement('button');
		opener.textContent = '트리: 질문 보기';
		opener.dataset.outside = '';
		document.body.prepend(opener);
		opener.focus();
		const r = await mount();
		await expect.poll(() => document.activeElement).not.toBe(opener);
		await r.unmount();
		await expect.poll(() => document.activeElement).toBe(opener);
	});
});

describe('Sheet: 두 높이(1-3 기본 높이·전체 화면·손잡이)', () => {
	it('pre-reveal base: top edge at max(56px, 100% − 620px)', async () => {
		const { dialog } = await mount();
		await expect.poll(() => top(dialog)).toBeCloseTo(BASE, 0);
	});

	it('post-reveal base (tall): top edge at 15%', async () => {
		const { dialog } = await mount({ tall: true });
		await expect.poll(() => top(dialog)).toBeCloseTo(TALL, 0);
	});

	it('opened at full: top edge at 0', async () => {
		const { dialog } = await mount({ size: 'full' });
		await expect.poll(() => top(dialog)).toBeCloseTo(0, 0);
	});

	it('keeps the 20px top corners at full size', async () => {
		const { dialog } = await mount({ size: 'full' });
		expect(getComputedStyle(dialog).borderTopLeftRadius).toBe('20px');
		expect(getComputedStyle(dialog).borderTopRightRadius).toBe('20px');
	});

	it('handle is a button of at least 96x48 with touch-action none, named 크게 보기 at base', async () => {
		const { dialog } = await mount();
		const h = handleOf(dialog);
		expect(h).toBeDefined();
		expect(h.tagName).toBe('BUTTON');
		const r = h.getBoundingClientRect();
		expect(r.width).toBeGreaterThanOrEqual(95.5);
		expect(r.height).toBeGreaterThanOrEqual(47.5);
		expect(getComputedStyle(h).touchAction).toBe('none');
		expect(nameOf(h)).toBe('크게 보기');
	});

	it('clicking the handle goes full and renames it 원래 크기로; again goes back to base', async () => {
		const { dialog } = await mount();
		await userEvent.click(handleOf(dialog));
		await expect.poll(() => top(dialog)).toBeCloseTo(0, 0);
		expect(nameOf(handleOf(dialog))).toBe('원래 크기로');
		await userEvent.click(handleOf(dialog));
		await expect.poll(() => top(dialog)).toBeCloseTo(BASE, 0);
		expect(nameOf(handleOf(dialog))).toBe('크게 보기');
	});

	it('Enter and Space on the handle toggle the height too', async () => {
		const { dialog } = await mount();
		handleOf(dialog).focus();
		await userEvent.keyboard('{Enter}');
		await expect.poll(() => top(dialog)).toBeCloseTo(0, 0);
		handleOf(dialog).focus();
		await userEvent.keyboard(' ');
		await expect.poll(() => top(dialog)).toBeCloseTo(BASE, 0);
	});

	it('changing height does not close the sheet', async () => {
		const { dialog, onclose } = await mount();
		await userEvent.click(handleOf(dialog));
		await userEvent.click(handleOf(dialog));
		expect(onclose).not.toHaveBeenCalled();
	});
});

describe('Sheet: 닫기(Esc·가림막·닫기 버튼)', () => {
	it.each([['base', 'base'], ['full', 'full']] as const)('Esc asks to close once at %s', async (_id, size) => {
		const { onclose } = await mount({ size });
		await userEvent.keyboard('{Escape}');
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it('the close button asks to close once', async () => {
		const { dialog, onclose } = await mount();
		await userEvent.click(closeOf(dialog));
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it('tapping the backdrop above the sheet asks to close once', async () => {
		const { onclose, dialog } = await mount();
		await expect.poll(() => top(dialog)).toBeCloseTo(BASE, 0);
		const backdrop = document.elementFromPoint(195, BASE / 2) as HTMLElement;
		expect(dialog.contains(backdrop)).toBe(false);
		const r = backdrop.getBoundingClientRect();
		await userEvent.click(backdrop, { position: { x: 195 - r.left, y: BASE / 2 - r.top } });
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it('tapping inside the sheet does not close it', async () => {
		const { dialog, onclose } = await mount();
		await userEvent.click(dialog.querySelector('li button')!);
		expect(onclose).not.toHaveBeenCalled();
	});
});

describe('Sheet: 키보드(1-3 키보드)', () => {
	it('the sheet bottom stays above the keyboard (--kb) and its height is at most visible − 56px', async () => {
		document.documentElement.style.setProperty('--kb', '300px');
		const { dialog } = await mount({ size: 'full' });
		await expect.poll(() => dialog.getBoundingClientRect().bottom).toBeLessThanOrEqual(H - 300 + 1);
		expect(dialog.getBoundingClientRect().height).toBeLessThanOrEqual(H - 300 - 56 + 1);
	});

	it('without a keyboard the sheet reaches the bottom', async () => {
		document.documentElement.style.setProperty('--kb', '0px');
		const { dialog } = await mount();
		await expect.poll(() => dialog.getBoundingClientRect().bottom).toBeCloseTo(H, 0);
	});
});

describe('Sheet: 크기와 대비(rules 1-3)', () => {
	it.each([['base', 'base'], ['full', 'full']] as const)('touch targets >= 48px and text >= 13px at %s', async (_id, size) => {
		const { dialog } = await mount({ size });
		await expect.poll(() => top(dialog)).toBeCloseTo(size === 'full' ? 0 : BASE, 0);
		expect(smallTouchTargets(dialog)).toEqual([]);
		expect(smallText(dialog)).toEqual([]);
	});

	it('the sheet passes AA contrast', async () => {
		const { dialog } = await mount();
		expect(await contrastViolations(dialog)).toEqual([]);
	});

	it('the title uses the sheet title role (700 18px)', async () => {
		const { dialog } = await mount();
		const title = [...dialog.querySelectorAll<HTMLElement>('*')].find((e) => e.childElementCount === 0 && e.textContent?.trim() === '질문에 답하기')!;
		expect(title).toBeDefined();
		expect(getComputedStyle(title).fontSize).toBe('18px');
		expect(getComputedStyle(title).fontWeight).toBe('700');
	});
});
