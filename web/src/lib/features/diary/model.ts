// 다이어리 화면 모델과 규칙(계약 diary.md "화면이 셀 수 있는 것", requirements/diary.md 분기표). 화면 코드는 이 값만 읽는다.
// 서버가 먼저다: 여기서 세는 것은 "어떤 줄을 보일까"와 "서버가 거절할 요청을 미리 막을까"뿐이고, 서버의 거절이 최종 판단이다.
import type { DiaryAnswerWire, DiarySeasonWire } from '#lib/api/index.js';
import { answerMessages, bodyLocked, canShareAgain } from '#lib/features/answer/index.js';
import { messages } from './messages';

export type DiaryAnswer = {
	readonly id: string;
	readonly questionId: string;
	readonly questionText: string;
	readonly phase: 'before_reveal' | 'after_reveal';
	readonly body: string;
	readonly createdAt: string;
	readonly isPrivate: boolean;
	/** 질문 상태(#322). 보관·지운 질문의 답도 서버가 보낸다 */
	readonly questionState: QuestionState;
};

export type QuestionState = 'visible' | 'archived' | 'deleted';

export type DiarySeason = {
	readonly id: string;
	readonly title: string;
	readonly revealAt: string;
	readonly revealed: boolean;
	readonly isSolo: boolean;
	readonly isDeleted: boolean;
	/** 닫힌 시즌(#322). 지운 시즌이면 꼬리표는 "지운 시즌"만 보인다(Q-322a) */
	readonly isClosed: boolean;
	/** 지난 시즌(서버 `stage` `past`, #293). 웹이 날짜를 세지 않는다 */
	readonly isPast: boolean;
	/** 그 시즌 마당의 초대 코드(#544). 지운 시즌은 null이고 그때는 마당 길이 없다 */
	readonly inviteCode: string | null;
	readonly answers: readonly DiaryAnswer[];
};

export function toDiaryAnswer(w: DiaryAnswerWire): DiaryAnswer {
	return {
		id: w.id,
		questionId: w.question_id,
		questionText: w.question_text,
		phase: w.answer_phase === 'after_reveal' ? 'after_reveal' : 'before_reveal',
		body: w.body,
		createdAt: w.created_at,
		isPrivate: w.is_private,
		questionState: w.question_state
	};
}

export function toDiarySeason(w: DiarySeasonWire): DiarySeason {
	return {
		id: w.id,
		title: w.title,
		revealAt: w.reveal_at,
		revealed: w.revealed,
		isSolo: w.is_solo,
		isDeleted: w.is_deleted,
		isClosed: w.is_closed,
		isPast: w.stage === 'past',
		inviteCode: w.invite_code,
		answers: w.answers.map(toDiaryAnswer)
	};
}

/**
 * 이어 받은 묶음을 붙인다. 서버 순서를 그대로 두고, 이미 있는 시즌 id는 건너뛴다.
 * 이어 받는 사이 공개일이 바뀌거나 시즌이 지워지면 같은 시즌이 한 번 더 올 수 있다(계약 diary.md 페이지 나누기 "예외").
 * 겹치면 먼저 받은 묶음을 둔다(그 위치를 이미 읽고 있다).
 */
export function mergeSeasons(current: readonly DiarySeason[], incoming: readonly DiarySeason[]): DiarySeason[] {
	const seen = new Set(current.map((s) => s.id));
	const out = [...current];
	for (const s of incoming) {
		if (seen.has(s.id)) continue;
		seen.add(s.id);
		out.push(s);
	}
	return out;
}

/** 답 동작 메뉴의 줄(위에서 아래 차례, #483) */
export type Row = 'edit' | 'private' | 'leave_again' | 'delete';

export const rowLabel: Record<Row, string> = {
	edit: messages.rowEdit,
	private: messages.rowPrivate,
	leave_again: messages.rowLeaveAgain,
	delete: messages.rowDelete
};

/** 그 시즌에서 글자가 다른 줄: 지난 시즌의 다시 남기기는 "함께한 사람에게도 보이기"(#293, 본문은 못 고치니 되돌리기만 한다) */
export function rowLabelsOf(season: Pick<DiarySeason, 'isPast'>): Partial<Record<Row, string>> {
	return season.isPast ? { leave_again: answerMessages.shareAgain } : {};
}

/**
 * 답 동작 메뉴 줄: 서버가 받는 동작만 둔다(분기표 1·2, 계약 diary.md·answers.md ⑤a).
 * - 지운 시즌은 지우기뿐(PATCH는 409 season_deleted). 지운 질문의 답도 지우기뿐.
 * - 고치기는 보이는 질문의 답이다. 닫힌 시즌·지난 시즌에서는 본문을 고칠 수 없다(`answer/lock.ts` `bodyLocked`, #426 Q-426a: 409 season_closed, #293: 409 season_past). 보관한 질문은 409 question_archived.
 * - 나만 보기·다시 남기기는 혼자 시즌에 없다(409 solo_season). 다시 남기기(is_private false)는 닫힌 시즌·보관한 질문에 없다.
 * 마지막 보이는 답(공개 전후)도 줄은 그대로 두고, 누르면 토스트(막힐 때 모양 B).
 */
export function rowsOf(season: DiarySeason, answer: DiaryAnswer): Row[] {
	if (season.isDeleted || answer.questionState === 'deleted') return ['delete'];
	const visible = answer.questionState === 'visible';
	const rows: Row[] = [];
	// 고치기: 보이는 질문의 답. 닫힌 시즌·지난 시즌에는 없다(#426 ⑤b, #293 ⑤a-2)
	if (visible && !bodyLocked({ closed: season.isClosed, past: season.isPast })) rows.push('edit');
	if (!season.isSolo) {
		if (!answer.isPrivate) rows.push('private');
		else if (visible && canShareAgain({ closed: season.isClosed })) rows.push('leave_again');
	}
	rows.push('delete');
	return rows;
}

/** 공개 뒤 다른 사람에게 보이는 답인가: 질문이 보이고 나만 보는 답이 아니다(계약 diary.md "화면이 셀 수 있는 것") */
const isVisibleAnswer = (a: DiaryAnswer) => a.questionState === 'visible' && !a.isPrivate;

/** 그 계정의 마지막 보이는 답인가(공개 전후 같다, P16)(계약 diary.md "화면이 셀 수 있는 것") */
export function isLastVisible(season: DiarySeason, answer: DiaryAnswer): boolean {
	if (season.isSolo || season.isDeleted || !isVisibleAnswer(answer)) return false;
	return season.answers.filter(isVisibleAnswer).length === 1;
}

/** 묶음 머리 꼬리표: 지운 시즌이면 "지운 시즌"만, 아니고 닫혔으면 "닫힘"(Q-322a) */
export function seasonTag(season: DiarySeason): 'deleted' | 'closed' | null {
	if (season.isDeleted) return 'deleted';
	return season.isClosed ? 'closed' : null;
}

/** 답의 질문 상태 표시 글. 보이는 질문이면 없다 */
export function questionStateTag(answer: DiaryAnswer): string | null {
	if (answer.questionState === 'archived') return messages.archivedQuestion;
	if (answer.questionState === 'deleted') return messages.deletedQuestion;
	return null;
}

/** "나만 보는 답" 표시. 혼자 시즌의 나만 보는 답은 표시 없이 보인다(Q0-169g) */
export function showsPrivateTag(season: DiarySeason, answer: DiaryAnswer): boolean {
	return answer.isPrivate && !season.isSolo;
}

export type Found = { season: DiarySeason; answer: DiaryAnswer };

export function findAnswer(seasons: readonly DiarySeason[], answerId: string): Found | null {
	for (const season of seasons) {
		const answer = season.answers.find((a) => a.id === answerId);
		if (answer) return { season, answer };
	}
	return null;
}

/** 고치기·나만 보기·다시 남기기가 성공한 값을 묶음에 넣는다(순서·날짜는 그대로, 계약 diary.md) */
export function patchAnswer(
	seasons: readonly DiarySeason[],
	answerId: string,
	value: { body: string; isPrivate: boolean }
): DiarySeason[] {
	return seasons.map((s) =>
		s.answers.some((a) => a.id === answerId)
			? { ...s, answers: s.answers.map((a) => (a.id === answerId ? { ...a, ...value } : a)) }
			: s
	);
}

/** 지운 답을 뺀다. 묶음의 마지막 답이면 묶음도 뺀다 */
export function removeAnswer(seasons: readonly DiarySeason[], answerId: string): DiarySeason[] {
	return seasons
		.map((s) => ({ ...s, answers: s.answers.filter((a) => a.id !== answerId) }))
		.filter((s) => s.answers.length > 0);
}

// 날짜 글자는 화면 공통 규칙 0-16 한 함수(`#lib/ui/day`)다(#459). 다이어리 답 카드·묶음이 같은 이름으로 쓴다
export { dayLabel } from '#lib/ui/day.js';

/** 서버 거절 코드 → 토스트 글. 이 코드들은 다이어리를 다시 불러온다 */
export const REFUSALS = [
	'last_visible_answer',
	'solo_season',
	'season_deleted',
	'season_closed',
	'season_past',
	'question_archived',
	'question_deleted',
	'not_found'
] as const;
export type Refusal = (typeof REFUSALS)[number];

/** 질문이 보관·지워져 받지 않은 거절(#353 ⑤a) */
export const isQuestionGone = (code: Refusal) => code === 'question_archived' || code === 'question_deleted';

export function refusalText(code: Refusal): string {
	switch (code) {
		case 'last_visible_answer':
			return messages.lastVisible;
		case 'solo_season':
			return messages.soloSeason;
		case 'season_deleted':
			return messages.seasonDeleted;
		case 'season_closed':
			return messages.seasonClosed;
		case 'season_past':
			return answerMessages.pastOnEdit;
		case 'question_archived':
		case 'question_deleted':
			return messages.questionGone;
		case 'not_found':
			return messages.answerGone;
	}
}
