// 흐름 04(시즌 만들기·관리)와 계정 삭제 인수 테스트의 가짜 API(이슈 #171). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 흐름 01 fake-api.ts(#89)의 방식을 본떠 새로 썼다(흐름 01 파일은 고치지 않고 import하지도 않는다).
// 계약: docs/architecture/contracts/auth.md("웹 세션"), seasons.md(POST/GET /seasons, GET /invites/{code},
// #172: visibility·question_set·contribute_closes_at·past_season_at, GET /season-options, PUT /seasons/{id}/reveal-at·visibility,
// #280 "시즌 관리", #295 "질문 구역과 순서", #330 "지난 시즌 전환 간격"), answers.md(질문 객체, 시즌 요약 participants, #280 효과),
// accounts-delete.md. #294(2026-12-12)부터 계약에 없는 임시 이름(★)은 없다(README "변경 기록").
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';
import { installClock } from '../clock';
import { markTourSeen } from '../tour-seen';
import { refuseOtherAccount } from '../x-account';

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 테스트의 "지금"(서울 2026-12-08 화요일 10:00). page.clock.install로 브라우저 시계를 여기에 둔다. */
export const NOW = new Date('2026-12-08T10:00:00+09:00');
/** 3단계 기본 공개 시각: 12월 25일(금) 저녁 7시 Asia/Seoul(flows 6 "기본 공개 시각", 10 단계 표, 시안 3-1) */
export const DEFAULT_REVEAL_AT = '2026-12-25T19:00:00+09:00';

/** 새로 만든 시즌이 받는 초대 코드(보여주는 형, seasons 계약 글자 집합) */
export const NEW_CODE = 'H8PX-2KQN';

export type Phase = 'before_reveal' | 'after_reveal';
/** 질문 구역(seasons 계약 #295 "구역 값"): 지난날 · 오늘 · 다가올 날. 공개일 질문은 null */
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

/** SeasonDetail 질문: 정확히 여덟 키(seasons 계약 #280 archived·has_answers, #295 zone, #737 added_by_nickname) */
export interface SeasonQuestion {
	id: string;
	position: number;
	text: string;
	answer_phase: Phase;
	zone: Zone | null;
	archived: boolean;
	has_answers: boolean;
	/** 보탠 사람의 닉네임. 시즌 주인 질문은 null(#737) */
	added_by_nickname: string | null;
}

/** answers 계약 SeasonSummary.participants 항목 */
export interface Participant {
	nickname: string;
	icon: Icon;
	is_me: boolean;
}

/** SeasonDetail(seasons 계약): 키는 정확히 이것뿐이다(#172, #280 closed·others_answered). 함께한 사람은 없다(answers participants) */
export interface SeasonDetail {
	id: string;
	title: string;
	theme: string | null;
	object_type: 'tree';
	visibility: Visibility;
	question_set: QuestionSet;
	reveal_at: string;
	/** 보태기 마감(#737): 시즌 주인이 정한 시각과 reveal_at 중 이른 것. 정하지 않았으면 reveal_at */
	contribute_closes_at: string;
	/** reveal_at + 전환 간격(#330, 기본 14일). 공개일을 바꾸면 간격을 지킨 채 따라온다 */
	past_season_at: string;
	created_at: string;
	invite_code: string;
	/** 보이는 질문·보관한 질문, position 오름차순. 지운 질문은 없다 */
	questions: SeasonQuestion[];
	closed: boolean;
	others_answered: boolean;
}

/** GET /seasons 항목의 stage(seasons 계약 #257) */
export type SeasonStage = 'before_reveal' | 'revealed' | 'past';

const HOUR = 3_600_000;
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
/** #737 계약(12-24 대표): contribute_closes_at(reveal_at, contribute_deadline). 72시간 계산은 없다 */
export const contributeClosesAt = (revealAt: string, deadline: string | null) =>
	deadline === null ? iso(Date.parse(revealAt)) : iso(Math.min(Date.parse(revealAt), Date.parse(deadline)));
/** #330 계약: 전환 간격 기본 14일 */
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

/** 질문 하나 만들기(테스트 준비용). 공개일 질문(after_reveal)의 zone은 늘 null(Q-295a) */
export function q(
	text: string,
	zone: Zone | null,
	o: { phase?: Phase; archived?: boolean; has_answers?: boolean; added_by_nickname?: string } = {}
): Omit<SeasonQuestion, 'position'> {
	const phase = o.phase ?? 'before_reveal';
	return {
		id: randomUUID(),
		text,
		answer_phase: phase,
		zone: phase === 'after_reveal' ? null : (zone ?? 'present'),
		archived: o.archived ?? false,
		has_answers: o.has_answers ?? false,
		added_by_nickname: o.added_by_nickname ?? null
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
	/** 시즌 주인이 정한 보태기 마감(Season.contribute_deadline). 기본 null = 공개 때까지(#737) */
	contributeDeadline?: string | null;
	othersAnswered?: boolean;
	questionSet?: QuestionSet;
	/** before_reveal 질문들(기본 셋). 공개일 질문은 revealQuestions로 따로 */
	questions?: Omit<SeasonQuestion, 'position'>[];
	revealQuestion?: string;
	revealQuestions?: string[];
	/** 나 말고 함께한 사람 닉네임. 시즌 요약 participants에 든다(답이 있는 계정) */
	others?: string[];
	/** 주인이 다른 계정(남의 시즌). 이 계정에게 GET /seasons에 나오지 않는다 */
	foreign?: boolean;
}

export const OWNER_NICKNAME = '솔방울';

export function seasonFrom(seed: SeedSeason): SeasonDetail {
	const before = seed.questions ?? [
		q('올해 나를 신나게 한 작은 물건이나 장소는?', 'past'),
		q('요즘 하루 중 기다려지는 작은 낙은?', 'present'),
		q('내년 크리스마스, 어디서 무엇을 먹고 있을까?', 'future')
	];
	const reveal = seed.revealQuestions ?? [seed.revealQuestion ?? '지금 이 답들을 읽는 기분은?'];
	const all = [...before, ...reveal.map((text) => q(text, null, { phase: 'after_reveal' }))].map(
		(x, i) => ({ ...x, position: i + 1 })
	);
	const revealAt = seed.revealAt ?? DEFAULT_REVEAL_AT;
	return {
		id: randomUUID(),
		title: seed.title ?? '우리들의 크리스마스',
		theme: null,
		object_type: 'tree',
		visibility: seed.visibility ?? 'link',
		question_set: seed.questionSet ?? 'year_end',
		reveal_at: revealAt,
		contribute_closes_at: contributeClosesAt(revealAt, seed.contributeDeadline ?? null),
		past_season_at: seed.pastSeasonAt ?? defaultPastSeasonAt(revealAt),
		created_at: new Date(NOW.getTime() - 86_400_000).toISOString(),
		invite_code: seed.code ?? '7K3M-Q9TD',
		questions: all,
		closed: seed.closed ?? false,
		others_answered: seed.othersAnswered ?? (seed.others ?? []).length > 0
	};
}

export interface DeletePreview {
	answer_count: number;
	seasons_to_delete: { id: string; title: string }[];
	seasons_to_keep: { id: string; title: string }[];
}

export interface FakeApiOptions {
	/** #462: 둘러보기 봄 키를 미리 적는다(기본 true). 둘러보기를 보는 테스트(yard-tour)만 false */
	tourSeen?: boolean;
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
const ZONES: readonly unknown[] = ['past', 'present', 'future'];
const isZone = (v: unknown): v is Zone => ZONES.includes(v);
const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
/** 계약 "UTC 오프셋 포함 ISO 8601"(reveal_at과 같은 형식). 아니면 NaN */
const offsetTime = (v: unknown): number =>
	typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v)
		? Date.parse(v)
		: NaN;
const err = (status: number, error: string): Reply => ({ status, body: { error } });
const NOT_FOUND = err(404, 'not_found');

/** 질문 비교 키(seasons 계약 Q5-17): 파이썬 isspace 글자와 유니코드 P·Z 분류 글자를 지운 글. 대소문자는 그대로 */
export const questionTextKey = (text: string) =>
	[...text].filter((c) => !PY_SPACE.has(c) && !/[\p{P}\p{Z}]/u.test(c)).join('');
/** 파이썬 str.isspace가 참인 글자 중 \p{Z}에 들지 않는 것(탭·줄바꿈·U+001C–U+001F·U+0085) */
const PY_SPACE = new Set(['\t', '\n', '\v', '\f', '\r', '\u001c', '\u001d', '\u001e', '\u001f', '\u0085']);
/** 질문 글 규칙(질문 더하기 ④): 앞뒤 공백을 지운 값 1–200자, U+0000 없음(#296) */
const questionTextOk = (v: unknown): v is string =>
	typeof v === 'string' && v.trim().length >= 1 && [...v.trim()].length <= 200 && !v.includes('\u0000');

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
	/** 시즌마다 나 말고 함께한 사람(답이 있는 계정)의 닉네임 */
	readonly othersOf = new WeakMap<SeasonDetail, string[]>();
	/** 저장된 보태기 마감(응답에 그대로 나오지 않는다, #737). 없으면 null */
	readonly deadlineOf = new WeakMap<SeasonDetail, string | null>();
	/** 시즌마다 지운 질문 행(응답에 나오지 않지만 position을 차지한다, 계약 #295 "position 불변식") */
	private readonly deletedOf = new WeakMap<SeasonDetail, SeasonQuestion[]>();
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
			const s = seasonFrom(seed);
			this.othersOf.set(s, [...(seed.others ?? [])]);
			this.deadlineOf.set(s, seed.contributeDeadline ?? null);
			if (seed.foreign) this.foreign.push(s);
			else this.owned.push(s);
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

	/** 공개(이 가짜는 명단 고정을 흉내 내지 않아 공개 = 지금 ≥ reveal_at) */
	private isRevealed(s: SeasonDetail): boolean {
		return this.now() >= Date.parse(s.reveal_at);
	}

	/** 지난 시즌: 지금 ≥ past_season_at(#330: reveal_at + 그 시즌의 전환 간격) */
	private isPast(s: SeasonDetail): boolean {
		return this.now() >= Date.parse(s.past_season_at);
	}

	/** GET /seasons의 OwnedSeasonItem(seasons 계약 #257): SeasonDetail 키 + is_owner: true + stage(past_season_at으로 판단, #330) */
	ownedSeasonItem(s: SeasonDetail) {
		const stage: SeasonStage = !this.isRevealed(s) ? 'before_reveal' : this.isPast(s) ? 'past' : 'revealed';
		return { ...s, is_owner: true as const, stage };
	}

	/** 함께한 사람(answers 계약 SeasonSummary.participants): 닉네임 있는 시즌 주인 + 답이 있는 계정, nickname_key 코드 포인트 순 */
	participants(s: SeasonDetail): Participant[] {
		const mine = this.owned.includes(s);
		const ownerName = mine ? this.nickname : '귤껍질';
		const list: Participant[] = [];
		if (ownerName !== null) list.push({ nickname: ownerName, icon: OWNER_ICON, is_me: mine });
		(this.othersOf.get(s) ?? []).forEach((nickname, n) => {
			if (nickname !== ownerName) list.push({ nickname, icon: testIcon(40 + n), is_me: false });
		});
		return list.sort((a, b) => (a.nickname < b.nickname ? -1 : a.nickname > b.nickname ? 1 : 0));
	}

	/** InviteSeason(seasons 계약): 보이는 질문만, 질문 다섯 키(#295 zone), closed(#280). 공개 전 공개일 질문 text는 null(#137) */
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
				.map(({ id, position, text, answer_phase, zone }) => ({
					id,
					position,
					text: answer_phase === 'after_reveal' && !revealed ? null : text,
					answer_phase,
					zone
				})),
			people_count: this.participants(s).length,
			owner_nickname: this.owned.includes(s) ? this.nickname : '귤껍질',
			closed: s.closed
		};
	}

	/** 30개 셈: 보이는 공개 전 질문(보관한 질문·지운 질문·공개일 질문은 세지 않는다, Q5-12 B) */
	private visibleBefore(s: SeasonDetail): SeasonQuestion[] {
		return s.questions.filter((x) => x.answer_phase === 'before_reveal' && !x.archived);
	}

	/** 그 시즌의 질문 행 모두(지운 질문 포함), position 순 */
	private rows(s: SeasonDetail): SeasonQuestion[] {
		return [...s.questions, ...(this.deletedOf.get(s) ?? [])].sort((a, b) => a.position - b.position);
	}

	/** 행 순서를 position 1..N으로 다시 매기고 응답 목록(지운 질문 뺌)을 바꾼다 */
	private commitRows(s: SeasonDetail, rows: SeasonQuestion[]): void {
		rows.forEach((x, i) => {
			x.position = i + 1;
		});
		const gone = new Set(this.deletedOf.get(s) ?? []);
		s.questions.splice(0, s.questions.length, ...rows.filter((x) => !gone.has(x)));
	}

	/** 계약 #295 "구역 끝 자리": 대상을 뺀 공개 전 행(어느 상태든) 중 구역 순위 ≤ z인 마지막 행 뒤, 없으면 첫 공개 전 행 앞 */
	private placeAtZoneEnd(s: SeasonDetail, target: SeasonQuestion, z: Zone): void {
		const others = this.rows(s).filter((x) => x !== target);
		const before = others.filter((x) => x.answer_phase === 'before_reveal');
		const le = before.filter((x) => zoneRank(x.zone) <= zoneRank(z));
		const last = le.at(-1);
		const first = before[0];
		const idx = last ? others.indexOf(last) + 1 : first ? others.indexOf(first) : 0;
		others.splice(idx, 0, target);
		this.commitRows(s, others);
	}

	/** 계약 #295 "순서 바꾸기": 구역 목록(같은 구역의 보이는 공개 전 질문)에서 대상이 zone_index번째가 된다 */
	private moveInZone(s: SeasonDetail, target: SeasonQuestion, zoneIndex: number): void {
		const list = this.visibleBefore(s).filter((x) => x.zone === target.zone);
		if (list.indexOf(target) === zoneIndex - 1) return;
		const rest = list.filter((x) => x !== target);
		const others = this.rows(s).filter((x) => x !== target);
		const anchor = zoneIndex <= rest.length ? rest[zoneIndex - 1] : rest.at(-1);
		if (!anchor) return;
		const idx = others.indexOf(anchor) + (zoneIndex <= rest.length ? 0 : 1);
		others.splice(idx, 0, target);
		this.commitRows(s, others);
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
				// user.phone은 계약 모양 mask_phone(e164)(auth.md "계정 모양"). #399: 모양이 다른 값은 화면이 보이지 않는다
				return { status: 200, body: { user: { id: this.userId, phone: '+8210****5678' } } };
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
						user: { id: this.userId, phone: '+8210****5678' },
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
				return {
					status: 200,
					body: {
						nickname: this.nickname,
						icon: this.icon,
						nickname_changeable: this.nickname !== null,
						icon_changeable: this.nickname !== null
					}
				};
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
				return s ? { status: 200, body: { season: s } } : NOT_FOUND;
			}
			case 'POST /seasons':
				return this.createSeason(call.body);
			case 'GET /season-options':
				return { status: 200, body: SEASON_OPTIONS };
			case 'PUT /seasons/{id}/reveal-at':
				return this.putRevealAt(parts[2], call.body);
			case 'PUT /seasons/{id}/visibility':
				return this.putVisibility(parts[2], call.body);
			case 'PUT /seasons/{id}/contribute-closes-at':
				return this.putContributeClosesAt(parts[2], call.body);
			case 'PUT /seasons/{id}/past-season-at':
				return this.putPastSeasonAt(parts[2], call.body);
			case 'GET /invites/{code}': {
				const s = this.byCode(inviteCodeOf(call.path));
				return s && s.visibility === 'link' ? { status: 200, body: { season: this.inviteSeason(s) } } : NOT_FOUND;
			}
			case 'GET /invites/{code}/summary': {
				const s = this.byCode(inviteCodeOf(call.path));
				const isOwner = s !== undefined && this.owned.includes(s);
				// 혼자 시즌은 주인에게만 열린다(seasons 계약 "혼자 시즌의 초대 코드 경로")
				if (!s || (s.visibility !== 'link' && !isOwner)) return NOT_FOUND;
				const visible = s.questions.filter((x) => !x.archived);
				return {
					status: 200,
					body: {
						season: this.inviteSeason(s),
						viewer: {
							is_owner: isOwner,
							is_participant: false,
							reveal_seen: false,
							// 시즌 주인과 참여자가 아닌 계정은 보탤 수 없다(answers 계약 #737)
							can_contribute: false,
							contribute_closes_at: null
						},
						// 시즌 주인은 늘 볼 수 있는 계정이다(answers 계약). 이 가짜는 주인 아닌 계정을 함께한 사람으로 두지 않는다
						summary: isOwner
							? {
									questions: visible.map((x) => ({
										question_id: x.id,
										has_mine: false,
										added_by_nickname: x.added_by_nickname,
										added_by_me: false,
										locked: null
									})),
									participants: this.participants(s)
								}
							: null
					}
				};
			}
			case 'GET /invites/{code}/answers':
				return { status: 200, body: { answers: [], next_cursor: null } };
			case 'PATCH /seasons/{id}':
				return this.renameSeason(parts[2], call.body);
			case 'POST /seasons/{id}/questions':
				return this.addQuestion(parts[2], call.body);
			case 'PATCH /seasons/{id}/questions/{qid}':
				return this.changeQuestion(parts[2], parts[4], call.body);
			case 'DELETE /seasons/{id}/questions/{qid}':
				return this.deleteQuestion(parts[2], parts[4]);
			case 'POST /seasons/{id}/close': {
				// 계약 #280: 404 → 409 season_past → 이미 닫힘 200
				const s = this.ownedById(parts[2]);
				if (!s) return NOT_FOUND;
				if (this.isPast(s)) return err(409, 'season_past');
				s.closed = true;
				return { status: 200, body: { season: s } };
			}
			case 'POST /seasons/{id}/reopen': {
				// 계약 #280: 404 → 열린 시즌 200 → 409 season_revealed
				const s = this.ownedById(parts[2]);
				if (!s) return NOT_FOUND;
				if (!s.closed) return { status: 200, body: { season: s } };
				if (this.isRevealed(s)) return err(409, 'season_revealed');
				s.closed = false;
				return { status: 200, body: { season: s } };
			}
			case 'DELETE /seasons/{id}': {
				// 계약 #280: 404 → 409 others_answered → 204
				const s = this.ownedById(parts[2]);
				if (!s) return NOT_FOUND;
				if (s.others_answered) return err(409, 'others_answered');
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
				return NOT_FOUND;
		}
	}

	/**
	 * POST /seasons: seasons 계약(#172 visibility·question_set, 질문 항목은 문자열 또는 {text, answer_phase, zone}, #295 구역 규칙).
	 * 공개 전 질문 1–30개, 공개일 질문 0–3개, 글은 질문마다 최대 200자(#296).
	 */
	private createSeason(raw: unknown): Reply {
		if (!isObject(raw)) return err(400, 'invalid_body');
		const b = raw;
		const title = typeof b['title'] === 'string' ? b['title'].trim() : '';
		if (title.length < 1 || [...title].length > 40) return err(400, 'invalid_title');
		const list = b['questions'];
		if (!Array.isArray(list)) return err(400, 'invalid_questions');
		// 문자열 항목은 공개 전 질문·구역 오늘. 객체의 answer_phase가 없으면 공개 전, zone이 없거나 null이면 오늘(#295)
		const items = (list as unknown[]).map((x): { text: unknown; phase: unknown; zone: unknown } | null =>
			typeof x === 'string'
				? { text: x, phase: 'before_reveal', zone: 'present' }
				: isObject(x)
					? { text: x['text'], phase: x['answer_phase'] ?? 'before_reveal', zone: x['zone'] ?? 'present' }
					: null
		);
		let lastRank = -1;
		for (const x of items) {
			if (x === null || (x.phase !== 'before_reveal' && x.phase !== 'after_reveal')) return err(400, 'invalid_questions');
			if (!questionTextOk(x.text)) {
				return err(400, 'invalid_questions');
			}
			if (x.phase === 'before_reveal') {
				// 구역 값이 아니거나 구역 순위가 줄면 invalid_questions(#295, 서버는 다시 늘어놓지 않는다)
				if (!isZone(x.zone) || zoneRank(x.zone) < lastRank) return err(400, 'invalid_questions');
				lastRank = zoneRank(x.zone);
			}
		}
		const valid = items as { text: string; phase: Phase; zone: unknown }[];
		const beforeCount = valid.filter((x) => x.phase === 'before_reveal').length;
		if (beforeCount < 1 || beforeCount > 30 || valid.length - beforeCount > 3) return err(400, 'invalid_questions');
		const reveal = offsetTime(b['reveal_at']);
		if (!(reveal > this.now() && reveal <= this.now() + 365 * DAY)) return err(400, 'invalid_reveal_at');
		const vis = b['visibility'] ?? null;
		if (vis !== null && vis !== 'link' && vis !== 'private') return err(400, 'invalid_visibility');
		const set = b['question_set'] ?? null;
		if (set !== null && set !== 'year_end' && set !== 'relationship' && set !== 'custom') {
			return err(400, 'invalid_question_set');
		}
		// ⑧ contribute_closes_at(#737): 없거나 null이면 정하지 않음. 지금 < 값 <= reveal_at. reveal_at과 같으면 null로 저장
		const closes = b['contribute_closes_at'] ?? null;
		const closesMs = offsetTime(closes);
		if (closes !== null && !(closesMs > this.now() && closesMs <= reveal)) {
			return err(400, 'invalid_contribute_closes_at');
		}
		const deadline = closes === null || closesMs === reveal ? null : iso(closesMs);
		const revealAt = new Date(reveal).toISOString();
		const s: SeasonDetail = {
			id: randomUUID(),
			title,
			theme: null,
			object_type: 'tree',
			visibility: vis === 'private' ? 'private' : 'link',
			question_set: (set as QuestionSet | null) ?? 'custom',
			reveal_at: revealAt,
			contribute_closes_at: contributeClosesAt(revealAt, deadline),
			past_season_at: defaultPastSeasonAt(revealAt),
			created_at: new Date(this.now()).toISOString(),
			invite_code: NEW_CODE,
			// position은 배열 순서대로 1..n(공개일 질문의 zone은 null)
			questions: valid.map((x, i) => ({
				...q(x.text.trim(), x.phase === 'after_reveal' ? null : (x.zone as Zone), { phase: x.phase }),
				position: i + 1
			})),
			closed: false,
			others_answered: false
		};
		this.othersOf.set(s, []);
		this.deadlineOf.set(s, deadline);
		this.owned.unshift(s);
		this.created += 1;
		return { status: 201, body: { season: s } };
	}

	/** PATCH /seasons/{id}(계약 #280 이름 고치기): 404 → 409 season_past → 400 invalid_body → 400 invalid_title. 다른 키는 무시한다 */
	private renameSeason(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		if (this.isPast(s)) return err(409, 'season_past');
		if (!isObject(raw)) return err(400, 'invalid_body');
		const t = raw['title'];
		if (typeof t !== 'string' || t.trim().length < 1 || [...t.trim()].length > 40 || t.includes('\u0000')) {
			return err(400, 'invalid_title');
		}
		s.title = t.trim();
		return { status: 200, body: { season: s } };
	}

	/**
	 * POST /seasons/{id}/questions(계약 #280·#295): 404 → 409 season_revealed → 409 season_closed → 400 invalid_body
	 * → 400 invalid_question_text → 400 invalid_zone → 409 duplicate_question → 409 too_many_questions(보이는 공개 전 30개, 행 200개).
	 * 새 질문은 그 구역의 끝 자리.
	 */
	private addQuestion(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		if (this.isRevealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		if (!isObject(raw)) return err(400, 'invalid_body');
		const text = raw['text'];
		if (!questionTextOk(text)) return err(400, 'invalid_question_text');
		const zone = raw['zone'] ?? 'present';
		if (!isZone(zone)) return err(400, 'invalid_zone');
		if (s.questions.some((x) => !x.archived && questionTextKey(x.text) === questionTextKey(text.trim()))) {
			return err(409, 'duplicate_question');
		}
		if (this.visibleBefore(s).length >= 30) return err(409, 'too_many_questions');
		if (this.rows(s).length >= 200) return err(409, 'too_many_questions');
		const nq: SeasonQuestion = { ...q(text.trim(), zone), position: 0 };
		this.placeAtZoneEnd(s, nq, zone);
		return { status: 201, body: { season: s } };
	}

	/**
	 * PATCH /seasons/{id}/questions/{qid}(계약 #280·#295). 키 묶음은 {text}·{archived}·{zone}·{text, zone}·{zone_index} 중 하나.
	 * 보이는 답 0 검사(question_holds_last_visible_answer)는 계정별 답을 흉내 내지 않아 api.on으로만 만든다.
	 */
	private changeQuestion(id: string | undefined, qid: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		const x = s.questions.find((y) => y.id === qid);
		if (!x) return NOT_FOUND;
		if (!isObject(raw)) return err(400, 'invalid_body');
		const keys = ['text', 'archived', 'zone', 'zone_index'].filter((k) => k in raw).sort().join(',');
		if (!['text', 'archived', 'zone', 'text,zone', 'zone_index'].includes(keys)) return err(400, 'invalid_body');
		if (keys === 'archived') {
			const archived = raw['archived'];
			if (typeof archived !== 'boolean') return err(400, 'invalid_body');
			if (archived) {
				if (x.archived) return { status: 200, body: { season: s } };
				if (x.answer_phase === 'after_reveal') return err(409, 'reveal_question');
				if (this.visibleBefore(s).length <= 1) return err(409, 'last_question');
				x.archived = true;
				return { status: 200, body: { season: s } };
			}
			if (!x.archived) return { status: 200, body: { season: s } };
			if (this.isPast(s)) return err(409, 'season_past');
			if (s.closed) return err(409, 'season_closed');
			if (x.answer_phase === 'before_reveal' && this.visibleBefore(s).length >= 30) {
				return err(409, 'too_many_questions');
			}
			x.archived = false;
			return { status: 200, body: { season: s } };
		}
		if (this.isRevealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		const text = raw['text'];
		const hasText = 'text' in raw;
		if (keys === 'text') {
			// #737: 보탠 질문의 글은 시즌 주인도 고치지 못한다
			if (x.archived || x.has_answers || x.added_by_nickname !== null) return err(409, 'question_locked');
			if (!questionTextOk(text)) return err(400, 'invalid_question_text');
			if (this.duplicateOf(s, text, x)) return err(409, 'duplicate_question');
			x.text = text.trim();
			return { status: 200, body: { season: s } };
		}
		if (x.answer_phase === 'after_reveal') return err(409, 'reveal_question');
		if (x.archived) return err(409, 'question_locked');
		if (keys === 'zone_index') {
			const n = this.visibleBefore(s).filter((y) => y.zone === x.zone).length;
			const zi = raw['zone_index'];
			if (typeof zi !== 'number' || !Number.isInteger(zi) || zi < 1 || zi > n) {
				return err(400, 'invalid_zone_index');
			}
			this.moveInZone(s, x, zi);
			return { status: 200, body: { season: s } };
		}
		// {zone} 또는 {text, zone}: 글이 있으면 답이 달린 질문은 잠김(Q5-4). {zone}만은 답이 있어도 된다(Q-295c B)
		if (hasText && (x.has_answers || x.added_by_nickname !== null)) return err(409, 'question_locked');
		if (hasText && !questionTextOk(text)) return err(400, 'invalid_question_text');
		const zone = raw['zone'];
		if (!isZone(zone)) return err(400, 'invalid_zone');
		if (hasText && this.duplicateOf(s, text as string, x)) return err(409, 'duplicate_question');
		if (hasText) x.text = (text as string).trim();
		if (zone !== x.zone) {
			x.zone = zone;
			this.placeAtZoneEnd(s, x, zone);
		}
		return { status: 200, body: { season: s } };
	}

	private duplicateOf(s: SeasonDetail, text: string, self: SeasonQuestion): boolean {
		const k = questionTextKey(text.trim());
		return s.questions.some((y) => y !== self && !y.archived && questionTextKey(y.text) === k);
	}

	/**
	 * DELETE /seasons/{id}/questions/{qid}(계약 #280): 404(지운 질문 포함) → 409 reveal_question → 409 last_question → 200 {season}.
	 * 지운 질문은 응답에 나오지 않지만 행은 남아 position을 차지한다. 보관한 질문을 지우는 것은 마지막 질문 검사에 걸리지 않는다.
	 */
	private deleteQuestion(id: string | undefined, qid: string | undefined): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		const x = s.questions.find((y) => y.id === qid);
		if (!x) return NOT_FOUND;
		if (x.answer_phase === 'after_reveal') return err(409, 'reveal_question');
		if (!x.archived && this.visibleBefore(s).length <= 1) return err(409, 'last_question');
		const gone = this.deletedOf.get(s) ?? [];
		gone.push(x);
		this.deletedOf.set(s, gone);
		s.questions.splice(s.questions.indexOf(x), 1);
		return { status: 200, body: { season: s } };
	}

	/**
	 * PUT /seasons/{id}/reveal-at(seasons 계약 #172, #280 3a): 404 → 409 season_revealed → 409 season_closed → 400 invalid_body
	 * → 400 invalid_reveal_at(지금 + 1시간 전, 365일 뒤). 전환 시각은 새 공개일로 다시 계산한다(간격은 그대로, #330).
	 * 저장된 보태기 마감은 바뀌지 않고, 응답 값만 새 reveal_at과 견줘 다시 계산한다(#737)
	 */
	private putRevealAt(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		if (this.isRevealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		if (!isObject(raw)) return err(400, 'invalid_body');
		const at = offsetTime(raw['reveal_at']);
		if (!(at >= this.now() + HOUR && at <= this.now() + 365 * DAY)) return err(400, 'invalid_reveal_at');
		const interval = Date.parse(s.past_season_at) - Date.parse(s.reveal_at);
		s.reveal_at = iso(at);
		s.contribute_closes_at = contributeClosesAt(s.reveal_at, this.deadlineOf.get(s) ?? null);
		s.past_season_at = iso(at + interval);
		return { status: 200, body: { season: s } };
	}

	/**
	 * PUT /seasons/{id}/contribute-closes-at(seasons 계약 #737): 404 → 409 season_revealed → 409 season_closed → 400 invalid_body
	 * → 400 invalid_contribute_closes_at(키 없음, 형식, 지금 < 값 <= reveal_at). reveal_at과 같은 시각은 null로 저장한다.
	 */
	private putContributeClosesAt(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		if (this.isRevealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		if (!isObject(raw)) return err(400, 'invalid_body');
		const v = raw['contribute_closes_at'];
		const at = offsetTime(v);
		const reveal = Date.parse(s.reveal_at);
		if (v !== null && !(at > this.now() && at <= reveal)) return err(400, 'invalid_contribute_closes_at');
		const deadline = v === null || at === reveal ? null : iso(at);
		this.deadlineOf.set(s, deadline);
		s.contribute_closes_at = contributeClosesAt(s.reveal_at, deadline);
		return { status: 200, body: { season: s } };
	}

	/** PUT /seasons/{id}/visibility(seasons 계약 #172). 404 → 409 season_revealed → 400 invalid_body → 400 invalid_visibility → 409 others_answered */
	private putVisibility(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		if (this.isRevealed(s)) return err(409, 'season_revealed');
		if (!isObject(raw)) return err(400, 'invalid_body');
		const v = raw['visibility'];
		if (v !== 'link' && v !== 'private') return err(400, 'invalid_visibility');
		if (v === 'private' && s.visibility !== 'private' && s.others_answered) return err(409, 'others_answered');
		s.visibility = v;
		return { status: 200, body: { season: s } };
	}

	/**
	 * PUT /seasons/{id}/past-season-at(seasons 계약 #330): 404 → 409 season_past → 400 invalid_body → 400 invalid_past_season_at
	 * (형식: 오프셋 필수 / 범위: reveal_at + 1일 ~ + 90일 / 지금 + 1시간보다 이르면, Q-330a). 공개 전·공개 후·닫힌 시즌 모두 받는다.
	 */
	private putPastSeasonAt(id: string | undefined, raw: unknown): Reply {
		const s = this.ownedById(id);
		if (!s) return NOT_FOUND;
		if (this.isPast(s)) return err(409, 'season_past');
		if (!isObject(raw)) return err(400, 'invalid_body');
		const at = offsetTime(raw['past_season_at']);
		const reveal = Date.parse(s.reveal_at);
		if (Number.isNaN(at) || at < reveal + DAY || at > reveal + 90 * DAY || at < this.now() + HOUR) {
			return err(400, 'invalid_past_season_at');
		}
		s.past_season_at = iso(at);
		return { status: 200, body: { season: s } };
	}
}

/** GET /season-options(seasons 계약 #172 표, 연말 회고 12개는 #768, #295 질문 항목은 {text, zone} 객체 · 세트 질문의 구역) */
export const SEASON_OPTIONS = {
	question_sets: [
		{
			key: 'year_end',
			available: true,
			questions: [
				{ text: '올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?', zone: 'past' },
				{ text: '작년의 나라면 안 했을 일, 올해 해 본 것은?', zone: 'past' },
				{ text: '올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?', zone: 'past' },
				{ text: '함께한 사람 가운데 한 사람을 떠올린다면, 그 사람이 성장했다고 느꼈던 부분과 이유는?', zone: 'past' },
				{ text: '우리가 함께했던 시간 중 가장 좋았던 것은?', zone: 'past' },
				{ text: '요즘 하루 중 기다려지는 일이 있나요?', zone: 'present' },
				{ text: '1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?', zone: 'present' },
				{ text: '올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?', zone: 'present' },
				{ text: '내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?', zone: 'future' },
				{ text: '내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?', zone: 'future' },
				{ text: '내년에 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!', zone: 'future' },
				{ text: '내년 목표는?', zone: 'future' }
			],
			reveal_question: '지금 이 답들을 읽는 기분은?'
		},
		{ key: 'n_day_challenge', available: false, questions: [], reveal_question: null },
		{
			key: 'relationship',
			available: true,
			questions: [
				{ text: '누군가와 함께라서 더 맛있던 음식은?', zone: 'past' },
				{ text: '최근 누군가의 이야기에서 배운 것은?', zone: 'past' },
				{ text: '누군가에게 고마웠던 작은 일은?', zone: 'past' },
				{ text: '요즘 누군가와 자주 나누는 이야기는?', zone: 'present' },
				{ text: '사람들이 나를 떠올릴 때 같이 떠오를 물건은?', zone: 'present' },
				{ text: '곁에 있는 사람과 같이 가 보고 싶은 곳은?', zone: 'future' }
			],
			reveal_question: '이 답들을 읽고 새로 알게 된 것은?'
		},
		{ key: 'custom', available: true, questions: [], reveal_question: '지금 이 답들을 읽는 기분은?' }
	],
	default_reveal_time: '19:00',
	time_zone: 'Asia/Seoul'
} as const;

/** 구역 순위(계약 #295): past 0, present 1, future 2 */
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
			/^\/seasons\/[^/]+\/(questions|close|reopen|reveal-at|visibility|past-season-at|contribute-closes-at)$/,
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
	if (clock) await installClock(page, { time: NOW });
	const api = new FakeApi(options);
	if (options.tourSeen !== false) await markTourSeen(page); // #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절)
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
		const reply =
			refuseOtherAccount(call, api) ?? (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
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
