// 남의 아지트 인수 테스트(#501)의 가짜 API. 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 다이어리 fake-api.ts(#281)의 방식을 본떠 새로 썼다(다른 폴더 파일은 import하지 않는다).
// 계약: docs/architecture/contracts/azits.md(GET /azits/{nickname}: 조회 키, 방문 불가 404, JointSeason, Keepsake, 페이지 나누기,
// GET /me/azit: MyKeepsake), answers.md(GET /invites/{code}/answers의 author_nickname 거르기 #501, AnswerItem, GET /invites/{code}/summary,
// 페이지 나누기 #44), seasons.md(InviteSeason, 질문 구역과 순서 #295), auth.md(401).
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';
import { refuseOtherAccount } from '../x-account';
import { installClock } from '../clock';

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 테스트의 "지금": 서울 2026-12-26 낮 12시(공개 다음 날, 같은 해) */
export const NOW = new Date('2026-12-26T12:00:00+09:00');

/** 보는 계정(V, 나)의 닉네임 */
export const ME = '털실';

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

export const MY_ICON: Icon = {
	skin: 1,
	hair_style: 0,
	hair_color: 2,
	headwear: 0,
	headwear_color: 3,
	accessory: 0,
	accessory_color: 4,
	outfit_color: 5,
	scarf_color: 6
};

/** n번째 남의 아이콘(서로 다르게) */
export function iconFor(n: number): Icon {
	return {
		skin: n % 5,
		hair_style: (n + 1) % 4,
		hair_color: n % 6,
		headwear: (n % 4) + 1,
		headwear_color: (n + 2) % 6,
		accessory: 0,
		accessory_color: 0,
		outfit_color: (n + 3) % 6,
		scarf_color: (n + 1) % 6
	};
}

export type Phase = 'before_reveal' | 'after_reveal';
export type Zone = 'past' | 'present' | 'future';

export interface SeedQuestion {
	text: string;
	phase?: Phase;
	/** 공개 전 질문의 구역(기본 "present"). 공개 뒤 질문은 늘 null */
	zone?: Zone;
}

export interface SeedAnswer {
	/** 쓴 사람 닉네임 */
	by: string;
	/** 그 시즌 questions의 번호(0부터) */
	q: number;
	body: string;
	/** created_at(ISO). 기본: 공개 열흘 전 */
	at?: string;
	/** 나만 보는 답(답 목록 범위 밖: 남의 것이면 주지 않는다) */
	private?: boolean;
}

export interface SeedSeason {
	/** 초대 코드, 보여 주는 형 "XXXX-XXXX" */
	code: string;
	title: string;
	revealAt: string;
	questions?: SeedQuestion[];
	answers?: SeedAnswer[];
	/** 시즌 주인 닉네임(InviteSeason.owner_nickname) */
	owner?: string | null;
	/** 닫힌 시즌(InviteSeason.closed, seasons 계약 #280). 기본 false. #544 마당 길 테스트가 쓴다 */
	closed?: boolean;
	/**
	 * #544 2차: 보는 계정이 이 시즌 연출을 이미 봤는가(요약 viewer.reveal_seen). 기본 true.
	 * false면 공개 후 마당이 연출을 먼저 띄운다. POST /invites/{code}/reveal-seen이 true로 바꾼다
	 */
	revealSeen?: boolean;
}

export interface SeedKeepsake {
	object_type: string;
	year: number;
}

/** 아지트 주인(O) */
export interface SeedOwner {
	nickname: string;
	icon?: Icon;
	keepsakes?: SeedKeepsake[];
	/** V와 O의 함께한 시즌(초대 코드). 비면 방문 불가(404) */
	joint: string[];
}

export interface Call {
	method: string;
	path: string;
	url: string;
	query: URLSearchParams;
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

export interface FakeApiOptions {
	loggedIn?: boolean;
	/** 보는 계정의 닉네임. 기본 ME */
	myNickname?: string;
	seasons?: SeedSeason[];
	owners?: SeedOwner[];
	/** GET /azits/{nickname} 한 페이지의 상한(limit보다 작으면 이 값). 계약 "한 번에 최대 limit개" 안이다 */
	seasonsPageMax?: number;
	/** GET /invites/{code}/answers 한 페이지의 상한. 위와 같다 */
	answersPageMax?: number;
}

interface StoredQuestion {
	id: string;
	position: number;
	text: string;
	answer_phase: Phase;
	zone: Zone | null;
}

interface StoredAnswer {
	id: string;
	question_id: string;
	by: string;
	body: string;
	created_at: string;
	is_private: boolean;
}

interface StoredSeason {
	code: string;
	title: string;
	reveal_at: string;
	owner: string | null;
	closed: boolean;
	/** #544 2차: Season.id(관리 화면 GET /seasons/{id}) */
	id: string;
	revealSeen: boolean;
	questions: StoredQuestion[];
	answers: StoredAnswer[];
}

const DAY = 86_400_000;

/** 기본 질문 넷: 지난날·오늘·다가올 날 구역 하나씩 + 공개일 질문. 글에 숫자가 없다 */
export const DEFAULT_QUESTIONS: SeedQuestion[] = [
	{ text: '어릴 적 겨울에 가장 좋아한 것은?', zone: 'past' },
	{ text: '요즘 아침마다 하는 작은 일은?', zone: 'present' },
	{ text: '다가올 해에 배워 보고 싶은 것은?', zone: 'future' },
	{ text: '지금 이 답들을 읽는 기분은?', phase: 'after_reveal' }
];

/** answers 계약 "닉네임 규칙"의 정리 + 비교 키(가짜 근사: NFKC, 공백 정리, 띄어쓰기 지움, 소문자, 보이지 않는 글자 거절) */
export function lookupKey(raw: string): string | null {
	const cleaned = raw
		.normalize('NFKC')
		.replace(/\p{Zs}/gu, ' ')
		.trim()
		.replace(/ {2,}/g, ' ');
	const len = [...cleaned].length;
	if (len < 1 || len > 20) return null;
	if (/[\u200b-\u200f\u2060\ufeff\u3164\p{Cc}\p{Cf}\p{M}]/u.test(cleaned)) return null;
	const key = cleaned.replace(/ /g, '').toLowerCase();
	return key === '' ? null : key;
}

/** seasons 계약 normalize_invite_code. 형식이 틀리면 null */
export function normalizeCode(raw: string): string | null {
	const s = raw
		.replace(/[- \t]/g, '')
		.replace(/[a-z]/g, (c) => c.toUpperCase())
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

/** 계약 경로 틀로 바꾼 "METHOD /path" */
export function routeKey(method: string, path: string): string {
	const tpl = path
		.replace(
			/^\/invites\/[^/]+(\/summary|\/answers|\/reveal-seen)?$/,
			(_m, tail: string | undefined) => `/invites/{code}${tail ?? ''}`
		)
		.replace(/^\/azits\/[^/]+$/, '/azits/{nickname}')
		.replace(/^\/answers\/[^/]+$/, '/answers/{answer_id}')
		.replace(/^\/seasons\/[^/]+(\/close)?$/, (_m, tail: string | undefined) => `/seasons/{id}${tail ?? ''}`);
	return `${method} ${tpl}`;
}

/** 경로 마지막 조각을 URL 디코딩한다(깨진 인코딩이면 그대로) */
function decodeSegment(s: string): string {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
}

/** 페이지 나누기 limit(answers 계약 #44): ASCII 숫자만, 범위 안. 아니면 null */
function parseLimit(raw: string | null, max: number, dflt: number): number | null {
	if (raw === null) return dflt;
	if (!/^[0-9]+$/.test(raw)) return null;
	const n = Number(raw);
	return n >= 1 && n <= max ? n : null;
}

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	myNickname: string;
	readonly userId = randomUUID();
	readonly seasons: StoredSeason[] = [];
	owners: SeedOwner[] = [];
	seasonsPageMax: number;
	answersPageMax: number;

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? true;
		this.myNickname = o.myNickname ?? ME;
		this.seasonsPageMax = o.seasonsPageMax ?? 100;
		this.answersPageMax = o.answersPageMax ?? 100;
		this.setWorld(o.seasons ?? [], o.owners ?? []);
	}

	/** 가짜 서버의 시즌과 아지트 주인을 모두 바꾼다(같은 페이지에서 다시 여는 성질 테스트용) */
	setWorld(seeds: SeedSeason[], owners: SeedOwner[]): void {
		this.seasons.splice(0, this.seasons.length);
		for (const seed of seeds) {
			const questions = (seed.questions ?? DEFAULT_QUESTIONS).map(
				(x, i): StoredQuestion => ({
					id: randomUUID(),
					position: i + 1,
					text: x.text,
					answer_phase: x.phase ?? 'before_reveal',
					zone: (x.phase ?? 'before_reveal') === 'after_reveal' ? null : (x.zone ?? 'present')
				})
			);
			const revealMs = Date.parse(seed.revealAt);
			this.seasons.push({
				code: seed.code,
				title: seed.title,
				reveal_at: seed.revealAt,
				owner: seed.owner === undefined ? null : seed.owner,
				closed: seed.closed ?? false,
				id: randomUUID(),
				revealSeen: seed.revealSeen ?? true,
				questions,
				answers: (seed.answers ?? []).map((a) => {
					const q = questions[a.q];
					if (!q) throw new Error(`${seed.title}: 질문 ${a.q}번이 없다`);
					return {
						id: randomUUID(),
						question_id: q.id,
						by: a.by,
						body: a.body,
						created_at: a.at ?? new Date(revealMs - 10 * DAY).toISOString(),
						is_private: a.private ?? false
					};
				})
			});
		}
		this.owners = owners.map((x) => ({ ...x }));
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	off(key: string): this {
		this.overrides.delete(key);
		return this;
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => routeKey(c.method, c.path) === key);
	}

	/** 경로 /azits/… 로 간 요청 모두 */
	azitCalls(): Call[] {
		return this.calls.filter((c) => c.path.startsWith('/azits/'));
	}

	seasonByCode(code: string): StoredSeason | undefined {
		const n = normalizeCode(code);
		return n === null ? undefined : this.seasons.find((s) => normalizeCode(s.code) === n);
	}

	private ownerByKey(key: string): SeedOwner | undefined {
		return this.owners.find((o) => lookupKey(o.nickname) === key);
	}

	private iconOf(nickname: string): Icon {
		if (lookupKey(nickname) === lookupKey(this.myNickname)) return MY_ICON;
		const owner = this.ownerByKey(lookupKey(nickname) ?? '');
		if (owner?.icon) return owner.icon;
		const names = new Set<string>();
		for (const s of this.seasons) for (const a of s.answers) names.add(a.by);
		return iconFor([...names].indexOf(nickname) + 1);
	}

	private notFound(): Reply {
		return { status: 404, body: { error: 'not_found' } };
	}

	/** GET /azits/{nickname}: azits 계약 검사 순서(인증 → limit → cursor → 형식 틀림 404 → 방문 불가 404 → 200) */
	private azit(call: Call): Reply {
		const limit = parseLimit(call.query.get('limit'), 100, 50);
		if (limit === null || call.query.getAll('limit').length > 1)
			return { status: 400, body: { error: 'invalid_limit' } };
		const cursor = call.query.get('cursor');
		let offset = 0;
		if (cursor !== null) {
			const m = /^azit-p([0-9]+)$/.exec(cursor);
			if (!m || call.query.getAll('cursor').length > 1)
				return { status: 400, body: { error: 'invalid_cursor' } };
			offset = Number(m[1]);
		}
		const raw = decodeSegment(call.path.slice('/azits/'.length));
		const key = lookupKey(raw);
		if (key === null) return this.notFound();
		if (key === lookupKey(this.myNickname)) return this.notFound();
		const owner = this.ownerByKey(key);
		if (!owner) return this.notFound();
		const joint = owner.joint
			.map((c) => this.seasonByCode(c))
			.filter((s): s is StoredSeason => s !== undefined)
			.sort(
				(x, y) =>
					Date.parse(y.reveal_at) - Date.parse(x.reveal_at) || (x.code < y.code ? 1 : x.code > y.code ? -1 : 0)
			);
		if (joint.length === 0) return this.notFound();
		const size = Math.min(limit, this.seasonsPageMax);
		const page = joint.slice(offset, offset + size);
		const end = offset + page.length;
		return {
			status: 200,
			body: {
				nickname: owner.nickname,
				icon: owner.icon ?? this.iconOf(owner.nickname),
				keepsakes: (owner.keepsakes ?? []).map((k) => ({
					object_type: k.object_type,
					year: k.year,
					state: 'received',
					reveal_at: null
				})),
				seasons: page.map((s) => ({ title: s.title, reveal_at: s.reveal_at, invite_code: s.code })),
				next_cursor: end < joint.length ? `azit-p${end}` : null,
				bubbles: []
			}
		};
	}

	/** #544 2차: 보는 계정이 이 시즌의 주인인가 */
	isMine(s: StoredSeason): boolean {
		return s.owner !== null && lookupKey(s.owner) === lookupKey(this.myNickname);
	}

	/** #544 2차: seasons 계약 SeasonDetail(내가 주인인 시즌만, 관리 화면) */
	seasonDetail(s: StoredSeason) {
		const reveal = Date.parse(s.reveal_at);
		return {
			id: s.id,
			title: s.title,
			theme: null,
			object_type: 'tree',
			visibility: 'link',
			question_set: 'year_end',
			reveal_at: s.reveal_at,
			contribute_closes_at: new Date(reveal).toISOString(),
			past_season_at: new Date(reveal + 14 * DAY).toISOString(),
			created_at: new Date(reveal - 30 * DAY).toISOString(),
			invite_code: s.code,
			questions: s.questions.map((x) => ({
				...x,
				archived: false,
				has_answers: s.answers.some((a) => a.question_id === x.id)
			})),
			closed: s.closed,
			others_answered: s.answers.some((a) => lookupKey(a.by) !== lookupKey(this.myNickname))
		};
	}

	private ownedSeasonItem(s: StoredSeason) {
		const reveal = Date.parse(s.reveal_at);
		const now = NOW.getTime();
		const stage = now < reveal ? 'before_reveal' : now < reveal + 14 * DAY ? 'revealed' : 'past';
		return { ...this.seasonDetail(s), is_owner: true, stage };
	}

	private inviteSeason(s: StoredSeason) {
		const revealed = NOW.getTime() >= Date.parse(s.reveal_at);
		const people = this.people(s);
		return {
			invite_code: s.code,
			title: s.title,
			theme: null,
			object_type: 'tree',
			reveal_at: s.reveal_at,
			questions: s.questions.map((x) => ({
				id: x.id,
				position: x.position,
				text: x.answer_phase === 'after_reveal' && !revealed ? null : x.text,
				answer_phase: x.answer_phase,
				zone: x.zone
			})),
			people_count: people.length,
			owner_nickname: s.owner,
			closed: s.closed
		};
	}

	/** 함께한 사람: 보이는 답이 있는 계정 + 시즌 주인. nickname_key 코드 포인트 오름차순 */
	private people(s: StoredSeason): string[] {
		const names = new Set<string>();
		for (const a of s.answers) if (!a.is_private) names.add(a.by);
		if (s.owner) names.add(s.owner);
		names.add(this.myNickname);
		return [...names].sort((x, y) => {
			const a = lookupKey(x) ?? x;
			const b = lookupKey(y) ?? y;
			return a < b ? -1 : a > b ? 1 : 0;
		});
	}

	private summary(s: StoredSeason): Reply {
		return {
			status: 200,
			body: {
				season: this.inviteSeason(s),
				// #544 2차: 시즌 주인(owner)이 보는 계정이면 주인이다(기본 세계의 주인은 솔방울이라 false 그대로)
				viewer: { is_owner: this.isMine(s), is_participant: true, reveal_seen: s.revealSeen },
				summary: {
					questions: s.questions.map((x) => ({
						question_id: x.id,
						has_mine: s.answers.some((a) => a.question_id === x.id && a.by === this.myNickname)
					})),
					participants: this.people(s).map((n) => ({
						nickname: n,
						icon: this.iconOf(n),
						is_me: n === this.myNickname
					}))
				}
			}
		};
	}

	/** GET /invites/{code}/answers: answers 계약 검사 순서와 #501 author_nickname 거르기(범위 안에서 거름) */
	private answers(call: Call, s: StoredSeason): Reply {
		const limit = parseLimit(call.query.get('limit'), 100, 50);
		if (limit === null || call.query.getAll('limit').length > 1)
			return { status: 400, body: { error: 'invalid_limit' } };
		const cursor = call.query.get('cursor');
		let offset = 0;
		if (cursor !== null) {
			const m = /^ans-p([0-9]+)$/.exec(cursor);
			if (!m || call.query.getAll('cursor').length > 1)
				return { status: 400, body: { error: 'invalid_cursor' } };
			offset = Number(m[1]);
		}
		const authors = call.query.getAll('author_nickname');
		let key: string | null | undefined;
		if (authors.length > 1) return { status: 400, body: { error: 'invalid_nickname' } };
		if (authors.length === 1) {
			key = lookupKey(authors[0] ?? '');
			if (key === null) return { status: 400, body: { error: 'invalid_nickname' } };
		}
		// 범위(공개 후, 볼 수 있는 계정): 내 답 모두 + 남의 나만 보는 답이 아닌 답
		const scope = s.answers
			.filter((a) => a.by === this.myNickname || !a.is_private)
			.sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at) || (x.id < y.id ? -1 : 1));
		const filtered = key === undefined ? scope : scope.filter((a) => lookupKey(a.by) === key);
		const size = Math.min(limit, this.answersPageMax);
		const page = filtered.slice(offset, offset + size);
		const end = offset + page.length;
		return {
			status: 200,
			body: {
				answers: page.map((a) => ({
					id: a.id,
					question_id: a.question_id,
					author_nickname: a.by,
					author_icon: this.iconOf(a.by),
					created_at: a.created_at,
					body: a.body,
					is_mine: a.by === this.myNickname,
					is_private: a.is_private
				})),
				next_cursor: end < filtered.length ? `ans-p${end}` : null
			}
		};
	}

	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		if (!this.loggedIn && key !== 'GET /invites/{code}') {
			return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
		}
		const code = /^\/invites\/([^/]+)/.exec(call.path)?.[1];
		const season = code === undefined ? undefined : this.seasonByCode(decodeSegment(code));
		switch (key) {
			case 'GET /auth/me':
				return { status: 200, body: { user: { id: this.userId, phone: '+8210****5678' } } };
			case 'GET /me/nickname':
				return { status: 200, body: { nickname: this.myNickname } };
			case 'GET /me/profile':
				return {
					status: 200,
					body: { nickname: this.myNickname, icon: MY_ICON, nickname_changeable_at: null }
				};
			case 'GET /me/azit':
				return { status: 200, body: { nickname: this.myNickname, icon: MY_ICON, keepsakes: [], bubbles: [] } };
			case 'GET /me/diary':
				return { status: 200, body: { seasons: [], next_cursor: null } };
			case 'GET /seasons':
				// #544 2차: 내가 주인인 시즌만 OwnedSeasonItem으로(없으면 지금처럼 빈 목록)
				return {
					status: 200,
					body: {
						seasons: this.seasons.filter((x) => this.isMine(x)).map((x) => this.ownedSeasonItem(x)),
						next_cursor: null
					}
				};
			case 'GET /seasons/{id}': {
				const own = this.seasons.find((x) => x.id === call.path.split('/')[2] && this.isMine(x));
				return own ? { status: 200, body: { season: this.seasonDetail(own) } } : this.notFound();
			}
			case 'POST /seasons/{id}/close': {
				const own = this.seasons.find((x) => x.id === call.path.split('/')[2] && this.isMine(x));
				if (!own) return this.notFound();
				own.closed = true;
				return { status: 200, body: { season: this.seasonDetail(own) } };
			}
			case 'POST /invites/{code}/reveal-seen':
				if (!season) return this.notFound();
				season.revealSeen = true;
				return { status: 204 };
			case 'GET /azits/{nickname}':
				return this.azit(call);
			case 'GET /invites/{code}':
				return season ? { status: 200, body: { season: this.inviteSeason(season) } } : this.notFound();
			case 'GET /invites/{code}/summary':
				return season ? this.summary(season) : this.notFound();
			case 'GET /invites/{code}/answers':
				return season ? this.answers(call, season) : this.notFound();
			default:
				return this.notFound();
		}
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

/** 브라우저 시계를 NOW에 두고(시간은 흐른다) 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다 */
export async function installApi(page: Page, options: FakeApiOptions = {}): Promise<FakeApi> {
	await installClock(page, { time: NOW });
	const api = new FakeApi(options);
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
		const call: Call = {
			method: req.method(),
			path: url.pathname,
			url: req.url(),
			query: url.searchParams,
			headers: req.headers()
		};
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
			body: reply.body === undefined ? '' : JSON.stringify(reply.body)
		});
	});
	return api;
}
