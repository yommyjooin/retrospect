import { describe, expect, it } from 'vitest';
import { peopleOrder, readingOrder } from './read';

const a = (authorNickname: string, isMine: boolean, createdAt = '2026-12-01T00:00:00Z') => ({
	authorNickname,
	isMine,
	createdAt
});

describe('읽는 순서(#201, flows 7)', () => {
	it('내 답 맨 위, 나머지는 서버 순서와 상관없이 가나다순', () => {
		const list = [a('하늘', false), a('가람', false), a('털실', true), a('눈오리', false)];
		expect(readingOrder(list).map((x) => x.authorNickname)).toEqual(['털실', '가람', '눈오리', '하늘']);
	});
	it('같은 사람이면 먼저 남긴 답이 앞', () => {
		const list = [a('가람', false, '2026-12-03T00:00:00Z'), a('가람', false, '2026-12-01T00:00:00Z')];
		expect(readingOrder(list).map((x) => x.createdAt)).toEqual(['2026-12-01T00:00:00Z', '2026-12-03T00:00:00Z']);
	});
	it('사람 목록: 나 → 가나다순', () => {
		const list = [
			{ nickname: '솔방울', isMe: false },
			{ nickname: '털실', isMe: true },
			{ nickname: '가람', isMe: false }
		];
		expect(peopleOrder(list).map((p) => p.nickname)).toEqual(['털실', '가람', '솔방울']);
	});
});
