// 남은 시간(web-client-parts.md 4-2·4-5 1·2). 시작점과 남은 초는 단조 시계 performance.now()로 잰다.
// 남은 초 = ceil(길이 − 지난 초), 0 아래면 0. 벽시계(Date.now)를 바꿔도 값이 같다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startDeadline } from '#lib/ui/time/deadline.js';

// 가짜 단조 시계: 가짜 타이머 시계를 따라가되, 벽시계 바꾸기(jumpWallClock)는 따라가지 않는다.
// frozen: 화면이 숨어 타이머가 멈춘 동안 단조 시계만 간 몫.
const START = new Date('2026-12-24T14:59:00Z').getTime();
let wallJump = 0;
let frozen = 0;
const perfNow = () => 1_000_000 + Date.now() - wallJump - START + frozen;
let visibility: DocumentVisibilityState = 'visible';

/** 단조 시계와 타이머를 함께 민다(화면이 보이는 동안). */
async function advance(ms: number) {
	await vi.advanceTimersByTimeAsync(ms);
}

/** 기기 벽시계만 바꾼다(사용자가 시각을 고침). */
function jumpWallClock(ms: number) {
	vi.setSystemTime(Date.now() + ms);
	wallJump += ms;
}

function setVisibility(v: DocumentVisibilityState) {
	visibility = v;
	document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
	wallJump = 0;
	frozen = 0;
	visibility = 'visible';
	vi.useFakeTimers({
		toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame']
	});
	vi.setSystemTime(START);
	vi.spyOn(performance, 'now').mockImplementation(perfNow);
	Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
	Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibility === 'hidden' });
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	Reflect.deleteProperty(document, 'visibilityState');
	Reflect.deleteProperty(document, 'hidden');
});

describe('startDeadline: 4-5 표 1', () => {
	it('180 seconds starts at 180 remaining', () => {
		const d = startDeadline(180);
		expect(d.remainingSec()).toBe(180);
		expect(d.expired()).toBe(false);
	});

	it('0.5 seconds later still shows 180 (ceil)', async () => {
		const d = startDeadline(180);
		await advance(500);
		expect(d.remainingSec()).toBe(180);
	});

	it('179.5 seconds later shows 1', async () => {
		const d = startDeadline(180);
		await advance(179_500);
		expect(d.remainingSec()).toBe(1);
		expect(d.expired()).toBe(false);
	});

	it('1 microsecond before the end is still 1 and not expired', async () => {
		const d = startDeadline(180);
		await advance(179_999);
		frozen += 0.999; // 180초 − 1µs
		expect(d.remainingSec()).toBe(1);
		expect(d.expired()).toBe(false);
	});

	it('exactly 180 seconds later is 0, expired, and onExpire fired once', async () => {
		const d = startDeadline(180);
		const cb = vi.fn();
		d.onExpire(cb);
		await advance(180_000);
		expect(d.remainingSec()).toBe(0);
		expect(d.expired()).toBe(true);
		expect(cb).toHaveBeenCalledTimes(1);
	});

	it('onExpire is not called before the end', async () => {
		const d = startDeadline(180);
		const cb = vi.fn();
		d.onExpire(cb);
		await advance(179_000);
		expect(cb).not.toHaveBeenCalled();
	});

	it('never goes below zero and onExpire never fires twice', async () => {
		const d = startDeadline(60);
		const cb = vi.fn();
		d.onExpire(cb);
		await advance(60_000);
		await advance(3_600_000);
		expect(d.remainingSec()).toBe(0);
		expect(cb).toHaveBeenCalledTimes(1);
	});

	it('moving the wall clock 1 hour ahead does not change the remaining time', async () => {
		const d = startDeadline(180);
		await advance(10_000);
		const before = d.remainingSec();
		jumpWallClock(3_600_000);
		expect(d.remainingSec()).toBe(before);
		expect(before).toBe(170);
		expect(d.expired()).toBe(false);
	});

	it('moving the wall clock back a day does not change the remaining time', async () => {
		const d = startDeadline(180);
		await advance(30_000);
		jumpWallClock(-86_400_000);
		expect(d.remainingSec()).toBe(150);
	});

	it('wall clock jump alone never fires onExpire', async () => {
		const d = startDeadline(60);
		const cb = vi.fn();
		d.onExpire(cb);
		jumpWallClock(3_600_000);
		await vi.advanceTimersByTimeAsync(0);
		expect(cb).not.toHaveBeenCalled();
		expect(d.expired()).toBe(false);
	});

	it('uses the duration it is given (Retry-After 42), not a fixed number', async () => {
		const d = startDeadline(42);
		expect(d.remainingSec()).toBe(42);
		await advance(41_001);
		expect(d.remainingSec()).toBe(1);
		await advance(999);
		expect(d.remainingSec()).toBe(0);
	});

	it('zero length is already expired', () => {
		const d = startDeadline(0);
		expect(d.remainingSec()).toBe(0);
		expect(d.expired()).toBe(true);
	});

	it('two deadlines run independently', async () => {
		const otp = startDeadline(180);
		await advance(20_000);
		const resend = startDeadline(60);
		await advance(10_000);
		expect(otp.remainingSec()).toBe(150);
		expect(resend.remainingSec()).toBe(50);
	});
});

describe('startDeadline: 4-5 표 2(숨김 → 다시 보임)', () => {
	it('hidden for 200 seconds then visible expires right away and fires onExpire once', async () => {
		const d = startDeadline(180);
		const cb = vi.fn();
		d.onExpire(cb);
		await advance(5_000);
		setVisibility('hidden');
		// 숨은 동안 타이머는 돌지 않는다(브라우저가 멈춤). 단조 시계만 200초 간다.
		frozen += 200_000;
		expect(cb).not.toHaveBeenCalled();
		setVisibility('visible');
		await Promise.resolve();
		expect(cb).toHaveBeenCalledTimes(1);
		expect(d.expired()).toBe(true);
		expect(d.remainingSec()).toBe(0);
		// 뒤늦게 밀린 타이머가 돌아도 두 번 부르지 않는다.
		await vi.advanceTimersByTimeAsync(300_000);
		expect(cb).toHaveBeenCalledTimes(1);
	});

	it('hidden for less than the remaining time then visible does not expire', async () => {
		const d = startDeadline(180);
		const cb = vi.fn();
		d.onExpire(cb);
		setVisibility('hidden');
		frozen += 100_000;
		setVisibility('visible');
		await Promise.resolve();
		expect(cb).not.toHaveBeenCalled();
		expect(d.remainingSec()).toBe(80);
	});
});
