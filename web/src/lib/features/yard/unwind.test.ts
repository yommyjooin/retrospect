import { describe, expect, it, vi } from 'vitest';
import { Unwind } from './unwind';

const setup = () => {
	const go = vi.fn<(n: number) => void>();
	return { go, u: new Unwind(go) };
};

describe('Unwind', () => {
	it('도는 중에 같은 층을 다시 걷으라면 한 번만 간다', () => {
		const { go, u } = setup();
		const s = {};
		u.request(s, 2, 1, true);
		u.request(s, 2, 1, true);
		expect(go.mock.calls).toEqual([[1]]);
		u.arrived({}, 1, false);
		expect(go).toHaveBeenCalledTimes(1);
	});

	it('도는 중에 낮춘 목표는 도착한 뒤 남은 칸만 더 간다', () => {
		const { go, u } = setup();
		const s = {};
		u.request(s, 3, 2);
		u.request(s, 3, 0);
		expect(u.pending).toBe(true);
		expect(u.toYard).toBe(true);
		u.arrived({}, 2, true);
		expect(go.mock.calls).toEqual([[1], [2]]);
		u.arrived({}, 0, true);
		expect(u.toYard).toBe(false);
	});

	it('다시 로그인했으면 로그아웃 때문에 낮춘 목표로 더 가지 않는다', () => {
		const { go, u } = setup();
		const s = {};
		u.request(s, 2, 1, true);
		u.request(s, 2, 0, true);
		u.arrived({}, 1, true);
		expect(go).toHaveBeenCalledTimes(1);
	});

	it('기록 상태가 그대로면 기다리고, 가려던 곳보다 많으면 푼다', async () => {
		const { go, u } = setup();
		const s = {};
		const done = vi.fn();
		u.request(s, 2, 0);
		void u.settled().then(done);
		u.arrived(s, 2, true);
		await Promise.resolve();
		expect(done).not.toHaveBeenCalled();
		u.arrived({}, 3, true);
		await Promise.resolve();
		expect(done).toHaveBeenCalled();
		u.request({}, 3, 0);
		expect(go.mock.calls).toEqual([[2], [3]]);
	});

	it('남길 층이 지금 이상이면 아무것도 하지 않는다', () => {
		const { go, u } = setup();
		u.request({}, 1, 1);
		u.request({}, 0, -1);
		expect(go).not.toHaveBeenCalled();
	});
});
