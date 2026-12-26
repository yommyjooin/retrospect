// 흐름 02 인수 테스트의 가짜 API(이슈 #168, 계약 이름은 #190). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 계약: docs/architecture/contracts/auth.md("웹 세션"), seasons.md(InviteSeason), answers.md(시즌 요약, 답 목록, 답 작성,
// PATCH /answers/{answer_id}, POST /invites/{code}/reveal-seen — #76 3덩어리, #181).
//   - AnswerItem.is_private: bool. PATCH 요청 {"body"?: str, "is_private"?: bool}, 둘 중 하나 이상(둘 다 없으면 400 invalid_body),
//     다른 키(예: #168 임시 이름 "private")는 무시한다. 나만 보기 = {"is_private": true}, 저장 = {"body"}, 다시 남기기 = {"is_private": false}
//     (고친 글과 함께면 "body"도). 성공 200 {"answer": AnswerItem}.
//   - 시즌 요약 viewer = {"is_owner", "is_participant", "reveal_seen", "can_contribute", "contribute_closes_at"}(#737에서 뒤의 둘).
//   - (12-24 #737) 요약 questions 항목 다섯 키(added_by_nickname·added_by_me·locked), 질문 보태기 세 엔드포인트
//     POST /invites/{code}/questions, PATCH·DELETE /invites/{code}/questions/{question_id}(seasons 계약 "질문 보태기 (#737)").
//   - (12-15 #420) 참여자·함께한 사람 = 보이는 답(나만 보는 답이 아닌 답)이 하나 이상인 계정. 공개 전후 같다.
//     나만 보는 답만 있는 계정(배포 전 데이터)은 참여자가 아니지만 답 목록에서 자기 답은 받는다(answer_list_scope "mine").
//     마지막 보이는 답의 {"is_private": true}는 공개 전에도 409 last_visible_answer(hide_problem, 흐름 02는 링크 시즌).
//   - POST /invites/{code}/reveal-seen: 공개 전 409 not_revealed, 볼 수 없는 계정 403 not_participant, 처음 201 / 이미 있으면 200,
//     본문은 {"reveal_seen_at": str} 하나(흐름 03에서 다시 쓴다).
// 서버 계약이 아직 없는 동작은 이슈 #168 결정 댓글(PM 12-07)의 임시 이름을 그대로 쓴다:
//   - 새 답 반짝임(C-168b): GET /invites/{code}/summary 응답의 summary.has_new_answers: bool(숫자 없음).
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import { markTourSeen } from '../tour-seen';
import {
	API_ORIGIN,
	CODE,
	SAVED_ICON,
	candidateBatch,
	isWebRequest,
	nextChristmas,
	nicknameKey,
	normalizeInviteCode,
	otherIcon,
	routeKey as flow01RouteKey,
	type Call,
	type Icon,
	type Question,
	type Reply
} from '../flow-01/fake-api';
import { refuseOtherAccount } from '../x-account';

export { API_ORIGIN, CODE, otherIcon, type Call, type Icon, type Question, type Reply };

/** 흐름 01의 routeKey에 POST /invites/{code}/reveal-seen 경로를 더한다. */
export function routeKey(method: string, path: string): string {
	if (/^\/invites\/[^/]+\/reveal-seen$/.test(path)) return `${method} /invites/{code}/reveal-seen`;
	if (/^\/invites\/[^/]+\/questions$/.test(path)) return `${method} /invites/{code}/questions`;
	if (/^\/invites\/[^/]+\/questions\/[^/]+$/.test(path)) return `${method} /invites/{code}/questions/{qid}`;
	return flow01RouteKey(method, path);
}

/** PATCH /answers/{answer_id} 요청에서 계약이 읽는 키(answers 계약). 이 밖의 키는 무시한다. */
export const PATCH_KEYS = ['body', 'is_private'] as const;

/**
 * 화면이 보낸 PATCH 본문에서 계약 키(body·is_private) 밖의 키. 계약은 이런 키를 무시하지만,
 * 화면은 계약 이름만 보낸다(이슈 #190 완료 조건: #168 임시 이름 "private"가 요청 키로 남지 않는다).
 */
export function nonContractPatchKeys(body: unknown): string[] {
	if (body === null || typeof body !== 'object' || Array.isArray(body)) return ['<not an object>'];
	return Object.keys(body).filter((k) => !(PATCH_KEYS as readonly string[]).includes(k));
}

export const CODE_NORMAL = '7K3MQ9TD';

/** 새 UUID(테스트 데이터용) */
export const newId = (): string => randomUUID();

/** AnswerItem(answers 계약, #76 3덩어리에서 is_private). 키는 정확히 이것뿐이다. */
export interface AnswerItem {
	id: string;
	question_id: string;
	author_nickname: string;
	author_icon: Icon;
	created_at: string;
	body: string | null;
	is_mine: boolean;
	is_private: boolean;
}

export const ANSWER_ITEM_KEYS = [
	'id',
	'question_id',
	'author_nickname',
	'author_icon',
	'created_at',
	'body',
	'is_mine',
	'is_private'
] as const;

/** 흐름 02 질문. 글에 숫자가 없다(화면의 개수·진행 표시 검사가 질문 글에 걸리지 않게). 마지막은 공개일 질문(공개 전 시트에 없음). */
export const QUESTIONS: Question[] = [
	{
		id: randomUUID(),
		position: 1,
		text: '올해 나를 가장 많이 웃게 한 것은 무엇인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 2,
		text: '요즘 아침마다 하는 작은 일은 무엇인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 3,
		text: '다가올 해에 배워 보고 싶은 것은 무엇인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 4,
		text: '공개일 질문: 오늘 받은 선물은 무엇인가요?',
		answer_phase: 'after_reveal'
	}
];

export const BEFORE_REVEAL = QUESTIONS.filter((q) => q.answer_phase === 'before_reveal');

export function q(i: number): Question {
	const x = BEFORE_REVEAL[i];
	if (!x) throw new Error(`공개 전 질문 ${i}번이 없다`);
	return x;
}

export const DEFAULT_TITLE = '우리들의 크리스마스';

/** 질문 구역(seasons 계약 #295) */
export type Zone = 'past' | 'present' | 'future';
/** 구역이 있는 질문(InviteSeason.questions 항목) */
export type ZonedQuestion = Question & { zone?: Zone | null };
/** 보탠 질문의 서버 쪽 값(#737): 보탠 사람, 내가 보탰는가, 다른 계정의 답 있음 */
export interface Contributed {
	nickname: string;
	byMe: boolean;
	answered: boolean;
}

export interface MineSeed {
	/** 공개 전 질문 차례(BEFORE_REVEAL의 번호) */
	question: number;
	body: string;
	/** 나만 보는 답(AnswerItem.is_private). 기본 false */
	is_private?: boolean;
}

export interface FakeApiOptions {
	/** #462: 둘러보기 봄 키를 미리 적는다(기본 true). 둘러보기를 보는 테스트(yard-tour)만 false */
	tourSeen?: boolean;
	/** 시작할 때 세션이 있다(기본 true: 흐름 02의 사람은 모두 로그인한 사람이다, 시안 "설정") */
	loggedIn?: boolean;
	/** 로그인한 계정의 닉네임(null이면 닉네임 짓기 전). 기본 '털실' */
	nickname?: string | null;
	/** 이미 남긴 내 답(나만 보는 답 포함) */
	mine?: MineSeed[];
	/** 다른 함께한 사람 닉네임(시즌 요약 participants, 아이콘은 otherIcon) */
	others?: string[];
	/** summary.has_new_answers(#168 임시 이름). 기본 false */
	hasNewAnswers?: boolean;
	/** 시즌 이름 */
	title?: string;
	/** InviteSeason.people_count를 덮는다(기본: 함께한 사람 수) */
	peopleCount?: number;
	/** 계약을 어긴 서버: 공개 전인데 답 목록에 남의 답 행을 준다. 비밀 지킴 검사에만 쓴다 */
	contractBreakingOthers?: AnswerItem[];
	/** 공개일(InviteSeason.reveal_at). 기본: 이틀 넘게 남은 다음 크리스마스(공개 전) */
	revealAt?: string;
	/** 서버 시계(계약의 clock()). 공개 판단과 reveal_seen_at에 쓴다. 기본: 지금 */
	clock?: () => Date;
	/** 이미 있는 연출 본 기록의 seen_at(없으면 null). 기본 null */
	revealSeenAt?: string | null;
	/** 시즌 질문을 바꾼다(기본 QUESTIONS). mine은 QUESTIONS의 번호라 함께 쓰지 않는다 */
	questions?: ZonedQuestion[];
	/** 시즌 주인이 정한 보태기 마감(Season.contribute_deadline). 기본 null = 공개 때까지(#737) */
	contributeDeadline?: string | null;
	/** 닫힌 시즌. 기본 false */
	closed?: boolean;
}

/** "METHOD /path" 하나를 덮어쓴다. undefined를 돌려주면 기본 동작. */
export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	nickname: string | null;
	icon: Icon | null;
	hasNewAnswers: boolean;
	title: string;
	peopleCountOverride: number | undefined;
	readonly userId = randomUUID();
	readonly revealAt: string;
	readonly clock: () => Date;
	/** 연출 본 기록(이 시즌 × 이 계정). null이면 없음 */
	revealSeenAt: string | null;
	readonly questions: ZonedQuestion[];
	/** 보탠 질문(질문 id → 값). 없으면 시즌 주인 질문 */
	readonly contributed = new Map<string, Contributed>();
	contributeDeadline: string | null;
	closed: boolean;
	readonly mine: AnswerItem[] = [];
	readonly others: string[];
	readonly leaked: AnswerItem[];

	constructor(o: FakeApiOptions = {}) {
		this.revealAt = o.revealAt ?? nextChristmas();
		this.clock = o.clock ?? (() => new Date());
		this.revealSeenAt = o.revealSeenAt ?? null;
		// 보태기·고치기가 목록을 바꾸므로 복사한다(QUESTIONS는 시험 파일이 함께 쓴다)
		this.questions = (o.questions ?? QUESTIONS).map((x) => ({ ...x }));
		this.contributeDeadline = o.contributeDeadline ?? null;
		this.closed = o.closed ?? false;
		this.loggedIn = o.loggedIn ?? true;
		this.nickname = o.nickname === undefined ? '털실' : o.nickname;
		this.icon = this.nickname === null ? null : SAVED_ICON;
		this.hasNewAnswers = o.hasNewAnswers ?? false;
		this.title = o.title ?? DEFAULT_TITLE;
		this.peopleCountOverride = o.peopleCount;
		this.others = o.others ?? [];
		this.leaked = o.contractBreakingOthers ?? [];
		for (const [n, m] of (o.mine ?? []).entries()) {
			if (this.nickname === null || this.icon === null) throw new Error('닉네임 없는 계정은 답이 없다(계약)');
			this.mine.push({
				id: randomUUID(),
				question_id: q(m.question).id,
				author_nickname: this.nickname,
				author_icon: this.icon,
				created_at: new Date(Date.now() - (10 - n) * 60_000).toISOString(),
				body: m.body,
				is_mine: true,
				is_private: m.is_private ?? false
			});
		}
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => routeKey(c.method, c.path) === key);
	}

	/** 내 답(질문으로) */
	mineFor(question: Question): AnswerItem | undefined {
		return this.mine.find((a) => a.question_id === question.id);
	}

	/** 참여자: 보이는 답이 하나 이상(12-15 #420 대표 결정 A, 공개 전후 같다). 나만 보는 답만 있는 계정은 참여자가 아니다 */
	isParticipant(): boolean {
		return this.mine.some((a) => !a.is_private);
	}

	/** 공개(answers 계약 is_revealed: now >= reveal_at) */
	isRevealed(): boolean {
		return this.clock().getTime() >= Date.parse(this.revealAt);
	}

	/** 함께한 사람: 다른 사람 + 보이는 답이 있는 나. 순서는 nickname_key 코드 포인트 오름차순(answers 계약) */
	participants(): { nickname: string; icon: Icon; is_me: boolean }[] {
		const out = this.others.map((nickname, n) => ({
			nickname,
			icon: otherIcon(n),
			is_me: false
		}));
		if (this.isParticipant() && this.nickname !== null && this.icon !== null) {
			out.push({ nickname: this.nickname, icon: this.icon, is_me: true });
		}
		return out.sort((a, b) => (nicknameKey(a.nickname) < nicknameKey(b.nickname) ? -1 : 1));
	}

	season() {
		return {
			invite_code: CODE,
			title: this.title,
			theme: null,
			object_type: 'tree',
			reveal_at: this.revealAt,
			questions: this.questions,
			people_count: this.peopleCountOverride ?? this.participants().length,
			owner_nickname: null,
			closed: this.closed
		};
	}

	summaryBody() {
		return {
			season: this.season(),
			viewer: {
				is_owner: false,
				is_participant: this.isParticipant(),
				reveal_seen: this.revealSeenAt !== null,
				can_contribute: this.canContribute(),
				contribute_closes_at: this.canContribute() ? this.contributeClosesAt() : null
			},
			summary: this.isParticipant()
				? {
						questions: this.questions.map((x) => ({
							question_id: x.id,
							has_mine: this.mine.some((a) => a.question_id === x.id),
							added_by_nickname: this.contributed.get(x.id)?.nickname ?? null,
							added_by_me: this.contributed.get(x.id)?.byMe ?? false,
							locked: this.contributed.get(x.id)?.byMe ? this.hasAnswers(x.id) : null
						})),
						participants: this.participants(),
						has_new_answers: this.hasNewAnswers
					}
				: null
		};
	}

	/** 보태기 마감(#737): 정하지 않았으면 reveal_at, 정했으면 둘 중 이른 것 */
	contributeClosesAt(): string {
		const d = this.contributeDeadline;
		return d !== null && Date.parse(d) < Date.parse(this.revealAt) ? d : this.revealAt;
	}

	/** viewer.can_contribute(answers 계약 #737). 이 가짜의 보는 계정은 시즌 주인이 아니다. 30개는 들지 않는다 */
	canContribute(): boolean {
		return this.isParticipant() && this.contributeWindowProblem() === null;
	}

	/** 답 있음: 답 행 하나 이상(나만 보는 답 포함, 누구의 답이든) */
	hasAnswers(questionId: string): boolean {
		return (
			(this.contributed.get(questionId)?.answered ?? false) || this.mine.some((a) => a.question_id === questionId)
		);
	}

	/** 공개 → 닫힌 시즌 → 마감 차례(세 엔드포인트가 같다) */
	private contributeWindowProblem(): string | null {
		if (this.isRevealed()) return 'season_revealed';
		if (this.closed) return 'season_closed';
		if (this.clock().getTime() >= Date.parse(this.contributeClosesAt())) return 'contribute_closed';
		return null;
	}

	private beforeReveal(): ZonedQuestion[] {
		return this.questions.filter((x) => x.answer_phase === 'before_reveal');
	}

	private sameText(text: string, self?: ZonedQuestion): boolean {
		return this.beforeReveal().some((x) => x !== self && textKey(x.text) === textKey(text));
	}

	/** 그 구역 맨 끝(구역 순위가 같거나 앞선 마지막 공개 전 질문 뒤)에 넣고 position을 1부터 다시 매긴다 */
	private putAtZoneEnd(x: ZonedQuestion): void {
		const at = this.questions.indexOf(x);
		if (at >= 0) this.questions.splice(at, 1);
		const rank = (y: ZonedQuestion) => ZONES.indexOf(y.zone ?? 'present');
		let idx = 0;
		this.questions.forEach((y, i) => {
			if (y.answer_phase === 'before_reveal' && rank(y) <= rank(x)) idx = i + 1;
		});
		this.questions.splice(idx, 0, x);
		this.renumber();
	}

	private renumber(): void {
		this.questions.forEach((x, i) => {
			x.position = i + 1;
		});
	}

	/** POST /invites/{code}/questions(seasons 계약 #737 검사 순서 3–12) */
	private contribute(raw: unknown): Reply {
		if (!isObject(raw)) return refuse(400, 'invalid_body');
		if (!this.isParticipant() || this.nickname === null) return refuse(403, 'not_contributor');
		const closed = this.contributeWindowProblem();
		if (closed !== null) return refuse(409, closed);
		const text = raw['text'];
		if (!questionTextOk(text)) return refuse(400, 'invalid_question_text');
		const zone = raw['zone'] ?? 'present';
		if (!isZone(zone)) return refuse(400, 'invalid_zone');
		if (text.includes(BLOCKED_WORD)) return refuse(400, 'question_text_blocked');
		if (this.sameText(text)) return refuse(409, 'duplicate_question');
		if (this.beforeReveal().length >= 30) return refuse(409, 'too_many_questions');
		const x: ZonedQuestion = { id: randomUUID(), position: 0, text: text.trim(), answer_phase: 'before_reveal', zone };
		this.contributed.set(x.id, { nickname: this.nickname, byMe: true, answered: false });
		this.putAtZoneEnd(x);
		return { status: 201, body: { question_id: x.id } };
	}

	/** PATCH·DELETE /invites/{code}/questions/{question_id}(seasons 계약 #737 검사 순서) */
	private changeContributed(method: 'PATCH' | 'DELETE', id: string, raw: unknown): Reply {
		const x = this.questions.find((y) => y.id === id);
		if (!x || !this.contributed.get(id)?.byMe) return refuse(404, 'not_found');
		if (method === 'PATCH') {
			if (!isObject(raw) || 'archived' in raw || 'zone_index' in raw || !('text' in raw || 'zone' in raw)) {
				return refuse(400, 'invalid_body');
			}
		}
		const closed = this.contributeWindowProblem();
		if (closed !== null) return refuse(409, closed);
		if (this.hasAnswers(id)) return refuse(409, 'question_locked');
		if (method === 'DELETE') {
			if (this.beforeReveal().length <= 1) return refuse(409, 'last_question');
			this.questions.splice(this.questions.indexOf(x), 1);
			this.contributed.delete(id);
			this.renumber();
			return { status: 204 };
		}
		const b = raw as Record<string, unknown>;
		const text = b['text'];
		const zone = b['zone'];
		if ('text' in b && !questionTextOk(text)) return refuse(400, 'invalid_question_text');
		if ('zone' in b && !isZone(zone)) return refuse(400, 'invalid_zone');
		if (typeof text === 'string') {
			if (text.includes(BLOCKED_WORD)) return refuse(400, 'question_text_blocked');
			if (this.sameText(text, x)) return refuse(409, 'duplicate_question');
			x.text = text.trim();
		}
		if (isZone(zone) && zone !== x.zone) {
			x.zone = zone;
			this.putAtZoneEnd(x);
		}
		return { status: 204 };
	}

	private unauthorized(): Reply {
		return {
			status: 401,
			body: { error: 'unauthorized' },
			headers: { 'www-authenticate': 'Bearer' }
		};
	}

	/** 계약의 기본 동작 */
	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		const code = inviteCodeOf(call.path);
		// CSRF(auth 계약 "웹 세션"): 쿠키 세션의 상태 바꾸는 요청은 Origin과 X-Client: web이 있어야 한다.
		if (
			this.loggedIn &&
			STATE_CHANGING.has(call.method) &&
			!key.startsWith('POST /auth/otp/') &&
			call.headers['authorization'] === undefined &&
			(!isWebRequest(call) || !call.headers['origin'] || call.headers['origin'] === 'null')
		) {
			return { status: 403, body: { error: 'forbidden' } };
		}
		switch (key) {
			case 'GET /auth/me':
				return this.loggedIn
					? {
							status: 200,
							body: { user: { id: this.userId, phone: '+8210****5678' } }
						}
					: this.unauthorized();
			case 'GET /me/nickname':
				return this.loggedIn ? { status: 200, body: { nickname: this.nickname } } : this.unauthorized();
			case 'GET /me/profile':
				return this.loggedIn
					? {
							status: 200,
							body: {
								nickname: this.nickname,
								icon: this.icon,
								nickname_changeable: this.nickname !== null,
								icon_changeable: this.nickname !== null
							}
						}
					: this.unauthorized();
			case 'POST /me/icon-candidates':
				return this.loggedIn ? { status: 200, body: { candidates: candidateBatch(0) } } : this.unauthorized();
			case 'GET /invites/{code}':
				return code === CODE_NORMAL
					? { status: 200, body: { season: this.season() } }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/summary':
				if (!this.loggedIn) return this.unauthorized();
				return code === CODE_NORMAL
					? { status: 200, body: this.summaryBody() }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/answers': {
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				// answer_list_scope: 볼 수 있는 계정이 아니어도 보는 계정의 답은 준다("mine", 나만 보는 답 포함. 12-15 #420)
				const qid = new URL(call.url).searchParams.get('question_id');
				// 공개 전: 보는 계정의 답만(answers 계약). leaked는 계약을 어긴 서버를 흉내 낼 때만 있다.
				const all = [...this.mine, ...this.leaked]
					.filter((a) => qid === null || a.question_id === qid)
					.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
				return { status: 200, body: { answers: all, next_cursor: null } };
			}
			case 'POST /invites/{code}/answers': {
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				const b = call.body as { question_id?: unknown; body?: unknown } | null;
				if (b === null || typeof b !== 'object' || Array.isArray(b)) {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				if (this.nickname === null || this.icon === null) {
					return { status: 409, body: { error: 'nickname_required' } };
				}
				const question = this.questions.find((x) => x.id === b.question_id);
				if (!question) return { status: 400, body: { error: 'invalid_question' } };
				const text = typeof b.body === 'string' ? b.body.trim() : '';
				if (text.length < 1 || [...text].length > 2000) {
					return { status: 400, body: { error: 'invalid_answer_body' } };
				}
				// write_problem(answers 계약): 공개 전 질문은 공개 후에도 받는다
				if (question.answer_phase === 'after_reveal') {
					if (!this.isRevealed()) return { status: 409, body: { error: 'question_not_open' } };
					if (!this.isParticipant()) return { status: 403, body: { error: 'not_participant' } };
				}
				if (this.mineFor(question)) return { status: 409, body: { error: 'already_answered' } };
				const answer: AnswerItem = {
					id: randomUUID(),
					question_id: question.id,
					author_nickname: this.nickname,
					author_icon: this.icon,
					created_at: new Date().toISOString(),
					body: text,
					is_mine: true,
					is_private: false
				};
				this.mine.push(answer);
				return { status: 201, body: { answer } };
			}
			case 'PATCH /answers/{answer_id}': {
				if (!this.loggedIn) return this.unauthorized();
				const id = call.path.split('/').at(-1) ?? '';
				const a = this.mine.find((x) => x.id === id);
				if (!a) return { status: 404, body: { error: 'not_found' } };
				const b = call.body;
				if (b === null || typeof b !== 'object' || Array.isArray(b)) {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				// 계약이 읽는 키는 body·is_private뿐이다. 다른 키(#168 임시 이름 "private" 포함)는 무시한다.
				const o = b as Record<string, unknown>;
				const hasBody = Object.hasOwn(o, 'body');
				const hasPrivate = Object.hasOwn(o, 'is_private');
				if (!hasBody && !hasPrivate) return { status: 400, body: { error: 'invalid_body' } };
				if (hasPrivate && typeof o['is_private'] !== 'boolean') {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				let text: string | undefined;
				if (hasBody) {
					text = typeof o['body'] === 'string' ? o['body'].trim() : '';
					if (text.length < 1 || [...text].length > 2000) {
						return { status: 400, body: { error: 'invalid_answer_body' } };
					}
				}
				// hide_problem(12-15 #420): 링크 시즌에서 보이는 답을 나만 보기로 바꿔 보이는 답이 0개가 되면 공개 전후 409. 아무것도 바꾸지 않는다
				if (
					hasPrivate &&
					o['is_private'] === true &&
					!a.is_private &&
					!this.mine.some((x) => x.id !== a.id && !x.is_private)
				) {
					return { status: 409, body: { error: 'last_visible_answer' } };
				}
				if (text !== undefined) a.body = text;
				if (hasPrivate) a.is_private = o['is_private'] === true;
				return { status: 200, body: { answer: { ...a } } };
			}
			case 'POST /invites/{code}/questions':
			case 'PATCH /invites/{code}/questions/{qid}':
			case 'DELETE /invites/{code}/questions/{qid}': {
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				if (call.method === 'POST') return this.contribute(call.body);
				return this.changeContributed(
					call.method === 'PATCH' ? 'PATCH' : 'DELETE',
					call.path.split('/').at(-1) ?? '',
					call.body
				);
			}
			case 'POST /invites/{code}/reveal-seen': {
				// 요청 본문은 보지 않는다. 401 → 404 → 409 not_revealed → 403 not_participant(answers 계약 reveal_seen_problem)
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				if (!this.isRevealed()) return { status: 409, body: { error: 'not_revealed' } };
				if (!this.isParticipant()) return { status: 403, body: { error: 'not_participant' } };
				if (this.revealSeenAt !== null) {
					return { status: 200, body: { reveal_seen_at: this.revealSeenAt } };
				}
				this.revealSeenAt = this.clock().toISOString();
				return { status: 201, body: { reveal_seen_at: this.revealSeenAt } };
			}
			default:
				return { status: 404, body: { error: 'not_found' } };
		}
	}
}

const ZONES: readonly Zone[] = ['past', 'present', 'future'];
/** 이 가짜가 욕설 거르기(question_text_blocked)에 걸린 것으로 치는 낱말. 진짜 목록은 서버 시험이 본다 */
export const BLOCKED_WORD = '막히는낱말';
const refuse = (status: number, error: string): Reply => ({ status, body: { error } });
const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const isZone = (v: unknown): v is Zone => (ZONES as readonly unknown[]).includes(v);
const questionTextOk = (v: unknown): v is string =>
	typeof v === 'string' && v.trim().length >= 1 && [...v.trim()].length <= 200 && !v.includes('\u0000');
/** 같은 글 비교(Q5-17): 공백·문장부호를 무시한다 */
const textKey = (t: string) => t.replace(/[\s\p{P}\p{Z}]/gu, '');

function inviteCodeOf(path: string): string | null {
	const m = /^\/invites\/([^/]+)/.exec(path);
	if (!m?.[1]) return null;
	try {
		return normalizeInviteCode(decodeURIComponent(m[1]));
	} catch {
		return null;
	}
}

function cors(origin: string | undefined): Record<string, string> {
	return {
		'access-control-allow-origin': origin ?? '*',
		...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
		'access-control-expose-headers': 'Retry-After',
		vary: 'Origin',
		'cache-control': 'no-store'
	};
}

/** 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다. */
export async function installApi(page: Page, options: FakeApiOptions = {}): Promise<FakeApi> {
	const api = new FakeApi(options);
	if (options.tourSeen !== false) await markTourSeen(page); // #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절)
	await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
		const req = route.request();
		const headers = cors(req.headers()['origin']);
		if (req.method() === 'OPTIONS') {
			await route.fulfill({
				status: 204,
				headers: {
					...headers,
					'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
					'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
					'access-control-max-age': '600'
				}
			});
			return;
		}
		const url = new URL(req.url());
		let body: unknown = null;
		const raw = req.postData();
		if (raw !== null && raw !== '') {
			try {
				body = JSON.parse(raw);
			} catch {
				body = raw;
			}
		}
		const call: Call = {
			method: req.method(),
			path: url.pathname,
			url: req.url(),
			body,
			headers: req.headers()
		};
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
		const reply =
			refuseOtherAccount(call, api) ?? (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
		if (reply.hang) {
			await page
				.waitForEvent('requestfailed', {
					predicate: (r) => r === req,
					timeout: 120_000
				})
				.catch(() => undefined);
			return;
		}
		if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
		if (reply.abort) {
			await route.abort('internetdisconnected');
			return;
		}
		await route.fulfill({
			status: reply.status,
			headers: {
				...headers,
				...(reply.body === undefined ? {} : { 'content-type': 'application/json' }),
				...(reply.headers ?? {})
			},
			body: reply.body === undefined ? '' : JSON.stringify(reply.body)
		});
	});
	return api;
}
