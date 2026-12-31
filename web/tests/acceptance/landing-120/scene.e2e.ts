// 우체통 장면(수용 기준 16–24)과 "장면" 표, "그림을 접는 때". 시간은 멈춘 시계를 흘려서만 움직인다(page.clock).
// 장면표(design/explorations/1230-landing2/landing2.md 8절): 0–2.0, 2.0–4.6, 4.6–7.2, 7.2–9.6초.
import { expect, test, type Page } from '@playwright/test';
import { BOTH_ON, METHODS, expectParts, ok } from '../auth-methods/helpers';
import { KAKAO_STATE, installApi } from '../flow-01c/fake-api';
import {
	backButton,
	codeField,
	codeLink,
	dialog,
	exactly,
	kakaoLogin,
	pathOf,
	phoneField,
	phoneLogin,
	sheetClose
} from '../flow-01c/helpers';
import {
	CAPTIONS,
	FIRST_CAPTION,
	LAST_CAPTION,
	PLACES,
	START,
	STORY,
	drain,
	expectCaption,
	expectFirstScreen,
	freezeClock,
	picture,
	shownCaptions,
	startCalls,
	type Place
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LANDING = PLACES[0] as Place;

/** 시계를 멈추고 둘 다 켜진 첫 화면을 연다. 장면은 0초다 */
async function openScene(page: Page) {
	await freezeClock(page);
	const api = await installApi(page);
	api.on(METHODS, () => ok(BOTH_ON));
	await page.goto('/');
	await expectParts(LANDING.parts(page), BOTH_ON, '첫 화면');
	return api;
}

const run = (page: Page, seconds: number) => page.clock.runFor(Math.round(seconds * 1_000));

async function setHidden(page: Page, hidden: boolean): Promise<void> {
	await page.evaluate((h) => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
	}, hidden);
}

test.describe('the scene plays once', () => {
	test('scene_shows_the_four_captions_in_order_at_their_times_and_stops_at_the_last', async ({ page }) => {
		await openScene(page);
		const seen: { caption: string; at: number }[] = [];
		for (let t = 0; t <= 100; t += 1) {
			const now = await shownCaptions(page);
			const one = now.length === 1 ? now[0] : undefined;
			if (one !== undefined && seen.at(-1)?.caption !== one) seen.push({ caption: one, at: t / 10 });
			await run(page, 0.1);
		}
		expect(seen.map((s) => s.caption)).toEqual([...CAPTIONS]);
		for (const [i, at] of [0, 2.0, 4.6, 7.2].entries()) {
			expect(Math.abs((seen[i]?.at ?? 99) - at), `${CAPTIONS[i]} ${seen[i]?.at}초`).toBeLessThanOrEqual(0.3);
		}
		for (let i = 0; i < 10; i += 1) {
			await run(page, 1);
			expect(await shownCaptions(page), `끝난 뒤 ${i + 1}초`).toEqual([LAST_CAPTION]);
		}
	});

	test('reload_plays_the_scene_from_the_start_again', async ({ page }) => {
		await openScene(page);
		await run(page, 10);
		await expectCaption(page, LAST_CAPTION, '끝');
		await page.reload();
		await expectFirstScreen(page);
		await expectCaption(page, FIRST_CAPTION, '새로고침');
		await run(page, 3);
		await expectCaption(page, CAPTIONS[1], '새로고침 뒤 3초');
	});
});

test.describe('pressing the picture', () => {
	const PRESS = [
		{ id: 'click', press: (p: Page) => picture(p).click() },
		{ id: 'enter', press: (p: Page) => picture(p).press('Enter') },
		{ id: 'space', press: (p: Page) => picture(p).press('Space') }
	];
	for (const { id, press } of PRESS) {
		for (const [when, seconds, before] of [
			['while_playing', 5.5, CAPTIONS[2]],
			['after_the_end', 11, LAST_CAPTION]
		] as const) {
			test(`picture_${id}_${when}_replays_from_the_first_caption`, async ({ page }) => {
				await openScene(page);
				await run(page, seconds);
				await expectCaption(page, before, '누르기 전');
				await press(page);
				await run(page, 0.1);
				await expectCaption(page, FIRST_CAPTION, '누른 뒤');
				await run(page, 1.4);
				await expectCaption(page, FIRST_CAPTION, '1.5초');
				await run(page, 1.5);
				await expectCaption(page, CAPTIONS[1], '3초');
				await run(page, 8);
				await expectCaption(page, LAST_CAPTION, '끝');
			});
		}
	}
});

test.describe('the scene never blocks the buttons', () => {
	test('kakao_works_while_the_scene_plays', async ({ page }) => {
		const api = await openScene(page);
		const start = api.hold(START);
		await run(page, 3);
		await kakaoLogin(page).click();
		await expect.poll(() => start.held).toBe(1);
		expect(startCalls(api)).toBe(1);
		await expectCaption(page, CAPTIONS[1], '아직 움직이는 중');
	});

	test('phone_works_while_the_scene_plays', async ({ page }) => {
		await openScene(page);
		await run(page, 3);
		await expectCaption(page, CAPTIONS[1], '움직이는 중');
		await phoneLogin(page).click();
		await expect(phoneField(dialog(page))).toBeVisible();
	});

	test('code_link_works_while_the_scene_plays', async ({ page }) => {
		await openScene(page);
		await run(page, 3);
		await expectCaption(page, CAPTIONS[1], '움직이는 중');
		await codeLink(page).click();
		await expect(codeField(page)).toBeVisible();
	});
});

test.describe('reduced motion', () => {
	test('reduced_motion_shows_the_last_caption_at_once_and_no_replay_button', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openScene(page);
		await expectCaption(page, LAST_CAPTION, '처음부터');
		await expect(picture(page)).toHaveCount(0);
		await run(page, 5);
		await expectCaption(page, LAST_CAPTION, '5초 뒤');
	});

	test('turning_reduced_motion_on_and_off_goes_to_the_end_and_does_not_play_by_itself', async ({ page }) => {
		await openScene(page);
		await run(page, 3);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expectCaption(page, LAST_CAPTION, '켬');
		await expect(picture(page)).toHaveCount(0);
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await expect(picture(page)).toBeVisible();
		await run(page, 3);
		await expectCaption(page, LAST_CAPTION, '끔');
		await picture(page).click();
		await run(page, 0.1);
		await expectCaption(page, FIRST_CAPTION, '누름');
	});
});

/** 그림 가운데를 누르면 그림이 받는가(덮였거나 inert면 받지 않는다) */
const pictureTakesPress = (page: Page): Promise<boolean> =>
	page.evaluate(() => {
		const el = document.querySelector('[aria-label="장면 다시 보기"]');
		if (!el) return false;
		const r = el.getBoundingClientRect();
		const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
		return hit !== null && el.contains(hit);
	});

test.describe('the scene waits when it cannot be seen', () => {
	test('open_login_sheet_stops_the_scene_and_closing_it_continues', async ({ page }) => {
		await openScene(page);
		await run(page, 3);
		expect(await pictureTakesPress(page), '시트를 열기 전에는 그림이 누름을 받는다').toBe(true);
		await phoneLogin(page).click();
		await expect(phoneField(dialog(page))).toBeVisible();
		await run(page, 12);
		expect(await shownCaptions(page)).toEqual([CAPTIONS[1]]);
		expect(await pictureTakesPress(page), '시트 아래 그림은 누를 수 없다').toBe(false);
		await sheetClose(dialog(page)).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectCaption(page, CAPTIONS[1], '닫은 바로 뒤');
		await run(page, 0.8);
		await expectCaption(page, CAPTIONS[1], '멈춘 곳부터 이어진다');
		await run(page, 2);
		await expectCaption(page, CAPTIONS[2], '이어진 다음 문장');
	});

	test('hidden_page_stops_the_scene_and_showing_it_continues', async ({ page }) => {
		await openScene(page);
		await run(page, 3);
		await setHidden(page, true);
		await run(page, 12);
		expect(await shownCaptions(page)).toEqual([CAPTIONS[1]]);
		await setHidden(page, false);
		await run(page, 0.8);
		await expectCaption(page, CAPTIONS[1], '멈춘 곳부터 이어진다');
		await run(page, 2);
		await expectCaption(page, CAPTIONS[2], '이어진 다음 문장');
	});
});

test.describe('coming back to the first screen', () => {
	for (const [id, back] of [
		['back_arrow', (p: Page) => backButton(p).click()],
		['browser_back', (p: Page) => p.goBack()]
	] as const) {
		test(`code_screen_${id}_shows_the_last_look_and_does_not_play`, async ({ page }) => {
			await openScene(page);
			await run(page, 1);
			await codeLink(page).click();
			await expect(codeField(page)).toBeVisible();
			await back(page);
			await expectFirstScreen(page);
			await expectCaption(page, LAST_CAPTION, '돌아온 바로 뒤');
			await run(page, 3);
			await expectCaption(page, LAST_CAPTION, '3초 뒤');
			await expect(picture(page)).toBeVisible();
		});
	}

	for (const [id, error] of [
		['cancel', 'access_denied'],
		['failure', 'server_error']
	] as const) {
		test(`kakao_${id}_shows_the_last_look_and_does_not_play`, async ({ page }) => {
			await freezeClock(page);
			await installApi(page);
			await page.goto(`/auth/kakao?error=${error}&state=${KAKAO_STATE}`);
			await expect.poll(() => pathOf(page)).toBe('/');
			await expectFirstScreen(page);
			await expectCaption(page, LAST_CAPTION, '돌아온 바로 뒤');
			await run(page, 3);
			await expectCaption(page, LAST_CAPTION, '3초 뒤');
		});
	}
});

const count = (text: string, part: string) => text.split(part).length - 1;

test.describe('what a screen reader gets', () => {
	for (const seconds of [0.5, 3, 11]) {
		test(`story_is_read_once_and_captions_never_at_${String(seconds).replace('.', '_')}s`, async ({ page }) => {
			await openScene(page);
			await run(page, seconds);
			await expect(page.getByText(exactly(STORY))).toHaveCount(1);
			// 화면 읽기 트리: 이어진 문장이 한 번. 그림 아래 문장이 읽히면 그 낱말이 두 번 나온다
			const read = (await page.locator('body').ariaSnapshot()).replace(/\s+/g, ' ');
			expect(count(read, STORY), read).toBe(1);
			for (const c of CAPTIONS) expect(count(read, c), `${c} / ${read}`).toBe(1);
		});
	}
});

/** 글자만 두 배로 키운다: 지금 글자 크기를 모두 읽은 뒤 요소마다 두 배로 둔다(px든 rem이든 같다) */
async function doubleText(page: Page): Promise<void> {
	await page.evaluate(() => {
		const all = [...document.querySelectorAll<HTMLElement>('body, body *')].filter((el) => 'style' in el);
		const sizes = all.map((el) => {
			const cs = getComputedStyle(el);
			return [Number.parseFloat(cs.fontSize), Number.parseFloat(cs.lineHeight)] as const;
		});
		all.forEach((el, i) => {
			const [size, line] = sizes[i] ?? [16, Number.NaN];
			el.style.setProperty('font-size', `${size * 2}px`, 'important');
			if (!Number.isNaN(line)) el.style.setProperty('line-height', `${line * 2}px`, 'important');
		});
		window.dispatchEvent(new Event('resize'));
	});
}

async function expectFolded(page: Page): Promise<void> {
	await expect(picture(page)).toHaveCount(0);
	await expect.poll(() => shownCaptions(page)).toEqual([]);
	const story = page.getByText(exactly(STORY));
	await expect(story).toHaveCount(1);
	await expect
		.poll(async () => {
			const b = await story.boundingBox();
			return (b?.width ?? 0) > 100 && (b?.height ?? 0) > 16;
		}, '이어진 문장이 보인다')
		.toBe(true);
	await expectNoSideways(page);
}

async function expectNoSideways(page: Page): Promise<void> {
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
		'가로로 밀리지 않는다'
	).toBeLessThanOrEqual(0);
}

test.describe('folding the picture', () => {
	/** 크기를 바꾸고 페이지가 resize를 받을 때까지 기다린다. 받기 전에 재면 앞 크기의 모습이다 */
	async function resizeTo(page: Page, width: number, height: number): Promise<void> {
		const now = page.viewportSize();
		if (now?.width === width && now.height === height) return;
		await page.evaluate(() => {
			const w = window as unknown as { __resized?: Promise<void> };
			w.__resized = new Promise((r) => window.addEventListener('resize', () => r(), { once: true }));
		});
		await page.setViewportSize({ width, height });
		await page.evaluate(() => (window as unknown as { __resized?: Promise<void> }).__resized);
	}

	/** 두 배 그림의 높이(그림 92칸 × 2). 그림 자리가 이보다 작을 때만 접는다 */
	const PICTURE_ROOM = 184;

	// 수용 기준 24의 두 크기. 14세 줄과 처리방침 링크가 있는 빌드에서는 접는다.
	// 그 줄이 없는 빌드에서는 자리가 되면 그림이 다 보인다(25)
	for (const [id, width, height, double] of [
		['320x568', 320, 568, false],
		['390x844_double_text', 390, 844, true]
	] as const) {
		test(`two_buttons_at_${id}_fold_with_the_age_line_and_never_cut_the_picture_without_it`, async ({ page }) => {
			await page.setViewportSize({ width, height });
			await openScene(page);
			if (double) await doubleText(page);
			await run(page, 1);
			if ((await page.getByText(/만 14세/).count()) > 0 || (await picture(page).count()) === 0) {
				await expectFolded(page);
				return;
			}
			const box = await picture(page).boundingBox();
			expect(box?.height ?? 0, '그림의 높이').toBeGreaterThanOrEqual(PICTURE_ROOM);
			expect(box?.y ?? -1, '그림의 위').toBeGreaterThanOrEqual(0);
			await expectNoSideways(page);
		});
	}

	// 25: 경계. 화면 높이를 1px까지 좁혀, 그림이 보이는 가장 낮은 화면에서 그림이 꼭 184px인지 본다.
	// 이보다 크면 자리가 되는데 접은 것이고, 작으면 그림이 잘린 것이다
	for (const width of [320, 390]) {
		test(`picture_folds_exactly_when_its_room_is_under_184px_at_width_${width}`, async ({ page }) => {
			await openScene(page);
			const heightAt = async (h: number): Promise<number | null> => {
				await resizeTo(page, width, h);
				await run(page, 0.1);
				await drain(page);
				return (await picture(page).count()) === 0 ? null : ((await picture(page).boundingBox())?.height ?? 0);
			};
			let folded = 400;
			let shown = 844;
			expect(await heightAt(shown), '높은 화면').not.toBeNull();
			expect(await heightAt(folded), '낮은 화면').toBeNull();
			while (shown - folded > 1) {
				const mid = Math.floor((shown + folded) / 2);
				if ((await heightAt(mid)) === null) folded = mid;
				else shown = mid;
			}
			const least = (await heightAt(shown)) ?? 0;
			expect(least, `${shown}px 화면의 그림 높이`).toBeGreaterThanOrEqual(PICTURE_ROOM);
			expect(least, `${shown}px 화면의 그림 높이`).toBeLessThan(PICTURE_ROOM + 2);
			expect(await heightAt(shown - 1), '1px 낮으면 접는다').toBeNull();
			await expectFolded(page);
		});
	}

	// 14세 줄이 있든 없든 자리가 모자란 크기
	for (const [id, width, height, double] of [
		['320x480', 320, 480, false],
		['390x720_double_text', 390, 720, true]
	] as const) {
		test(`two_buttons_at_${id}_fold_the_picture_and_show_the_story`, async ({ page }) => {
			await page.setViewportSize({ width, height });
			await openScene(page);
			if (double) await doubleText(page);
			await run(page, 1);
			await expectFolded(page);
		});
	}

	test('picture_folds_when_the_phone_button_comes_later_on_a_small_screen', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 480 });
		await freezeClock(page);
		const api = await installApi(page);
		const methods = api.hold(METHODS);
		await page.goto('/');
		await expectFirstScreen(page);
		methods.release(ok(BOTH_ON));
		await expectParts(LANDING.parts(page), BOTH_ON, '결과 뒤');
		await run(page, 1);
		await expectFolded(page);
	});

	test('a_picture_that_unfolds_again_shows_the_last_look', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await openScene(page);
		await run(page, 1);
		await page.setViewportSize({ width: 320, height: 480 });
		await run(page, 0.5);
		await expectFolded(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await run(page, 0.5);
		await expect(picture(page)).toBeVisible();
		await expectCaption(page, LAST_CAPTION, '다시 펴짐');
	});

	test('a_browser_without_canvas_folds_the_picture', async ({ page }) => {
		await page.addInitScript(() => {
			HTMLCanvasElement.prototype.getContext = () => null;
		});
		await openScene(page);
		await run(page, 1);
		await expectFolded(page);
	});

	test('picture_and_caption_are_shown_and_story_is_not_seen_at_390x844', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await openScene(page);
		await drain(page);
		await expect(picture(page)).toBeVisible();
		await expectCaption(page, FIRST_CAPTION, '처음');
		const b = await page.getByText(exactly(STORY)).boundingBox();
		expect((b?.width ?? 0) * (b?.height ?? 0), '이어진 문장은 화면에 보이지 않는다').toBeLessThanOrEqual(4);
	});
});
