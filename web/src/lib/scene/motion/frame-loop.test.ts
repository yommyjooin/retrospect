// 움직임 시계(#714): requestAnimationFrame이 부를 때마다 지난 시간을 쌓고, 긴 틈(탭 복귀)은 100ms에서 자른다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFrameLoop, MAX_DT_MS } from './frame-loop';

let queue: Map<number, FrameRequestCallback>;
let next: number;
beforeEach(() => {
	queue = new Map();
	next = 1;
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
		queue.set(next, cb);
		return next++;
	});
	vi.stubGlobal('cancelAnimationFrame', (id: number) => queue.delete(id));
});
afterEach(() => vi.unstubAllGlobals());

/** 대기 중인 프레임을 시각 now에 한 번 부른다 */
function fire(now: number) {
	const [id, cb] = [...queue.entries()][0] ?? [];
	if (id === undefined || !cb) throw new Error('대기 중인 프레임이 없다');
	queue.delete(id);
	cb(now);
}

describe('createFrameLoop', () => {
	it('첫 프레임은 dt 0, 그 뒤는 지난 시간이다', () => {
		const seen: number[] = [];
		const loop = createFrameLoop((dt) => seen.push(dt));
		loop.start();
		fire(1000);
		fire(1016);
		fire(1033);
		expect(seen).toEqual([0, 16, 17]);
	});

	it('긴 틈은 상한에서 자른다(탭이 숨겨졌다 돌아와도 움직임이 건너뛰지 않는다)', () => {
		const seen: number[] = [];
		const loop = createFrameLoop((dt) => seen.push(dt));
		loop.start();
		fire(0);
		fire(60_000);
		expect(seen).toEqual([0, MAX_DT_MS]);
	});

	it('세우면 더 부르지 않고, 다시 시작하면 dt를 0부터 센다', () => {
		const seen: number[] = [];
		const loop = createFrameLoop((dt) => seen.push(dt));
		loop.start();
		fire(100);
		loop.stop();
		expect(loop.running).toBe(false);
		expect(queue.size).toBe(0);
		loop.start();
		fire(5000);
		expect(seen).toEqual([0, 0]);
	});

	it('start를 두 번 불러도 프레임 요청은 하나다', () => {
		const loop = createFrameLoop(() => {});
		loop.start();
		loop.start();
		expect(queue.size).toBe(1);
	});

	it('step 안에서 세울 수 있다', () => {
		let calls = 0;
		const loop = createFrameLoop(() => {
			calls += 1;
			loop.stop();
		});
		loop.start();
		fire(0);
		expect(calls).toBe(1);
		expect(queue.size).toBe(0);
	});
});
