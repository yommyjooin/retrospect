// 질문 시트·종이 글쓰기 문구(frontend.md 2절, web-client-ui.md 3-2).
// 정한 문구: design/current/flow-01-entry.md "문구" 표(12-06 3차 동사 "남기기", 8차·9차). 번호는 docs/design/copy-a-1206.md 1절.
// 흐름 02(#168) 문구: design/current/flow-02-before.md "문구" 표.
export const messages = {
	sheetTitle: '질문에 답하기',
	tabQuestions: '질문',
	/** [질문] 맨 아래(참여자, #737). 30개가 차면 단추 자리에 문장만(flows 5) */
	contribute: '질문 추가하기',
	contributeFull: '질문은 30개까지 둘 수 있어요.',
	tabPeople: '함께한 사람',
	/** 질문 시트 첫 줄(12-06 3차) */
	sheetLead: '하나만 남겨도 괜찮아요.',
	/** 질문 시트 구역 머리글(#737 F3, 12-03·12-04 "문구는 그대로") */
	zonePast: '지난날',
	zonePresent: '오늘',
	zoneFuture: '다가올 날',
	write: '쓰기',
	mine: '내 답',
	rowWrite: (q: string) => `${q}, 쓰기`,
	/** 누르면 내 답 읽기가 먼저 열린다(#479 문구 6). 닫힌 시즌의 보이는 답도 같은 글(rowMineClosed를 합침) */
	rowMine: (q: string) => `${q}, 내 답 보기`,
	/** 4-5: 나만 보는 답의 줄 이름(칩은 "내 답" 그대로, 12-05). #479 PM 판단: "보기" */
	rowPrivate: (q: string) => `${q}, 나만 보는 내 답 보기`,
	/** 39·29: [질문] 칸을 불러오지 못함(2-6) */
	questionsFailed: '질문을 불러오지 못했어요.',
	/** 닉네임 바로 뒤 내 표시(12-16 #459, 대표 원문 "\"나\"를 (나) 로 바꿔줘"). 장면의 "나"는 yard 문구라 그대로다 */
	me: '(나)',
	/** 4: [함께한 사람] 남기기 전(12-06 9차) */
	peopleBeforeLeave: '답을 하나 남기면 함께한 사람이 보여요.',
	/** 38: 초대 링크 버튼([함께한 사람] 맨 아래, 남기기 전 한 줄 아래) */
	invite: '초대장 보내기',
	/** 혼자 시즌 안내(#241, docs/content/solo-season-logout-copy.md 1~3절) */
	soloBefore: '혼자 쓰는 시즌이에요. 함께 쓰려면 링크 시즌으로 바꿀 수 있어요.',
	soloAfter: '혼자 쓰는 시즌이에요.',
	soloLink: '시즌 관리 열기',
	soloLinkAria: '시즌 관리 열기, 링크 시즌으로 바꾸는 곳',
	/** 종이 글쓰기 */
	closeNew: '쓰지 않고 닫기',
	/** 다이어리에서 연 고치기의 ×(#480이 정할 때까지 그대로) */
	closeEdit: '고치지 않고 닫기',
	/** 내 답 고치기의 ×: 내 답 읽기로 돌아간다(#479 문구 7a) */
	closeEditToRead: '고치지 않고 내 답으로 돌아가기',
	/** 내 답 읽기·닫힌 시즌 글쓰기의 ×(#479 문구 7b, #426) */
	closeClosed: '닫기',
	/** 스크린리더용: 글 칸을 눌러 입력칸이 열린 것을 알린다(문구 28, 지금 코드는 `aria-live="polite"`). 알약이 생기는 것은 알리지 않는다 */
	editingNow: '고치는 중',
	/** 고칠 수 있는 내 답 글 칸의 접근 설명(#691 문구 27). 보이는 글자가 아니다 */
	editHint: '눌러서 고칠 수 있어요',
	/** 머리 ⋯의 이름(#691 문구 26, 다이어리 ⋯와 같은 이름) */
	moreActions: '이 답에 할 수 있는 것',
	/** 내 답 읽기 아래 줄(#479 문구 3). 조사를 고르지 않는다 */
	readByline: (nickname: string) => `${nickname} 이름으로 남긴 답이에요`,
	/** 고치기에서 나갈 때 확인 시트(#479 문구 1·2, PM 판단 보조 줄) */
	discardTitle: '고친 글을 저장하지 않고 나갈까요?',
	/** 12-17 대표 결정("가 a"): 사라지는 것과 그대로인 것을 한 쌍으로 */
	discardSub: '지금 고친 내용은 사라져요. 전에 남긴 답은 바뀌지 않아요.',
	discardConfirm: '나가기',
	discardKeep: '이어서 하기',
	/** #458 띠(문구 4·4a): 이미 답이 있어 남기지 못했다. 안내라 오류 색이 아니다 */
	/** 문구 9(12-17 대표, 4를 덮음) */
	alreadyBand: '이 질문에 남긴 답이 이미 있어요. 방금 쓴 글은 이 기기에 임시 저장했어요.',
	alreadyLink: '남긴 답 보기',
	// --- 임시 저장된 글(#458 Q3-458b A, 12-17 대표, 문구 10~15) ---
	tempRegion: '임시 저장된 글',
	tempTitle: '이 기기에 임시 저장된 글이 있어요',
	tempLoad: '불러와 고치기',
	tempDelete: '지우기',
	tempNote: '이 글은 이 기기에만 있어요. 쓴 날부터 30일이 지나거나 로그아웃하면 지워져요.',
	/** 스크린리더 이름: 줄의 버튼은 무엇의 버튼인지 앞에 붙인다(시안 7절) */
	tempLoadLabel: '임시 저장된 글 불러와 고치기',
	tempDeleteLabel: '임시 저장된 글 지우기',
	deleteTitle: '임시 저장된 글을 지울까요?',
	deleteSub: '지운 글은 다시 볼 수 없어요. 전에 남긴 답은 바뀌지 않아요.',
	deleteKeep: '그대로 두기',
	deleteConfirm: '지우기',
	/** 바꿔 남기기 확인 시트(문구 14·15): 보이는 답과 나만 보는 답의 제목·동사만 다르다 */
	replaceTitle: '전에 남긴 답이 이 글로 바뀌어요. 저장할까요?',
	/** 나만 보는 답의 "다시 남기기" 길은 누른 링크와 같은 동사(문구 14a 앞 판, 12-22 #691 PM 판단) */
	replaceTitleLeaveAgain: '전에 남긴 답이 이 글로 바뀌어요. 남길까요?',
	replaceTitlePrivate: '전에 저장한 나만 보는 답이 이 글로 바뀌어요. 저장할까요?',
	replaceSub: '바뀌기 전의 답은 다시 볼 수 없어요.',
	replaceLeave: '남기기',
	replaceSave: '저장',
	/** 읽는 중 답이 지워짐(문구 5) */
	answerGone: '이 답은 이제 없어요',
	/** 닫힌 시즌 글쓰기 아래 줄(#426) */
	closedNote: '답 받기를 멈춘 시즌이라 고칠 수 없어요',
	/** 다시 열린 새 답 글쓰기(아직 남기지 않은 글)의 아래 줄(#454) */
	closedNoteNew: '답 받기를 멈춘 시즌이라 남길 수 없어요',
	pastNoteNew: '지난 시즌이라 남길 수 없어요',
	/** 글쓰기를 연 사이 시즌이 닫혀 서버가 거절했다(409 season_closed, #426) */
	seasonClosedWhileWriting: '이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.',
	/** 지난 시즌 글쓰기 아래 줄(#293 3-E) */
	pastNote: '지난 시즌이라 고칠 수 없어요',
	/** 지난 시즌의 나만 보는 답을 다시 보이게 하는 글자링크(#293, flows 9 "지난 시즌의 답 동작") */
	shareAgain: '함께한 사람에게도 보이기',
	/** 남기기·저장을 누른 순간 지난 시즌이 되었다: 서버 409 season_past(#293 3-A·3-C) */
	pastOnLeave: '이 시즌은 지난 시즌이 되었어요. 쓰던 글은 이 기기에 남아 있어요.',
	pastOnEdit: '이 시즌은 지난 시즌이 되었어요. 고치던 글은 이 기기에 남아 있어요.',
	leave: '남기기',
	/** 고칠 때 머리 알약(나만 보는 답 12-06 Q3-11 A, 보이는 답 12-22 #691 Q3-691a B). 새 답을 처음 낼 때만 "남기기" */
	save: '저장',
	/** 보내는 중 단추 글(#454 W-454a~e). 접근 이름도 보이는 글 그대로다 */
	leaving: '남기는 중…',
	saving: '저장 중…',
	leavingAgain: '다시 남기는 중…',
	showingAgain: '보이게 하는 중…',
	makingPrivate: '바꾸는 중…',
	/** 응답을 받지 못했다(끊김·20초): 서버가 받았는지 모른다(#454 W-454f) */
	unsureLeave: '남겨졌는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요.',
	unsureSave: '저장됐는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요.',
	/** 고치기 아래 글자 링크(12-04) */
	toPrivate: '나만 보기로 바꾸기',
	/** 나만 보는 답 아래 줄(한 덩어리, 12-06 2차). 가운뎃점 앞은 줄바꿈 안 되는 빈칸 */
	privateLine: '나만 보는 답이에요\u00a0·',
	/** 닫힌 시즌의 나만 보는 답: 아래 링크가 없어 가운뎃점도 없다(#397) */
	privateLineAlone: '나만 보는 답이에요',
	leaveAgain: '다시 남기기',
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
	/** 43: 빈 채로 "저장" */
	emptySave: '한 줄만 적어도 저장할 수 있어요',
	/** 4-4 */
	madePrivate: '이제 나만 봐요',
	/** 41: 4-6B */
	savedPrivate: '나만 보기로 저장했어요',
	/** 42: 4-7 */
	leftAgain: '다시 남겼어요',
	/** 마지막 보이는 답을 나만 보기로 바꾸려 할 때(P13, 공개 전후 같음). 서버 409 last_visible_answer도 같은 글 */
	lastVisible: '이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.',
	/** 40: 나만 보기 확인 시트(4-3). 공개 전 설명 */
	privateTitle: '이 답을 나만 볼까요?',
	privateDesc: '다른 사람에게는 보이지 않고, 나에게는 그대로 남아요.',
	privateConfirm: '나만 보기',
	privateKeep: '그대로 두기',
	/** 글쓰기 띠(flow-01 6-2, 12-05 · 동사 12-06 3차). 나만 보기·저장·다시 남기기 실패도 이 띠(#168 PM 판단, 시안 빈 곳 9) */
	failed: '남기지 못했어요. 다시 남겨 주세요.',
	/** 고치기의 실패 띠(#691 문구 22): 머리 단추가 "저장"이다. 새 답 쓰기는 위 `failed` 그대로 */
	failedSave: '저장하지 못했어요. 다시 해 주세요.',
	// --- 공개 후(흐름 03 ①, #201, design/current/flow-03-reveal.md "문구"·html) ---
	/** 읽기 시트 제목(3-1) */
	readTitle: '질문별로 읽기',
	/** 공개일 질문 카드 머리·글쓰기 표시(3-4·6-3, 자리 문구) */
	revealQuestion: '공개일 질문',
	/** 공개 후 읽기 시트의 로그인 링크(docs/content/season-tab-copy.md 6-B·8-A) */
	loginLink: '이미 답을 남겼다면 로그인',
	loginLinkLabel: '이미 답을 남겼다면 로그인, 로그인 시트 열기',
	/** 함께하지 않은 사람의 질문만 시트 맨 위 한 줄(3-7, 자리 문구) */
	outsiderLead: '답을 하나 남기면 모두의 답을 읽을 수 있어요.',
	/** 읽기 시트 [질문] 칸을 불러오지 못함(Q7-19, 한 줄은 자리 문구 content-writer) */
	answersFailed: '답을 불러오지 못했어요.',
	/** 3-3: 내 나만 보는 답 카드 위 회색 줄 */
	privateMark: '나만 보는 답',
	/** 답 카드 이름(html arowHTML): "{닉네임}[(나)], [나만 보는 답, ]{12월 N일}, 넘겨 읽기" */
	cardLabel: (nickname: string, isMe: boolean, isPrivate: boolean, day: string) =>
		`${nickname}${isMe ? '(나)' : ''}${isPrivate ? ', 나만 보는 답' : ''}, ${day}, 넘겨 읽기`,
	/** 읽는 사람 [질문] 접힌 줄 이름(#714): 내 답이 있으면 꼬리를 붙인다(나만 보는 답뿐이어도). 칩이 없어서 이름이 알린다 */
	foldRowMine: (q: string) => `${q}, 내 답 있음`,
	/** 펼친 줄 맨 위 내 답 카드 이름(#714, content-writer 12-22): 열린 시즌은 고치기, 닫힌 시즌은 읽기 */
	myCardEdit: '내 답, 고치기',
	myCardRead: '내 답, 읽기',
	/** 나만 보는 내 답 카드 이름: 앞에 "나만 보는 답"이 든다(화면 위 회색 줄과 같은 말) */
	myCardPrivate: (closed: boolean) => `나만 보는 답, ${closed ? '읽기' : '고치기'}`,
	/** 펼친 줄 맨 아래 쓰기 줄(#714): 내 답이 없는 열린 시즌 질문 */
	writeLine: '이 질문에 답 쓰기',
	/** [함께한 사람] 사람 줄 이름: 누르면 그 줄 아래에 답 목록이 펼쳐진다(#460, docs/content/read-sheet-459-460-copy.md 1-A). 펼침은 aria-expanded가 알린다 */
	personLabel: (nickname: string, isMe: boolean) => `${nickname}${isMe ? '(나)' : ''}, 답 목록`,
	/** [함께한 사람] 다른 사람 줄 오른쪽 링크(#501): 그 사람의 아지트로. 보이는 글과 읽는 이름(content-writer 12-17) */
	azitLink: '아지트',
	azitLinkLabel: (nickname: string) => `${nickname}의 아지트로 가기`,
	/** 내 줄의 아지트 링크 이름(#714 11 자리 표 8) */
	azitLinkMine: '내 아지트로 가기',
	/** 펼친 답 줄 이름(copy 2): "{질문}, [나만 보는 답, ]{날짜}, 넘겨 읽기" */
	personAnswerLabel: (question: string, isPrivate: boolean, day: string) =>
		`${question}${isPrivate ? ', 나만 보는 답' : ''}, ${day}, 넘겨 읽기`,
	/** 펼친 자리를 불러오는 중(스크린리더) */
	loadingPanel: '불러오는 중',
	/** 공개 후 새 답 아래 줄 뒤 반(6-1, 자리 문구). "모두에게"는 쓰지 않는다 */
	lineAfterReveal: '바로 함께 읽어요',
	/** 40: 나만 보기 확인 시트 공개 후 설명(12-06 9차 40, 6-4) */
	privateDescAfter: '이 답에 남은 한마디도 다른 사람에게 보이지 않고, 나에게는 그대로 남아요.',
	// --- 넘겨보기(흐름 03 ②, #201, design/current/flow-03-reveal.md "문구"·html renderFlip). 끝 장 문구는 자리 문구(content-writer) ---
	/** 뒤로, 사람별 제목, 공개된 답이 없음(4-6, 12-05) */
	flipBack: '뒤로',
	flipCardRole: '넘겨보는 답',
	flipPersonTitle: (nickname: string) => `${nickname}님의 답`,
	noSharedAnswer: '아직 남겨 둔 답이 없어요',
	/** 넘겨보기를 열 답을 받지 못함(flows 7 "토스트 + 다시 시도", 자리 문구) */
	openFailed: '답을 불러오지 못했어요. 다시 눌러 주세요.',
	/** 아래 ←/→(html .fnav aria-label) */
	flipPrev: '이전 답',
	flipNext: '다음 답',
	/** 스크린리더 문장: 바뀔 때마다(시안 "접근성") */
	flipLive: (nickname: string, question: string) => `${nickname}님의 답. ${question}`,
	flipLiveEnd: '끝까지 넘겼어요',
	/** 한 통씩 넘겨 읽기 머리(html .kick)와 소인 "12.25 도착"(4-4) */
	flipMixedTitle: '도착한 답',
	stampArrived: '도착',
	/** 끝 장 돌아가기: 시트에서 왔으면 목록, 마당에서 왔으면 트리 */
	toList: '목록으로 돌아가기',
	toTree: '트리로 돌아가기',
	/** 한 통씩 끝 장(4-5) */
	mixedEndTitle: '모두 넘겨 읽었어요',
	mixedEndLine: '이제 트리를 누르면 질문이나 함께한 사람을 골라 읽을 수 있어요.',
	toTreeGo: '트리로 가기',
	/** 사람별 끝 장·내 빈 장(4-3, 4-7) */
	personEnd: (nickname: string, isMe: boolean) => (isMe ? '내 답을 끝까지 넘겼어요' : `${nickname}님 답을 끝까지 넘겼어요`),
	personEndLine: '다른 사람의 답도 읽어 볼 수 있어요.',
	nextPerson: (nickname: string) => `다음 사람, ${nickname}`,
	emptyMineLine: '질문을 골라 지금 남겨도 바로 함께 읽어요.',
	writeFromEmpty: '질문 보고 쓰기',
	/** 질문별 끝 장. 질문 구역이 계약에 없어(#194) 공개 전 질문 모두가 한 구역이다 */
	zoneEnd: '질문별 답을 끝까지 넘겼어요',
	zoneEndReveal: '공개일 질문 답을 끝까지 넘겼어요',
	zoneEndLine: (fromList: boolean) => `${fromList ? '목록으로' : '트리로'} 돌아가 다른 사람의 답도 읽어 봐요.`,
	/** 공개일 연출 끝 장면(1-5) */
	revealEndTitle: (day: string) => `${day}, 공개됐어요`,
	mixedRead: '한 통씩 넘겨 읽기',
	/** 읽기 시트 맨 아래 연출 다시 보기(3-9, 자리 문구) */
	replay: '공개일 연출 다시 보기',
	readLater: '나중에 트리에서 골라 읽을게요',
	// --- 한마디(#481, flows 7 "한마디"·"최소 범위 [12/25]"). 문구는 12-17 #485 확정 ---
	commentPlaceholder: (nickname: string) => `${nickname}님에게 한마디`,
	commentSend: '쓰기',
	commentWrote: '한마디를 썼어요',
	commentListLabel: '한마디',
	hiddenListLabel: '숨긴 한마디',
	commentsFailed: '한마디를 불러오지 못했어요.',
	/** 내 답 카드 입력 줄 자리표시(12-17, planner 추천 A, 확정 12-17 #485) */
	myCommentPlaceholder: '내 답에 한마디',
	showHidden: '숨긴 한마디 보기',
	commentDelete: '지우기',
	commentDeleteLabel: (nickname: string) => `${nickname}의 한마디 지우기`,
	commentHide: '숨기기',
	commentHideLabel: (nickname: string) => `${nickname}의 한마디 숨기기`,
	commentUnhide: '다시 보이기',
	commentUnhideLabel: (nickname: string) => `${nickname}의 한마디 다시 보이기`,
	deleteCommentTitle: '이 한마디를 지울까요?',
	deleteCommentDesc: '지우면 되돌릴 수 없어요.',
	deleteCommentFailed: '지우지 못했어요. 다시 해 주세요.',
	hideFailed: '숨기지 못했어요. 다시 해 주세요.',
	unhideFailed: '다시 보이게 하지 못했어요. 다시 해 주세요.',
	/** 목록 카드 질문 단추의 설명(Q11-590a). 개수·본문 없음 */
	cardHasComments: '한마디 있음',
	commentWriteFailed: '쓰지 못했어요. 다시 해 주세요.',
	/** GET·POST 403·404 같은 한 문장(flows 7 "한마디 요청 결과", Q7-485a A) */
	commentClosed: '이 답의 한마디를 이제 볼 수도 쓸 수도 없어요.',
	/** POST 409 nickname_required */
	commentNicknameRequired: '닉네임을 지으면 한마디를 쓸 수 있어요.',
	/** 429 too_many_requests(12-17 Q7-481b A): 숫자 없음 */
	commentTooMany: '잠시 뒤에 다시 써 주세요.',
	// --- 시즌 안 화면 목록 카드·한 장 화면(#568, flows 11 "시즌 안 화면 공통") ---
	/** 목록 카드의 읽는 이름 */
	listCardLabel: (day: string) => `${day}에 남긴 답`
} as const;
