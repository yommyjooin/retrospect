// 남의 아지트 문구(#501). content-writer 확정(12-17). 바뀌면 tests/acceptance/azit-visit/helpers.ts 상수도 PM이 같은 작업에서 고친다.
export const messages = {
	/** 방 화면 제목·스크린리더 이름 */
	roomTitle: (nickname: string) => `${nickname}의 아지트`,
	/** 방 그림 대체 글 */
	roomArt: (nickname: string) => `${nickname}의 아지트 방`,
	/** 머리 제목에서 닉네임 뒤 글자(닉네임은 따로 한 글 조각으로 그린다) */
	roomTitleSuffix: '의 아지트',
	/** 방 아래 목록 제목 */
	jointSeasons: '함께한 시즌',
	/** 시즌 카드의 누르는 글(#543). 카드 읽는 이름은 "{시즌 이름}, {공개일 줄}. {닉네임}의 답 보기" */
	viewAnswers: (owner: string) => `${owner}의 답 보기`,
	/** 시즌 안 화면 ← 줄 오른쪽 링크(#567, 마당 `/i/{코드}`) */
	viewYard: '마당 보기',
	/** 시즌 안 화면 주인 줄(#567) */
	ownerAnswers: (owner: string) => `${owner}의 답`,
	/** 시즌 줄의 공개일 한 줄(날 글자는 ui/day.ts, 다이어리 시즌 줄과 같은 말) */
	revealDone: (day: string) => `${day}에 열렸어요`,
	/** 방문 불가: 이유를 말하지 않는다. 버튼은 이전 화면으로 */
	notVisitable: '이 아지트는 지금 볼 수 없어요',
	back: '돌아가기',
	/** 머리 ←의 읽는 이름 */
	backLabel: '뒤로',
	/** 시즌 안 화면의 마당 길(#544, docs/content/diary-to-madang-copy.md 6-3: 다이어리와 같은 말). 읽는 이름에 보이는 글자가 들어 있다 */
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
	/** 빠지는 지우기 확인 창에 붙이는 덧붙임(확인 창은 다이어리·마당 내 답 쪽) */
	keepsakeLost: (name: string) => `이 답을 지우면 방의 ${name}도 사라져요`,
	/** 나만 보기 확인 창의 덧붙임(azit-tab-copy.md 10절) */
	keepsakeLostPrivate: (name: string) => `이 답을 나만 보기로 바꾸면 방의 ${name}도 사라져요`,

	// ----- 내 아지트 탭 `/azit`(#489, 문구 docs/content/azit-tab-copy.md) -----
	/** 내 아지트 탭 머리 제목(#644, 대표 12-21 "나의 아지트") */
	myAzitTitle: '나의 아지트',
	/** 목록 없음 말풍선(2절) */
	bubble: '시즌에 답을 남기면 기념품이 도착해요',
	/** 내 아지트 목록 칸 머리(#543). 목록 영역 접근 이름도 이 글자 */
	keepsakesLabel: '기념품',
	/** 방 아래 시작하기 카드 둘(3절, 시즌 탭 버튼과 같은 제목). 설명은 12-21 대표 #644 문구 그대로 */
	enterByCode: '초대 코드로 들어가기',
	newSeason: '새 시즌 만들기',
	newSeasonLine: '질문을 직접 만들고 함께할 사람을 초대해요',
	enterByCodeLine: '초대받은 시즌에 함께해요',
	/** 받은 기념품 카드 단추 이름(12-22 #691, 임시 문구 content-writer). 보이는 이름이 맨 앞이다 */
	keepsakeView: (name: string) => `${name}, 방에서 보기`,
	/** 카드를 누르면 카드 줄 자리에 2초 보이는 알림 줄(12-22 #691, 임시 문구 content-writer) */
	keepsakeNotice: '방 안에 놓여 있어요',
	/** 곧 올 기념품의 공개일 줄(4절). day는 ui/day.ts */
	upcomingLine: (day: string) => `${day}에 열린 뒤 받아요`,
	/** 불러오기 실패 한 줄(6절). 버튼은 ui commonMessages.retry */
	keepsakesFailed: '기념품을 불러오지 못했어요',
	/** 방 그림·그림 접근 이름(9절) */
	myRoomArt: '내 아지트 방',
	myIcon: '내 아이콘',
	bookshelf: '책장',
	/** 기념품 도착 장면(7절) */
	arrivalTitle: '기념품이 도착했어요',
	arrivalArt: (name: string) => `${name}이 방 탁자 위에 놓였어요`,
	/** 두 장면의 버튼(7·8절) */
	place: '이 자리에 두기',
	/** 첫 책장 장면(8절) */
	shelfTitle: '방에 책장이 놓였어요',
	shelfLine: '여기는 나만의 아지트예요',
	shelfArt: '방 한쪽에 놓인 책장',

	// ----- 아지트 말풍선(#552, 문구 docs/content/azit-bubble-copy.md) -----
	/** 시트 제목(1절). 안내 말풍선 단추 이름도 같다(5절) */
	bubbleSheetTitle: '말풍선 쓰기',
	bubbleSheetSub: '아지트에 방문한 사람에게 보여요.',
	/** 쓰기 안내(5·7절 ②, 대표 12-19 기념품 안내가 먼저). 기념품 안내(7절 ①)는 `bubble` */
	writeGuide: '눌러서 말풍선을 쓸 수 있어요',
	/** 12-21 #644: 내 말풍선은 글자만이다. 쓰는 길은 방 아래 단추 "말풍선 편집"(#677)(이름 = 보이는 글자) */
	bubbleEditButton: '말풍선 편집',
	/** 멈춤 단추의 보이는 글자(flows 11 "멈춤 단추 글자"). 이름은 아래 `bubblePause`·`bubbleResume`이 이 글자를 품는다 */
	bubblePauseText: '멈추기',
	bubbleResumeText: '이어 보기',
	/** 멈춤 단추 이름(9절, #593, 12-21 #644로 배지가 단추가 됨). 상태는 이름이 바뀌는 것으로 알린다(aria-pressed 없음) */
	bubblePause: '말풍선 멈추기',
	bubbleResume: '말풍선 이어 보기',
	/** 남의 방 말풍선 단추 이름·설명(10절, #593). 목록이 여럿일 때만 */
	visitBubbleLabel: (nickname: string, shown: string) => `${nickname}의 말풍선. 지금 ${shown}`,
	visitBubbleHint: '누르면 다음 말풍선이 보여요',
	/** 칸(2절)·칸 안 단추(3절). 순서 말은 첫째·둘째·셋째 */
	bubbleAdd: '＋ 말풍선 추가',
	bubbleOrderHint: '≡를 누르거나 끌어서 순서를 바꿔요. 위에 있는 말풍선이 먼저 보여요.',
	bubblePlaceholder: '하고 싶은 말',
	bubbleFieldName: (nth: string) => `${nth} 말풍선. 스무 글자까지`,
	bubbleRemove: (nth: string) => `${nth} 말풍선 지우기`,
	bubbleMove: (nth: string) => `${nth} 말풍선 옮기기`,
	bubbleLifted: (nth: string) => `${nth} 말풍선을 들었어요. 놓을 자리를 누르세요. 취소하려면 다시 누르세요.`,
	bubbleMoved: (from: string, to: string) => `${from} 말풍선을 ${to}로 옮겼어요.`,
	/** 저장·토스트·오류(4절) */
	bubbleSave: '저장',
	bubbleSaving: '저장 중',
	bubbleSaved: '말풍선을 저장했어요',
	bubbleCleared: '말풍선을 비웠어요',
	bubbleSaveFailed: '저장하지 못했어요. 잠시 뒤에 다시 해 주세요.',
	bubbleFiltered: '쓸 수 없는 말이 있어요. 다른 말로 바꿔 주세요.'
} as const;

/** 칸을 세는 말(2·3절) */
export const bubbleNth = ['첫째', '둘째', '셋째'] as const;
