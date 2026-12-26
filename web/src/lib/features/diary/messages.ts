// 다이어리 문구(frontend.md 2절). 정한 문구: design/current/diary-more.md "문구" 표(12-10 #207), flows 3절·11절.
// "임시"는 content-writer 확인 대상이다. 바뀌면 tests/acceptance/diary/helpers.ts 상수도 PM이 같은 작업에서 고친다.
export const messages = {
	/** 일반 헤더 제목(1-1) */
	title: '다이어리',
	/** 2-2: 처음 불러오기 실패(임시). 버튼은 ui commonMessages.retry */
	loadFailedTitle: '다이어리를 불러오지 못했어요',
	loadFailedLine: '연결을 확인하고 다시 시도해 주세요.',
	/** 다음 묶음을 받지 못했을 때 목록 맨 아래 버튼(임시, #281 frontend-dev) */
	loadMore: '더 불러오기',
	/** 2-7: 본 뒤 다음 묶음을 받지 못함(임시). 화면은 그대로, 토스트와 "더 불러오기" 버튼을 함께 둔다 */
	dropped: '연결이 끊겼어요.',
	/** 2-3: 답 없음(임시) */
	empty: '아직 남긴 답이 없어요.',
	/** 묶음 꼬리표(추천) */
	deletedSeason: '지운 시즌',
	/** 닫힌 시즌 꼬리표(#360, 시안 3-4). 지운 시즌이면 "지운 시즌"만 */
	closedSeason: '답 받기 멈춤',
	/** 질문 상태 표시(#360, 시안 3-1) */
	archivedQuestion: '시즌에서 보관된 질문',
	deletedQuestion: '시즌에서 지워진 질문',
	/** 표시(정함 12-04) */
	privateTag: '나만 보는 답',
	/** ⋯ 버튼 이름 */
	actions: '이 답에 할 수 있는 것',
	/**
	 * 시즌 줄·시즌 안 머리의 공개일 한 줄(임시, content-writer 확인 전. 날 글자는 ui/day.ts 0-16).
	 * "공개"를 쓰지 않는다: 인수 테스트(bookshelf `season_row_shows_name_and_reveal_day_and_no_answer_count`)가 시즌 줄의 날짜 밖 글에서 "개"를 찾는다("공개"의 개).
	 * 말은 시안 읽는 이름(diary-1216.md "열린 날(에 열려요/에 열렸어요)")을 따른다.
	 */
	revealPlanned: (day: string) => `${day}에 열려요`,
	revealDone: (day: string) => `${day}에 열렸어요`,
	/** 공개 전 시즌 목록 맨 위 안내 한 줄(docs/content/diary-before-reveal-note-copy.md, 혼자 시즌은 "함께"가 맞지 않아 따로) */
	beforeNote: (day: string) => `${day}에 함께 열려요. 그 전에는 다른 사람이 볼 수 없어요.`,
	beforeNoteSolo: (day: string) => `이 시즌은 나만 봐요. ${day}에 열려요.`,
	/** 시즌 안 화면 머리 ←의 읽는 이름(정해지지 않음, 임시) */
	backToList: '시즌 목록으로',
	/** 시즌 안 머리 오른쪽의 마당 길(#544, docs/content/diary-to-madang-copy.md). 읽는 이름에 보이는 글자가 들어 있다 */
	toMadang: '마당 보기',
	toMadangLabel: (name: string) => `${name} 마당 보기`,
	/** 주소의 시즌이 내 다이어리에 없을 때 시즌 목록 화면에 띄우는 토스트(임시, content-writer 확인 전) */
	seasonMissing: '이 시즌에 남긴 답이 없어요',
	/** 답 동작 메뉴의 줄(#483, 줄 이름 정함. 메뉴에는 제목이 없다) */
	rowEdit: '고치기',
	rowPrivate: '나만 보기로 바꾸기',
	rowLeaveAgain: '다시 남기기',
	rowDelete: '지우기',
	/** 지우기 확인(정함: 대표 12-09 #170 Q11-169e B, 문구 my-answer-read-edit-copy.md "#525"). 한마디가 있으면 한 줄이 아래 문장으로 바뀐다 */
	deleteTitle: '이 답을 지울까요?',
	deleteLine: '지운 답은 되돌릴 수 없어요.',
	deleteLineWithComments: '지운 답은 되돌릴 수 없고, 이 답에 남은 한마디도 함께 사라져요.',
	deleteConfirm: '지우기',
	deleteKeep: '그대로 두기',
	/** 지운 뒤 토스트(정함, 문구 #525 W3) */
	deleted: '답을 지웠어요',
	/** 실패 한 문장(임시, 5-10). 시트 안 둘, 토스트 하나 */
	privateFailed: '나만 보기로 바꾸지 못했어요. 다시 해 주세요.',
	/** 응답을 받지 못했다(끊김·20초): 서버가 받았는지 모른다(#454 W-454f) */
	privateUnsure: '바뀌었는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요.',
	deleteUnsure: '지워졌는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요.',
	/** 보내는 중 단추 글(#454 W-454e) */
	deleting: '지우는 중…',
	deleteFailed: '지우지 못했어요. 다시 해 주세요.',
	leaveAgainFailed: '다시 남기지 못했어요. 다시 해 주세요.',
	/** 마지막 보이는 답(P13, 공개 전후 같음). 서버 409 last_visible_answer도 같은 글 */
	lastVisible: '이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.',
	/** 서버 거절 토스트(임시, #281 frontend-dev가 정함: 시안 4-14 문장은 닫힌 시즌·질문 보관용이라 이 셋에 맞지 않는다) */
	soloSeason: '이 시즌은 혼자 쓰는 시즌이 되었어요.',
	seasonDeleted: '이 시즌은 지워졌어요.',
	/** 연 채 시즌이 닫혀 409 season_closed(시안 4-14) */
	seasonClosed: '이 시즌은 답 받기를 멈췄어요.',
	/** 연 채 질문이 보관·지워져 409 question_archived·question_deleted(시안 4-14, flows 3)(#385) */
	questionGone: '이 질문은 이제 없어요.',
	answerGone: '이 답은 이제 없어요',
	/** 아래 탭(정함 12-10 #207 5) */
	/** 아지트 탭(#489, azit-tab-copy.md 1절). 브라우저 탭 제목은 "아지트 · Retrospect" */
	tabAzit: '아지트',
	tabDiary: '다이어리',
	tabSeasons: '시즌',
	tabMore: '더보기'
} as const;
