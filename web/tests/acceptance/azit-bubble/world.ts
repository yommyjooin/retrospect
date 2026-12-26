// 아지트 말풍선(#552) 인수 테스트의 가짜 서버와 손잡이.
// 새 가짜 API를 만들지 않는다: 내 아지트는 ../azit-tab/fake-api.ts(GET /me/azit, 지금 = 서울 2026-12-20 낮),
// 남의 아지트는 ../azit-visit/fake-api.ts(GET /azits/{nickname}, 지금 = 서울 2026-12-26 낮)를 쓰고,
// 계약 azits.md "아지트 말풍선"대로 응답 끝에 `bubbles`를 더하고 `PUT /me/azit/bubbles`를 흉내 낸다(이 파일의 덮개만).
// 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
import { expect, type Locator, type Page } from '@playwright/test';
import {
	installApi as installMineApi,
	type Call as MineCall,
	type FakeApi as MineApi,
	type MyKeepsake,
	type Reply
} from '../azit-tab/fake-api';
import { SHELF_KEY, seedDeviceKeys } from '../azit-tab/helpers';
import { installApi as installVisitApi, type FakeApi as VisitApi } from '../azit-visit/fake-api';
import { O, roomPath, world as visitWorld } from '../azit-visit/helpers';
import { COPY, STEP_MS, bubbleProblem, cleanBubble, fieldName, MAX_BUBBLES, moveName, removeName } from './copy';

export { O, roomPath };

/** 가짜 서버에 저장된 말풍선 목록(계정 하나) */
export interface BubbleStore {
	bubbles: string[];
}

// ----- 내 아지트 -----

export interface MineOptions {
	/** 저장된 말풍선 목록. 기본 [] */
	bubbles?: string[];
	/** 기념품. 기본 [](목록 없음) */
	keepsakes?: MyKeepsake[];
	/** null이면 닉네임 짓기 전 */
	nickname?: string | null;
}

export interface Mine {
	api: MineApi;
	store: BubbleStore;
}

/** 계약 PUT /me/azit/bubbles 검사 순서: 401 → (CSRF는 보지 않는다) → 409 nickname_required → 400 invalid_body → 400 invalid_bubble → 200 */
export function putBubbles(call: MineCall, api: MineApi, store: BubbleStore): Reply {
	if (!api.loggedIn) return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
	if (api.ownerNickname === null) return { status: 409, body: { error: 'nickname_required' } };
	const body = call.body;
	if (body === null || typeof body !== 'object' || Array.isArray(body)) return invalidBody();
	const list = (body as Record<string, unknown>)['bubbles'];
	if (!Array.isArray(list) || list.some((x) => typeof x !== 'string') || list.length > MAX_BUBBLES) return invalidBody();
	const texts = list as string[];
	if (texts.some(bubbleProblem)) return { status: 400, body: { error: 'invalid_bubble' } };
	store.bubbles = texts.map(cleanBubble);
	return { status: 200, body: { bubbles: [...store.bubbles] } };
}

const invalidBody = (): Reply => ({ status: 400, body: { error: 'invalid_body' } });

/** 내 아지트 가짜 서버를 깔고(시계 = 2026-12-20 낮, 첫 책장 장면은 이미 봄) 주소는 열지 않는다. 덮개를 더한 뒤 page.goto('/azit') */
export async function prepareMine(page: Page, o: MineOptions = {}): Promise<Mine> {
	const api = await installMineApi(page, {
		loggedIn: true,
		nickname: o.nickname,
		keepsakes: o.keepsakes ?? []
	});
	const store: BubbleStore = { bubbles: [...(o.bubbles ?? [])] };
	api.on('GET /me/azit', (_call, a) => {
		const r = a.meAzit();
		const named = a.ownerNickname !== null;
		return { ...r, body: { ...(r.body as Record<string, unknown>), bubbles: named ? [...store.bubbles] : [] } };
	});
	api.on('PUT /me/azit/bubbles', (call, a) => putBubbles(call, a, store));
	await seedDeviceKeys(page, [SHELF_KEY]);
	return { api, store };
}

/** 내 아지트를 열고 방 그림이 보일 때까지 */
export async function openMine(page: Page, o: MineOptions = {}): Promise<Mine> {
	const m = await prepareMine(page, o);
	await page.goto('/azit');
	await expect(myRoom(page)).toBeVisible();
	return m;
}

export const myRoom = (p: Page) => p.getByRole('img', { name: '내 아지트 방', exact: true });
export const myIcon = (p: Page) => p.getByRole('img', { name: '내 아이콘', exact: true });

/**
 * 12-21 #644 말풍선 편집 단추: 내 아지트 방 바닥 오른쪽 아래, 연필 아이콘 + 보이는 글자 "말풍선 편집", 접근 이름 정확히 "말풍선 편집".
 * 판 보통 × 불러오기 받음 × 닉네임 있음이면 목록 빔·하나·여럿 모두 있다(flows 11 "말풍선 단추 자리 (12-21 #644)").
 */
export const editButton = (p: Page) => p.getByRole('button', { name: COPY.editBubble, exact: true });
/**
 * 옛 말풍선 단추(#552 안내 말풍선 "말풍선 쓰기", 연필 배지 말풍선 "말풍선 고치기. 지금 …"). 12-21 #644로 내 아지트 말풍선은
 * 단추가 아니라 글이다. 이 단추는 어디에도 없어야 한다
 */
export const oldBubbleButton = (p: Page) =>
	p.getByRole('button', { name: new RegExp(`^(${COPY.oldGuideButton}$|${COPY.oldEditButtonPrefix})`) });

/** 보이는 말풍선 글(text) 상자의 가운데 */
export async function bubbleCenter(page: Page, text: string): Promise<{ x: number; y: number }> {
	const [shown] = await shownTexts(page, [text]);
	if (!shown) throw new Error(`"${text}"가 보이지 않는다`);
	return { x: shown.box.x + shown.box.width / 2, y: shown.box.y + shown.box.height / 2 };
}

/** 보이는 말풍선 글을 마우스로 누른다(12-21 #644: 말풍선은 단추가 아니라 역할로 찾지 않는다). 누른 뒤 마우스를 멀리 둔다 */
export async function clickBubble(page: Page, text: string): Promise<void> {
	const c = await bubbleCenter(page, text);
	await page.mouse.click(c.x, c.y);
	await page.mouse.move(1, 1);
}

export type Box = { x: number; y: number; width: number; height: number };

/** 글꼴이 다 들어올 때까지. 글꼴이 바뀌면(font-display: swap) 글자 폭이 달라져 자리가 옮겨진다 */
export const fontsReady = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined));

/**
 * 견줄 상자들을 글꼴이 준비된 뒤 한 번의 evaluate로 함께 잰다(#755). boundingBox를 하나씩 부르면 두 잼 사이에 글꼴이 들어와
 * 서로 다른 배치의 자리를 견주게 된다.
 */
export async function boxesOf<K extends string>(page: Page, targets: Record<K, Locator>): Promise<Record<K, Box>> {
	const names = Object.keys(targets) as K[];
	const handles = await Promise.all(names.map((k) => targets[k].elementHandle()));
	const boxes = await page.evaluate(async (els) => {
		await document.fonts.ready;
		return els.map((el) => {
			if (!el?.isConnected) return null;
			const r = el.getBoundingClientRect();
			return r.width > 0 && r.height > 0 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
		});
	}, handles);
	const out = {} as Record<K, Box>;
	names.forEach((k, i) => {
		const b = boxes[i];
		if (!b) throw new Error(`${k} 상자가 없다`);
		out[k] = b;
	});
	return out;
}

export const PUT_KEY = 'PUT /me/azit/bubbles';

// ----- 남의 아지트 -----

export interface Visit {
	api: VisitApi;
	store: BubbleStore;
}

/** 남의 아지트(가람) 가짜 서버를 깐다. 주소는 열지 않는다. 200 응답 끝에 가람의 말풍선 목록(페이지와 상관없이 전부) */
export async function prepareVisit(page: Page, bubbles: string[]): Promise<Visit> {
	const api = await installVisitApi(page, { loggedIn: true, ...visitWorld() });
	const store: BubbleStore = { bubbles: [...bubbles] };
	api.on('GET /azits/{nickname}', (call, a) => {
		const r = a.defaultReply(call);
		if (r.status !== 200) return r;
		return { ...r, body: { ...(r.body as Record<string, unknown>), bubbles: [...store.bubbles] } };
	});
	api.on('GET /me/azit', () => ({
		status: 200,
		body: { nickname: '털실', icon: null, keepsakes: [], bubbles: ['내 말풍선은 남의 방에 없다'] }
	}));
	return { api, store };
}

export const ownerRoom = (p: Page, nickname = O) =>
	p.getByRole('img', { name: `${nickname}의 아지트 방`, exact: true });

export async function openVisit(page: Page, bubbles: string[]): Promise<Visit> {
	const v = await prepareVisit(page, bubbles);
	await page.goto(roomPath(O));
	await expect(ownerRoom(page)).toBeVisible();
	return v;
}

// ----- 쓰기 시트 -----

export const sheet = (p: Page) => p.getByRole('dialog', { name: COPY.sheetTitle, exact: true });
export const field = (s: Locator, i: number) => s.getByRole('textbox', { name: fieldName(i), exact: true });
export const fields = (s: Locator) => s.getByRole('textbox');
export const removeButton = (s: Locator, i: number) => s.getByRole('button', { name: removeName(i), exact: true });
export const moveButton = (s: Locator, i: number) => s.getByRole('button', { name: moveName(i), exact: true });
/** ≡ 단추 모두(이름이 "… 말풍선 옮기기"이거나 들렸을 때 "… 들었어요"로 시작) */
export const moveButtons = (s: Locator) => s.getByRole('button', { name: /말풍선 옮기기$|말풍선을 들었어요/ });
export const removeButtons = (s: Locator) => s.getByRole('button', { name: /말풍선 지우기$/ });
export const addButton = (s: Locator) => s.getByRole('button', { name: COPY.add });
export const saveButton = (s: Locator) => s.getByRole('button', { name: COPY.save, exact: true });
export const closeButton = (s: Locator) => s.getByRole('button', { name: COPY.close, exact: true });
/** 칸 아래 "12/20" 숫자들(위에서 아래) */
export const counters = (s: Locator) => s.getByText(/^\d+\/20$/);

/** 시트 칸의 값(위에서 아래) */
export async function fieldValues(s: Locator): Promise<string[]> {
	const n = await fields(s).count();
	const out: string[] = [];
	for (let i = 0; i < n; i += 1) out.push(await fields(s).nth(i).inputValue());
	return out;
}

// ----- 보이는 말풍선 글 -----

export interface Shown {
	text: string;
	box: { x: number; y: number; width: number; height: number };
}

/**
 * 후보 글 중 지금 화면에 정말 보이는 것. 글이 정확히 그 글인 가장 안쪽 요소가 8×8 이상, 화면 안, visibility·display가 보이고,
 * 조상까지 곱한 opacity가 0.5 이상, 가운데 점에서 elementFromPoint가 그 요소(또는 자손)를 맞힐 때 보인다고 본다.
 * 화면 읽기용 숨은 글(1px 잘림)은 여기서 보이지 않는다. 바뀌는 동안(페이드 0.3초) 둘이 함께 보일 수 있다.
 */
export async function shownTexts(page: Page, candidates: readonly string[]): Promise<Shown[]> {
	return page.evaluate((cands) => {
		const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
		const out: { text: string; box: { x: number; y: number; width: number; height: number } }[] = [];
		const all = Array.from(document.querySelectorAll<HTMLElement>('body *'));
		for (const c of cands) {
			const els = all.filter(
				(el) => norm(el.textContent) === c && !Array.from(el.children).some((ch) => norm(ch.textContent) === c)
			);
			for (const el of els) {
				const r = el.getBoundingClientRect();
				if (r.width < 8 || r.height < 8) continue;
				if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) continue;
				let opacity = 1;
				let hidden = false;
				for (let n: HTMLElement | null = el; n; n = n.parentElement) {
					const cs = getComputedStyle(n);
					if (cs.visibility === 'hidden' || cs.display === 'none') hidden = true;
					opacity *= Number(cs.opacity);
				}
				if (hidden || opacity < 0.5) continue;
				const touched = [el, ...Array.from(el.querySelectorAll<HTMLElement>('*'))];
				const saved = touched.map((n) => n.style.pointerEvents);
				for (const n of touched) n.style.pointerEvents = 'auto';
				const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
				const y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
				const hit = document.elementFromPoint(x, y);
				touched.forEach((n, i) => (n.style.pointerEvents = saved[i] ?? ''));
				if (hit && (hit === el || el.contains(hit))) {
					out.push({ text: c, box: { x: r.left, y: r.top, width: r.width, height: r.height } });
					break;
				}
			}
		}
		return out;
	}, candidates);
}

const shownNames = async (page: Page, cands: readonly string[]) => (await shownTexts(page, cands)).map((s) => s.text);

/** 후보 중 정확히 이것(null이면 아무것도)만 보일 때까지 기다린다(페이드가 끝날 때까지) */
export async function expectShown(page: Page, cands: readonly string[], expected: string | null, why = ''): Promise<void> {
	await expect
		.poll(() => shownNames(page, cands), {
			timeout: 5_000,
			message: `${why} 보이는 말풍선 글이 ${expected === null ? '없어야' : `"${expected}" 하나여야`} 한다`
		})
		.toEqual(expected === null ? [] : [expected]);
}

/**
 * 후보 중 처음 보이는 글이 이것이어야 한다. 아무것도 안 보이는 동안(불러오는 중·페이드 시작)은 기다리고,
 * 무엇이 처음 보이면 그때 바로 판정한다. expectShown은 5초까지 기다려 4초 뒤 바뀐 글도 받아 버리므로 첫 글의 자리를 못 고정한다.
 * 주소를 열거나 목록이 바뀐 직후(4초가 지나기 전)에 부른다.
 */
export async function expectFirstShown(page: Page, cands: readonly string[], expected: string, why = ''): Promise<void> {
	const end = Date.now() + 5_000;
	let seen: string[] = [];
	while (Date.now() < end) {
		seen = await shownNames(page, cands);
		if (seen.length > 0) break;
		await new Promise((r) => setTimeout(r, 30));
	}
	expect(seen, `${why} 처음 보이는 말풍선 글이 "${expected}" 하나여야 한다`).toEqual([expected]);
}

/** ms(실제 시간) 동안 후보 중 이것만 보이고 바뀌지 않는다. 가짜 시계를 이미 넘긴 뒤 화면이 따라오는지 확인한다 */
export async function expectStays(page: Page, cands: readonly string[], expected: string | null, why = '', ms = 900) {
	await expectShown(page, cands, expected, why);
	const end = Date.now() + ms;
	while (Date.now() < end) {
		expect(await shownNames(page, cands), `${why} 말풍선 글이 바뀌었다`).toEqual(expected === null ? [] : [expected]);
		// 페이지 시계가 멈춰 있어 페이지 안 타이머(rAF·setTimeout)로 기다리면 끝나지 않는다. 테스트 쪽 실제 시간으로 기다린다
		await new Promise((r) => setTimeout(r, 50));
	}
}

// ----- 시계(도는 것 재기) -----

/**
 * 페이지 시계를 지금 자리에서 멈춘다(installApi가 이미 시계를 깔았다). 이 뒤로는 tick이 타이머를 돌린다.
 * 첫 글이 보인 직후에 부른다. 화면이 4초 타이머를 건 때와 멈춘 때의 차이는 0.4초보다 작다고 본다.
 */
export async function freezeClock(page: Page): Promise<void> {
	// 페이지 시각을 읽은 뒤 pauseAt까지 10ms가 넘게 지나면(느린 CI WebKit) "Cannot fast-forward to the past"가 난다.
	// 여유를 늘리지 않고(첫 Ticker step의 0.4초 여유를 지킨다) 시각을 다시 읽어 다시 시도한다
	for (let attempt = 1; ; attempt += 1) {
		const now = await page.evaluate(() => Date.now());
		try {
			await page.clock.pauseAt(now + 10);
			return;
		} catch (e) {
			if (attempt >= 8 || !/to the past/i.test(String(e))) throw e;
		}
	}
}

/** 도는 시계: 처음 한 번은 4초 + 0.4초(바뀜 0.3초 여유), 그다음은 4초씩 */
export class Ticker {
	private first = true;
	constructor(private readonly page: Page) {}
	async step(n = 1): Promise<void> {
		for (let i = 0; i < n; i += 1) {
			await this.page.clock.runFor(this.first ? STEP_MS + 400 : STEP_MS);
			this.first = false;
		}
	}
}

/** 처음 보이는 글이 sequence[0]인지 본 뒤(expectFirstShown) 시계를 멈추고 4초씩 넘기며 보이는 글을 차례로 확인한다 */
export async function expectRotation(page: Page, cands: readonly string[], sequence: readonly string[]): Promise<Ticker> {
	const [first, ...rest] = sequence;
	if (first === undefined) throw new Error('sequence가 비었다');
	await expectFirstShown(page, cands, first, '처음');
	await expectShown(page, cands, first, '처음');
	await freezeClock(page);
	const t = new Ticker(page);
	for (const [i, next] of rest.entries()) {
		await t.step();
		await expectShown(page, cands, next, `${i + 1}번째 4초 뒤`);
	}
	return t;
}

/** 요청들 중 PUT /me/azit/bubbles의 본문 bubbles */
export function putBodies(api: MineApi): unknown[] {
	return api.callsTo(PUT_KEY).map((c) => c.body);
}

/**
 * 화면 읽기 프로그램이 읽는 글의 근사: aria-hidden·display none·visibility hidden 밖의 글 마디를 문서 차례로 잇는다.
 * 남의 방의 "숨은 글"(시안: 화면 읽기용 숨은 글)은 글 마디로 둔다고 본다(README "모호한 점").
 */
export async function readableText(page: Page): Promise<string> {
	return page.evaluate(() => {
		const parts: string[] = [];
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			const el = n.parentElement;
			if (!el) continue;
			if (el.closest('[aria-hidden="true"], script, style, template')) continue;
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden') continue;
			const t = (n.textContent ?? '').trim();
			if (t) parts.push(t);
		}
		return parts.join('\n');
	});
}

/** 글 a 안에서 겹치지 않게 센 b의 수 */
export const occurrences = (a: string, b: string) => (b === '' ? 0 : a.split(b).length - 1);

/** 말풍선 글을 품은 요소와 그 조상 중 aria-live(off 아님)·role=status/log/alert/marquee/timer가 있는 것 */
export async function liveAround(page: Page, texts: readonly string[]): Promise<string[]> {
	return page.evaluate((ts) => {
		const out: string[] = [];
		const all = Array.from(document.querySelectorAll<HTMLElement>('body *'));
		for (const el of all) {
			const own = Array.from(el.childNodes)
				.filter((n) => n.nodeType === Node.TEXT_NODE)
				.map((n) => n.textContent ?? '')
				.join('');
			const label = el.getAttribute('aria-label') ?? '';
			if (!ts.some((t) => own.includes(t) || label.includes(t))) continue;
			for (let n: HTMLElement | null = el; n; n = n.parentElement) {
				const live = n.getAttribute('aria-live');
				const role = n.getAttribute('role') ?? '';
				if ((live !== null && live !== 'off') || ['status', 'log', 'alert', 'marquee', 'timer'].includes(role)) {
					out.push(`<${n.tagName.toLowerCase()} aria-live=${live} role=${role}>`);
				}
			}
		}
		return out;
	}, texts);
}

// ----- 멈춤(#593) -----

/** 내 아지트 멈춤 배지(⏸, 돌 때). copy 9절 */
export const pauseBadge = (p: Page) => p.getByRole('button', { name: COPY.pauseBadge, exact: true });
/** 내 아지트 멈춤 배지(▶, 배지 멈춤일 때). copy 9절 */
export const resumeBadge = (p: Page) => p.getByRole('button', { name: COPY.resumeBadge, exact: true });
/** 멈춤 배지(⏸·▶ 어느 쪽이든) */
export const anyBadge = (p: Page) =>
	p.getByRole('button', { name: new RegExp(`^(${COPY.pauseBadge}|${COPY.resumeBadge})$`) });
/** 남의 방 말풍선 단추(목록 여럿). 이름 "{닉네임}의 말풍선. 지금 {보이는 글}"(copy 10절) */
export const visitBubbleButton = (p: Page, nickname = O) =>
	p.getByRole('button', { name: new RegExp(`^${nickname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}의 말풍선\\. 지금 `) });

/** Tab을 눌러 target에 초점이 갈 때까지(최대 tries번). 가지 않으면 실패한다 */
export async function tabTo(page: Page, target: Locator, tries = 40): Promise<void> {
	for (let i = 0; i < tries; i += 1) {
		await page.keyboard.press('Tab');
		if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
	}
	throw new Error('Tab으로 초점이 가지 않았다');
}

/** 지금 초점을 가진 요소가 이 글을 품는지(글 또는 aria-label). body는 세지 않는다 */
export async function focusHolds(page: Page, text: string): Promise<boolean> {
	return page.evaluate((t) => {
		const el = document.activeElement;
		if (!el || el === document.body || el === document.documentElement) return false;
		return (el.textContent ?? '').includes(t) || (el.getAttribute('aria-label') ?? '').includes(t);
	}, text);
}

/**
 * 화면 읽기가 읽는 글의 근사(#593): aria-hidden·display none·visibility hidden 밖에서, aria-label이 있는 요소는 그 이름만 읽고
 * 안을 읽지 않는다(이름이 내용을 덮는다). 그 밖은 글 마디를 문서 차례로 잇는다.
 */
export async function spokenText(page: Page): Promise<string> {
	return page.evaluate(() => {
		const parts: string[] = [];
		const visit = (n: Node) => {
			if (n.nodeType === Node.TEXT_NODE) {
				const t = (n.textContent ?? '').trim();
				if (t) parts.push(t);
				return;
			}
			if (!(n instanceof Element)) return;
			if (['SCRIPT', 'STYLE', 'TEMPLATE'].includes(n.tagName)) return;
			if (n.getAttribute('aria-hidden') === 'true') return;
			const cs = getComputedStyle(n);
			if (cs.display === 'none' || cs.visibility === 'hidden') return;
			const label = n.getAttribute('aria-label');
			if (label !== null && label.trim() !== '') {
				parts.push(label.trim());
				return;
			}
			for (const c of Array.from(n.childNodes)) visit(c);
		};
		visit(document.body);
		return parts.join('\n');
	});
}

/** 설명: aria-description, 없으면 aria-describedby가 가리키는 글 */
export async function descriptionOf(target: Locator): Promise<string> {
	return target.evaluate((el) => {
		const own = el.getAttribute('aria-description');
		if (own !== null) return own.trim();
		const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
		return ids
			.map((id) => (document.getElementById(id)?.textContent ?? '').trim())
			.join(' ')
			.trim();
	});
}

/** 알림 자리(aria-live·role=status/alert/log)의 글 모두 */
export async function liveRegionText(page: Page): Promise<string> {
	return page.evaluate(() =>
		Array.from(
			document.querySelectorAll<HTMLElement>('[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]')
		)
			.map((n) => n.textContent ?? '')
			.join('|')
	);
}

/**
 * 실제 시간 ms 동안 measure()가 돌려준 세로 자리(px)의 최대 - 최소. 흔들림(2.4초 주기 위아래 3px)을 잰다.
 * 흔들리면 1px 이상, 서 있으면 0.5px 미만이라고 본다. 샘플이 8개 미만이면 실패한다.
 */
export async function verticalRange(measure: () => Promise<number | null>, ms = 2_700): Promise<number> {
	const ys: number[] = [];
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const y = await measure();
		if (y !== null) ys.push(y);
		await new Promise((r) => setTimeout(r, 40));
	}
	expect(ys.length, '자리를 잰 횟수').toBeGreaterThanOrEqual(8);
	return Math.max(...ys) - Math.min(...ys);
}

/** 보이는 말풍선 글(text)의 세로 흔들림 폭 */
export const textMotion = (page: Page, text: string, ms?: number) =>
	verticalRange(async () => (await shownTexts(page, [text]))[0]?.box.y ?? null, ms);

/** 요소의 세로 흔들림 폭 */
export const boxMotion = (target: Locator, ms?: number) =>
	verticalRange(async () => (await target.boundingBox())?.y ?? null, ms);

/** 기기 저장소(localStorage·sessionStorage)와 쿠키 */
export async function deviceState(page: Page): Promise<string> {
	return page.evaluate(() => {
		const dump = (s: Storage) =>
			Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')
				.sort()
				.map((k) => `${k}=${s.getItem(k)}`)
				.join(';');
		return `${dump(localStorage)}#${dump(sessionStorage)}#${document.cookie}`;
	});
}
