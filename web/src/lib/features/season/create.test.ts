import { describe, expect, it } from 'vitest';
import {
	createBody,
	defaultTitle,
	draftQuestion,
	hasSameQuestion,
	questionKey,
	draftRevealQuestion,
	insertAtZoneEnd,
	insertAtZoneIndex,
	limitHours,
	moveToZoneIndex,
	replaceQuestion,
	rowAfterRemoval
} from './create';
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

describe('빼기와 되돌리기(#675 5절)', () => {
	const list = [draftQuestion('a', 'past'), draftQuestion('b', 'past'), draftQuestion('c', 'past'), draftQuestion('d', 'present')];
	it('뺀 질문은 원래 구역의 원래 자리로 돌아온다', () => {
		const b = list[1]!;
		const rest = list.filter((x) => x.key !== b.key);
		expect(texts(insertAtZoneIndex(rest, b, 1))).toEqual(['a', 'b', 'c', 'd']);
		const a = list[0]!;
		expect(texts(insertAtZoneIndex(list.filter((x) => x.key !== a.key), a, 0))).toEqual(['a', 'b', 'c', 'd']);
	});
	it('자리가 없으면 그 구역 맨 끝, 구역이 비어도 구역 차례를 지킨다', () => {
		const rest = [list[0]!, list[3]!];
		expect(texts(insertAtZoneIndex(rest, list[2]!, 5))).toEqual(['a', 'c', 'd']);
		expect(texts(insertAtZoneIndex([list[3]!], list[0]!, 0))).toEqual(['a', 'd']);
		expect(texts(insertAtZoneIndex([], list[0]!, 3))).toEqual(['a']);
	});
	it('뺀 뒤 포커스: 같은 구역 다음 줄, 앞 줄, 다음 구역 첫 줄, 앞 구역 끝 줄', () => {
		const zone = (x: { zone: string }) => x.zone as 'past' | 'present' | 'future';
		const a = draftQuestion('a', 'past');
		const b = draftQuestion('b', 'past');
		const c = draftQuestion('c', 'present');
		const d = draftQuestion('d', 'future');
		expect(rowAfterRemoval([a, b, c, d], zone, 'past', 0)?.text).toBe('a');
		expect(rowAfterRemoval([a, c, d], zone, 'past', 1)?.text).toBe('a');
		expect(rowAfterRemoval([a, d], zone, 'present', 0)?.text).toBe('d');
		expect(rowAfterRemoval([a, b, c], zone, 'future', 0)?.text).toBe('c');
		expect(rowAfterRemoval([], zone, 'past', 0)).toBeNull();
	});
});

describe('시즌 이름 미리 채우기(#675 4절)', () => {
	it('연말·관계 회고는 "{올해} {세트 이름}", 직접 짓기는 빈 칸', () => {
		expect(defaultTitle('연말 회고', '2026')).toBe('2026 연말 회고');
		expect(defaultTitle(null, '2026')).toBe('');
	});
});

describe('만들기 본문', () => {
	it('공개일 질문에는 zone이 없고 이름은 앞뒤 공백을 뺀다', () => {
		const body = createBody({
			set: 'year_end',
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
	it('질문 추가 마감은 정했을 때만 보낸다(공개 시각과 같으면 정하지 않음)', () => {
		const revealAt = Date.parse('2026-12-25T19:00:00+09:00');
		const base = { set: 'year_end', questions: [draftQuestion('q', 'present')], title: 't', revealAt, revealQuestions: [], visibility: 'link' } as const;
		expect('contribute_closes_at' in createBody(base)).toBe(false);
		expect('contribute_closes_at' in createBody({ ...base, contributeClosesAt: null })).toBe(false);
		expect('contribute_closes_at' in createBody({ ...base, contributeClosesAt: revealAt })).toBe(false);
		const at = Date.parse('2026-12-24T19:00:00+09:00');
		expect(createBody({ ...base, contributeClosesAt: at })).toMatchObject({ contribute_closes_at: '2026-12-24T10:00:00.000Z' });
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

describe('questionKey·hasSameQuestion: 서버 question_text_key와 같다(05 Q5-17)', () => {
	const list = [draftQuestion('지난날 첫 질문은?', 'past'), draftQuestion('1+1', 'present'), draftQuestion('Ab', 'present')];
	it('공백과 문장부호(P)·Z를 지운다', () => {
		expect(questionKey(' 지난날 첫 질문은 ? ')).toBe('지난날첫질문은');
		expect(questionKey('가\u00a0나\u3000다\t라\x85마')).toBe('가나다라마');
	});
	it('기호(S)는 지우지 않는다: 1+1과 11은 다르다', () => {
		expect(hasSameQuestion(list, '11')).toBe(false);
		expect(hasSameQuestion(list, '1 + 1')).toBe(true);
	});
	it('대소문자를 바꾸지 않고 NFC도 하지 않는다', () => {
		expect(hasSameQuestion(list, 'ab')).toBe(false);
		expect(questionKey('\u1100\u1161')).not.toBe(questionKey('\uac00'));
	});
	it('공백·문장부호만 다르면 같다', () => {
		expect(hasSameQuestion(list, ' 지난날 첫 질문은 ')).toBe(true);
		expect(hasSameQuestion(list, '지난날 둘째 질문은 ?')).toBe(false);
	});
	it('빈 키끼리도 같다', () => {
		expect(hasSameQuestion([draftQuestion('?!', 'past')], '...')).toBe(true);
	});
	it('자기 자신은 뺀다', () => {
		expect(hasSameQuestion(list, '지난날 첫 질문은?', list[0]!.key)).toBe(false);
	});
});
