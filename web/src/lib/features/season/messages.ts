// 시즌 화면 문구(frontend.md 2절, web-client-ui.md 3-2).
// 정한 문구: design/current/flow-01-entry.md "문구" 표(12-06 6차·8차·9차, 번호는 docs/design/copy-a-1206.md 1절).
export const messages = {
	/** 1: 불러오는 중 1초 뒤 한 줄 */
	loading: '마당을 불러오고 있어요',
	/** 27: 처음 불러오기 실패 화면 제목(1-3). 한 줄은 ui/messages.ts */
	loadFailedTitle: '마당을 불러오지 못했어요',
	/** 30·31: 링크를 열 수 없음(1-4). 어느 경우인지 구분하지 않는다 */
	linkErrorTitle: '이 링크로는 마당을 찾지 못했어요',
	linkErrorLine: '링크를 보낸 사람에게 새 링크를 받아 봐도 좋아요.',
	/** 링크 오류 화면·웹 첫 주소 화면의 "코드로 들어가기"(그대로) */
	enterByCode: '코드로 들어가기',
	/** 시즌 탭 버튼(12-17 대표: 아지트 탭 빈 방과 같은 글자). enterByCode를 쓰는 다른 화면은 그대로 */
	enterByCodeTab: '초대 코드로 들어가기',
	back: '뒤로',
	/** 첫 주소(7-1) */
	codeTitle: '코드로 들어가기',
	codeLabel: '초대 코드',
	enter: '들어가기',
	newSeason: '새 시즌 만들기',
	/** 코드 칸 429 기다림 꼬리표(flows 1-B 분기표 "너무 많이 틀림", 가정: IP 제한 계약 전). 시각·남은 시간을 쓰지 않는다 */
	codeWait: '잠시 뒤 다시 해 주세요.',
	/** 시즌 탭(#260, 문구 #285 추천안) */
	tab: {
		title: '시즌',
		listHeading: '참여 중',
		/** #293 1-A */
		pastHeading: '지난 시즌',
		empty: '답을 남기거나 만든 시즌이 여기에 모여요.',
		loadFailed: '시즌을 불러오지 못했어요',
		loading: '불러오는 중'
	},
	errors: {
		/** 16: 첫 주소 코드 칸(7-2): 형식 틀림·없는 코드·private 모두 같다 */
		'GET /invites/{code} not_found': '초대 코드를 다시 확인해 주세요.'
	}
} as const;
