// 흐름 04 화면 문구(시즌 만들기·초대 시트·시즌 주인 머리·시즌 관리, frontend.md 2절, web-client-ui.md 3-2).
// 출처: design/current/flow-04-season.md "문구" 표. "정함"은 대표 결정, 나머지는 추천(content-writer가 다듬는다).
// 흐름 01·02 문구(messages.ts)와 파일을 나눴다(흐름 02 작업과 같은 줄을 고치지 않게).
import type { VisibilityWire, ZoneWire } from './manage-wire';

export const zoneNames: Record<ZoneWire, string> = { past: '지난날', present: '오늘', future: '다가올 날' };

export const visibilityNames: Record<VisibilityWire, { name: string; line: string }> = {
	link: { name: '링크가 있는 사람', line: '링크를 받은 친구들과 함께 남겨요.' },
	private: { name: '나만', line: '혼자 돌아보는 시즌이에요.' }
};

export const createMessages = {
	/** 머리 */
	quit: '시즌 만들기 그만두기',
	back: '앞 단계로',
	next: '다음',
	/** 1단계 */
	step1Title: '무엇을 돌아볼까요?',
	step1Line: '질문 세트를 고르면, 다음에서 고칠 수 있어요.',
	setsLabel: '질문 세트',
	/** 정함(12-06 12차 보충) */
	preparing: '준비 중',
	/** 2단계 */
	step2Title: '질문 목록',
	step2Line: '위에서부터 차례로 보여요.',
	addQuestion: '질문 더하기',
	/** 안내 한 줄(flows 10 "문구" 1, 가안). 터치와 마우스가 다르다 */
	listHintTouch: '줄을 누르면 고칠 수 있어요. 밀면 빼고, 길게 눌러 끌면 순서를 바꿔요.',
	listHintMouse: '줄을 누르면 고치고, 옮기고, 뺄 수 있어요.',
	addRowName: (zone: string) => `${zone}에 질문 더하기`,
	/** 질문 다듬기 편집 모드(#675 5절, content-writer 확정 전 가안): 단추 글자, − 의 이름, 토스트 */
	edit: '편집',
	editDone: '완료',
	removeName: (text: string) => `${text} 빼기`,
	removedToast: '질문을 뺐어요',
	undo: '되돌리기',
	/** flows 5 확정 표 */
	thirty: '질문은 30개까지 둘 수 있어요. 하나를 빼면 다시 더할 수 있어요.',
	noQuestions: '질문을 하나 이상 두어 주세요.',
	/** #674 가안(content-writer 확정 전): ≡ 손잡이 이름·들었을 때 안내·옮긴 뒤 알림 */
	handleName: (text: string, lifted: boolean) => `${text} ${lifted ? '들었어요' : '옮기기'}`,
	liftedHint: '들었어요. 놓을 질문을 누르세요.',
	moved: (text: string, from: number, to: number) => `${text}: ${from}번째에서 ${to}번째로 옮겼어요.`,
	editTitle: '질문 고치기',
	addTitle: '질문 더하기',
	zoneLabel: '구역',
	addZoneLabel: '어디에 더할까요?',
	questionLabel: '질문',
	keep: '이대로 두기',
	remove: '이 질문 빼기',
	add: '더하기',
	emptyQuestion: '질문을 적어 주세요.',
	/** 3단계 */
	step3Title: '공개일 · 시즌 이름',
	step3Line: '이날 모두의 답이 함께 공개돼요.',
	dateKey: '날짜',
	timeKey: '시각',
	titleLabel: '시즌 이름',
	clearTitle: '시즌 이름 지우기',
	emptyTitle: '시즌 이름을 적어 주세요.',
	pastTime: '지금보다 뒤의 때로 골라 주세요.',
	revealQuestionLabel: '공개일 질문',
	addRevealTitle: '공개일 질문 더하기',
	/** 정함(12-04) */
	revealChip: '공개일에 공개돼요',
	revealQuestionLine: '공개일에 처음 보이는 질문이에요.',
	/** 4단계 */
	step4Title: '누가 들어올까요?',
	summaryLabel: '이렇게 만들어요',
	/** 요약 이름 칸(#675 3절, content-writer 확정 전 가안) */
	summaryReveal: '공개일',
	summaryWho: '누가',
	summaryMore: (n: number) => `외 ${n}개`,
	create: '시즌 만들기',
	creating: '만드는 중…',
	/** 만들지 못했어요(4-3) */
	failedTitle: '시즌을 만들지 못했어요',
	failedLine: '적어 둔 내용은 그대로 있어요.',
	retry: '다시 만들기',
	/** 하루 20개(4-4). 시각 대신 길이(12-05) */
	limitedTitle: '오늘은 시즌을 더 만들 수 없어요',
	limitedLine: (hours: number) => `${hours}시간쯤 뒤에 다시 만들 수 있어요.`,
	/** 그만두기(4-5) */
	quitTitle: '시즌 만들기를 그만둘까요?',
	quitLine: '적어 둔 내용은 남지 않아요.',
	quitConfirm: '그만두기',
	quitKeep: '계속 만들기'
} as const;

export const inviteMessages = {
	/** 정함(0-15 버튼 이름) */
	title: '초대장 보내기',
	line: '링크나 코드를 받은 사람이 이 마당에 들어와요.',
	linkLabel: '초대 링크',
	codeLabel: '초대 코드',
	copyLink: '링크 복사',
	copyCode: '코드 복사',
	/** 카드가 없을 때(닫힌 시즌, 카드 실패)의 주 단추 */
	share: '공유하기',
	/** 카드 만드는 중·준비됨일 때의 주 단추(#737, docs/content/737-invite-card-copy.md 5) */
	sendCard: '초대장 보내기',
	making: '초대장을 만드는 중',
	linkCopied: '링크를 복사했어요',
	codeCopied: '코드를 복사했어요',
	copyFailed: '복사하지 못했어요. 길게 눌러 직접 복사해 주세요.',
	/** 닫힌 시즌: 새 답을 받지 않아 "답을 남기고"를 쓰지 않는다(flows invite-card-737 "닫힌 시즌") */
	shareText: '회고에 초대할게요',
} as const;

/**
 * 초대 시트가 보내는 글(#766, 대표 12-25): "{닉네임}님의 회고 초대장이 도착했어요.\n‘{시즌 이름}’, {날짜 줄}."
 * 닉네임을 모르면 첫 줄은 "회고 초대장이 도착했어요.", 날짜 줄이 없으면(공개 뒤) 둘째 줄은 "‘{시즌 이름}’". 마침표가 겹치지 않게 한다.
 * `dateLine`은 엽서가 쓰는 같은 값(`cardPlan().dateLine`)이다
 */
export function inviteShareText(nickname: string | null, title: string, dateLine: string | null): string {
	const first = `${nickname ? `${nickname}님의 ` : ''}회고 초대장이 도착했어요.`;
	const quoted = `‘${title}’`;
	if (dateLine === null) return `${first}\n${quoted}`;
	const tail = dateLine.endsWith('.') ? dateLine : `${dateLine}.`;
	return `${first}\n${quoted}, ${tail}`;
}

export const headMessages = {
	/** 마당 머리 ←는 시즌 목록(`/`)으로 간다(공개 전·후 같은 이름, 흐름 03 2-5) */
	back: '시즌 목록으로',
	/** 정함(12-04 Q10-5) */
	manage: '관리',
	share: '초대장 보내기',
	fullName: (title: string) => `${title}, 시즌 이름 전체 보기`
} as const;

export const manageMessages = {
	title: '시즌 관리',
	back: '마당으로',
	info: '시즌 정보',
	closedTag: '답 받기 멈춤',
	rowTitle: '시즌 이름',
	rowQuestions: '질문',
	rowReveal: '공개일',
	rowRevealQuestion: '공개일 질문',
	rowTransition: '답 받는 기간',
	rowWho: '누가',
	invite: '초대장 보내기',
	people: '함께한 사람',
	peopleLine: '닉네임만 보이고, 휴대폰 번호는 시즌 주인에게도 보이지 않아요.',
	me: '(나)',
	save: '저장',
	/** 시트 */
	titleSheet: '시즌 이름',
	/** 추천 문구, content-writer 확인 (#191). 서버 400 invalid_title(1–40자 밖 등). 빈 칸은 보내지 않고 createMessages.emptyTitle. 칸이 코드 포인트 40자(TITLE_MAX)에서 멈추는 것과 같은 수 */
	invalidTitle: '시즌 이름은 40자까지 적을 수 있어요.',
	revealSheet: '공개일 바꾸기',
	revealSheetLine: '공개일을 바꾸면 답 받는 기간도 같이 바뀌어요.',
	withinHour: '지금부터 1시간 뒤보다 늦은 때로 골라 주세요.',
	transitionSheet: '언제까지 답을 받을까요?',
	transitionSheetLine: '이 시각이 지나면 답을 남길 수 없고, 지난 시즌으로 보여요.',
	transitionRange: '공개일 다음 날부터 90일 안으로 골라 주세요.',
	revealQuestionSheet: '공개일 질문',
	whoSheet: '누가 들어올까요?',
	whoRefused: '그사이 남긴 답이 생겨서, 혼자 시즌으로 바꿀 수 없어요.',
	/** 저장 토스트 */
	savedTitle: '시즌 이름을 고쳤어요',
	savedReveal: '공개일을 바꿨어요',
	savedTransition: '답 받는 기간을 바꿨어요',
	savedRevealQuestion: '공개일 질문을 고쳤어요',
	savedQuestion: '질문을 고쳤어요',
	addedQuestion: '질문을 더했어요',
	duplicateQuestion: '이미 같은 질문이 있어요.',
	toLink: '이제 링크로 들어올 수 있어요',
	toPrivate: '이제 나만 보는 시즌이에요',
	/** 질문 다듬기(관리) */
	questionsTitle: '질문 목록',
	lockedTitle: '질문 보관·지우기',
	lockedAnswered: '답이 달린 질문이라 글은 고칠 수 없어요.',
	lockedRevealed: '공개된 뒤라 고칠 수 없어요.',
	lockedClosed: '답 받기를 멈춘 시즌이라 고칠 수 없어요.',
	/** 질문 고치기 시트 보관하기·지우기 단추 위 설명(#737 문구 29) */
	archiveLine:
		'보관하면 마당과 질문 목록에서 빠지고, 새 답을 받지 않아요. 이미 남긴 답은 쓴 사람의 다이어리에 남아요. "다시 보이기"로 언제든 되돌릴 수 있어요.',
	archive: '보관하기',
	archiveName: (text: string) => `${text} 보관하기`,
	deleteQuestion: '이 질문 지우기',
	deleteQuestionTitle: '이 질문을 지울까요?',
	deleteQuestionLine: '이 질문에 남긴 답은 쓴 사람의 다이어리에만 남아요. 지우면 되돌릴 수 없어요.',
	/** 답이 없는 질문(문구 31) */
	deleteQuestionLineEmpty: '지우면 되돌릴 수 없어요.',
	deleteConfirm: '지우기',
	keep: '그대로 두기',
	/** 답 받기 멈추기 확인 창의 취소 단추(문구 13). 지우기 확인 창은 `keep` 그대로 */
	keepClose: '그대로',
	lastTitle: '마지막 질문은 뺄 수 없어요',
	lastLine: '질문이 없는 시즌은 둘 수 없어서, 이 질문을 빼려면 시즌을 지워야 해요.',
	toDeleteSeason: '시즌 지우기로',
	archivedLabel: '보관한 질문',
	unarchive: '다시 보이기',
	archived: '질문을 보관했어요',
	holdsLastAnswer: '이 질문에만 답을 남긴 사람이 있어요.',
	unarchived: '질문이 다시 보여요',
	archiveThirty: '질문이 30개라, 하나를 빼야 다시 보이게 할 수 있어요.',
	deletedQuestion: '질문을 지웠어요',
	/** 닫기·지우기(10-C) */
	close: '답 받기 멈추기',
	closeTitle: '답 받기를 멈출까요?',
	/** 공개 전(문구 10) */
	closeLine: '새 답을 남길 수 없게 돼요. 받은 답과 공개일은 그대로예요. 공개일 전에는 다시 받을 수 있어요.',
	/** 공개 후(문구 11, 다시 받을 수 없다) */
	closeLineRevealed: '새 답을 남길 수 없게 돼요. 받은 답은 그대로예요. 공개 뒤에는 다시 받을 수 없어요.',
	closeInstead: '그사이 남긴 답이 생겨서 지울 수 없어요. 대신 답 받기를 멈출 수 있어요.',
	closed: '답 받기를 멈췄어요',
	reopen: '답 다시 받기',
	reopenTitle: '답을 다시 받을까요?',
	reopenLine: '새 답을 다시 남길 수 있어요.',
	reopened: '답 받기를 다시 시작했어요',
	delete: '시즌 지우기',
	deleteTitle: '시즌을 지울까요?',
	deleteLine: '지운 시즌은 되돌릴 수 없어요.',
	deleted: '시즌을 지웠어요',
	/** 서버 거절 그 밖 */
	refused: '지금은 바꿀 수 없어요. 화면을 다시 열어 주세요.'
} as const;

/** 컴퓨터 달력·시각 목록(#461, 시안 pc-picker-more-1216). 이름은 flows 10 "접근성" */
export const pickerMessages = {
	calendarName: '날짜',
	timeListName: '시각',
	prevMonth: '이전 달',
	nextMonth: '다음 달',
	today: '오늘',
	monthTitle: (year: number, month: number) => `${year}년 ${month}월`,
	/** 날짜 칸 이름: "12월 25일 금요일", 오늘이면 ", 오늘" */
	dayName: (label: string, today: boolean) => (today ? `${label}, 오늘` : label),
	weekdays: ['일', '월', '화', '수', '목', '금', '토']
} as const;
