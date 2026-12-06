// 질문 시트·종이 글쓰기 문구(frontend.md 2절, web-client-ui.md 3-2). 상태: 임시(proto·flow-01 자리 문구).
// 정해진 것: "하나만 남겨도 괜찮아요.", "남겼어요", "한 줄만 적어도 남길 수 있어요", "남기지 못했어요. 다시 남겨 주세요.", 2000자.
// 화면 동사는 "남기기"(12-06 3차, flow-01-entry.md "문구"). 이슈 #118은 동사만 바꿨다. 그 밖의 문구 맞춤은 #116·#123.
// 확정은 content-writer 몫이다.
export const messages = {
	sheetTitle: '질문에 답하기',
	tabQuestions: '질문',
	tabPeople: '함께한 사람',
	sheetLead: '하나만 남겨도 괜찮아요.',
	write: '쓰기',
	mine: '내 답',
	rowWrite: (q: string) => `${q}, 쓰기`,
	rowMine: (q: string) => `${q}, 내 답 고치기`,
	me: '나',
	/** [함께한 사람] 남기기 전(flow-01 3-2, 미정·로직 빈 곳) */
	peopleBeforeHang: '남기고 나면 함께한 사람의 닉네임이 보여요.',
	/** 종이 글쓰기 */
	closeNew: '쓰지 않고 닫기',
	closeEdit: '고치지 않고 닫기',
	hang: '남기기',
	paperHint: '떠오르는 대로 한 줄이면 충분해요.',
	/** 아래 줄(flows 3 화면 순서 5, flow-01 3-3, 미정) */
	lineLoggedOut: '남기면 휴대폰 번호로 로그인해요',
	lineNoNickname: '남기면 닉네임을 지어요',
	lineAs: (withParticle: string) => `${withParticle} 남겨요`,
	/** 토스트 */
	hung: '남겼어요',
	rehung: '고쳐 남겼어요',
	empty: '한 줄만 적어도 남길 수 있어요',
	/** 글쓰기 띠(flow-01 6-2) */
	failed: '남기지 못했어요. 다시 남겨 주세요.'
} as const;
