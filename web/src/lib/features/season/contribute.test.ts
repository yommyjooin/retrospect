import { describe, expect, it } from 'vitest';
import { clampQuestionText, deadlineLine, failKind, readContributeViewer, readQuestionMeta } from './contribute';
import { contributeMessages } from './contribute-messages';
import { participantRows } from './question-list';
import type { SeasonQuestion } from './invite';

describe('readContributeViewer', () => {
	it('새 키가 없는 옛 응답은 보탤 수 없다', () => {
		expect(readContributeViewer({ is_owner: false, is_participant: true, reveal_seen: false })).toEqual({ canContribute: false, closesAt: null });
		expect(readContributeViewer(null)).toEqual({ canContribute: false, closesAt: null });
	});
	it('can_contribute가 true일 때만 열림이고 마감 시각은 서버 값 그대로다', () => {
		const at = '2026-12-22T10:00:00Z';
		expect(readContributeViewer({ can_contribute: true, contribute_closes_at: at })).toEqual({ canContribute: true, closesAt: at });
		expect(readContributeViewer({ can_contribute: false, contribute_closes_at: at })).toEqual({ canContribute: false, closesAt: null });
	});
	it('마감 시각이 없거나 깨졌으면 열림이어도 줄만 없다', () => {
		expect(readContributeViewer({ can_contribute: true })).toEqual({ canContribute: true, closesAt: null });
		expect(readContributeViewer({ can_contribute: true, contribute_closes_at: 'x' })).toEqual({ canContribute: true, closesAt: null });
	});
});

describe('failKind', () => {
	it('보탤 수 없음 셋과 참여자 아님은 closed', () => {
		for (const error of ['contribute_closed', 'season_revealed', 'season_closed']) expect(failKind({ status: 409, error })).toBe('closed');
		expect(failKind({ status: 403, error: 'not_contributor' })).toBe('closed');
	});
	it('글 거절과 답 생김·없음·마지막 질문을 가른다', () => {
		expect(failKind({ status: 409, error: 'duplicate_question' })).toBe('duplicate');
		expect(failKind({ status: 400, error: 'question_text_blocked' })).toBe('blocked');
		expect(failKind({ status: 400, error: 'invalid_question_text' })).toBe('invalid_text');
		expect(failKind({ status: 409, error: 'too_many_questions' })).toBe('too_many');
		expect(failKind({ status: 409, error: 'question_locked' })).toBe('locked');
		expect(failKind({ status: 409, error: 'last_question' })).toBe('last_question');
		expect(failKind({ status: 404, error: 'not_found' })).toBe('gone');
		expect(failKind({ status: 401, error: 'unauthorized' })).toBe('unauthorized');
	});
	it('끊김·서버 오류는 failed', () => {
		expect(failKind({ status: 0, error: 'network' })).toBe('failed');
		expect(failKind({ status: 503, error: 'unavailable' })).toBe('failed');
	});
});

describe('deadlineLine', () => {
	const reveal = '2026-12-25T10:00:00Z'; // 서울 12-25 19:00
	const now = Date.parse('2026-12-20T03:00:00Z');
	it('마감이 공개 시각과 같으면 날짜 없이 "공개될 때까지"다(같은 시각이면 표기가 달라도)', () => {
		expect(deadlineLine('2026-12-25T19:00:00+09:00', reveal, now)).toEqual({ kind: 'reveal' });
		expect(contributeMessages.closesLine({ kind: 'reveal' })).toBe('공개될 때까지 추가할 수 있어요');
	});
	it('다르면 서울 날짜와 시각이고 공개 − 72시간이 아니다', () => {
		const line = deadlineLine('2026-12-20T10:00:00Z', reveal, now);
		expect(line).toEqual({ kind: 'at', day: '12월 20일', time: '저녁 7시' });
		expect(line && contributeMessages.closesLine(line)).toBe('12월 20일 저녁 7시까지 추가할 수 있어요');
	});
	it('분이 있으면 분까지', () => {
		const line = deadlineLine('2026-12-22T10:28:00Z', reveal, now);
		expect(line && contributeMessages.closesLine(line)).toBe('12월 22일 저녁 7시 28분까지 추가할 수 있어요');
	});
	it('값이 없으면 줄이 없다', () => {
		expect(deadlineLine(null, reveal, now)).toBeNull();
	});
});

describe('participantRows', () => {
	const q = (id: string, position: number, zone: SeasonQuestion['zone'], phase: SeasonQuestion['phase'] = 'before_reveal'): SeasonQuestion => ({
		id,
		position,
		text: `질문 ${id}`,
		phase,
		zone
	});
	const meta = new Map([
		['b', readQuestionMeta({ added_by_nickname: '털실', added_by_me: true, locked: false })],
		['c', readQuestionMeta({ added_by_nickname: '털실', added_by_me: true, locked: true })],
		['d', readQuestionMeta({ added_by_nickname: '귤껍질', added_by_me: false, locked: null })]
	]);
	const rows = participantRows([q('d', 4, 'future'), q('a', 1, 'past'), q('b', 2, 'present'), q('c', 3, null), q('e', 5, null, 'after_reveal')], meta);

	it('보이는 공개 전 질문만 차례대로, 구역이 없으면 오늘', () => {
		expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
		expect(rows.find((r) => r.id === 'c')?.zone).toBe('present');
	});
	it('내 답 없는 보탠 질문만 mine, 답이 달리면 locked, 나머지는 plain', () => {
		expect(rows.map((r) => r.kind)).toEqual(['plain', 'mine', 'locked', 'plain']);
	});
	it('남이 보탠 줄에만 보탠 사람 줄이 있다. 내 이름을 내게 보이지 않는다', () => {
		expect(rows.map((r) => r.note)).toEqual([null, null, null, '귤껍질이 추가한 질문']);
	});
	it('보탠 사람 줄의 조사: 받침 없으면 가, 한글이 아니면 조사 없는 꼴', () => {
		expect(contributeMessages.by('몽글')).toBe('몽글이 추가한 질문');
		expect(contributeMessages.by('나비')).toBe('나비가 추가한 질문');
		expect(contributeMessages.by('mong')).toBe('추가한 질문 · mong');
	});
});

describe('clampQuestionText', () => {
	it('코드 포인트 200자에서 자른다', () => {
		expect([...clampQuestionText('가'.repeat(250))]).toHaveLength(200);
		expect(clampQuestionText('짧은 글')).toBe('짧은 글');
	});
});
