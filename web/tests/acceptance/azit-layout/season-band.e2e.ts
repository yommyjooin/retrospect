// 남의 아지트 시즌 안 화면의 머리와 띠, 안 3(#543 띠, #567 머리. 12-18 대표 "안 3으로 진행. 마당보기 링크 남김.").
// ← 줄(56, 고정)과 띠 몸이 한 덩어리로 화면 맨 위 y=0부터 칠해진다. 시즌 이름 <h1> 첫 줄 위 y=60, 띠 키 174(이름 한 줄), 맨 아래에만 2 먹 선.
// 내린 뒤 상태(<h1> 아래 끝 ≤ 56)에는 ← 줄 가운데에 시즌 이름(aria-hidden, 제목 아님, 한 줄 …)과 ← 줄 아래 선이 나타나고, 올리면 사라진다.
// "마당 보기" 링크(/i/{초대 코드}, ← 줄 오른쪽, 고정), 초점 순서 ← → 마당 보기 → 답 카드, 불러오는 중(띠 174, 링크 없음), 실패·404(띠 없음),
// 긴 이름(<h1>은 줄을 바꿔 다 보이고 ← 줄만 …), 390·360·1280(칸 480 안).
// 명세: docs/design/flows/11-azit-diary.md "배치 (가) 2차: 남의 아지트" "시즌 안 화면" 표(커밋 5cd9fec). Q11-567a는 PM 12-18이 Q11-544c B로 닫음:
// 아지트에서 연 마당의 ←("{닉네임}의 아지트 시즌으로")는 ../azit-visit/yard-link.e2e.ts가 본다. 여기 "device back"은 기기 뒤로 가기라 그대로다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { dayLabel } from '../date-rule/date-label';
import { NOW, installApi, type FakeApi, type FakeApiOptions } from '../azit-visit/fake-api';
import { CODE_XMAS, O, VERY_LONG_BODY, backArrow, seasonPath, xmas } from '../azit-visit/helpers';
import { reallyVisibleProblem } from '../visible';
import { REVEAL_XMAS, T_XMAS } from './visit-world';
import {
	band,
	bandStrip,
	boxOf,
	columnFor,
	countPending,
	fmt,
	isInk,
	near,
	rowRgb,
	sameBox,
	settled,
	themeColours
} from './helpers';
import { LOADING_SEEN, LOADING_SPOKEN, spokenHas, visibleTextsMatching } from '../feedback-714/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 360에서도 한 줄에 드는 짧은 시즌 이름 */
const SHORT = '겨울 모임';
/** 공백 없는 긴 이름(390·360 모두 두 줄 이상) */
const LONG = '눈사람과털장갑과군고구마를좋아하는우리동네겨울모임';
const BAR_H = 56;
const BAND_H = 174;

/** 가람의 긴 답이 셋 있어 문서가 화면보다 길다 */
function longWorld(title = T_XMAS): FakeApiOptions {
	const s = xmas([
		{ by: O, q: 0, body: VERY_LONG_BODY, at: '2026-12-12T01:00:00Z' },
		{ by: O, q: 2, body: VERY_LONG_BODY, at: '2026-12-13T01:00:00Z' },
		{ by: O, q: 3, body: VERY_LONG_BODY, at: '2026-12-25T11:00:00Z' }
	]);
	return { seasons: [{ ...s, title }], owners: [{ nickname: O, keepsakes: [], joint: [CODE_XMAS] }] };
}

const h1 = (p: Page) => p.getByRole('heading', { level: 1 });
const yardLink = (p: Page) => p.getByRole('link', { name: '마당 보기', exact: true });

async function openSeason(page: Page, title = T_XMAS): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, ...longWorld(title) });
	const pending = countPending(page);
	await page.goto(seasonPath(O, CODE_XMAS));
	await expect(h1(page)).toHaveText(title);
	await expect(page.getByRole('article').first()).toBeVisible();
	await settled(page, pending);
	return api;
}

async function scrollToY(page: Page, y: number): Promise<void> {
	// 문서가 그보다 짧으면 끝까지(그래도 h1은 ← 줄 뒤로 지나간다)
	const target = await page.evaluate(
		(v) => Math.min(v, Math.floor(document.documentElement.scrollHeight - window.innerHeight)),
		y
	);
	await page.evaluate((v) => window.scrollTo(0, v), target);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(target);
	await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

/** ← 줄의 시즌 이름 후보: 글이 정확히 시즌 이름이고 <h1>(과 그 안)이 아닌 요소 */
const barTitle = (p: Page, title: string) =>
	p.getByText(title, { exact: true }).and(p.locator(':not(h1):not(h1 *)'));

/** ← 줄에 시즌 이름이 정말 보이는가(투명·덮임·숨김이면 아니다) */
async function barTitleShown(page: Page, title: string): Promise<boolean> {
	const all = barTitle(page, title);
	const n = await all.count();
	for (let i = 0; i < n; i += 1) {
		const one = all.nth(i);
		if (!(await one.isVisible())) continue;
		const b = await one.boundingBox();
		if (!b || b.y + b.height > BAR_H + 1) continue;
		// 말줄임(…)으로 잘린 글은 글 폭이 상자보다 넓어 글 줄 점 검사(visible.ts)가 상자 밖 점을 잰다.
		// 그래서 상자로 본다: 상자 가운데 점이 그 요소를 맞히고, 조상까지 곱한 투명도가 0.2 넘는다
		const seen = await one.evaluate((el) => {
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) return false;
			let op = 1;
			for (let e: Element | null = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
			if (op <= 0.2) return false;
			const prev = (el as HTMLElement).style.pointerEvents;
			(el as HTMLElement).style.pointerEvents = 'auto';
			const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
			(el as HTMLElement).style.pointerEvents = prev;
			return hit !== null && (hit === el || el.contains(hit));
		});
		if (seen) return true;
	}
	return false;
}

async function shownBarTitle(page: Page, title: string): Promise<Locator> {
	await expect.poll(() => barTitleShown(page, title), '← 줄에 시즌 이름이 보인다').toBe(true);
	return barTitle(page, title).filter({ visible: true }).first();
}

/** 문서를 내려 <h1> 아래 끝이 ← 줄 아래 끝(56)에서 d만큼 떨어지게 한다(d < 0이면 56보다 위) */
async function scrollH1BottomTo(page: Page, bottom: number): Promise<void> {
	const now = await boxOf(h1(page), 'h1');
	const sy = await page.evaluate(() => window.scrollY);
	await scrollToY(page, Math.round(sy + now.y + now.height - bottom));
	// 문서가 짧아 scrollToY가 목표보다 덜 내리면 경계를 잰 것이 아니다. 그때는 실패한다
	const after = await boxOf(h1(page), 'h1');
	expect(
		near(after.y + after.height, bottom),
		`h1 아래 끝 ${after.y + after.height}, 목표 ${bottom}(스크롤이 목표에 닿지 못함)`
	).toBe(true);
}

test.describe('top state', () => {
	test('season_title_is_the_only_h1_and_the_owner_nickname_is_not_a_heading_1', async ({ page }) => {
		await openSeason(page);
		await expect(h1(page)).toHaveCount(1);
		await expect(h1(page)).toHaveText(T_XMAS);
		await expect(page.getByRole('heading', { level: 1, name: O, exact: true })).toHaveCount(0);
	});

	test('h1_first_line_starts_at_y_60', async ({ page }) => {
		await openSeason(page, SHORT);
		const b = await boxOf(h1(page), 'h1');
		expect(near(b.y, 60), `h1 위 y ${b.y}`).toBe(true);
	});

	test('band_is_one_colour_from_y_0_with_no_line_under_the_back_bar_and_a_2px_line_at_174', async ({ page }) => {
		await openSeason(page, SHORT);
		const s = await bandStrip(page);
		expect(s.uniformUntil, `y 0부터 한 색(← 줄과 띠 몸 사이 선 없음).`).toBeGreaterThanOrEqual(BAND_H - 4);
		expect(near(s.lineTop, BAND_H - 2, 1), `아래 선 위 y ${s.lineTop}`).toBe(true);
		expect(near(s.lineRows, 2, 1), `아래 선 두께 ${s.lineRows}`).toBe(true);
	});

	test('band_spans_the_full_column_width_and_is_not_a_card', async ({ page }) => {
		await openSeason(page);
		const col = columnFor(page.viewportSize()?.width ?? 0);
		const b = await band(page);
		expect(near(b.x, col.x), `띠 x ${b.x} / 칸 x ${col.x}`).toBe(true);
		expect(near(b.width, col.width), `띠 폭 ${b.width} / 칸 폭 ${col.width}`).toBe(true);
		for (const r of b.radii) expect(parseFloat(r), `모서리 ${r}`).toBe(0);
		expect(b.shadow).toBe('none');
		expect(b.hasArticle, '띠 안에 답이 없다').toBe(false);
	});

	test('band_holds_a_64px_picture_the_title_the_owner_line_and_the_reveal_day', async ({ page }) => {
		await openSeason(page);
		const b = await band(page);
		expect(b.squares64, '64 그림').toBeGreaterThanOrEqual(1);
		const text = b.text.replace(/\s+/g, ' ');
		expect(text).toContain(T_XMAS);
		expect(text, '주인 줄').toContain(O);
		expect(text).toContain(dayLabel(REVEAL_XMAS, NOW));
	});

	test('band_is_above_the_owners_answers', async ({ page }) => {
		await openSeason(page, SHORT);
		const first = await boxOf(page.getByRole('article').first(), '첫 답');
		expect(first.y, '첫 답은 띠 아래').toBeGreaterThanOrEqual(BAND_H - 1);
	});

	test('back_bar_has_no_season_title_at_the_top', async ({ page }) => {
		await openSeason(page);
		await page.waitForTimeout(300);
		expect(await barTitleShown(page, T_XMAS)).toBe(false);
	});

	test('page_with_nothing_to_scroll_never_shows_the_title_in_the_back_bar', async ({ page }) => {
		await installApi(page, {
			loggedIn: true,
			seasons: [{ ...xmas([{ by: O, q: 0, body: '짧은 답' }]), title: SHORT }],
			owners: [{ nickname: O, keepsakes: [], joint: [CODE_XMAS] }]
		});
		const pending = countPending(page);
		await page.goto(seasonPath(O, CODE_XMAS));
		await expect(h1(page)).toHaveText(SHORT);
		await settled(page, pending);
		const d = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
		test.skip(d > 0, '이 폭에서는 짧은 답 하나도 화면보다 길다');
		await page.mouse.wheel(0, 400);
		await page.waitForTimeout(300);
		expect(await barTitleShown(page, SHORT)).toBe(false);
	});
});

test.describe('back bar stays fixed', () => {
	test('back_button_and_yard_link_keep_their_place_after_scrolling', async ({ page }) => {
		await openSeason(page);
		const back = await backArrow(page);
		const b0 = await boxOf(back, '←');
		const l0 = await boxOf(yardLink(page), '마당 보기');
		expect(b0.y + b0.height, '←는 ← 줄 안').toBeLessThanOrEqual(BAR_H + 1);
		await scrollToY(page, 600);
		const b1 = await boxOf(back, '←');
		const l1 = await boxOf(yardLink(page), '마당 보기');
		expect(sameBox(b0, b1), `← ${fmt(b0)} → ${fmt(b1)}`).toBe(true);
		expect(sameBox(l0, l1), `마당 보기 ${fmt(l0)} → ${fmt(l1)}`).toBe(true);
		expect(await reallyVisibleProblem(yardLink(page))).toBeNull();
		expect(await reallyVisibleProblem(back)).toBeNull();
	});

	test('band_body_scrolls_with_the_answers', async ({ page }) => {
		await openSeason(page);
		const h0 = await boxOf(h1(page), 'h1');
		const a0 = await boxOf(page.getByRole('article').first(), '첫 답');
		await scrollToY(page, 100);
		const h1b = await boxOf(h1(page), 'h1');
		const a1 = await boxOf(page.getByRole('article').first(), '첫 답');
		expect(near(h0.y - h1b.y, 100, 2), `h1이 ${h0.y - h1b.y} 올라갔다`).toBe(true);
		expect(near(a0.y - a1.y, 100, 2), `첫 답이 ${a0.y - a1.y} 올라갔다`).toBe(true);
		const d = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, v: window.innerHeight }));
		expect(d.h, '시즌 안 화면은 문서 전체가 스크롤된다').toBeGreaterThan(d.v);
	});
});

test.describe('scrolled state', () => {
	test('title_appears_in_the_back_bar_once_the_h1_is_behind_it_and_goes_away_when_scrolled_back', async ({ page }) => {
		await openSeason(page);
		await scrollToY(page, 400);
		await shownBarTitle(page, T_XMAS);
		await scrollToY(page, 0);
		await expect.poll(() => barTitleShown(page, T_XMAS)).toBe(false);
	});

	test('title_stays_out_of_the_back_bar_while_part_of_the_h1_is_still_below_it', async ({ page }) => {
		await openSeason(page, SHORT);
		await scrollH1BottomTo(page, BAR_H + 3);
		await page.waitForTimeout(300);
		expect(await barTitleShown(page, SHORT), 'h1 아래 끝 59: 맨 위 상태').toBe(false);
		await scrollH1BottomTo(page, BAR_H - 3);
		await expect.poll(() => barTitleShown(page, SHORT), 'h1 아래 끝 53: 내린 뒤 상태').toBe(true);
	});

	test('back_bar_title_is_aria_hidden_and_not_a_heading', async ({ page }) => {
		await openSeason(page);
		await scrollToY(page, 400);
		const t = await shownBarTitle(page, T_XMAS);
		expect(await t.evaluate((e) => e.closest('[aria-hidden="true"]') !== null), 'aria-hidden').toBe(true);
		expect(await t.evaluate((e) => e.closest('h1,h2,h3,h4,h5,h6,[role="heading"]') !== null), '제목 요소').toBe(false);
		await expect(h1(page)).toHaveCount(1);
		await expect(page.getByRole('heading', { name: T_XMAS })).toHaveCount(1);
	});

	test('a_2px_line_shows_under_the_back_bar_only_in_the_scrolled_state', async ({ page }) => {
		await openSeason(page);
		const x = columnFor(page.viewportSize()?.width ?? 0).x + 3;
		const c = await themeColours(page, x, 20);
		const top = await rowRgb(page, x, 0, 64);
		for (const y of [BAR_H, BAR_H + 1]) expect(isInk(top[y] ?? [NaN, NaN, NaN], c), `맨 위 상태 y ${y}에 선이 없다`).toBe(false);
		await scrollToY(page, 400);
		await expect
			.poll(async () => {
				const r = await rowRgb(page, x, 0, 64);
				return [BAR_H, BAR_H + 1].every((y) => isInk(r[y] ?? [NaN, NaN, NaN], c));
			}, '내린 뒤 y 56–57에 먹 선')
			.toBe(true);
	});
});

test.describe('yard link', () => {
	test('yard_link_is_a_link_named_as_it_reads_to_the_season_yard', async ({ page }) => {
		await openSeason(page);
		const l = yardLink(page);
		await expect(l).toHaveCount(1);
		await expect(l).toHaveText('마당 보기');
		const href = await l.getAttribute('href');
		expect(decodeURIComponent(new URL(href ?? '', page.url()).pathname)).toBe(`/i/${CODE_XMAS}`);
		await expect(page.getByRole('button', { name: '마당 보기' })).toHaveCount(0);
	});

	test('yard_link_sits_at_the_right_of_the_back_bar_with_a_48px_target', async ({ page }) => {
		await openSeason(page);
		const col = columnFor(page.viewportSize()?.width ?? 0);
		const l = await boxOf(yardLink(page), '마당 보기');
		expect(l.height, '누르는 영역 높이').toBeGreaterThanOrEqual(48 - 0.5);
		expect(l.y + l.height, '← 줄 안').toBeLessThanOrEqual(BAR_H + 1);
		expect(l.x + l.width / 2, '오른쪽 절반').toBeGreaterThan(col.x + col.width / 2);
	});

	test('yard_link_opens_the_yard_in_the_same_tab_and_device_back_returns', async ({ page }) => {
		await openSeason(page);
		await yardLink(page).click();
		await expect.poll(() => decodeURIComponent(new URL(page.url()).pathname)).toBe(`/i/${CODE_XMAS}`);
		await page.goBack();
		await expect.poll(() => decodeURIComponent(new URL(page.url()).pathname)).toBe(`/azit/${O}/${CODE_XMAS}`);
	});

	test('yard_link_stays_visible_in_the_scrolled_state', async ({ page }) => {
		await openSeason(page);
		await scrollToY(page, 800);
		await expect(yardLink(page)).toBeInViewport();
		expect(await reallyVisibleProblem(yardLink(page))).toBeNull();
	});

	test('focus_goes_back_then_yard_link_then_owner_row_link_then_the_first_answer_card', async ({ page, browserName }) => {
		// 11 "시즌 안 화면" 표 "초점 순서" 남의 아지트(4ba69bff, 12-23 #723): ← → 마당 보기 → 주인 줄 링크(O의 방, 자리 표 13) → 목록 카드
		test.skip(browserName === 'webkit', 'WebKit은 Tab이 링크를 건너뛴다(기기 설정)');
		await openSeason(page);
		const back = await backArrow(page);
		await back.focus();
		await page.keyboard.press('Tab');
		await expect(yardLink(page)).toBeFocused();
		await page.keyboard.press('Tab');
		const third = await page.evaluate(() => {
			const a = document.activeElement;
			const href = a instanceof HTMLAnchorElement ? decodeURIComponent(new URL(a.href).pathname) : null;
			return { href, text: a?.textContent ?? '', inArticle: !!a?.closest('article, [role="article"]') };
		});
		expect(third.href, '셋째 초점은 O의 방으로 가는 주인 줄 링크').toBe(`/azit/${O}`);
		expect(third.text, '주인 줄(닉네임 글이 든 링크)').toContain(O);
		expect(third.inArticle, '주인 줄은 답 카드가 아니다').toBe(false);
		await page.keyboard.press('Tab');
		const inFirst = await page.evaluate(() => {
			const a = document.activeElement;
			const first = document.querySelector('article, [role="article"]');
			return !!a && !!first && (a === first || first.contains(a));
		});
		expect(inFirst, '넷째 초점은 첫 답 카드 안').toBe(true);
	});

	test('back_bar_title_does_not_push_the_yard_link_and_is_cut_with_an_ellipsis', async ({ page }) => {
		await openSeason(page, LONG);
		await scrollToY(page, 600);
		const t = await shownBarTitle(page, LONG);
		const tb = await boxOf(t, '← 줄 이름');
		const lb = await boxOf(yardLink(page), '마당 보기');
		expect(tb.x + tb.width, '이름이 마당 보기 앞에서 끝난다').toBeLessThanOrEqual(lb.x + 1);
		expect(await reallyVisibleProblem(yardLink(page))).toBeNull();
		const cut = await t.evaluate((e) => {
			const cs = getComputedStyle(e);
			return { ellipsis: cs.textOverflow === 'ellipsis', over: e.scrollWidth > e.clientWidth, oneLine: e.getBoundingClientRect().height < 40 };
		});
		expect(cut).toEqual({ ellipsis: true, over: true, oneLine: true });
	});
});

test.describe('long title', () => {
	test('long_title_wraps_in_the_h1_without_being_cut_and_the_band_grows', async ({ page }) => {
		await openSeason(page, LONG);
		const col = columnFor(page.viewportSize()?.width ?? 0);
		const b = await boxOf(h1(page), 'h1');
		expect(b.height, '두 줄 이상').toBeGreaterThanOrEqual(50);
		expect(b.x + b.width, 'h1이 칸 안').toBeLessThanOrEqual(col.x + col.width + 1);
		const cut = await h1(page).evaluate((e) => ({
			overflowX: e.scrollWidth > e.clientWidth + 1,
			ellipsis: getComputedStyle(e).textOverflow === 'ellipsis' && getComputedStyle(e).overflow !== 'visible'
		}));
		expect(cut).toEqual({ overflowX: false, ellipsis: false });
		const s = await bandStrip(page, 500);
		expect(s.lineTop, '띠 아래 선이 이름이 늘어난 만큼 내려간다').toBeGreaterThan(BAND_H);
	});
});

test.describe('loading and failure', () => {
	test('while_loading_the_band_is_174_high_with_no_text_and_no_yard_link_but_a_back_button', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, ...longWorld(SHORT) });
		api.on('GET /invites/{code}/summary', (call, a) => ({ ...a.defaultReply(call), delayMs: 4000 }));
		api.on('GET /invites/{code}/answers', (call, a) => ({ ...a.defaultReply(call), delayMs: 4000 }));
		await page.goto(seasonPath(O, CODE_XMAS));
		// 12-22 #714(flows 0-17): 본문 불러오기는 점만, 보이는 글 없음. 화면 읽기의 "불러오는 중"으로 불러오는 중을 안다
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중' }).toBe(true);
		expect(await visibleTextsMatching(page, LOADING_SEEN), '보이는 불러오기 글 없음').toEqual([]);
		await expect(yardLink(page)).toHaveCount(0);
		await expect(h1(page).filter({ visible: true })).toHaveCount(0);
		await expect(page.getByText(SHORT)).toHaveCount(0);
		await expect(await backArrow(page)).toBeVisible();
		const s = await bandStrip(page);
		expect(near(s.lineTop, BAND_H - 2, 1), `불러오는 중 띠 아래 선 위 y ${s.lineTop}`).toBe(true);
		expect(s.uniformUntil).toBeGreaterThanOrEqual(BAND_H - 4);
	});

	test('loaded_one_line_title_does_not_push_the_content_below_the_band', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, ...longWorld(SHORT) });
		api.on('GET /invites/{code}/summary', (call, a) => ({ ...a.defaultReply(call), delayMs: 2500 }));
		await page.goto(seasonPath(O, CODE_XMAS));
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중' }).toBe(true);
		const before = (await bandStrip(page)).lineTop;
		await expect(h1(page)).toHaveText(SHORT, { timeout: 8000 });
		const after = (await bandStrip(page)).lineTop;
		expect(near(before, after, 1), `띠 아래 선 ${before} → ${after}`).toBe(true);
	});

	for (const [id, reply] of [
		['503', { status: 503, body: { error: 'unavailable' } }],
		['404', { status: 404, body: { error: 'not_found' } }]
	] as const) {
		test(`summary_${id}_shows_no_band_no_title_and_no_yard_link`, async ({ page }) => {
			const api = await installApi(page, { loggedIn: true, ...longWorld(SHORT) });
			api.on('GET /invites/{code}/summary', () => ({ ...reply }));
			await page.goto(seasonPath(O, CODE_XMAS));
			await expect.poll(() => api.callsTo('GET /invites/{code}/summary').length).toBeGreaterThan(0);
			await expect
				.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중이 끝났다', timeout: 8000 })
				.toBe(false);
			await expect(yardLink(page)).toHaveCount(0);
			await expect(page.getByText(SHORT)).toHaveCount(0);
			const s = await bandStrip(page);
			expect(near(s.lineTop, BAND_H - 2, 1) && s.uniformUntil >= BAND_H - 4, '띠 모양(174 바탕 + 선)이 없다').toBe(false);
		});
	}

	test('empty_season_keeps_the_band_and_the_yard_link', async ({ page }) => {
		await installApi(page, {
			loggedIn: true,
			seasons: [{ ...xmas([]), title: SHORT }],
			owners: [{ nickname: O, keepsakes: [], joint: [CODE_XMAS] }]
		});
		await page.goto(seasonPath(O, CODE_XMAS));
		await expect(page.getByText(/(남긴|남겨 둔) 답이 없/).first()).toBeVisible();
		await expect(h1(page)).toHaveText(SHORT);
		await expect(yardLink(page)).toBeVisible();
	});
});

test('document_title_has_no_season_title_nickname_or_invite_code', async ({ page }) => {
	await openSeason(page);
	const title = await page.title();
	expect(title).not.toContain(T_XMAS);
	expect(title).not.toContain(O);
	expect(title.toUpperCase().replace(/-/g, '')).not.toContain(CODE_XMAS.replace(/-/g, ''));
});
