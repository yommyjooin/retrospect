// 시즌 화면 문구(frontend.md 2절, web-client-ui.md 3-2). 상태: 임시.
// design/current/flow-01-entry.md "문구" 표와 화면 목록의 자리 문구를 옮겼다. 확정은 content-writer 몫이다.
export const messages = {
	/** 불러오는 중 1초 뒤 한 줄(1-2, 미정) */
	loading: '트리를 꺼내고 있어요',
	/** 링크를 열 수 없음(1-4, 미정). 어느 경우인지 구분하지 않는다 */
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
	 * 초대 말풍선(2-1, 미정). 시즌 주인 닉네임은 InviteSeason에 없어 말하는 이 줄("솔방울님의 초대")을 두지 않는다.
	 * 닉네임 없이 쓸 수 있는 임시 문구다(#89 PM 결정).
	 */
	inviteBubble: (day: string) => `트리에 답을 하나 걸어 줘요. ${day}에 함께 공개돼요.`,
	/** 첫 진입 안내(proto 그대로). 두 줄로 정해 둔다(12-05) */
	entryHint: ['트리를 누르면', '질문에 답할 수 있어요'],
	errors: {
		/** 첫 주소 코드 칸(7-2, 미정): 형식 틀림·없는 코드·private 모두 같다 */
		'GET /invites/{code} not_found': '코드를 다시 확인해 주세요.'
	}
} as const;
