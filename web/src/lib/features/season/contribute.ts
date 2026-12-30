// 질문 보태기(참여자, #737, 계약 seasons "질문 보태기 (#737)", answers "질문 보태기 (#737)").
// 화면은 열림 여부와 마감 시각을 서버 값(`viewer.can_contribute`, `viewer.contribute_closes_at`)으로만 정한다. 기기 시계로 계산하지 않는다.
// 요청 결과는 화면이 문장을 고르기 쉬운 거절 종류로 줄인다(서버 오류 코드는 여기서만 읽는다).
import { type AccountBinding, send, type ApiResult } from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import { dayLabel } from '#lib/ui/day.js';
import { timeLabel } from './when';
import type { ZoneWire } from './manage-wire';

/** 질문 글 길이 상한(계약: 앞뒤 공백을 뺀 1–200자, 코드 포인트) */
export const CONTRIBUTE_TEXT_MAX = 200;
/** 보이는 공개 전 질문 상한(계약 seasons) */
export const VISIBLE_QUESTION_MAX = 30;

/** 요약의 질문 한 줄이 주는 보태기 값(answers `SeasonSummary.questions[]`) */
export interface QuestionMeta {
	/** 보탠 사람의 지금 닉네임. 시즌 주인 질문이면 null */
	readonly addedBy: string | null;
	readonly addedByMe: boolean;
	/** 내가 보탠 질문이면 답 있음. 남이 보탠 질문은 null */
	readonly locked: boolean | null;
}

/** 요약 viewer의 보태기 값. 새 키가 없는 옛 응답은 보탤 수 없는 것으로 읽는다 */
export interface ContributeViewer {
	readonly canContribute: boolean;
	/** 서버가 준 마감 시각(ISO). 보탤 수 없으면 null */
	readonly closesAt: string | null;
}

export const NO_CONTRIBUTE: ContributeViewer = { canContribute: false, closesAt: null };

/** `viewer` 본문(생성 타입에 아직 없는 키가 있을 수 있어 unknown으로 받는다)에서 읽는다 */
export function readContributeViewer(viewer: unknown): ContributeViewer {
	if (typeof viewer !== 'object' || viewer === null) return NO_CONTRIBUTE;
	const v = viewer as Record<string, unknown>;
	if (v.can_contribute !== true) return NO_CONTRIBUTE;
	const at = v.contribute_closes_at;
	return { canContribute: true, closesAt: typeof at === 'string' && Number.isFinite(Date.parse(at)) ? at : null };
}

/** 요약 질문 한 줄에서 읽는다. 새 키가 없으면 보탠 질문이 아닌 것으로 본다 */
export function readQuestionMeta(q: unknown): QuestionMeta {
	const v = (typeof q === 'object' && q !== null ? q : {}) as Record<string, unknown>;
	return {
		addedBy: typeof v.added_by_nickname === 'string' ? v.added_by_nickname : null,
		addedByMe: v.added_by_me === true,
		locked: typeof v.locked === 'boolean' ? v.locked : null
	};
}

export type ContributeFail =
	/** 마감·공개·닫힌 시즌·참여자 아님: 지금은 보탤 수 없다 */
	| 'closed'
	| 'duplicate'
	| 'blocked'
	| 'invalid_text'
	| 'too_many'
	/** 그사이 답이 달렸다 */
	| 'locked'
	| 'last_question'
	/** 이 질문에만 답을 남긴 사람이 있어 보관·지우기가 막혔다(주인) */
	| 'holds_last_answer'
	/** 주인의 [저장]·옮기기가 그사이 공개된 시즌에 닿았다 */
	| 'revealed'
	/** 주인의 [저장]·옮기기가 그사이 답 받기를 멈춘 시즌에 닿았다 */
	| 'stopped'
	/** 서버가 거절했다(시즌이 바뀜): 화면을 다시 열어야 한다(주인) */
	| 'refused'
	/** 그 질문이 없다(주인이 보관·지움, 다른 기기에서 지움) */
	| 'gone'
	| 'unauthorized'
	/** 끊김·서버 오류·그 밖 */
	| 'failed';

export function failKind(res: { readonly status: number; readonly error: string }): ContributeFail {
	if (res.status === 401) return 'unauthorized';
	if (res.status === 404) return 'gone';
	if (res.status === 403 && res.error === 'not_contributor') return 'closed';
	if (res.status === 409) {
		switch (res.error) {
			case 'contribute_closed':
			case 'season_revealed':
			case 'season_closed':
				return 'closed';
			case 'duplicate_question':
				return 'duplicate';
			case 'too_many_questions':
				return 'too_many';
			case 'question_locked':
				return 'locked';
			case 'last_question':
				return 'last_question';
		}
	}
	if (res.status === 400) {
		if (res.error === 'question_text_blocked') return 'blocked';
		if (res.error === 'invalid_question_text') return 'invalid_text';
	}
	return 'failed';
}

export type ContributeResult = { ok: true; questionId?: string } | { ok: false; kind: ContributeFail };

function toResult<T>(res: ApiResult<T>, id?: (data: T) => string): ContributeResult {
	if (res.ok) return { ok: true, questionId: id?.(res.data) };
	return { ok: false, kind: failKind(res) };
}

/** POST /invites/{code}/questions. 성공하면 새 질문 id */
export async function contributeQuestion(code: string, text: string, zone: ZoneWire, account: AccountBinding): Promise<ContributeResult> {
	const api = await startSession();
	const res = await send<{ question_id: string }>(api, 'POST', '/invites/{code}/questions', {
		params: { code },
		body: { text, zone },
		account
	});
	return toResult(res, (d) => d.question_id);
}

/** PATCH /invites/{code}/questions/{id}: 바뀐 키만(`{text}`, `{zone}`, `{text, zone}`) */
export async function changeContributed(
	code: string,
	questionId: string,
	patch: { text?: string; zone?: ZoneWire },
	account: AccountBinding
): Promise<ContributeResult> {
	const api = await startSession();
	const res = await send<null>(api, 'PATCH', '/invites/{code}/questions/{question_id}', {
		params: { code, question_id: questionId },
		body: patch,
		account
	});
	return toResult(res);
}

/** DELETE /invites/{code}/questions/{id} */
export async function deleteContributed(code: string, questionId: string, account: AccountBinding): Promise<ContributeResult> {
	const api = await startSession();
	const res = await send<null>(api, 'DELETE', '/invites/{code}/questions/{question_id}', {
		params: { code, question_id: questionId },
		account
	});
	return toResult(res);
}

/** 글 칸 값 정리: 앞뒤 공백을 빼고 코드 포인트 200자에서 자른다 */
export function clampQuestionText(raw: string): string {
	const cps = [...raw];
	return cps.length > CONTRIBUTE_TEXT_MAX ? cps.slice(0, CONTRIBUTE_TEXT_MAX).join('') : raw;
}

/**
 * 맨 위 한 줄(flows 10 "참여자 보기" 맨 위): 서버가 준 마감과 같은 응답의 공개 시각을 견준다. 기기 시계로 계산하지 않는다.
 * 같은 시각이면 "공개될 때까지"(날짜 없음), 다르면 날짜와 시각. 마감 값이 없으면 줄이 없다.
 */
export type DeadlineLine = { kind: 'reveal' } | { kind: 'at'; day: string; time: string };

export function deadlineLine(closesAt: string | null, revealAt: string, nowMs: number): DeadlineLine | null {
	if (closesAt === null) return null;
	const at = Date.parse(closesAt);
	if (!Number.isFinite(at)) return null;
	if (at === Date.parse(revealAt)) return { kind: 'reveal' };
	// 날짜 글자 표시에만 기기의 지금을 쓴다(올해면 연도 없음, 0-16). 열림 여부에는 쓰지 않는다
	return { kind: 'at', day: dayLabel(at, nowMs), time: timeLabel(at) };
}
