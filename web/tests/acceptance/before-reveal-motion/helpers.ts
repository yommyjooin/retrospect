// 공개 전 마당의 움직임(#765)을 멈춘 시계로 여는 손잡이. 층·시계·사진은 ../feedback-714-scene/helpers.ts 것을 쓴다.
// 시간은 페이지 시계로만 옮긴다. 눈 두 겹은 Web Animations의 재생 상태로 본다(../feedback-737/living-snow.e2e.ts와 같다).
import { expect, type Locator, type Page } from '@playwright/test';
import { installApi as installOwner } from '../flow-04/fake-api';
import { installApi, type FakeApi, type FakeApiOptions } from '../flow-02/fake-api';
import { SAME_YEAR_BEFORE_REVEAL, YARD_PATH, paper, pinDeviceClock, questionSheet, tree } from '../flow-02/helpers';
import { BEFORE_REVEAL_NOW } from '../flow-01/helpers';
import {
	LIVING,
	NOTHING,
	drawnInside,
	forbiddenZones,
	livingHashes,
	only,
	pauseBeforeOpen,
	runUntil,
	runUntilVisible,
	shot,
	untilLivingChanges,
	viewportClip,
	type ZoneBox
} from '../feedback-714-scene/helpers';

export const SNOW = '[data-living-snow]';
export const OTHERS = ['몽글', '눈오리', '가람'];
/** 나까지 열 사람 */
export const NINE_OTHERS = [...OTHERS, '귤껍질', '솔잎', '가랑비', '도토리', '조약돌', '안개꽃'];
export const MINE = [{ question: 0, body: '뜨개질' }];

/** 칸 하나는 길어야 8초다. 첫 칸(1.5초)과 둘째 칸(6.5–9.5초)의 사건이 모두 끝나는 때 */
export const TWO_SLOTS = 15_000;
/** 쉼 하나가 끼어도 사건이 하나는 있는 길이 */
export const WATCH_MS = 45_000;
/** 그림이 서 있는지 보는 길이: 사건 칸 둘 이상 */
export const HOLD_MS = 20_000;

// ----- 사람 -----

export type Who = 'logged_out' | 'not_joined' | 'participant' | 'owner';
export const WHO: readonly Who[] = ['logged_out', 'not_joined', 'participant', 'owner'];

const OPTIONS: Record<Exclude<Who, 'owner'>, FakeApiOptions> = {
	logged_out: { loggedIn: false, nickname: null, others: OTHERS },
	not_joined: { others: OTHERS },
	participant: { mine: MINE, others: OTHERS }
};

/** 공개 전 마당을 멈춘 시계로 연다. 트리가 보인 때가 "마당이 보인 때" 근처다 */
export async function openFrozen(page: Page, o: FakeApiOptions, at: string = BEFORE_REVEAL_NOW): Promise<FakeApi> {
	await pinDeviceClock(page, at);
	const api = await installApi(page, { ...SAME_YEAR_BEFORE_REVEAL, ...o });
	await pauseBeforeOpen(page, Date.parse(at) + 1_000);
	await page.goto(YARD_PATH);
	await runUntilVisible(page, tree(page));
	return api;
}

export async function openAs(page: Page, who: Who): Promise<void> {
	if (who !== 'owner') {
		await openFrozen(page, OPTIONS[who]);
		return;
	}
	const api = await installOwner(page, { loggedIn: true, seasons: [{ others: OTHERS }] });
	await pauseBeforeOpen(page, Date.parse('2026-12-08T10:01:00+09:00'));
	await page.goto(`/i/${api.season.invite_code}`);
	await runUntilVisible(page, tree(page));
}

/** 화면이 뽑는 난수를 정한다. 씨앗을 Math.random에서 뽑든 crypto에서 뽑든 같은 n이면 같은 씨앗이다 */
export async function fixRandom(page: Page, n: number): Promise<void> {
	await page.addInitScript((seed) => {
		Math.random = () => (seed * 0.137 + 0.05) % 1;
		const fill = <T extends ArrayBufferView | null>(a: T): T => {
			if (a) {
				const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
				for (let i = 0; i < b.length; i += 1) b[i] = (seed * 37 + i * 11 + 5) % 256;
			}
			return a;
		};
		Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: fill });
	}, n);
}

// ----- 움직이나, 서 있나 -----

/** 눈 겹 안에서 재생 중인 애니메이션 수 */
export const snowRunning = (page: Page): Promise<number> =>
	page.evaluate(
		(sel) =>
			Array.from(document.querySelectorAll(sel))
				.flatMap((el) => el.getAnimations({ subtree: true }))
				.filter((a) => a.playState === 'running').length,
		SNOW
	);

/**
 * 눈의 재생·멈춤이 끝날 때까지 기다린다. playState는 멈춤을 부른 순간 paused가 되지만 그림은 다음 프레임까지 더 간다.
 * 그 끝은 애니메이션의 ready가 알린다. 사진을 찍기 전에 부른다
 */
export const snowSettled = (page: Page): Promise<void> =>
	page.evaluate(async (sel) => {
		const all = Array.from(document.querySelectorAll(sel)).flatMap((el) => el.getAnimations({ subtree: true }));
		await Promise.all(all.map((a) => a.ready));
	}, SNOW);

/** 사건과 눈이 서 있다: 사건 칸 둘이 지날 동안 그림이 같고 재생 중인 눈이 없다 */
export async function expectHeld(page: Page, why: string): Promise<void> {
	await expect(page.locator(SNOW), `${why}: 눈 겹은 남아 있다`).toHaveCount(2);
	await expect.poll(() => snowRunning(page), { message: `${why}: 눈이 선다` }).toBe(0);
	const hashes = await livingHashes(page, await viewportClip(page), HOLD_MS, 500);
	expect(new Set(hashes).size, `${why}: 사건 그림이 그대로`).toBe(1);
	expect(await snowRunning(page), `${why}: 눈이 계속 서 있다`).toBe(0);
}

/** 사건과 눈이 움직인다 */
export async function expectMoving(page: Page, why: string): Promise<void> {
	await expect.poll(() => snowRunning(page), { message: `${why}: 눈이 내린다` }).toBeGreaterThan(0);
	expect(await untilLivingChanges(page, await viewportClip(page), WATCH_MS), `${why}: 사건이 움직인다`).not.toBeNull();
}

/** 살아 있는 마당과 눈만 숨긴 화면(별 반짝, 트리, 사람이 남는다) */
export const WITHOUT_LAYERS = `${LIVING},${LIVING} *,${SNOW},${SNOW} *{visibility:hidden !important}`;

// ----- 금지 구역 -----

export const chip = (p: Page): Locator => p.getByText(/공개 예정$/);

async function boxesOf(targets: readonly { why: string; at: Locator }[]): Promise<ZoneBox[]> {
	const out: ZoneBox[] = [];
	for (const { why, at } of targets)
		for (const el of await at.all()) {
			const b = await el.boundingBox();
			if (b) out.push({ why, left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height });
		}
	return out;
}

export interface Watched {
	/** 무엇인가 그린 사진 수 */
	drawnShots: number;
	hits: string[];
	/** 때마다 그린 픽셀 수 */
	counts: { t: number; drawn: number }[];
}

/** 지금부터 ms 동안 250ms마다 사건 그림이 금지 구역(누르는 것, 말풍선, 머리, 아래 탭, 칩, extra) 안에 있는지 본다 */
export async function watchZones(
	page: Page,
	ms: number,
	extra: readonly { why: string; at: Locator }[] = []
): Promise<Watched> {
	const clip = await viewportClip(page);
	await shot(page, clip, NOTHING, { scale: 'css', keep: 'bz-base' });
	const out: Watched = { drawnShots: 0, hits: [], counts: [] };
	for (let t = 0; t <= ms; t += 250) {
		const zones = [
			...(await forbiddenZones(page, [], 0)),
			...(await boxesOf([{ why: '공개일 칩', at: chip(page) }, ...extra]))
		];
		await shot(page, clip, only(LIVING), { scale: 'css', keep: 'bz-now' });
		const r = await drawnInside(page, 'bz-now', 'bz-base', zones);
		out.counts.push({ t, drawn: r.drawn });
		if (r.drawn > 0) out.drawnShots += 1;
		if (r.inside > 0) out.hits.push(`t=${t}ms ${r.inside}px (${r.first})`);
		if (t + 250 <= ms) await page.clock.runFor(250);
	}
	return out;
}

// ----- 시트 -----

/** 뒤로 가기로 겹친 화면을 모두 닫고 마당에 선다 */
export async function backToYard(page: Page, open: () => Promise<boolean>): Promise<void> {
	for (let i = 0; i < 5 && (await open()); i += 1) {
		await page.evaluate(() => history.back());
		await runUntil(page, async () => !(await open()), 1_000);
	}
	expect(await open(), '겹친 화면을 모두 닫았다').toBe(false);
	await expect(questionSheet(page)).toBeHidden();
	await expect(paper(page)).toBeHidden();
	await expect(tree(page)).toBeVisible();
}
