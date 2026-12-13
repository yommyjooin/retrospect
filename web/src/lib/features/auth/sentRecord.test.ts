import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSent, recallSent, rememberSent } from './sentRecord';

describe('받은 기록(#290, flows 4 Q4-12 C)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		forgetSent();
	});
	afterEach(() => vi.useRealTimers());

	it('같은 번호로 3분 안이면 남은 초를 돌려준다', () => {
		rememberSent('01012345678', 180, false);
		vi.advanceTimersByTime(100_000);
		const r = recallSent('01012345678');
		expect(r?.failed).toBe(false);
		expect(r?.remainingSec).toBeGreaterThan(79);
		expect(r?.remainingSec).toBeLessThanOrEqual(80);
	});

	it('3분이 지나면 기록이 없다', () => {
		rememberSent('01012345678', 180, false);
		vi.advanceTimersByTime(180_000);
		expect(recallSent('01012345678')).toBeNull();
	});

	it('다른 번호는 기록이 없고, 새로 받으면 앞 기록을 덮는다', () => {
		rememberSent('01012345678', 180, false);
		expect(recallSent('01098765432')).toBeNull();
		rememberSent('01098765432', 180, true);
		expect(recallSent('01012345678')).toBeNull();
		expect(recallSent('01098765432')?.failed).toBe(true);
	});

	it('번호 원문을 기록에 두지 않는다', () => {
		rememberSent('01012345678', 180, false);
		expect(JSON.stringify(recallSent('01012345678'))).not.toContain('0101234');
	});
});
