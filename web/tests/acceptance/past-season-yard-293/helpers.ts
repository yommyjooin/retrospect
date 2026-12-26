// 지난 시즌의 마당(이슈 #293 조각 3·4) 손잡이와 가짜 API 덧씌우기.
// 흐름 03 가짜(../flow-03/fake-api.ts)와 로그인(../read-sheet-login/helpers.ts)을 고치지 않고 쓰고, 지난 시즌의 계약 효과만 더한다.
// 계약: seasons.md InviteSeason.stage(#293), answers.md "지난 시즌 (#293)":
//   - GET /invites/{code}·/summary의 season에 stage(와 closed). 단계는 시험이 정한다(setSeason). 가짜는 날짜로 세지 않는다.
//   - POST /invites/{code}/answers 6a: 지난 시즌이면 409 season_past(닫힌 시즌보다 먼저). 1–6단계의 오류가 먼저다.
//   - PATCH /answers/{id} ⑤a-2: 지난 시즌이고 body 키가 있으면 409 season_past. 그다음 ⑤b 닫힌 시즌.
//   - DELETE /answers/{id}: 그대로(404 → 409 last_visible_answer → 204).
import { expect, type Locator, type Page } from '@playwright/test';
import { settle, trackApi } from '../auth-late-check/helpers';
import { dayLabel } from '../date-rule/date-label';
import {
	BODY,
	ME,
	NOW,
	PRIVATE_BODIES_OF_OTHERS,
	QUESTIONS,
	REVEAL_AT,
	SEEN_AT,
	q,
	seedsWithoutMe,
	standardSeeds,
	type Call,
	type FakeApi,
	type Question,
	type Reply,
	type Seed
} from '../flow-03/fake-api';
import {
	YARD_PATH,
	inviteButtons,
	myCardWith,
	openReadSheet,
	openYard,
	readSheet,
	readTree,
	revealedChip,
	unfold,
	wholeDom,
	allTextAndLabels,
	writeLines
} from '../flow-03/helpers';
import { installReadSheetApi, type ReadSheetLoginOptions } from '../read-sheet-login/helpers';
import { DISCONNECTED_TITLE } from '../flow-01c/helpers';
import { watch } from '../login-change/helpers';
import { YARD_LOADING_TEXT } from '../yard-loading/helpers';
import { tour } from '../yard-tour/helpers';

export type Stage = 'before_reveal' | 'revealed' | 'past';

// ----- 확정 문구(docs/content/past-season-copy-293.md 추천안) -----

export const ENDED_TITLE = '이 시즌은 끝났어요';
/** 2-A */
export const ENDED_LINE = '함께한 사람만 이 시즌을 볼 수 있어요.';
/** 2-a */
export const TO_SEASONS = '시즌 탭으로 가기';
/** 2-α: 보이는 글자와 읽는 이름 */
export const LOGIN_TEXT = '이 시즌을 함께했다면 로그인';
export const LOGIN_NAME = '이 시즌을 함께했다면 로그인, 로그인 시트 열기';
/** 3-A */
export const PAST_ON_LEAVE = '이 시즌은 지난 시즌이 되었어요. 쓰던 글은 이 기기에 남아 있어요.';
/** 3-C */
export const PAST_ON_EDIT = '이 시즌은 지난 시즌이 되었어요. 고치던 글은 이 기기에 남아 있어요.';
/** 3-E */
export const PAST_READ_ONLY = '지난 시즌이라 고칠 수 없어요';
/** 지난 시즌의 "다시 남기기"(flows 9 "지난 시즌의 답 동작", 03 "되돌리기") */
export const SHARE_AGAIN = '함께한 사람에게도 보이기';

/** 공개 + 14일(2027-01-08 19:00)이 지난 때 */
export const AFTER_FOURTEEN_DAYS = '2027-01-10T12:00:00+09:00';
/** 칩 "{날짜} 공개"(0-16 날짜 규칙) */
export const pastChipText = (now: string = NOW) => `${dayLabel(REVEAL_AT, now)} 공개`;
export const pastChip = (p: Page, now?: string) => p.getByText(pastChipText(now), { exact: true });

export const buttonOrLink = (p: Page | Locator, name: string) =>
	p.getByRole('button', { name, exact: true }).or(p.getByRole('link', { name, exact: true }));
export const shareAgain = (p: Page) => buttonOrLink(p, SHARE_AGAIN);
export const endedTitle = (p: Page) => p.getByRole('heading', { name: ENDED_TITLE, exact: true });
export const toSeasons = (p: Page) => buttonOrLink(p, TO_SEASONS);
export const cardLogin = (p: Page) => buttonOrLink(p, LOGIN_NAME);
export const anyTree = (p: Page) => p.getByRole('button', { name: /^트리: / });

// ----- 사람 -----

export const SECRET = '털실만 아는 겨울 계획';
/** 보이는 답 둘(질문 0·1), 연출 봄 */
export const MEMBER = { nickname: ME, seeds: standardSeeds(), revealSeenAt: SEEN_AT } as const;
/** 질문 0은 보이는 답, 질문 1은 나만 보는 답 */
export const MEMBER_WITH_PRIVATE = {
	...MEMBER,
	seeds: standardSeeds().map((s) => (s.by === ME && s.q === 1 ? { ...s, private: true } : s))
};
/** 보이는 답이 질문 0 하나 */
export const MEMBER_WITH_ONE = {
	...MEMBER,
	seeds: standardSeeds().filter((s) => !(s.by === ME && s.q === 1))
};
/** 답 없는 시즌 주인 */
export const OWNER_WITHOUT_ANSWER = {
	nickname: ME,
	viewerIsOwner: true,
	seeds: seedsWithoutMe(),
	revealSeenAt: SEEN_AT
} as const;
/** 함께하지 않은 사람 */
export const OUTSIDER = { nickname: ME, seeds: seedsWithoutMe(), revealSeenAt: null } as const;
/** 나만 보는 답만 있는 사람: 함께한 사람이 아니다 */
export const PRIVATE_ONLY = {
	nickname: ME,
	seeds: [
		...seedsWithoutMe(),
		{ by: ME, q: 0, body: SECRET, at: '2026-12-02T01:00:00Z', private: true } satisfies Seed
	],
	revealSeenAt: null
};
/** 새 계정: 닉네임 짓기 전 */
export const NEW_ACCOUNT = { ...OUTSIDER, nickname: null, isNewUser: true } as const;

/** 카드에 나오면 안 되는 수(함께한 사람 수) */
export const PEOPLE = 4321;

// ----- 가짜 API -----

interface SeasonState {
	stage: Stage;
	closed: boolean;
}
const states = new WeakMap<object, SeasonState>();

/** 서버에서 시즌 단계나 닫힘이 바뀐다. 다음 요청부터 그 상태다 */
export function setSeason(api: object, next: Partial<SeasonState>): void {
	const st = states.get(api);
	if (!st) throw new Error('installYard로 만든 가짜 API가 아니다');
	Object.assign(st, next);
}

/** 200 응답의 season에 키를 더한다 */
export function withSeasonKeys(r: Reply, keys: Record<string, unknown>): Reply {
	const body = r.body as { season?: Record<string, unknown> } | undefined;
	if (r.status !== 200 || !body?.season) return r;
	return { ...r, body: { ...body, season: { ...body.season, ...keys } } };
}

const refuse = (error: string): Reply => ({ status: 409, body: { error } });
const has = (b: unknown, key: string) =>
	typeof b === 'object' && b !== null && !Array.isArray(b) && Object.hasOwn(b, key);

/** 지금 응답을 붙잡는다. release를 부를 때까지 답하지 않는다 */
export interface Hold {
	count: () => number;
	release: () => void;
}
export function hold(api: FakeApi, key: string): Hold {
	const usual = api.overrides.get(key);
	let release!: () => void;
	const gate = new Promise<void>((done) => (release = done));
	let n = 0;
	api.on(key, async (c, a) => {
		n += 1;
		await gate;
		return usual?.(c, a);
	});
	return { count: () => n, release };
}

export interface YardOptions extends Omit<ReadSheetLoginOptions, 'closed'>, Partial<SeasonState> {
	/** 보는 기기의 시계. 기본 NOW(공개 다음 날) */
	deviceNow?: string;
}

/** 공개 후 시즌. 단계는 시험이 정한다(기본 past). 로그인한 상태가 기본이다 */
export async function installYard(page: Page, o: YardOptions = {}): Promise<FakeApi> {
	const { stage = 'past', closed = false, deviceNow, ...rest } = o;
	const api = await installReadSheetApi(page, { loggedIn: true, ...MEMBER, ...rest });
	if (deviceNow) await page.clock.setSystemTime(new Date(deviceNow));
	const st: SeasonState = { stage, closed };
	states.set(api, st);
	for (const key of ['GET /invites/{code}', 'GET /invites/{code}/summary'])
		api.on(key, (c, a) => withSeasonKeys(a.defaultReply(c), { ...st }));
	api.on('POST /invites/{code}/answers', (_c, a) => {
		if (!a.loggedIn || a.nickname === null) return undefined;
		if (st.stage === 'past') return refuse('season_past');
		return st.closed ? refuse('season_closed') : undefined;
	});
	const mineOf = (c: Call, a: FakeApi) =>
		a.answers.find((x) => x.id === c.path.split('/').at(-1) && a.isMine(x));
	api.on('PATCH /answers/{answer_id}', (c, a) => {
		if (!mineOf(c, a)) return undefined;
		if (st.stage === 'past' && has(c.body, 'body')) return refuse('season_past');
		const again = has(c.body, 'is_private') && (c.body as { is_private: unknown }).is_private === false;
		return st.closed && (has(c.body, 'body') || again) ? refuse('season_closed') : undefined;
	});
	api.on('DELETE /answers/{answer_id}', (c, a) => {
		if (!a.loggedIn) return { status: 401, body: { error: 'unauthorized' } };
		const x = mineOf(c, a);
		if (!x) return { status: 404, body: { error: 'not_found' } };
		if (!x.is_private && !a.answers.some((y) => y !== x && a.isMine(y) && !y.is_private))
			return refuse('last_visible_answer');
		a.answers.splice(a.answers.indexOf(x), 1);
		return { status: 204 };
	});
	api.on('GET /seasons', (_c, a) =>
		a.loggedIn
			? { status: 200, body: { seasons: [], next_cursor: null } }
			: { status: 401, body: { error: 'unauthorized' } }
	);
	return api;
}

export const LEAVE = 'POST /invites/{code}/answers';
export const PATCH = 'PATCH /answers/{answer_id}';
export const DELETE = 'DELETE /answers/{answer_id}';
export const SUMMARY = 'GET /invites/{code}/summary';

/** 내 답(서버에 저장된 것) */
export const mine = (api: FakeApi, x: Question) =>
	api.answers.find((a) => a.question_id === x.id && api.isMine(a));

// ----- 지켜보기 -----

/**
 * 페이지보다 먼저 심는다. 화면(글과 aria-label)에 무늬가 한 번이라도 나타나면 기록한다. 한 프레임만 보인 것도 잡는다.
 * 돌려준 함수가 지금까지 나타난 이름들을 준다.
 */
export async function watchShown(page: Page, patterns: Record<string, string>): Promise<() => string[]> {
	const seen = new Set<string>();
	await page.exposeBinding('__past293Shown', (_s, name: string) => void seen.add(name));
	await page.addInitScript((list: [string, string][]) => {
		const check = () => {
			if (!document.body) return;
			const labels = Array.from(document.body.querySelectorAll('[aria-label]'), (e) => e.getAttribute('aria-label'));
			const text = [document.body.textContent, ...labels].join('\n');
			for (const [name, re] of list)
				if (new RegExp(re).test(text))
					(window as unknown as { __past293Shown: (n: string) => void }).__past293Shown(name);
		};
		new MutationObserver(check).observe(document, {
			childList: true,
			subtree: true,
			characterData: true,
			attributes: true
		});
	}, Object.entries(patterns));
	return () => [...seen];
}

/** 끝난 시즌 카드에 있으면 안 되는 글: 질문, 답, 닉네임 */
const SECRETS = [
	...QUESTIONS.map((x) => x.text),
	...Object.values(BODY),
	...PRIVATE_BODIES_OF_OTHERS,
	SECRET,
	'솔방울',
	'하늘',
	'가람',
	'눈오리',
	'다온'
];
const escapeForRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** watchShown에 넣는 무늬: 카드에 있으면 안 되는 글이 한 프레임이라도 나타남 */
export const LEAKS: Record<string, string> = { leak: SECRETS.map(escapeForRe).join('|') };

/** 지금부터 이 문서에 무늬가 한 번이라도 나타나는지 본다(watchShown과 달리 문서가 열린 뒤에 부른다) */
export const watchFromNow = (page: Page, patterns: Record<string, string>) => watch(page, patterns);

/** 카드만 있다: 시트·글쓰기·넘겨보기가 없고 시즌의 글이 DOM에 없다 */
export async function expectOnlyCard(page: Page, who: Who, now?: string): Promise<void> {
	await expectEndedCard(page, who, now);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.locator('textarea')).toHaveCount(0);
	await expectNothingOfTheSeason(page);
}

/** 브라우저 "앞으로"·"뒤로"를 하고(갈 곳이 없으면 그대로) 요청과 그리기가 끝날 때까지 기다린다 */
export async function travel(page: Page, to: 'forward' | 'back'): Promise<void> {
	const tracker = trackApi(page);
	await (to === 'forward' ? page.goForward() : page.goBack());
	await settle(page, tracker);
}

export type Failure = 'unavailable' | 'cut';
export const FAILURES: Failure[] = ['unavailable', 'cut'];
export const failureReply = (f: Failure): Reply =>
	f === 'cut' ? { status: 0, abort: true } : { status: 503, body: { error: 'unavailable' } };

export interface MissingSummary {
	/** 붙잡은 요약 요청 수 */
	count: () => number;
	/** 붙잡은 요약과 그 뒤의 요약이 모두 실패한다 */
	fail: (f: Failure) => void;
	/** 다시 평소 응답 */
	heal: () => void;
}
/** 지금부터 요약의 응답을 붙잡는다. fail을 부르면 붙잡은 것부터 실패한다 */
export function missSummary(api: FakeApi): MissingSummary {
	const usual = api.overrides.get(SUMMARY);
	let failure: Failure | null = null;
	let release!: () => void;
	const gate = new Promise<void>((done) => (release = done));
	let n = 0;
	api.on(SUMMARY, async (c, a) => {
		n += 1;
		await gate;
		return failure === null ? usual?.(c, a) : failureReply(failure);
	});
	return {
		count: () => n,
		fail: (f) => {
			failure = f;
			release();
		},
		heal: () => (failure = null)
	};
}

export const loadingYard = (p: Page) => p.getByText(YARD_LOADING_TEXT);
export const failedYard = (p: Page) => p.getByText(DISCONNECTED_TITLE, { exact: true });
export const retryYard = (p: Page) => p.getByRole('button', { name: '다시 시도하기', exact: true });

/** 초점이 문서 바탕(<body>)에 떨어지지 않았다 */
export const expectFocusSomewhere = (p: Page) =>
	expect
		.poll(() => p.evaluate(() => document.activeElement !== null && document.activeElement !== document.body), {
			message: '초점이 <body>가 아니다'
		})
		.toBe(true);

/** 페이지보다 먼저 심는다. 이 글의 상태 알림이 새로 나타난 횟수를 센다 */
export async function countNotices(page: Page, text: string): Promise<() => number> {
	let n = 0;
	await page.exposeBinding('__past293Notice', () => {
		n += 1;
	});
	await page.addInitScript((want: string) => {
		let on = false;
		const check = () => {
			const now = Array.from(document.querySelectorAll('[role="status"], [role="alert"]')).some((e) =>
				(e.textContent ?? '').includes(want)
			);
			if (now && !on) (window as unknown as { __past293Notice: () => void }).__past293Notice();
			on = now;
		};
		new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true });
	}, text);
	return () => n;
}

/** 화면의 타이머를 이만큼 돌리고, 그 사이 나간 요청이 모두 끝날 때까지 기다린다(진짜 시간으로 기다리지 않는다) */
export async function runTimers(page: Page, ms = 10_000): Promise<void> {
	const tracker = trackApi(page);
	await page.clock.runFor(ms);
	await settle(page, tracker);
}

// ----- 확인 -----

/** 지난 시즌 마당의 모양: 공개 후와 같은 장면, 칩은 날짜 하나, 쓰기·초대·안내가 없다 */
export async function expectPastYard(page: Page, now?: string): Promise<void> {
	await expect(readTree(page)).toBeVisible();
	await expect(pastChip(page, now)).toHaveCount(1);
	await expect(pastChip(page, now)).toBeVisible();
	await expect(revealedChip(page)).toHaveCount(0);
	await expect(inviteButtons(page)).toHaveCount(0);
	await expect(tour(page)).toHaveCount(0);
	await expect(endedTitle(page)).toHaveCount(0);
}

/** 읽기 시트의 모든 질문 줄을 펼쳐도 쓰는 곳이 없다 */
export async function expectNoWriteEntry(page: Page): Promise<void> {
	for (const x of QUESTIONS) await unfold(page, x);
	await expect(writeLines(page)).toHaveCount(0);
	await expect(readSheet(page).getByRole('button', { name: /쓰기$/ })).toHaveCount(0);
}

/** 마당을 열고 읽기 시트에서 이 질문의 내 답을 연다 */
export async function openMine(page: Page, x: Question, body: string): Promise<void> {
	await openYard(page);
	await openReadSheet(page);
	await unfold(page, x);
	await myCardWith(page, body).click();
}

export type Who = 'logged_in' | 'logged_out';

/** "이 시즌은 끝났어요" 카드. 로그인한 사람은 시즌 탭 단추만, 안 한 사람은 로그인 링크만 */
export async function expectEndedCard(page: Page, who: Who, now?: string): Promise<void> {
	await expect(endedTitle(page)).toBeVisible();
	await expect(page.getByText('우리들의 크리스마스', { exact: true })).toBeVisible();
	await expect(pastChip(page, now)).toBeVisible();
	await expect(page.getByText(ENDED_LINE, { exact: true })).toBeVisible();
	await expect(toSeasons(page)).toHaveCount(who === 'logged_in' ? 1 : 0);
	await expect(cardLogin(page)).toHaveCount(who === 'logged_in' ? 0 : 1);
	await expect(anyTree(page)).toHaveCount(0);
	await expect(inviteButtons(page)).toHaveCount(0);
	// 카드에는 ←를 두지 않는다(09절, PM 12-26)
	await expect(page.getByRole('button', { name: /^(뒤로|.*(목록|시즌)으로)$/ })).toHaveCount(0);
}

/** 카드 화면의 글, 이름, DOM 어디에도 질문·답·닉네임·사람 수가 없다 */
export async function expectNothingOfTheSeason(page: Page): Promise<void> {
	const dom = await wholeDom(page);
	for (const secret of [
		...QUESTIONS.map((x) => x.text),
		...Object.values(BODY),
		...PRIVATE_BODIES_OF_OTHERS,
		SECRET,
		'솔방울',
		'하늘',
		'가람',
		'눈오리',
		'다온',
		String(PEOPLE)
	])
		expect(dom, secret).not.toContain(secret);
	const text = await allTextAndLabels(page);
	expect(text).not.toMatch(/\d\s*명/);
	expect(text).not.toMatch(/얼굴 장식|함께한 사람 보기/);
}

export { YARD_PATH, q };
