// 시즌 주인의 "질문 목록"(만들기 2단계·시즌 관리, 12-24 #737 안 A) 손잡이. 작성: test-designer, 2026-12-25.
// 명세: docs/design/flows/10-season-manage.md "질문 목록 (만들기 2단계·관리, 12-24 #737 안 A)"과 그 문구 표.
// 셀렉터는 역할·접근 가능한 이름·명세 문구만 쓴다. 가안 문구는 아래 COPY 한 곳에만 둔다(content-writer가 바꾸면 여기만 고친다).
import { expect, type Locator, type Page } from '@playwright/test';
import { installApi, q, type FakeApi, type SeedSeason, type Zone } from './fake-api';
import { manageRow, newSeasonEntry, setYearEndQuestions, toStep2 } from './helpers';

// --- 문구 ---
export const COPY = {
	/** 1 만들기 안내 한 줄(가안) */
	guideCreateTouch: '줄을 누르면 고칠 수 있어요. 밀면 빼고, 길게 눌러 끌면 순서를 바꿔요.',
	guideCreateMouse: '줄을 누르면 고치고, 옮기고, 뺄 수 있어요.',
	/** 2 관리 안내 한 줄(가안) */
	guideManageTouch: '줄을 누르면 고칠 수 있어요. 밀면 보관하거나 지우고, 길게 눌러 끌면 순서를 바꿔요.',
	guideManageMouse: '줄을 누르면 고치고, 옮기고, 보관하거나 지울 수 있어요.',
	guideManageLocked: '줄을 누르면 질문을 보관하거나 지울 수 있어요.',
	/** 3–5 까닭 한 줄(4는 가안) */
	lockedAnswered: '답이 달린 질문이라 글은 고칠 수 없어요.',
	lockedContributed: '함께하는 사람이 추가한 질문이라 글은 고칠 수 없어요.',
	lockedRevealed: '공개된 뒤라 고칠 수 없어요.',
	lockedClosed: '답 받기를 멈춘 시즌이라 고칠 수 없어요.',
	/** 6 보관 설명(닫힌·지난 시즌은 가안) */
	archiveOpen:
		'보관하면 마당과 질문 목록에서 빠지고, 새 답을 받지 않아요. 이미 남긴 답은 쓴 사람의 다이어리에 남아요. "다시 보이기"로 언제든 되돌릴 수 있어요.',
	archiveClosed:
		'보관하면 마당과 질문 목록에서 빠져요. 이미 남긴 답은 쓴 사람의 다이어리에 남아요. 지금은 다시 보이게 할 수 없어요.',
	/** 8 옮기기 단추(가안) */
	up: '위로 옮기기',
	down: '아래로 옮기기',
	/** 9 옮김 알림 */
	moved: (text: string, from: number, to: number) => `${text}: ${from}번째에서 ${to}번째로 옮겼어요.`,
	/** 10 옮기기 실패(가안) */
	moveFailed: '순서를 바꾸지 못했어요. 잠시 뒤에 다시 해 주세요.',
	deleteTitle: '이 질문을 지울까요?',
	deleteAnswered: '이 질문에 남긴 답은 쓴 사람의 다이어리에만 남아요. 지우면 되돌릴 수 없어요.',
	deleteUnanswered: '지우면 되돌릴 수 없어요.',
	discardTitle: '고친 내용을 버릴까요?',
	discardLine: '쓴 글은 사라져요.',
	lastTitle: '마지막 질문은 뺄 수 없어요',
	saveFailed: '저장하지 못했어요. 쓴 글은 그대로 있어요. 잠시 뒤에 다시 해 주세요.',
	/** 16 더하기 줄의 읽는 이름 */
	addRow: (zone: Zone) => `${ZONE_NAME[zone]}에 질문 추가하기`,
	/** 17 더한 뒤 스크린리더 알림 */
	added: '질문을 추가했어요',
	removed: '질문을 뺐어요',
	archived: '질문을 보관했어요',
	deleted: '질문을 지웠어요',
	/** 20 [추가하기]가 공개·닫힘으로 거절됨 */
	addRefused: '지금은 질문을 추가할 수 없어요.',
	quitTitle: '시즌 만들기를 그만둘까요?',
	stale: '지금은 바꿀 수 없어요. 화면을 다시 열어 주세요.',
	onlyAnswer: '이 질문에만 답을 남긴 사람이 있어요.',
	thirty: '질문은 30개까지 둘 수 있어요. 하나를 빼면 다시 추가할 수 있어요.',
	thirtyUndoManage: '질문이 30개라, 하나를 빼야 다시 보이게 할 수 있어요.',
	emptyQuestion: '질문을 적어 주세요.'
} as const;
export const ZONE_NAME: Record<Zone, string> = { past: '지난날', present: '오늘', future: '다가올 날' };
export const ZONES: readonly Zone[] = ['past', 'present', 'future'];

/** 컴퓨터: 마우스와 큰 창 */
export const DESKTOP = { viewport: { width: 1280, height: 800 }, hasTouch: false } as const;
export const REVEALED_AT = '2026-12-01T19:00:00+09:00';
/** 공개일이 오래돼 지난 시즌으로 넘어간 시즌(전환 14일) */
export const PAST_REVEAL_AT = '2026-11-01T19:00:00+09:00';

// --- 시험 데이터: 만들기와 관리가 같은 글과 차례를 쓴다 ---
export const A = q('지난날 첫 질문은?', 'past');
/** 관리에서는 답이 달렸다 */
export const B = q('지난날 둘째 질문은?', 'past', { has_answers: true });
export const C = q('지난날 셋째 질문은?', 'past');
export const D = q('오늘 첫 질문은?', 'present');
export const E = q('오늘 둘째 질문은?', 'present');
/** 관리에서는 함께하는 사람이 보탰다(답 없음). 구역에 하나뿐이다 */
export const F = q('하나뿐인 다가올 날 질문은?', 'future', { added_by_nickname: '귤껍질' });
/** 관리에서만 있다: 보관한 질문 */
export const G = q('보관한 지난날 질문은?', 'past', { archived: true });
export const ALL = [A, B, C, D, E, F].map((x) => x.text);

export type Where = 'create' | 'manage';
export const WHERE: readonly Where[] = ['create', 'manage'];

/** 만들기 2단계를 A–F로 연다 */
export async function openCreate(page: Page, questions = [A, B, C, D, E, F]): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true });
	setYearEndQuestions(
		api,
		questions.map((x) => ({ text: x.text, zone: x.zone ?? 'present' }))
	);
	await toStep2(page, '연말 회고');
	return api;
}

export const manageHeading = (p: Page) => p.getByRole('heading', { name: '시즌 관리' });
export const listHeading = (p: Page) => p.getByRole('heading', { name: '질문 목록', exact: true });

/** 시즌 관리의 질문 목록을 A–G로 연다(기본: 공개 전 열린 시즌) */
export async function openManage(page: Page, seed: SeedSeason = {}): Promise<FakeApi> {
	const api = await installApi(page, {
		loggedIn: true,
		seasons: [{ others: ['귤껍질'], questions: [A, B, C, G, D, E, F].map((x) => ({ ...x })), ...seed }]
	});
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expect(manageHeading(page)).toBeVisible();
	await manageRow(page, '질문').click();
	await expect(listHeading(page)).toBeVisible();
	return api;
}

export const open = (page: Page, where: Where): Promise<FakeApi> =>
	where === 'create' ? openCreate(page) : openManage(page);

// --- 줄 ---
/** 닫힌 줄: 줄 전체가 "{질문 글}, 열기" 단추 하나다 */
export const row = (p: Page, text: string) => p.getByRole('button', { name: `${text}, 열기`, exact: true });
/** 시트 안이 아닌 것만(목록의 단추와 확인 시트의 단추는 이름이 같을 수 있다) */
const OUTSIDE = ':not(dialog *):not([role="dialog"] *):not([role="alertdialog"] *)';
export const inList = (p: Page, name: string | RegExp) =>
	p.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).and(p.locator(OUTSIDE));
/** 밀린 줄의 단추. 밀리지 않은 동안에는 접근성 트리에 없다(시험 37) */
export const swiped = (p: Page, text: string, name: '빼기' | '지우기' | '보관하기') =>
	inList(p, `${text} ${name}`);
export const anySwiped = (p: Page) => p.getByRole('button', { name: /\s(빼기|지우기|보관하기)$/ }).and(p.locator(OUTSIDE));
/** Tab으로 지나는 곳의 읽는 이름을 from부터 n개 모은다 */
export async function tabStops(page: Page, key: string, n: number): Promise<string[]> {
	const out: string[] = [];
	for (let i = 0; i < n; i += 1) {
		await page.keyboard.press(key);
		out.push(
			await page.evaluate(() => {
				const a = document.activeElement;
				return (a?.getAttribute('aria-label') ?? a?.textContent ?? '').trim();
			})
		);
	}
	return out;
}
/** 열린 줄의 글 칸(잠겨서 읽기만 하는 칸도) */
const anyField = (p: Page) => p.locator('textarea').and(p.locator(OUTSIDE));
/** 질문이 목록에 남아 있다: 닫힌 줄이거나 열린 줄이다 */
export const expectKept = async (p: Page, text: string) => {
	await expect
		.poll(async () => {
			if ((await row(p, text).count()) === 1) return true;
			const open = await anyField(p).evaluateAll((els) => els.map((el) => (el as HTMLTextAreaElement).value));
			return open.includes(text) || (await p.getByText(text, { exact: true }).count()) > 0;
		})
		.toBe(true);
};
/** 열린 글 칸. 한 화면에 하나다(고칠 수 없는 칸은 세지 않는다) */
export const field = (p: Page) => p.locator('textarea:not([readonly]):not([disabled])').and(p.locator(OUTSIDE));
export const zoneRadio = (p: Page, zone: Zone) => p.getByRole('radio', { name: ZONE_NAME[zone], exact: true });
export const fold = (p: Page) => inList(p, '접기');
export const save = (p: Page) => inList(p, '저장');
export const addRow = (p: Page, zone: Zone) => p.getByRole('button', { name: COPY.addRow(zone), exact: true });
export const addRows = (p: Page) => p.getByRole('button', { name: /에 질문 추가하기$/ });
export const addButton = (p: Page) => inList(p, '추가하기');
export const undo = (p: Page) => p.getByRole('button', { name: '되돌리기', exact: true });
export const showAgain = (p: Page) => p.getByRole('button', { name: /다시 보이기/ });

export async function openRow(page: Page, text: string): Promise<void> {
	await row(page, text).click();
	await expect(fold(page)).toBeVisible();
}
export async function openAdd(page: Page, zone: Zone): Promise<void> {
	await addRow(page, zone).click();
	await expect(field(page)).toBeVisible();
}

/** 브라우저 뒤로. 막힌 이동도 있으므로 이동이 끝나기를 기다리지 않는다 */
export const browserBack = (p: Page) => p.evaluate(() => history.back());

/** 앱 안의 이동: 화면에 링크를 하나 두고 누른다(어느 화면에 어떤 링크가 있는지에 기대지 않는다) */
export async function followLink(page: Page, path: string): Promise<void> {
	await page.evaluate((href) => {
		const a = document.createElement('a');
		a.href = href;
		document.body.append(a);
		a.click();
		a.remove();
	}, path);
	await expect.poll(() => new URL(page.url()).pathname).toBe(path);
}
/**
 * 방문 기록을 /seasons → /azit → target → /more → /diary로 만들고 target으로 돌아와 선다.
 * 뒤로 두 칸은 /seasons, 앞으로는 /more다. /diary가 있어야 앞으로 간 것과 새로 간 것(뒤 칸이 지워짐)이 갈린다
 */
export async function standInHistory(page: Page, target: string): Promise<void> {
	await page.goto('/seasons');
	// 앱이 켜진 뒤에 누른다. 그 전에 누르면 문서를 새로 열어 앱 안의 이동이 아니다
	await expect(newSeasonEntry(page).first()).toBeVisible();
	await page.evaluate(() => ((window as unknown as { __same: boolean }).__same = true));
	await followLink(page, '/azit');
	await followLink(page, target);
	await followLink(page, '/more');
	await followLink(page, '/diary');
	await page.evaluate(() => history.go(-2));
	await expect.poll(() => new URL(page.url()).pathname).toBe(target);
	expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same), '문서가 하나다').toBe(true);
}
/**
 * 저장하지 않은 글이 있는 채 브라우저로 떠난다: 버리기 확인 → 가려던 바로 그 칸에 선다. 방문 기록에 새 칸이 생기지 않는다
 */
export async function expectExactHistoryMove(page: Page, way: 'back_two' | 'forward', target: string) {
	const path = () => new URL(page.url()).pathname;
	const length = () => page.evaluate(() => history.length);
	const go = (n: number) => page.evaluate((d) => history.go(d), n);
	const before = await length();
	await go(way === 'back_two' ? -2 : 1);
	await inSheet(sheet(page, COPY.discardTitle), '버리기').click();
	await expect.poll(path).toBe(way === 'back_two' ? '/seasons' : '/more');
	await expect(anySheet(page)).toHaveCount(0);
	expect(await length(), '방문 기록이 늘거나 줄지 않는다').toBe(before);
	// 옆 칸이 그대로다: 새 주소로 간 것이 아니라 그 칸으로 옮겨 섰다
	await go(way === 'back_two' ? 1 : -1);
	await expect.poll(path).toBe(way === 'back_two' ? '/azit' : target);
}

// --- 시트와 알림 ---
export const sheet = (p: Page, title: string) =>
	p.getByRole('dialog', { name: title }).or(p.getByRole('alertdialog', { name: title }));
export const inSheet = (s: Locator, name: string) => s.getByRole('button', { name, exact: true });
export const anySheet = (p: Page) => p.getByRole('dialog').or(p.getByRole('alertdialog'));
export const toast = (p: Page, text: string) =>
	p.getByRole('status').or(p.getByRole('alert')).filter({ hasText: text });
/** 칸 아래 오류 한 줄 */
export const alertLine = (p: Page) => p.getByRole('alert').filter({ hasText: /\S/ });

// --- 요청 ---
export const patches = (api: FakeApi) => api.callsTo('PATCH /seasons/{id}/questions/{qid}');
export const deletes = (api: FakeApi) => api.callsTo('DELETE /seasons/{id}/questions/{qid}');
export const adds = (api: FakeApi) => api.callsTo('POST /seasons/{id}/questions');
export const writes = (api: FakeApi) => api.calls.filter((c) => c.method !== 'GET' && c.path.includes('/questions'));
export const bodies = (calls: { body: unknown }[]) => calls.map((c) => c.body);
/** 가짜 서버가 저장한 보이는 공개 전 질문 차례 */
export const savedOrder = (api: FakeApi) =>
	api.season.questions.filter((x) => x.answer_phase === 'before_reveal' && !x.archived).map((x) => x.text);

// --- 화면의 차례와 자리 ---
/** 화면의 줄 차례(위 → 아래). 열린 줄은 글 칸의 값으로 찾는다: 그 줄의 지금 글을 넘긴다 */
export async function shownOrder(page: Page, texts: string[]): Promise<string[]> {
	const out: { t: string; y: number }[] = [];
	for (const t of texts) {
		const closed = row(page, t);
		const plain = page.getByText(t, { exact: true });
		let box = (await closed.count()) === 1 ? await closed.boundingBox() : null;
		if (!box && (await anyField(page).count()) === 1 && (await anyField(page).inputValue()) === t) {
			box = await anyField(page).boundingBox();
		}
		if (!box && (await plain.count()) > 0) box = await plain.first().boundingBox();
		if (!box) return [];
		out.push({ t, y: box.y });
	}
	return out.sort((a, b) => a.y - b.y).map((x) => x.t);
}
export const expectOrder = (page: Page, texts: string[], message?: string) =>
	expect.poll(() => shownOrder(page, texts), { message }).toEqual(texts);

export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}
export async function boxOf(l: Locator): Promise<Box> {
	const b = await l.boundingBox();
	if (!b) throw new Error('상자가 없다');
	return b;
}
/** 움직임(시트가 올라옴, 밀린 줄이 자리를 잡음)이 끝난 상자: 잇단 두 화면에서 같을 때까지 */
export async function restingBox(page: Page, l: Locator): Promise<Box> {
	let last = '';
	await expect
		.poll(async () => {
			const before = last;
			last = JSON.stringify(await l.boundingBox());
			await frames(page, 3);
			return last !== 'null' && last === before;
		})
		.toBe(true);
	return boxOf(l);
}
/**
 * 화면 가운데에 놓고 스크롤이 멈춘 뒤의 상자. 좌표로 누르는 도우미는 모두 이것으로 잰다. scrollIntoViewIfNeeded는
 * 붙박이 머리 띠나 아래 고정 버튼에 가린 줄도 "보인다"고 보고 움직이지 않아, 누름이 그 띠에 떨어진다(#778, 360폭)
 */
export async function centered(page: Page, l: Locator): Promise<Box> {
	await l.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
	return restingBox(page, l);
}
/** 화면이 n번 그려질 때까지(앞 누름의 일이 화면에 다 나타난 뒤 "없음"을 본다) */
export const frames = (page: Page, n = 10) =>
	page.evaluate(
		(count) =>
			new Promise<void>((done) => {
				const step = (left: number) => (left === 0 ? done() : requestAnimationFrame(() => step(left - 1)));
				step(count);
			}),
		n
	);

/** 끝이 있는 움직임(전환·애니메이션)이 모두 끝날 때까지. 시간이 아니라 브라우저의 상태로 기다린다 */
export const motionDone = (page: Page) =>
	expect
		.poll(() =>
			page.evaluate(
				() =>
					document
						.getAnimations()
						.filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().endTime) !== Infinity).length
			)
		)
		.toBe(0);
/**
 * 화면이 그려질 때마다 닫힌 줄 first가 second보다 위에 있는지 적는다. 돌려준 함수를 부르면 멈추고 적은 것을 준다.
 * 잠깐 원래 자리로 갔다가 돌아오는 것은 앞뒤만 보면 놓친다
 */
export async function watchAbove(page: Page, first: string, second: string): Promise<() => Promise<boolean[]>> {
	await page.evaluate(
		([a, b]) => {
			const w = window as unknown as { __above: boolean[]; __watch: boolean };
			w.__above = [];
			w.__watch = true;
			const top = (text: string | undefined) =>
				Array.from(document.querySelectorAll('button'))
					.find((el) => (el.getAttribute('aria-label') ?? el.textContent).trim() === `${text}, 열기`)
					?.getBoundingClientRect().top;
			const step = () => {
				const [x, y] = [top(a), top(b)];
				if (x !== undefined && y !== undefined) w.__above.push(x < y);
				if (w.__watch) requestAnimationFrame(step);
			};
			step();
		},
		[first, second]
	);
	return () =>
		page.evaluate(() => {
			const w = window as unknown as { __above: boolean[]; __watch: boolean };
			w.__watch = false;
			return w.__above;
		});
}

// --- 손가락(Chromium CDP 터치). 기다림은 몸짓 자체다 ---
/** 길게 누름 문턱 400ms(명세)를 넉넉히 넘긴 누름 */
export const LONG = 700;
export interface Touch {
	/** 줄 안에서 누르는 자리(폭의 비율, 기본 가운데) */
	at?: number;
	/** 움직이기 전에 누르고 있는 시간 */
	holdMs?: number;
	/** 끝 자리(화면 좌표). 없으면 움직이지 않는다 */
	to?: { x?: number; y?: number };
	/** 떼지 않고 끊는다(전화가 옴 등) */
	cancel?: boolean;
}
export async function touch(page: Page, target: Locator, o: Touch = {}): Promise<void> {
	const b = await centered(page, target);
	const x = b.x + b.width * (o.at ?? 0.5);
	const y = b.y + b.height / 2;
	const end = { x: o.to?.x ?? x, y: o.to?.y ?? y };
	const cdp = await page.context().newCDPSession(page);
	const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', at?: { x: number; y: number }) =>
		cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
	await send('touchStart', { x, y });
	if (o.holdMs) await page.waitForTimeout(o.holdMs);
	if (o.to) {
		for (let i = 1; i <= 16; i += 1) {
			await send('touchMove', { x: x + ((end.x - x) * i) / 16, y: y + ((end.y - y) * i) / 16 });
		}
	}
	await send(o.cancel ? 'touchCancel' : 'touchEnd');
	await cdp.detach();
}
/**
 * 첫 손가락으로 줄 first를 들고, 그대로 둔 채 둘째 손가락으로 다른 줄에 kind를 한다. 둘째를 떼고 between을 부른 뒤
 * 첫째를 마저 끌어 놓는다
 */
export async function twoFingerDrag(
	page: Page,
	first: { text: string; after: string },
	second: { text: string; kind: 'long_press_and_drag' | 'swipe' | 'tap' },
	between: () => Promise<void>
): Promise<void> {
	const [a, to, b] = [
		await centered(page, row(page, first.text)),
		await boxOf(row(page, first.after)),
		await boxOf(row(page, second.text))
	];
	const cdp = await page.context().newCDPSession(page);
	const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) =>
		cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
	const y0 = a.y + a.height / 2;
	const p1 = (part: number) => ({ id: 1, x: a.x + a.width / 2, y: y0 + (to.y + to.height * 0.85 - y0) * part });
	const p2 = (part: number) => ({
		id: 2,
		x: b.x + b.width * (second.kind === 'swipe' ? 0.85 - 0.7 * part : 0.5),
		y: b.y + b.height * (second.kind === 'long_press_and_drag' ? 0.5 + 1.3 * part : 0.5)
	});
	await send('touchStart', [p1(0)]);
	await page.waitForTimeout(LONG);
	for (let i = 1; i <= 4; i += 1) await send('touchMove', [p1(i / 16)]);
	await send('touchStart', [p1(0.25), p2(0)]);
	if (second.kind === 'long_press_and_drag') await page.waitForTimeout(LONG);
	if (second.kind !== 'tap') for (let i = 1; i <= 16; i += 1) await send('touchMove', [p1(0.25), p2(i / 16)]);
	// 떼는 점을 적는다. 프로토콜 문서와 달리 Chromium은 touchEnd에 적은 점을 뗀다(포인터 기록으로 확인, 12-25).
	// 남는 점을 적으면 첫 손가락이 떨어지고, touchMove에서 점을 빼면 아무것도 떨어지지 않는다
	await send('touchEnd', [p2(1)]);
	await between();
	for (let i = 5; i <= 16; i += 1) await send('touchMove', [p1(i / 16)]);
	await send('touchEnd', []);
	await cdp.detach();
}
/**
 * 민 줄이 자리를 잡을 때까지. 손을 뗀 바로 뒤의 누름은 브라우저가 click으로 치지 않는다(Linux Chromium: 65ms 뒤의 누름은
 * pointerdown·up만 온다, #778). 먼저 두 번 그리게 두어 되돌아가는 움직임이 시작된 뒤에 잰다
 */
export async function swipeSettled(page: Page): Promise<void> {
	await frames(page, 2);
	await motionDone(page);
}
/** 줄을 왼쪽으로 민다. part는 줄 폭에 대한 비율(0.25 = 단추가 드러난 채 머묾, 0.7 = 절반을 넘김) */
export async function swipe(page: Page, text: string, part: number): Promise<void> {
	const b = await centered(page, row(page, text));
	const x = b.x + b.width * 0.85;
	await touch(page, row(page, text), { at: 0.85, to: { x: Math.max(2, x - b.width * part) } });
	await swipeSettled(page);
}
/** 길게 눌러 들고 목표 줄의 아래쪽 끝(after) 또는 위쪽 끝(before)까지 끌어 놓는다 */
export async function drag(page: Page, text: string, side: 'before' | 'after', target: string, o: Touch = {}) {
	// 든 줄을 먼저 가운데에 놓고 목표를 잰다. 목표를 먼저 재면 스크롤된 만큼 어긋난다
	await centered(page, row(page, text));
	const t = await boxOf(row(page, target));
	const y = side === 'after' ? t.y + t.height * 0.85 : t.y + t.height * 0.15;
	await touch(page, row(page, text), { holdMs: LONG, ...o, to: { y } });
}
/** 마우스로 줄을 누른 채(holdMs) (dx, dy)만큼 끌어 놓는다 */
export async function mouseDrag(page: Page, text: string, d: { dx?: number; dy?: number; holdMs?: number }) {
	const b = await centered(page, row(page, text));
	const x = b.x + b.width / 2;
	const y = b.y + b.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	if (d.holdMs) await page.waitForTimeout(d.holdMs);
	await page.mouse.move(x + (d.dx ?? 0), y + (d.dy ?? 0), { steps: 16 });
	await page.mouse.up();
}
export const CHROMIUM_TOUCH = '손가락 몸짓은 Chromium CDP 터치로만 낸다';

/** Safari는 기본 설정에서 Tab이 단추를 건너뛴다. Option+Tab이 모든 단추를 지난다 */
export const tabKey = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
