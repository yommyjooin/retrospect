// 시즌 화면 문구(frontend.md 2절, web-client-ui.md 3-2).
// 정한 문구: design/current/flow-01-entry.md "문구" 표(12-06 6차·8차·9차, 번호는 docs/design/copy-a-1206.md 1절).
export const messages = {
	/** 1: 불러오는 중 1초 뒤 한 줄 */
	loading: '트리를 꺼내고 있어요',
	/** 30·31: 링크를 열 수 없음(1-4). 어느 경우인지 구분하지 않는다 */
	linkErrorTitle: '이 링크로는 트리를 찾지 못했어요',
	linkErrorLine: '링크를 보낸 사람에게 새 링크를 받아 봐도 좋아요.',
	enterByCode: '코드로 들어가기',
	/** 첫 주소(7-1) */
	codeTitle: '코드로 들어가기',
	codeLabel: '초대 코드',
	enter: '들어가기',
	newSeason: '새 시즌 만들기',
	/** 공개일 칩(proto-yard, 12-02) */
	revealChip: (day: string) => `${day} 공개 예정`,
	/**
	 * 2: 초대 말풍선 본문 두 줄(12-06 8차). 말하는 이 줄("{주인}님이 회고에 초대했어요", 9차)은
	 * 시즌 주인 닉네임이 계약(#99)에 들어온 뒤에 더한다. 그 전에는 본문만.
	 */
	inviteBubble: (day: string) => ['답을 하나 남겨 주세요.', `${day}에 함께 공개돼요.`] as const,
	/** 3: 첫 진입 안내. 두 줄 */
	entryHint: ['트리를 누르면', '질문에 답할 수 있어요'],
	/** 가린 사람(뒷모습)을 눌렀을 때 말풍선(12-06 6차, Q7-14) */
	waitingPersonBubble: '답을 하나 남기면 누구인지 보여요',
	errors: {
		/** 16: 첫 주소 코드 칸(7-2): 형식 틀림·없는 코드·private 모두 같다 */
		'GET /invites/{code} not_found': '초대 코드를 다시 확인해 주세요.'
	}
} as const;
