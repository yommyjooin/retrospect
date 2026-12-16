// 더보기 프로필 얼굴 링크와 얼굴 바꾸기 화면 문구(#487). 확정본 docs/content/face-change-copy.md 추천 굵은 글.
// 처음 짓기와 같은 자리의 문장(다른 얼굴·겹침 46·받기 실패 49·기다림 47·48·새 얼굴 읽기)은 auth/messages.ts를 가져다 쓴다(한 문장을 두 곳에서 관리하지 않는다).
// 다시 시도 버튼 글자는 ui/messages.ts의 commonMessages.retry, 서버 오류 한 줄은 commonMessages.serverLine(28).
import { authMessages } from '#lib/features/auth/index.js';

export const faceMessages = {
	/** 더보기: 얼굴 + 연필 배지 링크의 이름 */
	linkAria: '얼굴 바꾸기',
	/** 더보기: 라벨 "닉네임" + 이름 링크의 이름 */
	nameLinkAria: (nickname: string) => `닉네임 바꾸기, 지금 이름 ${nickname}`,
	/** 화면 */
	title: '얼굴 바꾸기',
	backAria: '더보기로 돌아가기',
	line: '얼굴은 한 번만 바꿀 수 있어요.',
	otherFace: authMessages.otherFace,
	submit: '이 얼굴로 바꾸기',
	/** 처음 후보를 받지 못했다(49) */
	firstMiss: authMessages.faceMiss,
	faceNews: authMessages.faceNews,
	faceWait: authMessages.faceWait,
	/** 확인 시트 */
	sheet: {
		title: '얼굴을 바꿀까요?',
		line: '한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요.',
		confirm: '바꾸기',
		cancel: '취소',
		nowAria: (words: string) => `지금 얼굴: ${words}`,
		nextAria: (words: string) => `바꿀 얼굴: ${words}`
	},
	/** 토스트(마침표 없음) */
	toast: {
		changed: '얼굴을 바꿨어요',
		already: '이미 얼굴을 바꿨어요',
		taken: authMessages.faceTaken,
		otherFailed: '새 얼굴을 받지 못했어요',
		changeFailed: '얼굴을 바꾸지 못했어요',
		loadFailed: '얼굴을 불러오지 못했어요'
	}
} as const;
