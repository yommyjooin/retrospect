// 초대 코드로 시즌 열기(계약 seasons GET /invites/{code}, answers GET /invites/{code}/summary).
// 답 개수는 계약에 없다(#93). 사람 수(people_count)는 뒷모습 수로만 쓴다. 남의 닉네임은 서버가 볼 수 있는 계정에만 준다.
import {
	clearLists,
	recordRevealSeen,
	send,
	type ApiResult,
	type IconWire,
	type InviteResultWire,
	type InviteSeasonQuestionWire,
	type InviteSeasonWire,
	type RevealSeenResult,
	type SummaryResultWire,
	type AccountBinding
} from '#lib/api/index.js';
import { summaryHasNewAnswers } from '#lib/features/answer/index.js';
import { startSession } from '#lib/features/auth/index.js';
import { dayLabel } from '#lib/ui/day.js';
import { readContributeViewer, readQuestionMeta, type ContributeViewer, type QuestionMeta } from './contribute';
import type { LoadFailure } from '#lib/ui/messages.js';

export type QuestionPhase = 'before_reveal' | 'after_reveal';

export interface SeasonQuestion {
	readonly id: string;
	readonly position: number;
	readonly text: string;
	readonly phase: QuestionPhase;
	/** 질문 구역(#295). 공개 전 질문은 셋 중 하나, 공개일 질문은 null */
	readonly zone?: 'past' | 'present' | 'future' | null;
}

/** 초대 코드로 연 시즌(로그인 없이 받는 값). 개수는 버린다 */
export interface InviteSeason {
	/** 보여주는 형 XXXX-XXXX */
	readonly code: string;
	readonly title: string;
	/** 서버가 준 UTC 시각(ISO) */
	readonly revealAt: string;
	/** position 오름차순 */
	readonly questions: readonly SeasonQuestion[];
	/**
	 * 함께한 사람 수(계약 seasons InviteSeason.people_count). 로그인 전·남기기 전 눈길 위 뒷모습 수에만 쓴다.
	 * 화면에 숫자로 보이지 않는다(flows 2 "없는 것").
	 */
	readonly peopleCount: number;
	/** 시즌 주인 닉네임(계약 seasons InviteSeason.owner_nickname, #99). 주인이 없거나 닉네임이 없으면 null. 초대 말풍선 말하는 이 줄이 쓴다(#188) */
	readonly ownerNickname: string | null;
	/** 닫힌 시즌(계약 seasons InviteSeason.closed, #280). 함께하지 않은 사람은 새로 남길 수 없다 */
	readonly closed: boolean;
	/**
	 * 지난 시즌(계약 seasons InviteSeason.stage === 'past', #293). 서버 값만 믿는다: 웹이 공개일에서 14일을 세지 않는다.
	 * 지난 시즌 마당은 쓰기 입구·초대·첫 진입 안내가 없고 내 답은 읽기 전용이며, 함께하지 않은 사람에게는 "이 시즌은 끝났어요" 카드다
	 */
	readonly past: boolean;
}

/** 지난 시즌의 공개 칩 글자 "{날짜} 공개"(0-16 날짜 규칙, 시즌 탭 카드와 마당 칩이 같다) */
export const pastChipText = (revealAt: string): string => `${dayLabel(revealAt)} 공개`;

export interface SeasonParticipant {
	readonly nickname: string;
	readonly isMe: boolean;
	/** 그 계정의 지금 아이콘(계약 answers.md SeasonSummary.participants[].icon, #76 2a) */
	readonly icon: IconWire;
}

/** 로그인한 사람에게 더 보이는 것(시즌 요약). 개수는 버린다 */
export interface SeasonViewer {
	readonly isParticipant: boolean;
	readonly isOwner: boolean;
	/** 함께한 사람. 공개 후 마당 얼굴과 공개일 연출의 사람도 이 목록이다(#679, 서버가 정한다). 볼 수 있는 계정이 아니면 빈 목록 */
	readonly participants: readonly SeasonParticipant[];
	/** 내 답이 있는 질문 id */
	readonly answered: ReadonlySet<string>;
	/** 마지막으로 다녀간 뒤 새 답이 있음(숫자 없음, #168 임시 이름 `summary.has_new_answers`, features/answer pending-wire) */
	readonly hasNewAnswers: boolean;
	/** 이 시즌의 공개일 연출을 본 기록이 있음(계약 answers 시즌 요약 viewer.reveal_seen, #190). 흐름 03이 연출을 한 번만 열 때 쓴다 */
	readonly revealSeen: boolean;
	/** 질문 보태기 값(계약 answers "질문 보태기 (#737)"). 열림 여부와 마감 시각은 서버 값이다. 새 키가 없는 옛 응답은 보탤 수 없음 */
	readonly contribute: ContributeViewer;
	/** 질문 id → 보탠 사람·내 보탠 질문·잠김(요약 질문 줄). 새 키가 없으면 모두 보탠 질문이 아님 */
	readonly questionMeta: ReadonlyMap<string, QuestionMeta>;
	/** 요약 응답의 시즌 단계가 past(계약 seasons InviteSeason.stage, #293). 혼자 시즌처럼 초대 조회가 없는 마당은 이 값으로 지난 시즌을 안다 */
	readonly seasonPast: boolean;
}

export type { LoadFailure };

export type LoadResult<T> =
	| { kind: 'ok'; value: T }
	| { kind: 'not_found' }
	| { kind: 'failed'; reason: LoadFailure };

/** 처음 불러오기 시간 초과(12-06 10차, ❓Q1-10): 이 안에 응답이 없으면 요청을 끊고 서버 오류 줄로 */
export const FIRST_LOAD_TIMEOUT_MS = 20_000;

const CODE_CHARS = /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;

/**
 * 계약 seasons normalize_invite_code와 같은 규칙: `-`·공백·탭을 빼고, 대문자로, O→0, I·L→1.
 * Crockford Base32 8글자가 아니면 null(서버도 404). 돌려주는 값은 보여주는 형 XXXX-XXXX.
 */
export function normalizeInviteCode(raw: string): string | null {
	const s = raw
		.replace(/[- \t]/g, '')
		.replace(/[a-z]/g, (c) => c.toUpperCase())
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	return CODE_CHARS.test(s) ? `${s.slice(0, 4)}-${s.slice(4)}` : null;
}

/** 문장이 있는 질문인가. 공개 전 공개일 질문은 서버가 문장을 주지 않는다(계약 seasons InviteSeason, #137) */
function hasText(q: InviteSeasonQuestionWire): q is InviteSeasonQuestionWire & { text: string } {
	return q.text !== null;
}

/**
 * 문장 없는 질문(공개 전 공개일 질문)은 화면 모델에 넣지 않는다. 질문 시트도 공개 전에는 공개일 질문을 보이지 않는다(flows 2).
 * 그래서 화면은 질문 문장이 늘 있다고 보고 그린다("null"을 그리지 않는다).
 */
function toSeason(w: InviteSeasonWire): InviteSeason {
	return {
		code: w.invite_code,
		title: w.title,
		revealAt: w.reveal_at,
		peopleCount: Math.max(0, Math.floor(w.people_count)),
		ownerNickname: w.owner_nickname ?? null,
		closed: w.closed === true,
		past: w.stage === 'past',
		questions: w.questions
			.filter(hasText)
			.sort((a, b) => a.position - b.position)
			.map((q) => ({ id: q.id, position: q.position, text: q.text, phase: q.answer_phase, zone: q.zone ?? null }))
	};
}

async function askInvite(code: string, timeoutMs: number): Promise<ApiResult<InviteResultWire> | 'timeout'> {
	const api = await startSession();
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), timeoutMs);
	try {
		return await send<InviteResultWire>(api, 'GET', '/invites/{code}', { params: { code }, signal: ctrl.signal });
	} catch {
		// 시간 초과로 끊었다(send는 취소만 던진다)
		return 'timeout';
	} finally {
		clearTimeout(timer);
	}
}

function toLoadResult(res: ApiResult<InviteResultWire> | 'timeout'): LoadResult<InviteSeason> {
	if (res === 'timeout') return { kind: 'failed', reason: 'server' };
	if (res.ok) return { kind: 'ok', value: toSeason(res.data.season) };
	if (res.status === 404) return { kind: 'not_found' };
	return { kind: 'failed', reason: res.status === 0 ? 'no_response' : 'server' };
}

/** GET /invites/{code}. code는 normalizeInviteCode를 거친 값. 20초 안에 응답이 없으면 끊고 `server`로 */
export async function loadInvite(
	code: string,
	timeoutMs: number = FIRST_LOAD_TIMEOUT_MS
): Promise<LoadResult<InviteSeason>> {
	return toLoadResult(await askInvite(code, timeoutMs));
}

/** 코드로 들어가기의 결과: 불러오기 결과에 `429`(너무 많이 틀림, flows 1-B 분기표 가정)를 더한다 */
export type EnterResult = LoadResult<InviteSeason> | { kind: 'wait' };

/** 코드 칸 "들어가기"(flows 1-B). loadInvite와 같고 `429`만 따로 돌려준다(PM 결정 #192 4) */
export async function enterInvite(code: string, timeoutMs: number = FIRST_LOAD_TIMEOUT_MS): Promise<EnterResult> {
	const res = await askInvite(code, timeoutMs);
	if (res !== 'timeout' && !res.ok && res.status === 429) return { kind: 'wait' };
	// 초대 코드로 들어가면 받아 둔 목록(시즌 탭)이 옛 것이 된다(flows 00 "바꾼 뒤", #714)
	if (res !== 'timeout' && res.ok) clearLists();
	return toLoadResult(res);
}

export type ViewerResult =
	| { kind: 'ok'; value: SeasonViewer }
	| { kind: 'not_found' }
	| { kind: 'offline' }
	| { kind: 'unauthorized' };

/** GET /invites/{code}/summary(로그인한 사람만). 질문별 개수는 화면 모델에 넣지 않는다 */
export async function loadViewer(code: string): Promise<ViewerResult> {
	const api = await startSession();
	const res = await send<SummaryResultWire>(api, 'GET', '/invites/{code}/summary', { params: { code } });
	if (!res.ok) {
		if (res.status === 401) return { kind: 'unauthorized' };
		if (res.status === 404) return { kind: 'not_found' };
		return { kind: 'offline' };
	}
	// 본문이 비었거나 모양이 틀린 200은 받지 못한 것이다(예외로 새어 다시 받기가 끝없이 도는 것을 막는다, #293)
	if (!res.data || !res.data.viewer || !res.data.season) return { kind: 'offline' };
	const s = res.data.summary;
	return {
		kind: 'ok',
		value: {
			isParticipant: res.data.viewer.is_participant,
			isOwner: res.data.viewer.is_owner,
			participants: s ? s.participants.map((p) => ({ nickname: p.nickname, isMe: p.is_me, icon: p.icon })) : [],
			answered: new Set(s ? s.questions.filter((q) => q.has_mine).map((q) => q.question_id) : []),
			hasNewAnswers: summaryHasNewAnswers(s),
			revealSeen: res.data.viewer.reveal_seen,
			contribute: readContributeViewer(res.data.viewer),
			questionMeta: new Map((s?.questions ?? []).map((q): [string, QuestionMeta] => [q.question_id, readQuestionMeta(q)])),
			seasonPast: res.data.season.stage === 'past'
		}
	};
}

/** 공개일 연출을 연 순간 한 번 기록한다(POST /invites/{code}/reveal-seen). 다시 보기는 부르지 않는다 */
export async function markRevealSeen(code: string, account: AccountBinding): Promise<RevealSeenResult> {
	return recordRevealSeen(await startSession(), code, account);
}

const stampFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' });

/** 소인 날짜 "12.25"(한 통씩 넘겨 읽기 카드, flow-03-reveal.md 4-4). 한국 시간 */
export function seoulStamp(iso: string): string {
	const parts = stampFormat.formatToParts(new Date(iso));
	const part = (type: string) => parts.find((x) => x.type === type)?.value ?? '';
	return `${part('month')}.${part('day')}`;
}

/** 공개일 칩의 날짜(0-16: 해가 다르면 연도) */
export function revealDay(revealAt: string): string {
	return dayLabel(revealAt);
}

/**
 * 공개 후 모양으로 그리나(#201): 기기 시계가 reveal_at을 지났다. 마당 모양만 정한다.
 * 답 본문을 누가 받는지는 서버가 정한다(공개 전에는 남의 행을 주지 않는다). 공개 순간을 지켜보다 바꾸는 것은 연출(③, features/yard RevealStage)에서 다룬다
 */
export function isRevealedAt(revealAt: string, nowMs: number = Date.now()): boolean {
	return nowMs >= Date.parse(revealAt);
}
