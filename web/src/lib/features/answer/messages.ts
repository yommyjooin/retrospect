// 질문 시트·종이 글쓰기 문구(frontend.md 2절, web-client-ui.md 3-2). 상태: 임시(proto·flow-01 자리 문구).
// 정해진 것: "하나만 걸어도 괜찮아요."(12-02), "걸었어요"(proto), "걸지 못했어요. 다시 걸어 주세요."(12-05), 2000자.
// 확정은 content-writer 몫이다.
export const messages = {
	sheetTitle: '질문에 답하기',
	tabQuestions: '질문',
	tabPeople: '함께한 사람',
	sheetLead: '하나만 걸어도 괜찮아요.',
	write: '쓰기',
	mine: '내 답',
	rowWrite: (q: string) => `${q}, 쓰기`,
	rowMine: (q: string) => `${q}, 내 답 고치기`,
	me: '나',
	/** [함께한 사람] 걸기 전(flow-01 3-2, 미정·로직 빈 곳) */
	peopleBeforeHang: '걸고 나면 함께한 사람의 닉네임이 보여요.',
	/** 종이 글쓰기 */
	closeNew: '쓰지 않고 닫기',
	closeEdit: '고치지 않고 닫기',
	hang: '걸기',
	paperHint: '떠오르는 대로 한 줄이면 충분해요.',
	/** 아래 줄(flows 3 화면 순서 5, flow-01 3-3, 미정) */
	lineLoggedOut: '걸면 휴대폰 번호로 로그인해요',
	lineNoNickname: '걸면 닉네임을 지어요',
	lineAs: (withParticle: string) => `${withParticle} 걸어요`,
	/** 토스트 */
	hung: '걸었어요',
	rehung: '고쳐 걸었어요',
	empty: '한 줄만 적어도 걸 수 있어요',
	/** 글쓰기 띠(flow-01 6-2) */
	failed: '걸지 못했어요. 다시 걸어 주세요.'
} as const;
