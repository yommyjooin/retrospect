import { describe, expect, it } from 'vitest';
import { createBody, draftQuestion, draftRevealQuestion, insertAtZoneEnd, limitHours, moveToZoneIndex, replaceQuestion } from './create';
import { dateRange, defaultRevealAt, seoulInstant, timeLabel } from './when';

const texts = (l: { text: string }[]) => l.map((x) => x.text);

describe('질문 자리(flows 5 "고른 구역 맨 끝")', () => {
	const base = [draftQuestion('a', 'past'), draftQuestion('b', 'present'), draftQuestion('c', 'future')];
	it('더한 질문은 고른 구역 맨 끝', () => {
		expect(texts(insertAtZoneEnd(base, draftQuestion('p', 'past')))).toEqual(['a', 'p', 'b', 'c']);
		expect(texts(insertAtZoneEnd(base, draftQuestion('f', 'future')))).toEqual(['a', 'b', 'c', 'f']);
		expect(texts(insertAtZoneEnd([], draftQuestion('x', 'present')))).toEqual(['x']);
	});
	it('구역을 바꾸면 새 구역 맨 끝, 구역 안에서만 옮긴다', () => {
		const moved = replaceQuestion(base, base[0]!.key, 'a2', 'future');
		expect(texts(moved)).toEqual(['b', 'c', 'a2']);
		expect(texts(moveToZoneIndex(base, base[0]!.key, 1))).toEqual(['a', 'b', 'c']);
	});
	it('구역 안 자리로 옮기고 다른 구역은 그대로', () => {
		const list = [draftQuestion('a', 'past'), draftQuestion('b', 'past'), draftQuestion('c', 'past'), draftQuestion('d', 'present')];
		expect(texts(moveToZoneIndex(list, list[2]!.key, 0))).toEqual(['c', 'a', 'b', 'd']);
		expect(texts(moveToZoneIndex(list, list[0]!.key, 2))).toEqual(['b', 'c', 'a', 'd']);
		expect(texts(moveToZoneIndex(list, list[0]!.key, 3))).toEqual(['a', 'b', 'c', 'd']);
	});
});

describe('만들기 본문', () => {
	it('공개일 질문에는 zone이 없고 이름은 앞뒤 공백을 뺀다', () => {
		const body = createBody({
			set: 'year_end',
			theme: ' ',
			questions: [draftQuestion('q', 'present')],
			title: '  우리  ',
			revealAt: Date.parse('2026-12-25T19:00:00+09:00'),
			revealQuestions: [draftRevealQuestion('r')],
			visibility: 'link'
		});
		expect(body.title).toBe('우리');
		expect(body.theme).toBeNull();
		expect(body.questions).toEqual([
			{ text: 'q', answer_phase: 'before_reveal', zone: 'present' },
			{ text: 'r', answer_phase: 'after_reveal' }
		]);
	});
	it('하루 20개 길이는 시간 올림, 최소 1', () => {
		expect(limitHours(60)).toBe(1);
		expect(limitHours(3600)).toBe(1);
		expect(limitHours(3601)).toBe(2);
		expect(limitHours(86_400)).toBe(24);
		expect(limitHours(null)).toBe(24);
	});
});

describe('공개 시각(서울)', () => {
	it('기본은 12월 25일 저녁 7시, 지났으면 다음 해', () => {
		expect(defaultRevealAt(Date.parse('2026-12-08T10:00:00+09:00'))).toBe(Date.parse('2026-12-25T19:00:00+09:00'));
		expect(defaultRevealAt(Date.parse('2026-12-25T19:00:00+09:00'))).toBe(Date.parse('2027-12-25T19:00:00+09:00'));
	});
	it('선택기 범위와 시각 말', () => {
		expect(dateRange(Date.parse('2026-12-08T23:30:00+09:00'))).toEqual({ min: '2026-12-08', max: '2027-12-08' });
		expect(seoulInstant('2026-12-31', '21:30')).toBe(Date.parse('2026-12-31T21:30:00+09:00'));
		expect(timeLabel(Date.parse('2026-12-25T19:00:00+09:00'))).toBe('저녁 7시');
		expect(timeLabel(Date.parse('2026-12-25T09:30:00+09:00'))).toBe('아침 9시 30분');
	});
});
