// Countdown(web-client-parts.md 4-1·4-3·4-5 3, flow-01-entry.md "인증번호 시간과 429").
// m:ss 글자, 클래스 .num(본문체 700 + tabular-nums), 1초마다 다시 그림, 실시간 알림 영역 밖.
import { flushSync } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Countdown from '#lib/ui/time/Countdown.svelte';
import { startDeadline } from '#lib/ui/time/deadline.js';
import { cleanupStages, fontLoaded, paperStage, smallText } from './helpers';

const perfNow = () => 5_000 + Date.now();

async function advance(ms: number) {
	await vi.advanceTimersByTimeAsync(ms);
	flushSync();
}

beforeEach(() => {
	vi.useFakeTimers({
		now: 0,
		toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame']
	});
	vi.spyOn(performance, 'now').mockImplementation(perfNow);
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	cleanupStages();
});

async function mount(sec: number) {
	const target = paperStage();
	const deadline = startDeadline(sec);
	const r = await render(Countdown, { props: { deadline }, target });
	flushSync();
	return { ...r, target };
}

const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, '');

describe('Countdown 글자', () => {
	it.each([
		['three_minutes', 180, '3:00'],
		['forty_two', 42, '0:42'],
		['sixty_one', 61, '1:01'],
		['ten_minutes', 600, '10:00'],
		['zero', 0, '0:00']
	])('%s shows m:ss', async (_id, sec, want) => {
		const { target } = await mount(sec);
		expect(text(target)).toContain(want);
	});

	it('redraws every second: 3:00 then 2:59 after one second', async () => {
		const { target } = await mount(180);
		expect(text(target)).toContain('3:00');
		await advance(500);
		expect(text(target)).toContain('3:00');
		await advance(500);
		expect(text(target)).toContain('2:59');
	});

	it('stops at 0:00 and never shows a negative time', async () => {
		const { target } = await mount(2);
		await advance(2_000);
		expect(text(target)).toContain('0:00');
		await advance(10_000);
		expect(text(target)).toContain('0:00');
		expect(text(target)).not.toContain('-');
	});
});

describe('Countdown 모양과 접근성', () => {
	it('the time has class .num with tabular-nums and weight 700', async () => {
		const { target } = await mount(180);
		const num = target.querySelector<HTMLElement>('.num');
		expect(num).not.toBeNull();
		expect(num!.textContent).toContain('3:00');
		const cs = getComputedStyle(num!);
		expect(cs.fontVariantNumeric).toContain('tabular-nums');
		expect(cs.fontWeight).toBe('700');
	});

	it('the width does not change when seconds change (1:11 then 1:00)', async () => {
		const { target } = await mount(71);
		const num = target.querySelector<HTMLElement>('.num')!;
		// 잴 때와 다시 잴 때 같은 글꼴(.num = 본문체 700)이어야 한다. 웹 글꼴이 늦게 오면 그 사이 글꼴이 바뀐다(#110).
		expect(await fontLoaded(num, '0123456789:')).toBe(true);
		const w1 = num.getBoundingClientRect().width;
		await advance(11_000);
		expect(num.textContent).toContain('1:00');
		expect(Math.abs(num.getBoundingClientRect().width - w1)).toBeLessThan(0.5);
	});

	it('is not inside a live region (remaining seconds are not announced)', async () => {
		const { target } = await mount(180);
		const num = target.querySelector<HTMLElement>('.num')!;
		const live = num.closest('[aria-live]:not([aria-live="off"]), [role=status], [role=alert], [role=log], [role=marquee]');
		expect(live).toBeNull();
	});

	it('text is at least 13px', async () => {
		const { target } = await mount(180);
		expect(smallText(target)).toEqual([]);
	});

	it('draws no progress bar', async () => {
		const { target } = await mount(180);
		expect(target.querySelector('progress, [role=progressbar], meter')).toBeNull();
	});
});
