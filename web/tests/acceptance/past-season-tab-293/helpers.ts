// #293 조각 1(시즌 탭 "지난 시즌" 구역)의 손잡이. 가짜 API와 카드 이름 규칙은 ../flow-14의 것을 쓴다.
// 기기 시계는 시험마다 page.clock.install로 고정한다. 서버가 주는 단계(stage)는 시드에 직접 적는다(전환 간격은 시즌마다 다르다, #330).
import type { Page } from '@playwright/test';
import { installClock } from '../clock';
import { installApi, normalizeInviteCode, type FakeApi, type SeasonSeed, type Stage } from '../flow-14/fake-api';
import { LIST_HEADING, PAST_HEADING, SEASON_TAB_PATH } from '../flow-14/helpers';

/** 기기의 지금: 서울 2027-01-10 12:00. 첫 시즌(2026-12-25 공개)이 지난 시즌이 된 뒤 */
export const NOW = '2027-01-10T12:00:00+09:00';
export const NOW_MS = Date.parse(NOW);

/** i번째 시즌 하나. 공개 시각은 ISO 글자 그대로 */
export function season(
	title: string,
	code: string,
	stage: Stage,
	revealAt: string,
	o: { owner?: boolean; closed?: boolean } = {}
): SeasonSeed {
	return { title, code, stage, revealAt, owner: o.owner ?? false, closed: o.closed ?? false };
}

/** 기기 시계를 고정하고 가짜 API를 단 뒤 시즌 탭을 연다 */
export async function openTab(page: Page, pages: SeasonSeed[][], now: string = NOW): Promise<FakeApi> {
	await installClock(page, { time: new Date(now) });
	const api = await installApi(page, { pages });
	await page.goto(SEASON_TAB_PATH);
	return api;
}

export interface Section {
	heading: string;
	codes: string[];
}

/**
 * 문서 순서로 두 구역 머리글과 마당 카드를 모은다. 카드는 바로 앞 머리글의 구역에 든다.
 * 머리글보다 앞에 있는 카드는 heading이 ''인 구역에 든다.
 */
export async function sectionsOf(page: Page): Promise<Section[]> {
	const items = await page.locator('h1, h2, h3, h4, h5, h6, [role="heading"], a[href]').evaluateAll((els) =>
		els.map((e) =>
			e.matches('a')
				? { path: new URL(e.getAttribute('href') ?? '', location.href).pathname, text: '' }
				: { path: '', text: (e.textContent ?? '').trim() }
		)
	);
	const out: Section[] = [];
	for (const { path, text } of items) {
		if (text === LIST_HEADING || text === PAST_HEADING) {
			out.push({ heading: text, codes: [] });
			continue;
		}
		const raw = /^\/i\/([^/]+)$/.exec(path)?.[1];
		if (raw === undefined) continue;
		if (out.length === 0) out.push({ heading: '', codes: [] });
		out.at(-1)?.codes.push(normalizeInviteCode(decodeURIComponent(raw)) ?? raw);
	}
	return out;
}

/** 명세가 정한 구역 모양: 카드가 없는 구역은 머리글도 없다 */
export function sections(active: SeasonSeed[], past: SeasonSeed[]): Section[] {
	const codes = (list: SeasonSeed[]) => list.map((s) => normalizeInviteCode(s.code) ?? s.code);
	return [
		...(active.length ? [{ heading: LIST_HEADING, codes: codes(active) }] : []),
		...(past.length ? [{ heading: PAST_HEADING, codes: codes(past) }] : [])
	];
}
