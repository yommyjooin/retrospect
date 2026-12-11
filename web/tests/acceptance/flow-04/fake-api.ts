// 흐름 04(시즌 만들기·관리)와 계정 삭제 인수 테스트의 가짜 API(이슈 #171). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 흐름 01 fake-api.ts(#89)의 방식을 본떠 새로 썼다(흐름 01 파일은 고치지 않고 import하지도 않는다).
// 계약: docs/architecture/contracts/auth.md("웹 세션"), seasons.md(POST/GET /seasons, GET /invites/{code},
// #172: visibility·question_set·contribute_closes_at·past_season_at, GET /season-options, PUT /seasons/{id}/reveal-at·visibility),
// answers.md(질문 객체 {text, answer_phase}), accounts-delete.md.
// 계약에 아직 없는 칸(★: 구역·보관·답 있음·닫힘·남의 답·함께한 사람, 이름·전환일 고치기, 질문 정리, 닫기·지우기)은
// 이슈 #171 "모의 API 이름" 표의 임시 이름이다(#194에서 #172 계약 이름으로 맞춤, README "가짜 API 모양"·"변경 기록").
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 테스트의 "지금"(서울 2026-12-08 화요일 10:00). page.clock.install로 브라우저 시계를 여기에 둔다. */
export const NOW = new Date('2026-12-08T10:00:00+09:00');
/** 3단계 기본 공개 시각: 12월 25일(금) 저녁 7시 Asia/Seoul(flows 6 "기본 공개 시각", 10 단계 표, 시안 3-1) */
export const DEFAULT_REVEAL_AT = '2026-12-25T19:00:00+09:00';

/** 새로 만든 시즌이 받는 초대 코드(보여주는 형, seasons 계약 글자 집합) */
export const NEW_CODE = 'H8PX-2KQN';

export type Phase = 'before_reveal' | 'after_reveal';
/** ★질문 구역(#171 임시 이름, 계약 없음): 지난날 · 오늘 · 다가올 날 */
export type Zone = 'past' | 'present' | 'future';
export type Visibility = 'private' | 'link';
export type QuestionSet = 'year_end' | 'n_day_challenge' | 'relationship' | 'custom';

export interface Icon {
	skin: number;
	hair_style: number;
	hair_color: number;
	headwear: number;
	headwear_color: number;
	accessory: number;
	accessory_color: number;
	outfit_color: number;
	scarf_color: number;
}

export const ICON_KEYS: (keyof Icon)[] = [
	'skin',
	'hair_style',
	'hair_color',
	'headwear',
	'headwear_color',
	'accessory',
	'accessory_color',
	'outfit_color',
	'scarf_color'
];

export function testIcon(n: number): Icon {
	return {
		skin: n % 5,
		hair_style: Math.floor(n / 8) % 2,
		hair_color: n % 8,
		headwear: 0,
		headwear_color: (n * 3) % 8,
		accessory: 0,
		accessory_color: (n * 5) % 8,
		outfit_color: Math.floor(n / 16) % 8,
		scarf_color: (n * 7) % 8
	};
}

export const OWNER_ICON: Icon = testIcon(3);

/** SeasonDetail 질문(계약 id·position·text·answer_phase) + ★임시 키(zone, archived, has_answers) */
export interface SeasonQuestion {
	id: string;
	position: number;
	text: string;
	answer_phase: Phase;
	zone: Zone | null;
	archived: boolean;
	has_answers: boolean;
}

export interface SeasonPerson {
	nickname: string;
	icon: Icon;
	is_me: boolean;
}

/** SeasonDetail(seasons 계약, #172 키 포함) + ★임시 키(closed, others_answered, people) */
export interface SeasonDetail {
	id: string;
	title: string;
	theme: string | null;
	object_type: 'tree';
	visibility: Visibility;
	/** #172 */
	question_set: QuestionSet;
	reveal_at: string;
	/** #172: reveal_at − 72시간 */
	contribute_closes_at: string;
	/** #172: 지난 시즌 전환 시각. 기본 reveal_at + 14일. ★주인이 바꾸면(PATCH) 그 값, 공개일을 바꾸면 간격 유지(flows Q6-10) */
	past_season_at: string;
	created_at: string;
	invite_code: string;
	questions: SeasonQuestion[];
	/** ★ */
	closed: boolean;
	/** ★ */
	others_answered: boolean;
	/** ★ */
	people: SeasonPerson[];
}

/** GET /seasons 항목의 stage(seasons 계약 #257) */
export type SeasonStage = 'before_reveal' | 'revealed' | 'past';

const HOUR = 3_600_000;
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
/** #172 계약: 보태기 마감 = reveal_at − 72시간 */
export const contributeClosesAt = (revealAt: string) => iso(Date.parse(revealAt) - 72 * HOUR);
/** #172 계약: 지난 시즌 전환 기본값 = reveal_at + 14일 */
export const defaultPastSeasonAt = (revealAt: string) => iso(Date.parse(revealAt) + 14 * DAY);

export interface Call {
	method: string;
	path: string;
	url: string;
	body: unknown;
	headers: Record<string, string>;
}

export interface Reply {
	status: number;
	body?: unknown;
	headers?: Record<string, string>;
	delayMs?: number;
	/** 응답 대신 연결을 끊는다(네트워크 끊김) */
	abort?: boolean;
}

export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

/** 질문 하나 만들기(테스트 준비용) */
export function q(
	text: string,
	zone: Zone | null,
	o: { phase?: Phase; archived?: boolean; has_answers?: boolean } = {}
): Omit<SeasonQuestion, 'position'> {
	return {
		id: randomUUID(),
		text,
		answer_phase: o.phase ?? 'before_reveal',
		zone: o.phase === 'after_reveal' ? null : zone,
		archived: o.archived ?? false,
		has_answers: o.has_answers ?? false
	};
}

export interface SeedSeason {
	title?: string;
	code?: string;
	visibility?: Visibility;
	revealAt?: string;
	/** 지난 시즌 전환 시각(기본 revealAt + 14일). 지난 값이면 지난 시즌 */
	pastSeasonAt?: string;
	closed?: boolean;
	othersAnswered?: boolean;
	questionSet?: QuestionSet;
	/** before_reveal 질문들(기본 셋). 공개일 질문은 revealQuestion으로 따로 */
	questions?: Omit<SeasonQuestion, 'position'>[];
	revealQuestion?: string;
	/** 나 말고 함께한 사람 닉네임(아무 차례로 줘도 people은 나 먼저 → 가나다순) */
	others?: string[];
	/** 주인이 다른 계정(남의 시즌). 이 계정에게 GET /seasons에 나오지 않는다 */
	foreign?: boolean;
}

export const OWNER_NICKNAME = '솔방울';

const collator = new Intl.Collator('ko');

export function seasonFrom(seed: SeedSeason, ownerNickname: string): SeasonDetail {
	const before = seed.questions ?? [
		q('올해 나를 신나게 한 작은 물건이나 장소는?', 'past'),
		q('요즘 하루 중 기다려지는 작은 낙은?', 'present'),
		q('내년 크리스마스, 어디서 무엇을 먹고 있을까?', 'future')
	];
	const all = [
		...before,
		q(seed.revealQuestion ?? '지금 이 답들을 읽는 기분은?', null, { phase: 'after_reveal' })
	].map((x, i) => ({ ...x, position: i + 1 }));
	const others = [...(seed.others ?? [])].sort(collator.compare);
	const revealAt = seed.revealAt ?? DEFAULT_REVEAL_AT;
	return {
		id: randomUUID(),
		title: seed.title ?? '우리들의 크리스마스',
		theme: null,
		object_type: 'tree',
		visibility: seed.visibility ?? 'link',
		question_set: seed.questionSet ?? 'year_end',
		reveal_at: revealAt,
		contribute_closes_at: contributeClosesAt(revealAt),
		past_season_at: seed.pastSeasonAt ?? defaultPastSeasonAt(revealAt),
		created_at: new Date(NOW.getTime() - 86_400_000).toISOString(),
		invite_code: seed.code ?? '7K3M-Q9TD',
		questions: all,
		closed: seed.closed ?? false,
		others_answered: seed.othersAnswered ?? (seed.others ?? []).length > 0,
		people: [
			{ nickname: ownerNickname, icon: OWNER_ICON, is_me: true },
			...others.map((nickname, n) => ({ nickname, icon: testIcon(40 + n), is_me: false }))
		]
	};
}

export interface DeletePreview {
	answer_count: number;
	seasons_to_delete: { id: string; title: string }[];
	seasons_to_keep: { id: string; title: string }[];
}

export interface FakeApiOptions {
	loggedIn?: boolean;
	/** 로그인한 계정의 닉네임(null이면 닉네임 짓기 전). 기본: 로그인 상태면 OWNER_NICKNAME */
	nickname?: string | null;
	isNewUser?: boolean;
	otp?: string;
	seasons?: SeedSeason[];
	deletePreview?: DeletePreview;
}

const json = (v: unknown) => JSON.stringify(v);
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const PUBLIC_ROUTES = new Set(['POST /auth/otp/request', 'POST /auth/otp/verify']);
const CLEAR_COOKIE = '__Host-session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	nickname: string | null;
	icon: Icon | null;
	isNewUser: boolean;
	readonly otp: string;
	readonly userId = randomUUID();
	readonly token = `TOKEN-${randomUUID().replaceAll('-', '')}`;
	/** 이 계정이 주인인 시즌(앞이 최근) */
	readonly owned: SeasonDetail[] = [];
	/** 남의 시즌(링크) */
	readonly foreign: SeasonDetail[] = [];
	deletePreview: DeletePreview;
	/** POST /seasons 201로 만든 시즌 수 */
	created = 0;
	/** 실제 시간으로 잰, 가짜 API를 만든 때(브라우저 시계는 NOW에서 같이 흐른다) */
	private readonly startedAt = Date.now();

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? false;
		this.nickname = o.nickname === undefined ? (this.loggedIn ? OWNER_NICKNAME : null) : o.nickname;
		this.icon = this.nickname === null ? null : OWNER_ICON;
		this.isNewUser = o.isNewUser ?? true;
		this.otp = o.otp ?? '123456';
		for (const seed of o.seasons ?? []) {
			const s = seasonFrom(seed, seed.foreign ? '귤껍질' : OWNER_NICKNAME);
			if (seed.foreign) {
				s.people = s.people.map((p) => ({ ...p, is_me: false }));
				this.foreign.push(s);
			} else this.owned.push(s);
		}
		this.deletePreview = o.deletePreview ?? { answer_count: 0, seasons_to_delete: [], seasons_to_keep: [] };
	}

	/** 브라우저 시계와 같은 "지금"(NOW + 흐른 실제 시간) */
	now(): number {
		return NOW.getTime() + (Date.now() - this.startedAt);
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => routeKey(c.method, c.path) === key);
	}

	/** 처음 준비한 시즌(테스트 편의) */
	get season(): SeasonDetail {
		const s = this.owned[0];
		if (!s) throw new Error('주인 시즌이 없다');
		return s;
	}

	private unauthorized(): Reply {
		return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
	}

	private byCode(raw: string | null): SeasonDetail | undefined {
		if (raw === null) return undefined;
		return [...this.owned, ...this.foreign].find((s) => normalizeInviteCode(s.invite_code) === raw);
	}

	private ownedById(id: string | undefined): SeasonDetail | undefined {
		return this.owned.find((s) => s.id === id);
	}

	private isRevealed(s: SeasonDetail): boolean {
		return this.now() >= Date.parse(s.reveal_at);
	}

	/**
	 * GET /seasons의 OwnedSeasonItem(seasons 계약 #257): SeasonDetail 키 + is_owner: true + stage.
	 * stage: 공개 전 before_reveal, 공개 후 지금 < reveal_at + 14일이면 revealed, 아니면 past.
	 * (이 가짜는 명단 고정을 흉내 내지 않아 공개 = 지금 ≥ reveal_at)
	 */
	ownedSeasonItem(s: SeasonDetail) {
		const stage: SeasonStage = !this.isRevealed(s)
			? 'before_reveal'
			: this.now() < Date.parse(s.reveal_at) + 14 * DAY
				? 'revealed'
				: 'past';
		return { ...s, is_owner: true as const, stage };
	}

	/** 지난 시즌: 지금 ≥ past_season_at */
	private isPast(s: SeasonDetail): boolean {
		return this.now() >= Date.parse(s.past_season_at);
	}

	/** InviteSeason(seasons 계약). 공개 전에는 공개일 질문(`after_reveal`)의 `text`가 `null`이다(#137). SeasonDetail은 늘 글 */
	inviteSeason(s: SeasonDetail) {
		const revealed = this.isRevealed(s);
		return {
			invite_code: s.invite_code,
			title: s.title,
			theme: s.theme,
			object_type: 'tree',
			reveal_at: s.reveal_at,
			questions: s.questions
				.filter((x) => !x.archived)
				.map(({ id, position, text, answer_phase }) => ({
					id,
					position,
					text: answer_phase === 'after_reveal' && !revealed ? null : text,
					answer_phase
				})),
			people_count: s.others_answered ? s.people.length : 0,
			owner_nickname: this.owned.includes(s) ? this.nickname : '귤껍질'
		};
	}

	/** 30개 셈: 보관한 질문·공개일 질문은 세지 않는다(flows 5, Q5-12 B) */
	private visibleBefore(s: SeasonDetail): SeasonQuestion[] {
		return s.questions.filter((x) => x.answer_phase === 'before_reveal' && !x.archived);
	}

	private renumber(s: SeasonDetail): void {
		s.questions.forEach((x, i) => {
			x.position = i + 1;
		});
	}

	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		const parts = call.path.split('/');
		if (
			this.loggedIn &&
			STATE_CHANGING.has(call.method) &&
			!PUBLIC_ROUTES.has(key) &&
			call.headers['authorization'] === undefined &&
			(call.headers['x-client'] !== 'web' || !call.headers['origin'] || call.headers['origin'] === 'null')
		) {
			return { status: 403, body: { error: 'forbidden' } };
		}
		const needsLogin =
			!PUBLIC_ROUTES.has(key) &&
			key !== 'GET /invites/{code}' &&
			key !== 'GET /season-options' &&
			!key.startsWith('OPTIONS');
		if (needsLogin && !this.loggedIn) return this.unauthorized();
		const body = (call.body ?? {}) as Record<string, unknown>;
		switch (key) {
			case 'GET /auth/me':
				return { status: 200, body: { user: { id: this.userId, phone: '010-****-5678' } } };
			case 'POST /auth/logout':
				this.loggedIn = false;
				return { status: 204, headers: { 'set-cookie': CLEAR_COOKIE } };
			case 'POST /auth/otp/request':
				return { status: 202, body: { expires_in: 180, resend_after: 60 } };
			case 'POST /auth/otp/verify': {
				if (body['code'] !== this.otp) return { status: 400, body: { error: 'invalid_code' } };
				this.loggedIn = true;
				return {
					status: 200,
					body: {
						expires_at: new Date(this.now() + 30 * 86_400_000).toISOString(),
						user: { id: this.userId, phone: '010-****-5678' },
						is_new_user: this.isNewUser
					},
					headers: {
						'set-cookie': `__Host-session=${this.token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`
					}
				};
			}
			case 'GET /me/nickname':
				return { status: 200, body: { nickname: this.nickname } };
			case 'GET /me/profile':
				return { status: 200, body: { nickname: this.nickname, icon: this.icon } };
			case 'POST /me/icon-candidates':
				return { status: 200, body: { candidates: Array.from({ length: 8 }, (_v, j) => testIcon(j)) } };
			case 'POST /me/profile': {
				const nickname = typeof body['nickname'] === 'string' ? body['nickname'].trim() : '';
				if (nickname.length < 1 || [...nickname].length > 20) {
					return { status: 400, body: { error: 'invalid_nickname' } };
				}
				if (this.nickname !== null) return { status: 409, body: { error: 'profile_exists' } };
				this.nickname = nickname;
				this.icon = (body['icon'] as Icon | undefined) ?? testIcon(0);
				return { status: 201, body: { nickname: this.nickname, icon: this.icon } };
			}
			case 'GET /seasons':
				return {
					status: 200,
					body: { seasons: this.owned.map((s) => this.ownedSeasonItem(s)), next_cursor: null }
				};
			case 'GET /seasons/{id}': {
				const s = this.ownedById(parts[2]);
				return s ? { status: 200, body: { season: s } } : { status: 404, body: { error: 'not_found' } };
			}
			case 'POST /seasons':
				return this.createSeason(body);
			case 'GET /season-options':
				return { status: 200, body: SEASON_OPTIONS };
			case 'PUT /seasons/{id}/reveal-at':
				return this.putRevealAt(parts[2], call.body);
			case 'PUT /seasons/{id}/visibility':
				return this.putVisibility(parts[2], call.body);
			case 'GET /invites/{code}': {
				const s = this.byCode(inviteCodeOf(call.path));
				return s && s.visibility === 'link'
					? { status: 200, body: { season: this.inviteSeason(s) } }
					: { status: 404, body: { error: 'not_found' } };
			}
			case 'GET /invites/{code}/summary': {
				const s = this.byCode(inviteCodeOf(call.path));
				if (!s || s.visibility !== 'link') return { status: 404, body: { error: 'not_found' } };
				const isOwner = this.owned.includes(s);
				return {
					status: 200,
					body: {
						season: this.inviteSeason(s),
						viewer: { is_owner: isOwner, is_participant: false },
						summary: isOwner
							? {
									questions: s.questions.map((x) => ({ question_id: x.id, has_mine: false })),
									participants: []
								}
							: null
					}
				};
			}
			case 'GET /invites/{code}/answers':
				return { status: 200, body: { answers: [], next_cursor: null } };
			case 'PATCH /seasons/{id}':
				return this.patchSeason(parts[2], body);
			case 'POST /seasons/{id}/questions': {
				// ★임시: {text, zone} → 201 {season}
				const s = this.ownedById(parts[2]);
				if (!s) return { status: 404, body: { error: 'not_found' } };
				if (this.isRevealed(s)) return { status: 409, body: { error: 'season_revealed' } };
				if (s.closed) return { status: 409, body: { error: 'season_closed' } };
				const addText = typeof body['text'] === 'string' ? body['text'].trim() : '';
				if (addText.length < 1 || [...addText].length > 100) {
					return { status: 400, body: { error: 'invalid_questions' } };
				}
				if (this.visibleBefore(s).length >= 30) return { status: 409, body: { error: 'too_many_questions' } };
				const zone = (body['zone'] as Zone | undefined) ?? 'present';
				const nq = { ...q(addText, zone), position: 0 };
				// 고른 구역 맨 끝(flows 5 "보탠 뒤", 시안 2-6)
				const lastIdx = s.questions.reduce(
					(acc, x, i) => (x.answer_phase === 'before_reveal' && zoneRank(x.zone) <= zoneRank(zone) ? i : acc),
					-1
				);
				s.questions.splice(lastIdx + 1, 0, nq);
				this.renumber(s);
				return { status: 201, body: { season: s } };
			}
			case 'PATCH /seasons/{id}/questions/{qid}': {
				// ★임시
				const s = this.ownedById(parts[2]);
				const x = s?.questions.find((y) => y.id === parts[4]);
				if (!s || !x) return { status: 404, body: { error: 'not_found' } };
				if (body['archived'] === false && x.archived && this.visibleBefore(s).length >= 30) {
					return { status: 409, body: { error: 'too_many_questions' } };
				}
				if (typeof body['text'] === 'string' && (x.has_answers || this.isRevealed(s))) {
					return { status: 409, body: { error: 'question_locked' } };
				}
				if (typeof body['archived'] === 'boolean') x.archived = body['archived'];
				if (typeof body['text'] === 'string') x.text = body['text'];
				return { status: 200, body: { season: s } };
			}
			case 'DELETE /seasons/{id}/questions/{qid}': {
				// ★임시
				const s = this.ownedById(parts[2]);
				const idx = s?.questions.findIndex((y) => y.id === parts[4]) ?? -1;
				if (!s || idx < 0) return { status: 404, body: { error: 'not_found' } };
				if (s.questions.filter((y) => y.answer_phase === 'before_reveal').length <= 1) {
					return { status: 409, body: { error: 'last_question' } };
				}
				s.questions.splice(idx, 1);
				this.renumber(s);
				return { status: 200, body: { season: s } };
			}
			case 'POST /seasons/{id}/close': {
				// ★임시
				const s = this.ownedById(parts[2]);
				if (!s) return { status: 404, body: { error: 'not_found' } };
				s.closed = true;
				return { status: 200, body: { season: s } };
			}
			case 'POST /seasons/{id}/reopen': {
				// ★임시
				const s = this.ownedById(parts[2]);
				if (!s) return { status: 404, body: { error: 'not_found' } };
				if (this.isRevealed(s)) return { status: 409, body: { error: 'season_revealed' } };
				s.closed = false;
				return { status: 200, body: { season: s } };
			}
			case 'DELETE /seasons/{id}': {
				// ★임시
				const s = this.ownedById(parts[2]);
				if (!s) return { status: 404, body: { error: 'not_found' } };
				if (s.others_answered) return { status: 409, body: { error: 'others_answered' } };
				this.owned.splice(this.owned.indexOf(s), 1);
				return { status: 204 };
			}
			case 'GET /me/delete/preview':
				return { status: 200, body: this.deletePreview };
			case 'POST /me/delete/otp':
				return { status: 202, body: { expires_in: 180, resend_after: 60 } };
			case 'POST /me/delete': {
				const code = body['code'];
				if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code) || code !== this.otp) {
					return { status: 400, body: { error: 'invalid_code' } };
				}
				this.loggedIn = false;
				this.owned.splice(0, this.owned.length);
				return { status: 204, headers: { 'set-cookie': CLEAR_COOKIE } };
			}
			default:
				return { status: 404, body: { error: 'not_found' } };
		}
	}

	/**
	 * POST /seasons: seasons 계약(#172 visibility·question_set, 질문 항목은 문자열 또는 {text, answer_phase}) +
	 * ★질문 객체의 zone(계약은 모르는 키를 무시한다). 개수·길이는 화면 결정(1–30개·100자)을 따른다(계약 1–10개·200자와 부딪침 C-31).
	 */
	private createSeason(b: Record<string, unknown>): Reply {
		const title = typeof b['title'] === 'string' ? b['title'].trim() : '';
		if (title.length < 1 || [...title].length > 40) return { status: 400, body: { error: 'invalid_title' } };
		const raw = b['questions'];
		if (!Array.isArray(raw)) return { status: 400, body: { error: 'invalid_questions' } };
		// 문자열 항목은 before_reveal 질문, 객체의 answer_phase가 없으면 before_reveal(answers 계약)
		const items = (raw as unknown[]).map((x): Record<string, unknown> | null =>
			typeof x === 'string'
				? { text: x, answer_phase: 'before_reveal' }
				: typeof x === 'object' && x !== null && !Array.isArray(x)
					? { answer_phase: 'before_reveal', ...(x as Record<string, unknown>) }
					: null
		);
		const before = items.filter((x) => x?.['answer_phase'] === 'before_reveal') as Record<string, unknown>[];
		const ok = items.every(
			(x) =>
				x !== null &&
				(x['answer_phase'] === 'before_reveal' || x['answer_phase'] === 'after_reveal') &&
				typeof x['text'] === 'string' &&
				x['text'].trim().length >= 1 &&
				[...x['text'].trim()].length <= 100
		);
		if (!ok || before.length < 1 || before.length > 30) return { status: 400, body: { error: 'invalid_questions' } };
		const reveal = typeof b['reveal_at'] === 'string' ? Date.parse(b['reveal_at']) : NaN;
		if (!(reveal > this.now() && reveal <= this.now() + 365 * 86_400_000)) {
			return { status: 400, body: { error: 'invalid_reveal_at' } };
		}
		const vis = b['visibility'] ?? null;
		if (vis !== null && vis !== 'link' && vis !== 'private') {
			return { status: 400, body: { error: 'invalid_visibility' } };
		}
		const visibility: Visibility = vis === 'private' ? 'private' : 'link';
		const set = b['question_set'] ?? null;
		if (set !== null && set !== 'year_end' && set !== 'relationship' && set !== 'custom') {
			return { status: 400, body: { error: 'invalid_question_set' } };
		}
		const s = seasonFrom(
			{
				title,
				code: NEW_CODE,
				visibility,
				revealAt: new Date(reveal).toISOString(),
				questionSet: (set as QuestionSet | null) ?? 'custom',
				questions: before.map((x) => q(textOf(x['text']).trim(), (x['zone'] as Zone | undefined) ?? null)),
				revealQuestion: textOf(items.find((x) => x?.['answer_phase'] === 'after_reveal')?.['text'])
			},
			this.nickname ?? OWNER_NICKNAME
		);
		s.created_at = new Date(this.now()).toISOString();
		this.owned.unshift(s);
		this.created += 1;
		return { status: 201, body: { season: s } };
	}

	/**
	 * ★PATCH /seasons/{id}(임시, 계약 없음: seasons 계약 "다루지 않는 것"): {title?, past_season_at?}.
	 * 공개일·누가는 계약의 PUT으로만 바꾼다. 이 요청에 reveal_at·visibility 키가 있으면 400 invalid_body(계약 이름을 쓰게 한다).
	 */
	private patchSeason(id: string | undefined, b: Record<string, unknown>): Reply {
		const s = this.ownedById(id);
		if (!s) return { status: 404, body: { error: 'not_found' } };
		if ('reveal_at' in b || 'visibility' in b || 'transition_at' in b) {
			return { status: 400, body: { error: 'invalid_body' } };
		}
		// 지난 시즌(전환 시각이 지남)은 이름·전환일을 바꾸지 않는다(flows 10-B, Q10-14, Q9-1)
		if (this.isPast(s)) return { status: 409, body: { error: 'season_past' } };
		if ('title' in b) {
			const t = typeof b['title'] === 'string' ? b['title'].trim() : '';
			if (t.length < 1 || [...t].length > 40) return { status: 400, body: { error: 'invalid_title' } };
		}
		if ('past_season_at' in b) {
			// 공개일 + 1일 ~ 공개일 + 90일(flows 9 Q9-1)
			const at = typeof b['past_season_at'] === 'string' ? Date.parse(b['past_season_at']) : NaN;
			const reveal = Date.parse(s.reveal_at);
			if (!(at >= reveal + DAY && at <= reveal + 90 * DAY)) {
				return { status: 400, body: { error: 'invalid_past_season_at' } };
			}
			s.past_season_at = iso(at);
		}
		if (typeof b['title'] === 'string') s.title = b['title'].trim();
		return { status: 200, body: { season: s } };
	}

	/** PUT /seasons/{id}/reveal-at(seasons 계약 #172). 검사 순서: 404 → 409 season_revealed → 400 invalid_body → 400 invalid_reveal_at */
	private putRevealAt(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return { status: 404, body: { error: 'not_found' } };
		if (this.isRevealed(s)) return { status: 409, body: { error: 'season_revealed' } };
		if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
			return { status: 400, body: { error: 'invalid_body' } };
		}
		// ★닫힌 시즌은 공개일을 바꾸지 않는다(flows 10-B, Q10-10). 계약은 "닫힌 시즌이 생기면 그 계약에서 더한다"
		if (s.closed) return { status: 409, body: { error: 'season_closed' } };
		const v = (raw as Record<string, unknown>)['reveal_at'];
		const at = typeof v === 'string' && /(Z|[+-]\d{2}:\d{2})$/.test(v) ? Date.parse(v) : NaN;
		if (!(at >= this.now() + HOUR && at <= this.now() + 365 * DAY)) {
			return { status: 400, body: { error: 'invalid_reveal_at' } };
		}
		// 보태기 마감·전환일은 새 공개일로 다시 계산(계약). 전환일은 주인이 정한 간격을 지킨다(flows Q6-10, 바꾼 적 없으면 14일)
		const gap = Date.parse(s.past_season_at) - Date.parse(s.reveal_at);
		s.reveal_at = iso(at);
		s.contribute_closes_at = contributeClosesAt(s.reveal_at);
		s.past_season_at = iso(at + gap);
		return { status: 200, body: { season: s } };
	}

	/** PUT /seasons/{id}/visibility(seasons 계약 #172). 404 → 409 season_revealed → 400 invalid_body → 400 invalid_visibility → 409 others_answered */
	private putVisibility(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return { status: 404, body: { error: 'not_found' } };
		if (this.isRevealed(s)) return { status: 409, body: { error: 'season_revealed' } };
		if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
			return { status: 400, body: { error: 'invalid_body' } };
		}
		const v = (raw as Record<string, unknown>)['visibility'];
		if (v !== 'link' && v !== 'private') return { status: 400, body: { error: 'invalid_visibility' } };
		if (v === 'private' && s.visibility !== 'private' && s.others_answered) {
			return { status: 409, body: { error: 'others_answered' } };
		}
		s.visibility = v;
		return { status: 200, body: { season: s } };
	}
}

/** GET /season-options(seasons 계약 #172 표 그대로) */
export const SEASON_OPTIONS = {
	question_sets: [
		{
			key: 'year_end',
			available: true,
			questions: [
				'올해 나를 신나게 한 작은 물건이나 장소는?',
				'올해의 나에게 이름을 붙인다면?',
				'올해 나에게 주는 상은?',
				'작년의 나라면 안 했을 일, 올해 해 본 것은?',
				'요즘 하루 중 기다려지는 작은 낙은?',
				'내년 크리스마스, 어디서 무엇을 먹고 있을까?'
			],
			reveal_question: '지금 이 답들을 읽는 기분은?'
		},
		{ key: 'n_day_challenge', available: false, questions: [], reveal_question: null },
		{
			key: 'relationship',
			available: true,
			questions: [
				'누군가와 함께라서 더 맛있던 음식은?',
				'최근 누군가의 이야기에서 배운 것은?',
				'누군가에게 고마웠던 작은 일은?',
				'요즘 누군가와 자주 나누는 이야기는?',
				'사람들이 나를 떠올릴 때 같이 떠오를 물건은?',
				'곁에 있는 사람과 같이 가 보고 싶은 곳은?'
			],
			reveal_question: '이 답들을 읽고 새로 알게 된 것은?'
		},
		{ key: 'custom', available: true, questions: [], reveal_question: '지금 이 답들을 읽는 기분은?' }
	],
	default_reveal_time: '19:00',
	time_zone: 'Asia/Seoul'
} as const;

const textOf = (v: unknown): string => (typeof v === 'string' ? v : '');

function zoneRank(z: Zone | null): number {
	return z === 'past' ? 0 : z === 'present' ? 1 : z === 'future' ? 2 : 3;
}

/** 계약 경로 틀로 바꾼 "METHOD /path" */
export function routeKey(method: string, path: string): string {
	const tpl = path
		.replace(
			/^\/invites\/[^/]+(\/summary|\/answers)?$/,
			(_m, tail: string | undefined) => `/invites/{code}${tail ?? ''}`
		)
		.replace(/^\/seasons\/[^/]+\/questions\/[^/]+$/, '/seasons/{id}/questions/{qid}')
		.replace(
			/^\/seasons\/[^/]+\/(questions|close|reopen|reveal-at|visibility)$/,
			(_m, tail: string) => `/seasons/{id}/${tail}`
		)
		.replace(/^\/seasons\/(?!\{id\})[^/]+$/, '/seasons/{id}');
	return `${method} ${tpl}`;
}

/** seasons 계약 normalize_invite_code. 형식이 틀리면 null */
export function normalizeInviteCode(raw: string): string | null {
	const s = raw
		.replace(/[- \t]/g, '')
		.replace(/[a-z]/g, (c) => c.toUpperCase())
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

function inviteCodeOf(path: string): string | null {
	const m = /^\/invites\/([^/]+)/.exec(path);
	if (!m?.[1]) return null;
	try {
		return normalizeInviteCode(decodeURIComponent(m[1]));
	} catch {
		return null;
	}
}

function cors(req: Request): Record<string, string> {
	const origin = req.headers()['origin'];
	return {
		'access-control-allow-origin': origin ?? '*',
		...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
		'access-control-expose-headers': 'Retry-After, X-Request-Id',
		vary: 'Origin',
		'cache-control': 'no-store'
	};
}

/** 복사 기록: navigator.clipboard.writeText와 copy 이벤트(execCommand)를 모두 적는다. 페이지보다 먼저 심는다. */
const INIT_SCRIPT = `(() => {
	const log = [];
	Object.defineProperty(window, '__flow04Copied', { value: log });
	const record = (t) => { log.push(String(t)); };
	try {
		if (navigator.clipboard) {
			const orig = navigator.clipboard.writeText ? navigator.clipboard.writeText.bind(navigator.clipboard) : null;
			navigator.clipboard.writeText = (t) => { record(t); return orig ? orig(t).catch(() => undefined) : Promise.resolve(); };
		} else {
			Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { record(t); return Promise.resolve(); } } });
		}
	} catch (e) { /* 복사 기록을 못 심어도 테스트가 알아챈다 */ }
	document.addEventListener('copy', (e) => {
		const data = e.clipboardData && e.clipboardData.getData('text/plain');
		record(data || String(document.getSelection() || ''));
	}, true);
})();`;

export async function copiedTexts(page: Page): Promise<string[]> {
	return page.evaluate(() => (window as unknown as { __flow04Copied: string[] }).__flow04Copied.slice());
}

/**
 * 브라우저 시계를 NOW에 두고(시간은 흐른다) 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다.
 * clock: false면 시계를 건드리지 않는다(실제 시간).
 */
export async function installApi(
	page: Page,
	options: FakeApiOptions = {},
	{ clock = true }: { clock?: boolean } = {}
): Promise<FakeApi> {
	if (clock) await page.clock.install({ time: NOW });
	const api = new FakeApi(options);
	await page.addInitScript(INIT_SCRIPT);
	await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
		const req = route.request();
		const headers = cors(req);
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
		const call: Call = { method: req.method(), path: url.pathname, url: req.url(), body, headers: req.headers() };
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
		const reply = (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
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
			body: reply.body === undefined ? '' : json(reply.body)
		});
	});
	return api;
}
