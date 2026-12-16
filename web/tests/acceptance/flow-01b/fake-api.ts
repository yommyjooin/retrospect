// 흐름 01-B(초대 코드) 인수 테스트의 가짜 API(이슈 #192). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 계약: docs/architecture/contracts/seasons.md("초대 코드" normalize_invite_code, GET /invites/{code}: 형식 틀림·없는 코드·private → 404 not_found),
// auth.md(로그인 전 GET /auth/me 401). 흐름 01 fake-api.ts를 본떠 이 폴더에 새로 썼다(흐름 01 파일은 import하지 않는다).
import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';
import { markTourSeen } from '../tour-seen';

/** 웹이 부르는 API 주소. 구현은 빌드 환경변수 VITE_API_BASE_URL, 없으면 운영 주소를 쓴다(흐름 01 README "API 주소"). */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 맞는 초대 코드: 보여주는 형과 정규형(seasons 계약 "초대 코드") */
export const CODE = '7K3M-Q9TD';
export const CODE_NORMAL = '7K3MQ9TD';

export interface Call {
	method: string;
	path: string;
	url: string;
	headers: Record<string, string>;
}

export interface Reply {
	status: number;
	body?: unknown;
	headers?: Record<string, string>;
	/** 응답 대신 연결을 끊는다(네트워크 끊김) */
	abort?: boolean;
}

/** 경로별 덮어쓰기. undefined를 돌려주면 기본 동작. */
export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

/** 다음 12월 25일 0시(서울) — 지금부터 2일 넘게 남은 것 */
export function nextChristmas(now = new Date()): string {
	let year = now.getUTCFullYear();
	for (;;) {
		const at = new Date(`${year}-12-25T00:00:00+09:00`);
		if (at.getTime() - now.getTime() > 2 * 86_400_000) return `${year}-12-25T00:00:00+09:00`;
		year += 1;
	}
}

const QUESTIONS = [
	{
		id: randomUUID(),
		position: 1,
		text: '올해 가장 오래 머문 장소는 어디였나요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 2,
		text: '요즘 나를 웃게 하는 작은 습관은 무엇인가요?',
		answer_phase: 'before_reveal'
	}
];

/** seasons 계약 normalize_invite_code. 형식이 틀리면 null. */
export function normalizeInviteCode(raw: string): string | null {
	const s = raw
		.replace(/[- \t]/g, '')
		.replace(/[a-z]/g, (c) => c.toUpperCase())
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

/** 요청 경로의 초대 코드를 정규형으로(형식이 틀리면 null) */
export function inviteCodeOf(path: string): string | null {
	const m = /^\/invites\/([^/]+)/.exec(path);
	if (!m?.[1]) return null;
	try {
		return normalizeInviteCode(decodeURIComponent(m[1]));
	} catch {
		return null;
	}
}

export function routeKey(method: string, path: string): string {
	const tpl = path.replace(
		/^\/invites\/[^/]+(\/summary|\/answers)?$/,
		(_m, tail: string | undefined) => `/invites/{code}${tail ?? ''}`
	);
	return `${method} ${tpl}`;
}

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	readonly revealAt = nextChristmas();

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

	/** GET /invites/{code} 요청에 실린 코드(정규형으로 고친 것, 형식이 틀리면 null) */
	inviteCodesAsked(): (string | null)[] {
		return this.callsTo('GET /invites/{code}').map((c) => inviteCodeOf(c.path));
	}

	season() {
		return {
			invite_code: CODE,
			title: '우리들의 크리스마스',
			theme: null,
			object_type: 'tree',
			reveal_at: this.revealAt,
			questions: QUESTIONS,
			people_count: 0,
			owner_nickname: '솔방울'
		};
	}

	/** 계약의 기본 동작(로그인 전) */
	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		switch (key) {
			case 'GET /auth/me':
				return {
					status: 401,
					body: { error: 'unauthorized' },
					headers: { 'www-authenticate': 'Bearer' }
				};
			case 'GET /invites/{code}':
				return inviteCodeOf(call.path) === CODE_NORMAL
					? { status: 200, body: { season: this.season() } }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/summary':
			case 'GET /invites/{code}/answers':
				return {
					status: 401,
					body: { error: 'unauthorized' },
					headers: { 'www-authenticate': 'Bearer' }
				};
			default:
				// 로그인 전 사람이 부를 일이 없는 나머지는 모두 401(세션 없음)
				return {
					status: 401,
					body: { error: 'unauthorized' },
					headers: { 'www-authenticate': 'Bearer' }
				};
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

/** 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다. */
export async function installApi(page: Page): Promise<FakeApi> {
	const api = new FakeApi();
	await markTourSeen(page); // #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절)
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
			headers: req.headers()
		};
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
		const reply = (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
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
