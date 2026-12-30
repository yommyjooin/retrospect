// 내 아지트 탭(#489) 인수 테스트의 가짜 API. 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 남의 아지트 fake-api.ts(#501)의 방식을 본떠 새로 썼다(다른 폴더 파일은 import하지 않는다).
// 계약: docs/architecture/contracts/azits.md(GET /me/azit: {nickname, icon, keepsakes: MyKeepsake[]}, 순서, GET /azits/{nickname}: Keepsake,
// 방문 불가 404), answers.md(GET /me/profile, 닉네임 규칙), diary.md(GET /me/diary), seasons.md(GET /seasons, InviteSeason), auth.md(401, 로그아웃).
// 기념품 목록은 한 곳(FakeApi.keepsakes, 아지트 주인 = OWNER)에 둔다. GET /me/azit은 그대로, GET /azits/{OWNER}는 그중 received만 준다
// (계약 "기념품 셈"이 서버 한 곳이라 두 응답의 received 목록이 같다).
import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';
import { refuseOtherAccount } from '../x-account';
import { installClock } from '../clock';

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 테스트의 "지금": 서울 2026-12-20 낮 12시(크리스마스 공개 전, 같은 해) */
export const NOW = new Date('2026-12-20T12:00:00+09:00');

/** 아지트 주인(나)의 닉네임 */
export const OWNER = '털실';
/** 내 방을 보러 오는 사람(나와 함께한 시즌이 있다) */
export const VISITOR = '가람';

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
export const VISITOR_ICON: Icon = { ...MY_ICON, skin: 3, hair_color: 5, headwear: 2 };

/** 계약 MyKeepsake(키는 정확히 이것뿐) */
export interface MyKeepsake {
	object_type: string;
	year: number;
	state: 'received' | 'upcoming';
	reveal_at: string | null;
	sole_answer_id: string | null;
}

/** 받은 기념품 하나 */
export const received = (year: number, sole: string | null = null, object_type = 'tree'): MyKeepsake => ({
	object_type,
	year,
	state: 'received',
	reveal_at: null,
	sole_answer_id: sole
});

/** 곧 올 기념품 하나. 해는 reveal_at의 서울 해(계약 "기념품 해") */
export const upcoming = (revealAt: string, object_type = 'tree'): MyKeepsake => ({
	object_type,
	year: seoulYear(revealAt),
	state: 'upcoming',
	reveal_at: revealAt,
	sole_answer_id: null
});

/** 계약 "기념품 해": reveal_at을 Asia/Seoul로 바꾼 날짜의 해 */
export function seoulYear(iso: string): number {
	return new Date(Date.parse(iso) + 9 * 3_600_000).getUTCFullYear();
}

/** 계약 "순서": upcoming 먼저(reveal_at 오름차순, 같으면 object_type 오름차순), 그다음 received(year 내림차순, 같으면 object_type 오름차순) */
export function contractOrder(list: readonly MyKeepsake[]): MyKeepsake[] {
	const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
	const up = list
		.filter((k) => k.state === 'upcoming')
		.sort(
			(a, b) =>
				Date.parse(a.reveal_at ?? '') - Date.parse(b.reveal_at ?? '') || cmp(a.object_type, b.object_type)
		);
	const got = list
		.filter((k) => k.state === 'received')
		.sort((a, b) => b.year - a.year || cmp(a.object_type, b.object_type));
	return [...up, ...got];
}

export interface Call {
	method: string;
	path: string;
	url: string;
	query: URLSearchParams;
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

export interface FakeApiOptions {
	loggedIn?: boolean;
	/** 아지트 주인(나)의 닉네임. null이면 닉네임을 짓기 전(GET /me/azit의 nickname·icon이 null) */
	nickname?: string | null;
	/** 아지트 주인의 기념품(계약 순서로 둔다. 테스트가 순서를 정하면 그대로 준다) */
	keepsakes?: MyKeepsake[];
}

/** 크리스마스 시즌(나와 가람이 함께한 시즌, 공개됨) */
export const JOINT = { title: '작년 연말 회고', reveal_at: '2025-12-25T19:00:00+09:00', invite_code: 'R8VT-6KZM' } as const;
/** 코드 화면에서 넣을 시즌(공개 전) */
export const ENTRY_CODE = '7K3M-Q9TD';

/** 계약 경로 틀로 바꾼 "METHOD /path" */
export function routeKey(method: string, path: string): string {
	const tpl = path
		.replace(
			/^\/invites\/[^/]+(\/summary|\/answers|\/reveal-seen)?$/,
			(_m, tail: string | undefined) => `/invites/{code}${tail ?? ''}`
		)
		.replace(/^\/azits\/.+$/, '/azits/{nickname}')
		.replace(/^\/answers\/[^/]+$/, '/answers/{answer_id}');
	return `${method} ${tpl}`;
}

/** answers 계약 닉네임 비교 키의 가짜 근사(NFKC, 공백 정리, 띄어쓰기 지움, 소문자) */
function lookupKey(raw: string): string | null {
	const cleaned = raw.normalize('NFKC').replace(/\p{Zs}/gu, ' ').trim().replace(/ {2,}/g, ' ');
	const len = [...cleaned].length;
	if (len < 1 || len > 20) return null;
	const key = cleaned.replace(/ /g, '').toLowerCase();
	return key === '' ? null : key;
}

function decodeSegment(s: string): string {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
}

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	/** 아지트 주인(나). null이면 닉네임 짓기 전 */
	ownerNickname: string | null;
	/** 지금 요청을 보내는 계정의 닉네임. 기본은 주인. 남이 내 방을 보는 테스트만 VISITOR로 바꾼다 */
	viewer: string | null;
	keepsakes: MyKeepsake[];
	readonly userId = randomUUID();

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? true;
		this.ownerNickname = o.nickname === undefined ? OWNER : o.nickname;
		this.viewer = this.ownerNickname;
		this.keepsakes = (o.keepsakes ?? []).map((k) => ({ ...k }));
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

	private isOwnerViewing(): boolean {
		return this.viewer === this.ownerNickname;
	}

	private viewerIcon(): Icon | null {
		if (this.viewer === null) return null;
		return this.isOwnerViewing() ? MY_ICON : VISITOR_ICON;
	}

	private notFound(): Reply {
		return { status: 404, body: { error: 'not_found' } };
	}

	/** GET /me/azit: 보는 계정이 주인이면 주인의 기념품 전부, 남이면 빈 목록 */
	meAzit(): Reply {
		return {
			status: 200,
			body: {
				nickname: this.viewer,
				icon: this.viewerIcon(),
				keepsakes: this.isOwnerViewing() ? this.keepsakes.map((k) => ({ ...k })) : [],
				bubbles: []
			}
		};
	}

	/** GET /azits/{nickname}: 남(VISITOR)이 주인의 방을 볼 때만 200. 기념품은 같은 목록의 received만(계약 Keepsake) */
	private azit(call: Call): Reply {
		const key = lookupKey(decodeSegment(call.path.slice('/azits/'.length)));
		if (key === null || this.ownerNickname === null) return this.notFound();
		if (this.isOwnerViewing() || key !== lookupKey(this.ownerNickname)) return this.notFound();
		return {
			status: 200,
			body: {
				nickname: this.ownerNickname,
				icon: MY_ICON,
				keepsakes: this.keepsakes
					.filter((k) => k.state === 'received')
					.map((k) => ({ object_type: k.object_type, year: k.year, state: 'received', reveal_at: null })),
				seasons: [{ ...JOINT }],
				next_cursor: null,
				bubbles: []
			}
		};
	}

	private inviteSeason() {
		return {
			invite_code: ENTRY_CODE,
			title: '우리들의 크리스마스',
			theme: null,
			object_type: 'tree',
			reveal_at: '2026-12-25T19:00:00+09:00',
			questions: [
				{
					id: '0b8f3c2e-6a1d-4f5e-9c7b-2d4e6f8a0b1c',
					position: 1,
					text: '올해 나를 웃게 한 일은?',
					answer_phase: 'before_reveal',
					zone: 'present'
				}
			],
			people_count: 1,
			owner_nickname: VISITOR,
			closed: false
		};
	}

	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		const open = key === 'GET /invites/{code}' || key === 'POST /auth/otp/request' || key === 'POST /auth/otp/verify';
		if (!this.loggedIn && !open) {
			return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
		}
		switch (key) {
			case 'GET /auth/me':
				return { status: 200, body: { user: { id: this.userId, phone: '+8210****5678', login_method: 'phone' } } };
			case 'GET /me/nickname':
				return { status: 200, body: { nickname: this.viewer } };
			case 'GET /me/profile':
				return {
					status: 200,
					body: { nickname: this.viewer, icon: this.viewerIcon(), nickname_changeable_at: null }
				};
			case 'GET /me/azit':
				return this.meAzit();
			case 'GET /me/diary':
				return { status: 200, body: { seasons: [], next_cursor: null } };
			case 'GET /seasons':
				return { status: 200, body: { seasons: [], next_cursor: null } };
			case 'GET /azits/{nickname}':
				return this.azit(call);
			case 'GET /invites/{code}':
				return { status: 200, body: { season: this.inviteSeason() } };
			case 'POST /auth/logout':
				this.loggedIn = false;
				return { status: 204 };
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
			query: url.searchParams,
			body,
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
