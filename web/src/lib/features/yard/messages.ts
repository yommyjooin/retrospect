// 마당 문구(frontend.md 2절, web-client-ui.md 3-2). #168에서 features/season에서 옮겼다.
// 정한 문구: design/current/flow-01-entry.md·flow-02-before.md "문구" 표(12-06 6차·8차·9차, 번호는 docs/design/copy-a-1206.md 1절).
export const messages = {
	/** 공개일 칩(proto-yard, 12-02) */
	revealChip: (day: string) => `${day} 공개 예정`,
	/**
	 * 2: 초대 말풍선 본문 두 줄. 시즌 상태별 셋(#717 Q1-717a, 01 화면 순서 2 "본문" 표, docs/content/reveal-after-invite-copy-717.md).
	 * 어느 것을 쓰는지는 `invite-text.ts`가 정한다.
	 */
	inviteBubble: (day: string) => ['답을 하나 남겨 주세요.', `${day}에 함께 공개돼요.`] as const,
	inviteBubbleAfterReveal: ['답을 하나 남겨 주세요.', '남기면 모두의 답을 읽을 수 있어요.'] as const,
	inviteBubbleClosed: ['이 시즌은 답 받기를 멈췄어요.', '지금은 답을 남길 수 없어요.'] as const,
	/** 초대 말풍선 말하는 이 줄(9차, #188). 주인 닉네임이 있으면 */
	inviteFrom: (owner: string) => `${owner}님이 회고에 초대했어요`,
	/** 52: 말하는 이 줄. 시즌 주인 닉네임이 빈 시즌(계약 seasons `owner_nickname` null, #99) */
	inviteOwnerless: '회고에 초대받았어요',
	/** 3: 첫 진입 안내. 두 줄 */
	entryHint: ['트리를 누르면', '질문에 답할 수 있어요'],
	/** 가린 사람(뒷모습)을 눌렀을 때 말풍선(12-06 6차, Q7-14) */
	waitingPersonBubble: '답을 하나 남기면 누구인지 보여요',
	/** 46: 함께한 사람을 눌렀을 때 말풍선 둘째 줄(첫 줄은 닉네임) */
	personBubbleLine: (day: string) => `답은 ${day}에 함께 공개돼요`,
	/** 닉네임 줄 링크 이름(#714, content-writer 12-22): 가는 곳을 말한다. 볼 수 있다는 약속은 하지 않는다 */
	personAzitLink: (nickname: string) => `${nickname}의 아지트로 가기`,
	myAzitLink: '내 아지트로 가기',
	/** 내 말풍선의 닉네임 뒤 표 */
	meMark: '(나)',
	/** 마당 머리 ←(flows 2 "마당 구성") */
	back: '시즌 목록으로',
	/** 다이어리 시즌 안 화면에서 연 마당의 ←(#544, docs/content/diary-to-madang-copy.md 6절) */
	backToDiarySeason: '다이어리 시즌으로',
	/** 남의 아지트 시즌 안 화면에서 연 마당의 ←(#544, 6절). 닉네임은 자르지 않는다 */
	backToAzitSeason: (nickname: string) => `${nickname}의 아지트 시즌으로`,
	/** 38: 마당 머리 공유(초대) 버튼 aria-label */
	invite: '초대장 보내기',
	// --- 지난 시즌(#293, 문구 docs/content/past-season-copy-293.md 2절 추천안) ---
	/** 2-1: 제목 */
	endedTitle: '이 시즌은 끝났어요',
	/** 2-A */
	endedLine: '함께한 사람만 이 시즌을 볼 수 있어요.',
	/** 2-a: 로그인한 사람의 단추 */
	endedToSeasons: '시즌 탭으로 가기',
	/** 2-α: 로그인 안 한 사람의 글자 링크와 읽는 이름 */
	endedLogin: '이 시즌을 함께했다면 로그인',
	endedLoginLabel: '이 시즌을 함께했다면 로그인, 로그인 시트 열기',
	// --- 공개 후(흐름 03 ①, #201, design/current/flow-03-reveal.md "문구") ---
	/** 공개 후 칩(12-02) */
	revealedChip: '공개 완료',
	/** 공개 후 마당의 우체통(#871 10-9): 말 하나와 접근 이름 셋 */
	mailboxWords: '새 질문이 있어요',
	mailboxEmpty: '공개일 질문',
	mailboxFlag: '새 질문이 있어요. 공개일 질문 열어보기',
	mailboxLetter: '공개일 질문. 내 답 보기',
	/** 트리 버튼 이름(시안 html drawLit): 읽는 사람. 함께하지 않은 사람은 공개 전과 같은 "트리: 질문 보기" */
	treeRead: '트리: 모두의 답 읽기',
	/** 첫 진입 안내(flows 7 Q7-18, 자리 문구 content-writer): 읽는 사람 처음 한 번 / 답 없는 시즌 주인 매번 / 함께하지 않은 사람 매번 */
	hintRead: ['트리를 누르면', '모두의 답을 볼 수 있어요'],
	hintOwner: ['트리를 누르면', '답을 읽고 남길 수 있어요'],
	hintOutsider: ['트리를 누르면 질문에 답할 수 있어요', '하나 남기면 모두의 답이 열려요'],
	/** 얼굴 장식 이름: 함께하지 않은 사람에게(닉네임 없음, 시안 2-3) */
	faceOrnament: '얼굴 장식',
	/** 이름표(2-2): 버튼 이름과 둘째 줄 */
	nameTagLabel: (nickname: string) => `${nickname}님 답 넘겨 읽기`,
	nameTagLine: '한 번 더 누르면 답을 넘겨 봐요',
	/** 함께하지 않은 사람이 장식을 눌렀을 때(2-4, 12-06 6차) */
	anonOrnamentBubble: '답을 하나 남기면 누구인지 보여요',
	/** 내 장식 아래 표 */
	/** 마당 멈춤 단추 이름(#714, 대표 12-23 "정지" "재생"). 상태는 이름이 바뀌는 것으로 알린다(aria-pressed 없음) */
	moveStop: '정지',
	moveResume: '재생',
	// --- 공개일 연출(③, #282, reveal-spec 2·3·8절, design/current/flow-03-reveal.md 1-x 문구) ---
	/** 건너뛰기(글자 버튼) */
	skip: '건너뛰기',
	/** 4단계 안내 제목·둘째 줄(role=status), 내 사람 버튼 이름(오브제 동작 말이라 "걸기") */
	askTitle: '트리에 불을 켜 볼까요?',
	askLine: '내 불빛을 톡 눌러서 트리에 불을 켜요',
	myLight: '내 불빛을 트리에 걸기',
	/** 연출 장면 이름(끝나면 둘째 문장이 바뀐다) */
	revealScene: '공개일 장면. 눈길에 모인 사람들이 트리의 얼굴 장식이 돼요',
	revealSceneDoneBig: '공개일 장면. 불 켜진 트리에 함께한 사람들이 얼굴 장식으로 달렸어요',
	revealSceneDoneStand: '공개일 장면. 불 켜진 트리 앞 눈길에 함께한 사람들이 서 있어요',
	/** 31명 이상 팻말 글(자리 문구, 대표 12-11: 숫자를 보인다)과 버튼 이름(reveal-spec 6-2) */
	signText: (count: number) => `함께한 ${count}명`,
	signLabel: (total: number) => `함께한 사람 ${total}명 모두 보기, 닉네임 가나다순`,
	signLabelOutsider: '함께한 사람 보기',
	// --- 둘러보기 말풍선(#462, flows 2절·7절, 확정 문구 PM·content-writer 12-16) ---
	tour: {
		/** 스크린리더 묶음 이름 */
		name: '마당 둘러보기',
		next: '다음',
		gotIt: '알겠어요',
		skip: '건너뛰기',
		/** 공개 전 판 */
		tree: '트리를 누르면 질문이 열려요',
		personFront: '사람을 누르면 닉네임이 보여요',
		personBack: '답을 하나 남기면 누구인지 보여요',
		chip: '이 날 모두의 답이 함께 공개돼요',
		/** 공개 후 판: 읽는 사람 / 함께하지 않은 사람 */
		treeReader: '트리를 누르면 모두의 답을 볼 수 있어요',
		treeOutsider: '트리를 누르고 하나 남기면 모두의 답이 열려요',
		faceReader: '얼굴을 누르면 그 사람의 답이 보여요',
		faceOutsider: '답을 하나 남기면 누구인지 보여요'
	}
} as const;
