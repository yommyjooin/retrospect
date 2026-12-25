import { describe, expect, it } from 'vitest';
import { inviteShareText } from './owner-messages';

describe('초대 시트 공유 글(#766)', () => {
	it('닉네임·시즌 이름·날짜 줄', () => {
		expect(inviteShareText('욤주', '두근두근 크리스마스', '12월 25일에 함께 열어요')).toBe(
			'욤주님의 회고 초대장이 도착했어요.\n‘두근두근 크리스마스’, 12월 25일에 함께 열어요.'
		);
	});

	it('닉네임을 모르면 첫 줄에 "님의"가 없다', () => {
		expect(inviteShareText(null, '우리 연말', '내일에 함께 열어요')).toBe('회고 초대장이 도착했어요.\n‘우리 연말’, 내일에 함께 열어요.');
	});

	it('날짜 줄이 없으면 둘째 줄은 시즌 이름뿐이다', () => {
		expect(inviteShareText('욤주', '우리 연말', null)).toBe('욤주님의 회고 초대장이 도착했어요.\n‘우리 연말’');
	});

	it('마침표가 겹치지 않는다', () => {
		expect(inviteShareText(null, 'a', '곧 열어요.')).toBe('회고 초대장이 도착했어요.\n‘a’, 곧 열어요.');
	});
});
