// 질문 시트·종이 글쓰기 문구(frontend.md 2절, web-client-ui.md 3-2).
// 정한 문구: design/current/flow-01-entry.md "문구" 표(12-06 3차 동사 "남기기", 8차·9차). 번호는 docs/design/copy-a-1206.md 1절.
export const messages = {
	sheetTitle: '질문에 답하기',
	tabQuestions: '질문',
	tabPeople: '함께한 사람',
	/** 질문 시트 첫 줄(12-06 3차) */
	sheetLead: '하나만 남겨도 괜찮아요.',
	write: '쓰기',
	mine: '내 답',
	rowWrite: (q: string) => `${q}, 쓰기`,
	rowMine: (q: string) => `${q}, 내 답 고치기`,
	me: '나',
	/** 4: [함께한 사람] 남기기 전(12-06 9차) */
	peopleBeforeLeave: '답을 하나 남기면 함께한 사람이 보여요.',
	/** 종이 글쓰기 */
	closeNew: '쓰지 않고 닫기',
	closeEdit: '고치지 않고 닫기',
	leave: '남기기',
	paperHint: '떠오르는 대로 한 줄이면 충분해요.',
	/** 5·6·7: 아래 줄(로그인 전 9차, 닉네임 전·뒤 8차). 조사는 particle.ts ro() */
	lineLoggedOut: '남길 때 로그인해요',
	lineNoNickname: '남길 때 닉네임을 지어요',
	lineAs: (withParticle: string) => `${withParticle} 남겨요`,
	/** 44·45: 토스트 */
	left: '남겼어요',
	/** 내 답 고친 뒤 토스트(옛 문구의 동사만 12-06 3차 "남기기"로 바꿈) */
	releft: '고쳐 남겼어요',
	empty: '한 줄만 적어도 남길 수 있어요',
	/** 글쓰기 띠(flow-01 6-2, 12-05 · 동사 12-06 3차) */
	failed: '남기지 못했어요. 다시 남겨 주세요.'
} as const;
