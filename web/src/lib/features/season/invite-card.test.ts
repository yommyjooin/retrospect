// 초대장 카드(#737): 줄 나누기와 카드에 쓰는 값. 캔버스 그리기는 e2e가 본다.
import { describe, expect, it } from 'vitest';
import { cardPlan, wrapText } from './invite-card';

/** 글자 하나 10px */
const ctx = { measureText: (s: string) => ({ width: [...s].length * 10 }) as TextMetrics };

describe('wrapText', () => {
	it('띄어쓴 자리에서 먼저 끊는다', () => {
		expect(wrapText(ctx, '질문에 답을 남기고, 함께 돌아봐요', 120, 3)).toEqual(['질문에 답을 남기고,', '함께 돌아봐요']);
	});
	it('낱말이 폭보다 길면 글자 사이에서 끊는다', () => {
		expect(wrapText(ctx, 'abcdefghij', 40, 5)).toEqual(['abcd', 'efgh', 'ij']);
	});
	it('줄 수를 넘으면 마지막 줄 끝을 …로 줄이고, 폭 안에 든다', () => {
		const lines = wrapText(ctx, 'a'.repeat(100), 100, 3);
		expect(lines).toHaveLength(3);
		expect(lines[2]?.endsWith('…')).toBe(true);
		for (const l of lines) expect(ctx.measureText(l).width).toBeLessThanOrEqual(100);
	});
});

describe('cardPlan', () => {
	const base = { title: '두근두근 크리스마스', revealAt: '2026-12-25T10:00:00Z', closed: false, now: Date.parse('2026-12-24T03:00:00Z') };
	it('공개 전: 날짜 줄과 접근 이름', () => {
		const p = cardPlan({ ...base, sender: { nickname: '병아리', icon: null } });
		expect(p.hasCard).toBe(true);
		expect(p.dateLine).toBe('12월 25일에 함께 열어요');
		expect(p.alt).toBe('병아리님의 초대장. 두근두근 크리스마스. 12월 25일 공개.');
		expect(p.stamp).toEqual(['12월', '2026']);
	});
	it('보내는 사람 없음: 접근 이름이 초대장.으로 시작', () => {
		expect(cardPlan({ ...base, sender: null }).alt).toBe('초대장. 두근두근 크리스마스. 12월 25일 공개.');
	});
	it('공개 후: 날짜 줄을 그리지 않고 접근 이름에 공개.가 없다', () => {
		const p = cardPlan({ ...base, sender: null, now: Date.parse('2026-12-26T00:00:00Z') });
		expect(p.showDate).toBe(false);
		expect(p.alt).not.toContain('공개.');
	});
	it('닫힌 시즌은 카드가 없다', () => {
		expect(cardPlan({ ...base, closed: true, sender: null }).hasCard).toBe(false);
	});
});
