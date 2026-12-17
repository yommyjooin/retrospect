// 남의 아지트 문구(#501). content-writer 확정(12-17). 바뀌면 tests/acceptance/azit-visit/helpers.ts 상수도 PM이 같은 작업에서 고친다.
export const messages = {
	/** 방 화면 제목·스크린리더 이름 */
	roomTitle: (nickname: string) => `${nickname}의 아지트`,
	/** 방 그림 대체 글 */
	roomArt: (nickname: string) => `${nickname}의 아지트 방`,
	/** 방 아래 목록 제목 */
	jointSeasons: '함께한 시즌',
	/** 시즌 줄의 공개일 한 줄(날 글자는 ui/day.ts, 다이어리 시즌 줄과 같은 말) */
	revealDone: (day: string) => `${day}에 열렸어요`,
	/** 방문 불가: 이유를 말하지 않는다. 버튼은 이전 화면으로 */
	notVisitable: '이 아지트는 지금 볼 수 없어요',
	back: '돌아가기',
	/** 머리 ←의 읽는 이름 */
	backLabel: '뒤로',
	/** 시즌 안 빈 상태 */
	seasonEmpty: '이 시즌에 남긴 답이 없어요',
	/** 불러오는 중 */
	loading: '불러오는 중…',
	/** 실패 제목과 줄(버튼은 ui commonMessages.retry) */
	roomFailedTitle: '아지트를 불러오지 못했어요',
	seasonFailedTitle: '답을 불러오지 못했어요',
	failedLine: '연결을 확인하고 다시 시도해 주세요.',
	/** 다음 페이지 */
	loadMore: '더 보기',
	/** 긴 답(다이어리와 같은 말) */
	readMore: '더 읽기',
	readFold: '접기',
	/** 빠지는 지우기 확인 창에 붙이는 덧붙임(확인 창은 다이어리·마당 내 답 쪽, 이번 범위 밖) */
	keepsakeLost: (name: string) => `이 답을 지우면 방의 ${name}도 사라져요`
} as const;
