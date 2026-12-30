// 시즌 만들기(flows 10 "단계", 계약 seasons POST /seasons #295).
// 화면(CreateSeason.svelte)은 적은 값(초안)만 들고, 규칙(질문 자리, 검사, 요청 본문, 결과 고르기)은 여기 있다.
import { type AccountBinding, send, type SeasonOptionsWire, type SeasonResultWire } from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import type { CreateQuestionWire, CreateSeasonBodyWire, VisibilityWire } from './manage-wire';
import { isAvailable, ZONES, type AvailableQuestionSet, type QuestionSetId, type Zone } from './question-sets';
import { HOUR_MS, toIso } from './when';

/** 질문 1–30개(flows 5, 12-05 C) */
export const QUESTION_MAX = 30;
/** 공개일 질문은 시즌 만들기에서 0–3개 (C-31, #296). */
export const REVEAL_QUESTION_MAX = 3;
/** 질문은 유니코드 코드 포인트로 200자 (C-31, #296). */
export const QUESTION_TEXT_MAX = 200;
/** 시즌 이름 1–40자(계약 title) */
export const TITLE_MAX = 40;

export interface DraftQuestion {
	/** 화면 안 열쇠(서버 id 아님) */
	readonly key: number;
	readonly text: string;
	readonly zone: Zone;
}

export type DraftRevealQuestion = Pick<DraftQuestion, 'key' | 'text'>;

let nextKey = 1;
export function draftRevealQuestion(text: string): DraftRevealQuestion {
	return { key: nextKey++, text };
}

export function draftQuestion(text: string, zone: Zone): DraftQuestion {
	return { ...draftRevealQuestion(text), zone };
}

export function questionsOf(set: AvailableQuestionSet): DraftQuestion[] {
	return set.questions.map((q) => draftQuestion(q.text, q.zone));
}

const rank = (z: Zone) => ZONES.indexOf(z);

/** 고른 구역 맨 끝에 넣는다(flows 5 "보탠 뒤", 시안 2-6). 목록은 늘 구역 차례(지난날 → 오늘 → 다가올 날)다 */
export function insertAtZoneEnd(list: readonly DraftQuestion[], q: DraftQuestion): DraftQuestion[] {
	let at = 0;
	list.forEach((x, i) => {
		if (rank(x.zone) <= rank(q.zone)) at = i + 1;
	});
	return [...list.slice(0, at), q, ...list.slice(at)];
}

/**
 * 뺀 질문을 원래 구역의 원래 자리(구역 안 index번, 0부터)로 되돌린다(#675 되돌리기 "제자리").
 * 그 사이 줄이 줄어 자리가 없으면 그 구역 맨 끝.
 */
export function insertAtZoneIndex(list: readonly DraftQuestion[], q: DraftQuestion, index: number): DraftQuestion[] {
	const inZone = list.filter((x) => x.zone === q.zone);
	if (index >= inZone.length) return insertAtZoneEnd(list, q);
	const before = inZone[Math.max(0, index)] as DraftQuestion;
	const at = list.findIndex((x) => x.key === before.key);
	return [...list.slice(0, at), q, ...list.slice(at)];
}

/**
 * 질문을 뺀 뒤 포커스를 받을 줄(#675 포커스와 키보드 5): 같은 구역 다음 줄 → 앞 줄 → 다음 구역 첫 줄 → 앞 구역 끝 줄.
 * `list`는 뺀 뒤의 목록, `index`는 뺀 줄이 그 구역에서 있던 자리다. 줄이 하나도 없으면 null.
 */
export function rowAfterRemoval<T>(list: readonly T[], zoneOf: (x: T) => Zone, zone: Zone, index: number): T | null {
	const same = list.filter((x) => zoneOf(x) === zone);
	const near = same[index] ?? same[index - 1];
	if (near) return near;
	const at = ZONES.indexOf(zone);
	for (const z of ZONES.slice(at + 1)) {
		const first = list.find((x) => zoneOf(x) === z);
		if (first) return first;
	}
	for (const z of [...ZONES.slice(0, at)].reverse()) {
		const last = list.filter((x) => zoneOf(x) === z).at(-1);
		if (last) return last;
	}
	return null;
}

/**
 * 시즌 이름 미리 채우기(#675 4절): 연말·관계 회고는 "{올해} {세트 이름}", 그 밖(직접 짓기)은 빈 칸.
 * {올해}는 만들기 화면을 연 때의 서울 연도(네 자리).
 */
export function defaultTitle(setName: string | null, year: string): string {
	return setName === null ? '' : `${year} ${setName}`;
}

/** 고치기: 구역이 바뀌면 새 구역 맨 끝으로(12-04), 그대로면 자리 그대로 */
export function replaceQuestion(list: readonly DraftQuestion[], key: number, text: string, zone: Zone): DraftQuestion[] {
	const old = list.find((x) => x.key === key);
	if (!old) return [...list];
	if (old.zone === zone) return list.map((x) => (x.key === key ? { ...x, text } : x));
	return insertAtZoneEnd(
		list.filter((x) => x.key !== key),
		{ ...old, text, zone }
	);
}

/** 같은 구역 안에서 key를 구역 안 toIndex번(0부터)으로 옮긴다(끌기·키보드). 구역 밖으로는 옮기지 않는다 */
export function moveToZoneIndex(list: readonly DraftQuestion[], key: number, toIndex: number): DraftQuestion[] {
	const moving = list.find((x) => x.key === key);
	if (!moving) return [...list];
	const zoneItems = list.filter((x) => x.zone === moving.zone && x.key !== key);
	if (toIndex < 0 || toIndex > zoneItems.length) return [...list];
	zoneItems.splice(toIndex, 0, moving);
	let n = 0;
	return list.map((x) => (x.zone === moving.zone ? (zoneItems[n++] as DraftQuestion) : x));
}

/**
 * 같은 글 비교 키(05 Q5-17). 서버 `rules.question_text_key`와 똑같다: 공백(`str.isspace()`)과 유니코드 범주 P·Z 글자를 모두 지운다.
 * 기호(S)는 지우지 않고(`1+1`과 `11`은 다르다), 대소문자를 바꾸지 않고, NFC도 하지 않는다. 키가 같은 두 글은 같은 글이다(빈 키끼리도).
 * `str.isspace()`는 Z 범주 말고 \t\n\v\f\r, \x1c–\x1f, \x85도 공백으로 본다.
 */
// eslint-disable-next-line no-control-regex -- 서버 `str.isspace()`가 공백으로 보는 제어 문자(\x1c–\x1f)를 같이 지운다
export const questionKey = (text: string): string => text.replace(/[\p{P}\p{Z}\t\n\v\f\r\x1c-\x1f\x85]/gu, '');

/** 목록에 있는 다른 질문(except 빼고)과 같은 글인가 */
export function hasSameQuestion(list: readonly DraftQuestion[], text: string, except?: number): boolean {
	const key = questionKey(text);
	return list.some((x) => x.key !== except && questionKey(x.text) === key);
}

/** 글자 수(코드 포인트, 계약 문자 수와 같은 셈) */
export const charCount = (s: string) => [...s].length;

export function clampText(s: string, max: number): string {
	const chars = [...s];
	return chars.length > max ? chars.slice(0, max).join('') : s;
}

export interface SeasonDraft {
	readonly set: QuestionSetId;
	readonly questions: readonly DraftQuestion[];
	readonly title: string;
	readonly revealAt: number;
	readonly revealQuestions: readonly DraftRevealQuestion[];
	readonly visibility: VisibilityWire;
	/** 질문 추가 마감(ms, #737). null이면 정하지 않음(공개 때까지). 혼자 시즌이면 부르는 쪽이 null로 넘긴다 */
	readonly contributeClosesAt?: number | null;
}

/** 3단계 시각 검사: 지금보다 뒤여야 한다(서버도 400 invalid_reveal_at) */
export function revealIsFuture(revealAt: number, nowMs: number): boolean {
	return Number.isFinite(revealAt) && revealAt > nowMs;
}

/** POST /seasons 본문. 같은 초안은 같은 본문이다(다시 만들기가 같은 시즌을 보낸다) */
export function createBody(d: SeasonDraft): CreateSeasonBodyWire {
	const questions: CreateQuestionWire[] = [...d.questions].sort((a, b) => rank(a.zone) - rank(b.zone)).map((q) => ({
		text: q.text.trim(),
		answer_phase: 'before_reveal',
		zone: q.zone
	}));
	// 공개일 질문은 공개 전 질문 뒤에 초안 순서로 보낸다 (#296).
	for (const { text } of d.revealQuestions) questions.push({ text: text.trim(), answer_phase: 'after_reveal' });
	return {
		title: d.title.trim(),
		// 테마(주제 글)는 칸이 없다(flows 10 "테마 칸 없앰", #730). 계약상 theme은 보내는 값이 null이다
		theme: null,
		reveal_at: toIso(d.revealAt),
		visibility: d.visibility,
		question_set: d.set,
		questions,
		// 정하지 않으면 키를 보내지 않는다(서버는 키 없음·null을 같게 본다, 계약 seasons #737). 공개 시각과 같은 값도 정하지 않음이다
		...(d.contributeClosesAt != null && d.contributeClosesAt < d.revealAt
			? { contribute_closes_at: toIso(d.contributeClosesAt) }
			: {})
	};
}

export type CreateOptionsResult =
	| { kind: 'ok'; options: SeasonOptionsWire; initialSet: AvailableQuestionSet }
	| { kind: 'failed'; reason: 'no_response' | 'server' };

/** 만들기에서 쓰는 세트 질문과 기본 공개 시각을 받는다 (#172, #295). */
export async function loadCreateOptions(): Promise<CreateOptionsResult> {
	const res = await send<SeasonOptionsWire>(await startSession(), 'GET', '/season-options');
	if (!res.ok) return { kind: 'failed', reason: res.status === 0 ? 'no_response' : 'server' };
	const initialSet = res.data.question_sets.find(isAvailable);
	return initialSet ? { kind: 'ok', options: res.data, initialSet } : { kind: 'failed', reason: 'server' };
}

export type CreateResult =
	| { kind: 'created'; code: string; visibility: VisibilityWire }
	/** 하루 20개(429). hours는 "{N}시간쯤"의 N */
	| { kind: 'limited'; hours: number }
	/** 400 invalid_reveal_at: 고른 시각이 그사이 지났다 */
	| { kind: 'reveal_passed' }
	/** 400 invalid_contribute_closes_at: 정한 질문 추가 마감이 그사이 지났다(#737) */
	| { kind: 'contribute_passed' }
	| { kind: 'unauthorized' }
	/** 끊김·5xx·그 밖: "만들지 못했어요" */
	| { kind: 'failed' };

/**
 * 하루 20개 429의 길이(시안 4-4, PM 12-07): Retry-After를 시간으로 올림. 3600초 이하도 올림(최소 1).
 * 헤더가 없으면 하루(24).
 */
export function limitHours(retryAfter: number | null): number {
	if (retryAfter === null || !Number.isFinite(retryAfter)) return 24;
	return Math.max(1, Math.ceil(retryAfter / (HOUR_MS / 1000)));
}

/** POST /seasons. 저절로 다시 보내지 않는다(flows 10 분기표 "만들기 실패") */
export async function createSeason(body: CreateSeasonBodyWire, account: AccountBinding): Promise<CreateResult> {
	const api = await startSession();
	const res = await send<SeasonResultWire>(api, 'POST', '/seasons', { body, account });
	if (res.ok) {
		const v = res.data.season.visibility;
		return { kind: 'created', code: res.data.season.invite_code, visibility: v === 'private' ? 'private' : 'link' };
	}
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.status === 429) return { kind: 'limited', hours: limitHours(res.retryAfter) };
	if (res.error === 'invalid_reveal_at') return { kind: 'reveal_passed' };
	if (res.error === 'invalid_contribute_closes_at') return { kind: 'contribute_passed' };
	return { kind: 'failed' };
}
