import { describe, expect, it } from 'vitest';
import { isPersonIcon } from '#lib/scene/index.js';
import { anonymousOrnamentCount, nicknameSeed, randomFace, seatOrder } from './ornaments';

describe('얼굴 장식 자리 차례(#201)', () => {
	it('명단 순서와 상관없이 같은 차례', () => {
		const a = ['하늘', '털실', '몽글', '눈오리', '가람'].map((nickname) => ({
			nickname
		}));
		const b = [...a].reverse();
		expect(seatOrder(a)).toEqual(seatOrder(b));
	});
	it('씨앗은 닉네임마다 고정', () => {
		expect(nicknameSeed('털실')).toBe(nicknameSeed('털실'));
		expect(nicknameSeed('털실')).not.toBe(nicknameSeed('하늘'));
	});
});

describe('무작위 얼굴 장식(#201, Q7-15)', () => {
	it('사람 수를 15자리까지', () => {
		expect(anonymousOrnamentCount(0, 15)).toBe(0);
		expect(anonymousOrnamentCount(6, 15)).toBe(6);
		expect(anonymousOrnamentCount(40, 15)).toBe(15);
	});
	it('무작위 얼굴은 계약 아이콘 범위 안', () => {
		expect(isPersonIcon(randomFace(() => 0))).toBe(true);
		expect(isPersonIcon(randomFace(() => 0.999999))).toBe(true);
		for (let i = 0; i < 50; i++) expect(isPersonIcon(randomFace())).toBe(true);
	});
});
