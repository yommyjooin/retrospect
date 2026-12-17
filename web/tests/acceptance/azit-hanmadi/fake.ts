// 남의 아지트 시즌 안 화면의 한마디(#511) 가짜 API. 새 가짜를 만들지 않고 셋을 겹친다(README "테스트 방식").
//   1. 흐름 03 ①의 가짜(../flow-03/fake-api.ts installApi): 시즌·요약·답 목록·답·보는 계정. 넘겨보기와 같은 세계다.
//   2. 한마디 가짜(../hanmadi/fake-comments.ts installComments): 한마디 경로 넷. 답·시즌 상태는 1에서 읽는다.
//   3. 남의 아지트 가짜(../azit-visit/fake-api.ts FakeApi): GET /azits/{nickname}과 아지트 화면이 부를 수 있는 GET /me/azit·/me/diary·/seasons.
//   그리고 answers 계약 #501 `author_nickname` 거르기를 1의 답 목록 위에 더한다(1의 가짜는 거르기를 모른다).
// 계약: contracts/comments.md, contracts/azits.md(GET /azits/{nickname}, 방문 불가 404), contracts/answers.md
// GET /invites/{code}/answers(#501 author_nickname: 범위 안에서 조회 키로 거름, 여러 번·빈 값 400 invalid_nickname).
// Playwright는 나중에 건 route를 먼저 부른다. 이 파일의 route는 셋 중 마지막에 걸려 먼저 불리고, 자기 몫이 아니면 route.fallback()으로 넘긴다.
import type { Page, Route } from '@playwright/test';
import {
	FakeApi as AzitApi,
	lookupKey,
	routeKey as azitRouteKey,
	type Call as AzitCall,
	type SeedOwner
} from '../azit-visit/fake-api';
import {
	API_ORIGIN,
	CODE,
	DEFAULT_TITLE,
	ME,
	REVEAL_AT,
	installApi,
	type Call,
	type FakeApi,
	type FakeApiOptions,
	type Reply
} from '../flow-03/fake-api';
import { installComments, type CommentSeed, type FakeComments } from '../hanmadi/fake-comments';

export const ANSWERS = 'GET /invites/{code}/answers';
export const AZIT = 'GET /azits/{nickname}';

/** 아지트 가짜가 받는 경로(GET만) */
const AZIT_KEYS = new Set([AZIT, 'GET /me/azit', 'GET /me/diary', 'GET /seasons']);

export interface AzitHanmadiOptions {
	/** 흐름 03 가짜의 설정(답·보는 계정·로그인). 기본: 흐름 03 기본 시즌, 나 = 털실(함께한 사람) */
	flow?: FakeApiOptions;
	/** 아지트 주인들. 기본: 가람·하늘·눈오리가 이 시즌(CODE)을 나와 함께했다 */
	owners?: SeedOwner[];
}

export interface AzitHanmadi {
	/** 흐름 03 가짜(답·시즌·보는 계정). api.calls에 모든 요청이 든다 */
	api: FakeApi;
	/** 한마디 가짜 */
	comments: FakeComments;
	/** 남의 아지트 가짜(GET /azits/{nickname}) */
	azit: AzitApi;
}

/** 이 시즌을 나와 함께한 아지트 주인(기본) */
export function jointOwners(names: readonly string[] = ['가람', '하늘', '눈오리']): SeedOwner[] {
	return names.map((nickname) => ({ nickname, joint: [CODE] }));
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

/**
 * answers 계약 #501 거르기: 1의 답 목록 응답(범위가 이미 적용됨)에서 조회 키가 같은 사람의 답만 남긴다.
 * 여러 번·조회 키 None(빈 값 포함)이면 400 invalid_nickname. 200이 아니면 그대로 돌려준다.
 */
function filterByAuthor(reply: Reply, authors: string[]): Reply {
	if (authors.length > 1) return { status: 400, body: { error: 'invalid_nickname' } };
	const key = lookupKey(authors[0] ?? '');
	if (key === null) return { status: 400, body: { error: 'invalid_nickname' } };
	if (reply.status !== 200 || reply.body === null || typeof reply.body !== 'object') return reply;
	const body = reply.body as { answers?: { author_nickname: string }[]; next_cursor?: string | null };
	return {
		...reply,
		body: { ...body, answers: (body.answers ?? []).filter((a) => lookupKey(a.author_nickname) === key) }
	};
}

/**
 * 흐름 03 가짜 + 한마디 가짜 + 아지트 가짜를 깐다. 페이지를 열기 전에 부른다.
 * 시계는 흐름 03 NOW(서울 2026-12-26 12:00), 시즌은 흐름 03 기본 시즌(초대 코드 CODE, 공개 REVEAL_AT).
 */
export async function installAzitHanmadi(
	page: Page,
	seeds: readonly CommentSeed[] = [],
	o: AzitHanmadiOptions = {}
): Promise<AzitHanmadi> {
	const api = await installApi(page, o.flow ?? {});
	const comments = await installComments(page, api, seeds);
	const azit = new AzitApi({
		loggedIn: api.loggedIn,
		myNickname: api.nickname ?? ME,
		seasons: [{ code: CODE, title: api.title, revealAt: api.revealAt }],
		owners: o.owners ?? jointOwners()
	});
	await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
		const req = route.request();
		const url = new URL(req.url());
		const key = azitRouteKey(req.method(), url.pathname);
		const isAzit = AZIT_KEYS.has(key);
		const authors = url.searchParams.getAll('author_nickname');
		const isFiltered = key === ANSWERS && url.searchParams.has('author_nickname');
		if (req.method() === 'OPTIONS' || (!isAzit && !isFiltered)) {
			await route.fallback();
			return;
		}
		const call: Call = { method: req.method(), path: url.pathname, url: req.url(), body: null, headers: req.headers() };
		api.calls.push(call);
		let reply: Reply;
		if (isAzit) {
			const azitCall: AzitCall = {
				method: req.method(),
				path: url.pathname,
				url: req.url(),
				query: url.searchParams,
				headers: req.headers()
			};
			azit.calls.push(azitCall);
			azit.loggedIn = api.loggedIn;
			const override = azit.overrides.get(key);
			reply = (override ? await override(azitCall, azit) : undefined) ?? azit.defaultReply(azitCall);
		} else {
			const override = api.overrides.get(ANSWERS);
			const base = (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
			// 덮어쓰기가 실패·끊김을 주면 그대로(거르기는 200에만)
			reply = base.abort ? base : filterByAuthor(base, authors);
		}
		if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
		if (reply.abort) {
			await route.abort('internetdisconnected');
			return;
		}
		await route.fulfill({
			status: reply.status,
			headers: {
				...cors(req.headers()['origin']),
				...(reply.body === undefined ? {} : { 'content-type': 'application/json' }),
				...(reply.headers ?? {})
			},
			body: reply.body === undefined ? '' : JSON.stringify(reply.body)
		});
	});
	return { api, comments, azit };
}

export { CODE, DEFAULT_TITLE, REVEAL_AT };
