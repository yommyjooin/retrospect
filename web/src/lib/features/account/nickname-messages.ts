// 더보기 "닉네임" 줄과 닉네임 바꾸기 화면 문구(#283). 확정본 docs/content/nickname-change-copy.md "자리 → 문장" 표.
// 짓기(4-B)와 같은 자리의 문장(빈 칸·막는 이름·겹침, 칸 라벨, 제안 칩 묶음 이름)은 auth/messages.ts를 가져다 쓴다(한 문장을 두 곳에서 관리하지 않는다).
// 다시 시도 버튼 글자는 ui/messages.ts의 commonMessages.retry.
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
	deleteLink: '계정 삭제'
} as const;

export const nicknameMessages = {
	/** 더보기 "닉네임" 줄 */
	row: {
		label: '닉네임',
		unset: '정하기',
		aria: (nickname: string) => `닉네임 ${nickname}, 바꾸기`,
		ariaUnset: '닉네임, 정하기'
	},
	/** 바꾸기 화면 */
	change: {
		title: '닉네임 바꾸기',
		submit: '바꾸기',
		closeAria: '닫기, 더보기로 돌아가기',
		lineOpen: '다른 닉네임으로 바꾸면 30일 동안 또 바꿀 수 없고, 예전 닉네임으로는 돌아갈 수 있어요.',
		lineLocked: (when: string) => `${when}부터 다른 닉네임으로 바꿀 수 있어요.`,
		tooSoon: '지금은 다른 닉네임으로 바꿀 수 없어요.'
	},
	/** 바꾸기 확인 시트 */
	sheet: {
		title: '닉네임을 바꿀까요?',
		namesAria: (from: string, to: string) => `지금 닉네임 ${from}, 바꿀 닉네임 ${to}`,
		lineLock: '다른 닉네임으로 바꾸면 30일 동안 또 바꿀 수 없어요.',
		confirm: '바꾸기',
		cancel: '취소'
	},
	/** 칸 아래 오류(짓기와 같은 문장) */
	errors: {
		empty: authMessages.errors['POST /me/profile empty'],
		invalid: authMessages.errors['POST /me/profile invalid_nickname'],
		taken: authMessages.errors['POST /me/profile nickname_taken'],
		takenNoSuggestion: authMessages.errors['POST /me/profile nickname_taken no suggestion']
	},
	fieldLabel: authMessages.nicknameLabel,
	suggestionsLabel: authMessages.nicknameSuggestions,
	/** 토스트(마침표 없음) */
	toast: {
		changed: '닉네임을 바꿨어요',
		undo: '되돌리기',
		undone: '닉네임을 되돌렸어요',
		undoBlocked: '그 닉네임으로는 돌아갈 수 없어요',
		undoFailed: '되돌리지 못했어요',
		changeFailed: '닉네임을 바꾸지 못했어요',
		loadFailed: '닉네임을 불러오지 못했어요'
	}
} as const;
