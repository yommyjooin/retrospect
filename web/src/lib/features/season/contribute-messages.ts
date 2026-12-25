// 참여자 질문 목록 문구(docs/content/737-participant-and-delete-copy.md 1절, 화면 이름·낱말은 flows 10 "참여자 보기").
// 화면에서 "마감"은 쓰지 않는다. 날짜와 "까지"로 쓴다. 문구가 content-writer 확정 전인 것은 줄에 적는다.
import type { ContributeFail, DeadlineLine } from './contribute';

export const contributeMessages = {
	/** 9 화면 제목 */
	title: '질문 목록',
	/** 8 머리 ← 이름 */
	back: '질문 시트로 돌아가기',
	/** 10 질문 시트 [질문] 맨 아래 단추 */
	open: '질문 추가하기',
	/** 2 안내 한 줄 */
	hint: '구역 끝에서 추가하고, 내가 추가한 질문은 눌러 고치거나 밀어 지울 수 있어요.',
	/** 1·1-2 맨 위 한 줄 */
	closesLine: (line: DeadlineLine): string =>
		line.kind === 'reveal' ? '공개될 때까지 추가할 수 있어요' : `${line.day} ${line.time}까지 추가할 수 있어요`,
	/** 3 잠긴 내 줄 */
	locked: '답이 있어 고칠 수 없어요',
	/** 7 30개 문장(참여자 문장, "하나를 빼면"이 없다) */
	thirty: '질문은 30개까지 둘 수 있어요.',
	/** 4·5·6 마지막 질문 안내 시트 */
	lastTitle: '마지막 질문은 지울 수 없어요',
	lastLine: '질문이 하나도 없는 시즌은 둘 수 없어서, 이 질문은 그대로 남아요.',
	lastClose: '닫기',
	/** 11 스크린리더: 더한 뒤 */
	added: '질문을 추가했어요',
	/** 다른 사람이 추가한 줄의 추가한 사람 줄(flows 5 "{닉네임}{이/가} 추가한 질문" 류) */
	by: (nickname: string): string => {
		// 한글로 끝나면 이/가, 아니면(숫자·영문·이모지) 조사를 맞힐 수 없어 조사 없는 꼴로 쓴다
		const c = nickname.charCodeAt(nickname.length - 1);
		if (c < 0xac00 || c > 0xd7a3) return `추가한 질문 · ${nickname}`;
		return `${nickname}${(c - 0xac00) % 28 === 0 ? '가' : '이'} 추가한 질문`;
	},
	/** 더하기 줄·칸 */
	addRow: '질문 추가하기',
	addRowName: (zone: string): string => `${zone}에 질문 추가하기`,
	add: '추가하기',
	cancel: '취소',
	questionLabel: '질문',
	/** 열린 줄 */
	openRowName: (text: string): string => `${text}, 열기`,
	zoneLabel: '어느 때를 묻는 질문인가요?',
	save: '저장',
	fold: '접기',
	del: '지우기',
	/** 시즌 주인 줄의 단추(flows 10 "질문 목록", 가안: content-writer 확정 전) */
	actionName: { delete: '지우기', remove: '빼기', archive: '보관하기' },
	/** 밀어서 드러나는 단추 */
	swipeName: { delete: '지우기', remove: '빼기', archive: '보관하기' },
	/** 주인의 [저장]이 그사이 답이 달려 거절됐다(문구 21, `owner-messages.ts` lockedAnswered와 같은 글). 시즌 주인은 답이 달린 질문도 지우니 참여자 글을 쓰지 않는다 */
	lockedByAnswer: '답이 달린 질문이라 글은 고칠 수 없어요.',
	/** 옮기기 실패(끊김·5xx) 토스트(문구 10, 가안) */
	moveFail: '순서를 바꾸지 못했어요. 잠시 뒤에 다시 해 주세요.',
	moveUp: '위로 옮기기',
	moveDown: '아래로 옮기기',
	/** 스크린리더: 옮긴 뒤 */
	moved: (text: string, from: number, to: number): string => `${text}: ${from}번째에서 ${to}번째로 옮겼어요.`,
	/** 확인 시트(5절 "지울 때 확인 시트", 답이 없으므로 설명 줄 없음) */
	confirmTitle: '이 질문을 지울까요?',
	confirmKeep: '그대로 두기',
	/** 고친 줄을 버릴 때(flows 10 "고친 열린 줄") */
	discardTitle: '고친 내용을 버릴까요?',
	discardLine: '쓴 글은 사라져요.',
	discard: '버리기',
	keepEditing: '계속 고치기',
	/** 요청 결과 한 줄(칸 아래, 열린 줄 안). 12·13은 문구 표, 나머지는 flows 5 경계 문장(가안, content-writer 확인 전) */
	fail: (kind: ContributeFail): string => {
		switch (kind) {
			case 'closed':
				return '지금은 질문을 추가할 수 없어요.';
			case 'locked':
				return '답이 생겨서 고치거나 지울 수 없어요';
			case 'duplicate':
				return '이미 있는 질문이에요';
			case 'blocked':
				return '이 글은 질문으로 둘 수 없어요. 다른 말로 적어 주세요.';
			case 'invalid_text':
				return '질문을 적어 주세요.';
			case 'too_many':
				return '질문은 30개까지 둘 수 있어요.';
			// 주인의 [저장]·옮기기 거절(flows 10 문구 18·19, `owner-messages.ts` lockedRevealed·lockedClosed와 같은 글)
			case 'revealed':
				return '공개된 뒤라 고칠 수 없어요.';
			case 'stopped':
				return '답 받기를 멈춘 시즌이라 고칠 수 없어요.';
			case 'holds_last_answer':
				return '이 질문에만 답을 남긴 사람이 있어요.';
			case 'refused':
				return '지금은 바꿀 수 없어요. 화면을 다시 열어 주세요.';
			case 'gone':
				return '이 질문은 이제 고칠 수 없어요';
			case 'unauthorized':
				return '다시 로그인해 주세요.';
			default:
				return '저장하지 못했어요. 쓴 글은 그대로 있어요. 잠시 뒤에 다시 해 주세요.';
		}
	}
} as const;

/** 시즌 주인이 정하는 "질문 추가하기"(만들기 4단계·관리, 문구 문서 (1-2). 화면에 "마감"을 쓰지 않는다) */
export const deadlineMessages = {
	/** 줄 이름·시트 제목 */
	row: '질문 추가하기',
	sheetTitle: '질문 추가하기',
	sheetLine: '함께하는 사람이 질문을 추가할 수 있는 때예요.',
	untilReveal: '공개될 때까지',
	pickDate: '날짜 정하기',
	save: '저장',
	/** 밖의 시각(서버 400 invalid_contribute_closes_at도 같은 문장) */
	range: '지금보다 늦고 공개일보다 늦지 않은 때로 골라 주세요.',
	saved: '질문을 추가할 수 있는 때를 바꿨어요'
} as const;
