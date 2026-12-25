// 더보기 "닉네임" 줄(짓기 전)과 더보기 공통 문구. 닉네임 바꾸기 화면은 #487(12-17)로 프로필 수정 한 화면이 되어 문구가 profile-messages.ts로 옮겼다.
// 짓기(4-B)와 같은 자리의 문장은 auth/messages.ts를 가져다 쓴다(한 문장을 두 곳에서 관리하지 않는다).
import { authMessages } from '#lib/features/auth/index.js';

export const moreMessages = {
	title: '더보기',
	/** 계정 상자 위 라벨(시안 diary-more 8-1) */
	accountLabel: '내 계정',
	/** "연결된 로그인" 줄(flows 12) */
	loginRow: {
		label: '연결된 로그인',
		/** 번호 계정 값 꼬리: "010-••••-5678 · 나에게만 보여요" */
		onlyMe: '나에게만 보여요'
	},
	logoutRow: '로그아웃',
	/** 처리방침 줄(#120, 14세 줄은 없다). 글은 처리방침 링크와 같다 */
	privacyRow: '개인정보 처리방침',
	deleteLink: '계정 삭제'
} as const;

export const nicknameMessages = {
	/** 더보기 "닉네임" 줄(짓기 전) */
	row: {
		label: authMessages.nicknameLabel,
		unset: '정하기',
		ariaUnset: '닉네임, 정하기'
	}
} as const;
