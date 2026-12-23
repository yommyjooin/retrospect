// 창밖 보조 계산(#714 F3): 다음에 바뀔 때, 눈 한 알의 움직임, 3월 "가끔". 시각·월 판정은 인수 테스트(tests/acceptance/feedback-714-scene)가 본다.
import { describe, expect, it } from 'vitest';
import { FLAKES, flakeAt, nextWindowChange, SOMETIMES_CYCLE_MS, SOMETIMES_ON_MS, snowFalling } from './window-view';

const local = (h: number, mi = 0, d = 5, mo = 0) => new Date(2027, mo, d, h, mi, 0, 0);

describe('nextWindowChange', () => {
	it('시각대 경계(5·8·16·19시)와 자정 중 다음 정각이다', () => {
		expect(nextWindowChange(local(4, 59)).getHours()).toBe(5);
		expect(nextWindowChange(local(5, 0)).getHours()).toBe(8);
		expect(nextWindowChange(local(7, 59)).getHours()).toBe(8);
		expect(nextWindowChange(local(12)).getHours()).toBe(16);
		expect(nextWindowChange(local(18, 30)).getHours()).toBe(19);
		expect(nextWindowChange(local(23, 59))).toEqual(local(0, 0, 6));
	});

	it('항상 지금보다 뒤다(정각 1ms 전·정각)', () => {
		const before = new Date(2027, 0, 5, 7, 59, 59, 999);
		expect(nextWindowChange(before).getTime()).toBeGreaterThan(before.getTime());
		const at = local(8);
		expect(nextWindowChange(at).getTime()).toBeGreaterThan(at.getTime());
	});

	it('달이 바뀌는 자정에 깬다', () => {
		expect(nextWindowChange(new Date(2027, 1, 28, 23, 0))).toEqual(new Date(2027, 2, 1, 0, 0));
	});
});

describe('snow', () => {
	it('눈 한 알은 위에서 아래로 내려가 0–1을 돈다', () => {
		const f = FLAKES[0]!;
		const a = flakeAt(f, 0);
		const b = flakeAt(f, 1000);
		expect(b.y).not.toBe(a.y);
		for (const t of [0, 500, 12_345, 600_000]) {
			const p = flakeAt(f, t);
			expect(p.x).toBeGreaterThan(0);
			expect(p.x).toBeLessThan(1);
			expect(p.y).toBeGreaterThanOrEqual(0);
			expect(p.y).toBeLessThan(1);
		}
	});

	it('같은 시각이면 같은 자리다(난수 없음)', () => {
		expect(flakeAt(FLAKES[3]!, 4321)).toEqual(flakeAt(FLAKES[3]!, 4321));
	});

	it('내림은 늘, 없음은 안, 가끔은 한 주기의 앞 20초만 내린다', () => {
		expect(snowFalling('falls', 123_456)).toBe(true);
		expect(snowFalling('none', 0)).toBe(false);
		expect(snowFalling('sometimes', 0)).toBe(true);
		expect(snowFalling('sometimes', SOMETIMES_ON_MS - 1)).toBe(true);
		expect(snowFalling('sometimes', SOMETIMES_ON_MS)).toBe(false);
		expect(snowFalling('sometimes', SOMETIMES_CYCLE_MS)).toBe(true);
	});
});
