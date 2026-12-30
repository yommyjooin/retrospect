// 시즌 주인의 시즌(계약 seasons GET /seasons, GET /seasons/{season_id}, 공개일·누가 PUT #172, 관리 요청 #280·#295·#330).
// 시즌 주인의 시즌 찾기: GET /seasons(내 시즌)에서 invite_code로 찾는다. 혼자 시즌은 GET /invites/{code}가 404라 이 길만 된다(#171).
// 화면 모델에는 개수를 넣지 않는다(질문별 "답 있음" 여부만, 12-06 11차).
import {
	send,
	type AddQuestionBodyApiWire,
	type ApiPath,
	type OwnedSeasonItemWire,
	type PastSeasonAtBodyWire,
	type RenameSeasonBodyWire,
	type RevealAtBodyWire,
	type SeasonDetailWire,
	type SeasonPageWire,
	type SeasonResultWire,
	type VisibilityBodyWire,
	type AccountBinding
} from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import type { InviteSeason, SeasonParticipant, SeasonViewer } from './invite';
import { NO_CONTRIBUTE } from './contribute';
import type { PatchQuestionBodyWire, QuestionSetWire, VisibilityWire, ZoneWire } from './manage-wire';

export interface OwnedQuestion {
	readonly id: string;
	readonly position: number;
	readonly text: string;
	readonly phase: 'before_reveal' | 'after_reveal';
	/** 공개일 질문은 null */
	readonly zone: ZoneWire | null;
	readonly archived: boolean;
	/** 답이 하나 이상 있다(개수 아님) */
	readonly hasAnswers: boolean;
	/** 보탠 질문이면 보탠 사람의 지금 닉네임(주인 질문은 null, 계약 seasons #737) */
	readonly addedByNickname: string | null;
}

export interface OwnedSeason {
	readonly id: string;
	readonly code: string;
	readonly title: string;
	readonly theme: string | null;
	readonly revealAt: string;
	/** 질문 추가 마감(서버 값, 시즌 주인이 정했거나 공개 시각, #737). 공개 시각과 같으면 "공개될 때까지" */
	readonly contributeClosesAt: string;
	readonly transitionAt: string;
	readonly visibility: VisibilityWire;
	readonly questionSet: QuestionSetWire | null;
	readonly closed: boolean;
	/** 서버 stage가 past(`GET /seasons` 항목에만 있다. 상세에는 없어 false, #293) */
	readonly past: boolean;
	/** 나 말고 남긴 답 행이 있다(개수 아님) */
	readonly othersAnswered: boolean;
	/** position 오름차순 */
	readonly questions: readonly OwnedQuestion[];
}

export function toOwned(w: SeasonDetailWire & { stage?: string }): OwnedSeason {
	return {
		id: w.id,
		code: w.invite_code,
		title: w.title,
		theme: w.theme,
		revealAt: w.reveal_at,
		contributeClosesAt: w.contribute_closes_at,
		transitionAt: w.past_season_at,
		visibility: w.visibility === 'private' ? 'private' : 'link',
		// n일 챌린지는 이 화면에서 고를 수 없는 값이라 세트 이름 없음으로 둔다(계약 #172, 로드맵 22)
		questionSet: w.question_set === 'n_day_challenge' ? null : w.question_set,
		closed: w.closed,
		past: w.stage === 'past',
		othersAnswered: w.others_answered,
		questions: [...w.questions]
			.sort((a, b) => a.position - b.position)
			.map((q) => ({
				id: q.id,
				position: q.position,
				text: q.text,
				phase: q.answer_phase,
				zone: q.zone,
				archived: q.archived,
				hasAnswers: q.has_answers,
				addedByNickname: q.added_by_nickname ?? null
			}))
	};
}

export type OwnedResult =
	| { kind: 'ok'; season: OwnedSeason }
	| { kind: 'not_found' }
	| { kind: 'unauthorized' }
	| { kind: 'failed'; reason: 'no_response' | 'server' };

const PAGE_LIMIT = 50;

/** 내 시즌 목록의 한 항목: 내가 주인이면 시즌 전체, 답을 남긴 시즌이면 목록이 주는 만큼(#754) */
export type MySeasonResult =
	| OwnedResult
	| { kind: 'joined'; season: { readonly code: string; readonly title: string; readonly revealAt: string; readonly closed: boolean; readonly past: boolean } };

/**
 * 내 시즌에서 초대 코드(보여주는 형 XXXX-XXXX)로 찾는다. 끝 쪽까지 본다. 주인 항목이 있으면 그것이 이기고, 없고 답한 시즌 항목만 있으면 joined.
 * 둘 다 없으면 not_found(남의 시즌·지운 시즌·주인 없는 시즌)
 */
export async function findMySeason(code: string): Promise<MySeasonResult> {
	const api = await startSession();
	let cursor: string | undefined;
	let joined: MySeasonResult | null = null;
	for (let page = 0; page < 40; page += 1) {
		const res = await send<SeasonPageWire>(api, 'GET', '/seasons', {
			query: { limit: PAGE_LIMIT, cursor }
		});
		if (!res.ok) {
			if (res.status === 401) return { kind: 'unauthorized' };
			return { kind: 'failed', reason: res.status === 0 ? 'no_response' : 'server' };
		}
		const hit = res.data.seasons.find((s): s is OwnedSeasonItemWire => s.is_owner === true && s.invite_code === code);
		if (hit) return { kind: 'ok', season: toOwned(hit) };
		// 답한 시즌 항목(is_owner false)은 같은 코드여도 주인 시즌이 아니다
		const other = res.data.seasons.find((s) => s.is_owner !== true && s.invite_code === code);
		if (other && joined === null)
			joined = { kind: 'joined', season: { code: other.invite_code, title: other.title, revealAt: other.reveal_at, closed: other.closed ?? false, past: other.stage === 'past' } };
		if (res.data.next_cursor === null) return joined ?? { kind: 'not_found' };
		cursor = res.data.next_cursor;
	}
	return joined ?? { kind: 'not_found' };
}

/** 내 시즌에서 주인 시즌만 찾는다(관리 화면). 답한 시즌 항목은 주인 시즌이 아니다 */
export async function findOwnedSeason(code: string): Promise<OwnedResult> {
	const r = await findMySeason(code);
	return r.kind === 'joined' ? { kind: 'not_found' } : r;
}

/** 시즌 주인 마당(혼자 시즌 포함)에 쓰는 모양. 보관한 질문은 마당에 없다 */
export function ownerYard(
	s: OwnedSeason,
	participants: readonly SeasonParticipant[]
): { season: InviteSeason; viewer: SeasonViewer } {
	return {
		season: {
			code: s.code,
			title: s.title,
			revealAt: s.revealAt,
			questions: s.questions
				.filter((q) => !q.archived)
				.map((q) => ({ id: q.id, position: q.position, text: q.text, phase: q.phase })),
			peopleCount: 0,
			closed: false,
			past: s.past,
			ownerNickname: null
		},
		// 연출 본 기록은 시즌 요약에만 있다(GET /seasons에 없음). 흐름 03이 주인 마당에서 쓸 때 요약을 받는다
		viewer: { isParticipant: false, isOwner: true, participants, answered: new Set(), hasNewAnswers: false, revealSeen: false, contribute: NO_CONTRIBUTE, questionMeta: new Map(), seasonPast: s.past }
	};
}

// --- 관리 상태(flows 10-B 표, 10-C) ---

export function isRevealed(s: OwnedSeason, nowMs: number): boolean {
	return nowMs >= Date.parse(s.revealAt);
}

export interface ManageRules {
	readonly title: boolean;
	readonly revealAt: boolean;
	readonly revealQuestion: boolean;
	readonly transitionAt: boolean;
	readonly visibility: boolean;
	/** "질문 추가하기" 줄이 있다(링크 시즌만, 혼자 시즌은 줄이 없다) */
	readonly contributeRow: boolean;
	/** 그 줄을 눌러 정할 수 있다(공개 전·열린 시즌. 마감이 지난 뒤에도 미룰 수 있다) */
	readonly contribute: boolean;
	readonly invite: boolean;
	/** 질문 더하기·고치기·순서(공개 전·열린 시즌) */
	readonly addQuestions: boolean;
	readonly bottom: 'delete' | 'close' | 'reopen' | null;
}

export function manageRules(s: OwnedSeason, nowMs: number): ManageRules {
	const revealed = isRevealed(s, nowMs);
	const passed = nowMs >= Date.parse(s.transitionAt);
	return {
		// 공개 후·닫힌 시즌도 된다. 지난 시즌(전환일 뒤)은 값만(Q10-14, 서버 409 season_past)
		title: !passed,
		revealAt: !revealed && !s.closed,
		revealQuestion: !revealed && !s.closed,
		transitionAt: !passed,
		// 공개 전에만. 링크 → 혼자는 남의 답이 없을 때만(12-06 13·14차)
		visibility: !revealed && (s.visibility === 'private' || !s.othersAnswered),
		contributeRow: s.visibility === 'link',
		contribute: s.visibility === 'link' && !revealed && !s.closed,
		// 지난 시즌에는 초대장도 답 받기 멈추기도 없다(#293, 전환일 뒤)
		invite: s.visibility === 'link' && !passed,
		addQuestions: !revealed && !s.closed,
		bottom: s.closed ? (revealed ? null : 'reopen') : s.othersAnswered ? (passed ? null : 'close') : 'delete'
	};
}

/** 질문 글을 고칠 수 있나: 공개 전, 열린 시즌, 답이 없는 공개 전 질문(12-04 Q5-4·Q5-7) */
export function questionEditable(s: OwnedSeason, q: OwnedQuestion, nowMs: number): boolean {
	return !isRevealed(s, nowMs) && !s.closed && !q.hasAnswers;
}

/** 보이는 공개 전 질문(30개 셈: 보관한 질문·공개일 질문은 세지 않는다, Q5-12 B) */
export function visibleBefore(s: OwnedSeason): OwnedQuestion[] {
	return s.questions.filter((q) => q.phase === 'before_reveal' && !q.archived);
}

// --- 관리 요청(계약 seasons #172·#280·#295·#330) ---

export type ManageResult =
	| { kind: 'ok'; season: OwnedSeason }
	| { kind: 'refused'; code: string }
	| { kind: 'unauthorized' }
	| { kind: 'offline' }
	| { kind: 'failed' };

async function manage(
	method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
	path: ApiPath,
	params: Record<string, string>,
	body: unknown,
	account: AccountBinding
): Promise<ManageResult> {
	const api = await startSession();
	const res = await send<SeasonResultWire>(api, method, path, { params, body, account });
	if (res.ok) return { kind: 'ok', season: toOwned(res.data.season) };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	// 404: 다른 기기에서 지웠거나 보관한 질문·시즌(계약 seasons "어느 경우인지 구분할 수 없는 404"). 화면은 "다시 열어 주세요" 한 줄로 알린다
	if (res.status === 400 || res.status === 404 || res.status === 409) return { kind: 'refused', code: res.error };
	return { kind: 'failed' };
}

/** 공개일 바꾸기, 계약 PUT /seasons/{season_id}/reveal-at(#172). 응답 {season}에서 전환일도 다시 계산돼 온다 */
export const changeRevealAt = (id: string, body: RevealAtBodyWire, account: AccountBinding) =>
	manage('PUT', '/seasons/{season_id}/reveal-at', { season_id: id }, body, account);

/**
 * 질문 추가 마감 정하기, 계약 PUT /seasons/{season_id}/contribute-closes-at(#737). 본문 {"contribute_closes_at": ISO | null}, null은 공개될 때까지.
 */
export const changeContributeCloses = (id: string, contributeClosesAt: string | null, account: AccountBinding) =>
	manage('PUT', '/seasons/{season_id}/contribute-closes-at', { season_id: id }, { contribute_closes_at: contributeClosesAt }, account);

/** "누가" 바꾸기, 계약 PUT /seasons/{season_id}/visibility(#172) */
export const changeVisibility = (id: string, body: VisibilityBodyWire, account: AccountBinding) =>
	manage('PUT', '/seasons/{season_id}/visibility', { season_id: id }, body, account);

/** 시즌 이름 고치기, 계약 PATCH /seasons/{season_id} `{title}`(#280) */
export const patchSeason = (id: string, body: RenameSeasonBodyWire, account: AccountBinding) =>
	manage('PATCH', '/seasons/{season_id}', { season_id: id }, body, account);

/** 지난 시즌 전환일 바꾸기 (#330) */
export const changePastSeasonAt = (id: string, body: PastSeasonAtBodyWire, account: AccountBinding) =>
	manage('PUT', '/seasons/{season_id}/past-season-at', { season_id: id }, body, account);

export const addQuestion = (id: string, body: AddQuestionBodyApiWire, account: AccountBinding) =>
	manage('POST', '/seasons/{season_id}/questions', { season_id: id }, body, account);

export const patchQuestion = (id: string, questionId: string, body: PatchQuestionBodyWire, account: AccountBinding) =>
	manage('PATCH', '/seasons/{season_id}/questions/{question_id}', { season_id: id, question_id: questionId }, body, account);

export const deleteQuestion = (id: string, questionId: string, account: AccountBinding) =>
	manage('DELETE', '/seasons/{season_id}/questions/{question_id}', { season_id: id, question_id: questionId }, undefined, account);

export const closeSeason = (id: string, account: AccountBinding) => manage('POST', '/seasons/{season_id}/close', { season_id: id }, undefined, account);

export const reopenSeason = (id: string, account: AccountBinding) => manage('POST', '/seasons/{season_id}/reopen', { season_id: id }, undefined, account);

export type DeleteSeasonResult =
	| { kind: 'deleted' }
	/** 409 others_answered: 지우는 사이 누가 남겼다 → 닫기 확인(C-19) */
	| { kind: 'others_answered' }
	| { kind: 'unauthorized' }
	| { kind: 'offline' }
	| { kind: 'failed' };

/** DELETE /seasons/{season_id}(계약 #280). 204 */
export async function deleteSeason(id: string, account: AccountBinding): Promise<DeleteSeasonResult> {
	const api = await startSession();
	const res = await send(api, 'DELETE', '/seasons/{season_id}', { params: { season_id: id }, account });
	if (res.ok) return { kind: 'deleted' };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.error === 'others_answered') return { kind: 'others_answered' };
	return { kind: 'failed' };
}
