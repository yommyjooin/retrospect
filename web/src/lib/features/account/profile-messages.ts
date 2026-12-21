// 프로필 수정 화면과 더보기 프로필 덩어리 문구(#487, 12-17 대표 결정). 확정본 docs/content/face-change-copy.md 추천 굵은 글.
// 처음 짓기와 같은 자리의 문장(다른 얼굴·겹침 46·받기 실패 49·기다림 47·48·새 얼굴 읽기)과 닉네임 칸 아래 오류는 auth/messages.ts를 가져다 쓴다
// (한 문장을 두 곳에서 관리하지 않는다). 다시 시도 버튼 글자는 ui/messages.ts의 commonMessages.retry, 서버 오류 한 줄은 commonMessages.serverLine(28).
import { authMessages } from '#lib/features/auth/index.js';

export const profileMessages = {
	/** 더보기: 프로필 덩어리 링크의 이름(큰 얼굴·라벨·이름을 모두 품는다) */
	linkAria: (nickname: string) => `프로필 수정, 닉네임 ${nickname}`,
	/** 화면 */
	title: '프로필 수정',
	backAria: '프로필 수정 그만두기',
	/** 영역 라벨(눈에 보이는 작은 글) */
	faceLabel: '얼굴',
	nicknameLabel: authMessages.nicknameLabel,
	/** 고칠 수 있는 영역의 한 줄 / 잠긴 영역의 한 줄 */
	onceLine: '한 번만 바꿀 수 있어요.',
	lockedLine: '이미 바꿨어요.',
	changeFace: '얼굴 바꾸기',
	otherFace: authMessages.otherFace,
	submitFace: '이 얼굴로 바꾸기',
	/** 얼굴 시트 확인 단계의 보조 단추(12-21 #644). 문구는 content-writer 전 기본값 */
	backToPick: '다시 고르기',
	changeNickname: '닉네임 바꾸기',
	/** 지금 얼굴 그림(보기) */
	nowFaceAria: authMessages.faceLabel,
	/** 처음 후보를 받지 못했다(49) */
	firstMiss: authMessages.faceMiss,
	faceNews: authMessages.faceNews,
	faceWait: authMessages.faceWait,
	suggestionsLabel: authMessages.nicknameSuggestions,
	/** 칸 아래 오류(짓기와 같은 문장) */
	errors: {
		empty: authMessages.errors['POST /me/profile empty'],
		invalid: authMessages.errors['POST /me/profile invalid_nickname'],
		taken: authMessages.errors['POST /me/profile nickname_taken'],
		takenNoSuggestion: authMessages.errors['POST /me/profile nickname_taken no suggestion']
	},
	/** 확인 시트 둘 */
	faceSheet: {
		/** 고르기 단계 제목(12-21 #644, content-writer 전 기본값) */
		pickTitle: '얼굴 고르기',
		/** 확인 단계 제목 */
		title: '얼굴을 바꿀까요?',
		nowAria: (words: string) => `지금 얼굴: ${words}`,
		nextAria: (words: string) => `바꿀 얼굴: ${words}`
	},
	nicknameSheet: {
		title: '닉네임을 바꿀까요?',
		nextAria: (nickname: string) => `바꿀 닉네임 ${nickname}`
	},
	sheet: {
		line: '한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요.',
		confirm: '바꾸기',
		cancel: '취소'
	},
	/** 토스트(마침표 없음) */
	toast: {
		faceChanged: '얼굴을 바꿨어요',
		nicknameChanged: '닉네임을 바꿨어요',
		faceAlready: '이미 얼굴을 바꿨어요',
		nicknameAlready: '이미 닉네임을 바꿨어요',
		faceTaken: authMessages.faceTaken,
		otherFailed: '새 얼굴을 받지 못했어요',
		faceFailed: '얼굴을 바꾸지 못했어요',
		nicknameFailed: '닉네임을 바꾸지 못했어요',
		loadFailed: '프로필을 불러오지 못했어요'
	}
} as const;
