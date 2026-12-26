// 공개 전 마당에도 살아 있는 마당이 있다(#765): 누구에게, "정지", 움직임 줄이기, 공개 시각이 지남, 새는 것이 없음.
// 명세: docs/design/flows/07-after-reveal.md "공개 전 마당 (12-25 #765)" 표·경계 표·시험 문장 12·17·18·22·23·24·25, 02-yard-before.md "마당 구성".
// 대표 원문(12-25): "그리고 공개되지 않은 마당에서도 애니메이션 다 볼 수 있게 해".
import { expect, test, type Page } from '@playwright/test';
import {
	LIVING,
	NOTHING,
	drawnPixels,
	only,
	pauseButton,
	playButton,
	runUntil,
	runUntilVisible,
	shot,
	viewportClip
} from '../feedback-714-scene/helpers';
import { waitingPeople, wholeDom } from '../flow-02/helpers';
import {
	HOLD_MS,
	MINE,
	OTHERS,
	SNOW,
	WHO,
	WITHOUT_LAYERS,
	chip,
	expectHeld,
	expectMoving,
	fixRandom,
	openAs,
	openFrozen,
	snowRunning,
	snowSettled
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', actionTimeout: 10_000 });
test.describe.configure({ timeout: 180_000 });

const PARTICIPANT = { mine: MINE, others: OTHERS };

/** 사건 그림이 그려져 있는 상자(없으면 null) */
async function figureBox(page: Page) {
	const clip = await viewportClip(page);
	await shot(page, clip, NOTHING, { scale: 'css', keep: 'fb-base' });
	await shot(page, clip, only(LIVING), { scale: 'css', keep: 'fb-now' });
	return (await drawnPixels(page, 'fb-now', 'fb-base')).box;
}

test.describe('who sees it (17)', () => {
	for (const who of WHO) {
		test(`${who}_sees_two_snow_layers_events_and_the_stop_button_before_reveal`, async ({ page }) => {
			await openAs(page, who);
			await expect(page.locator(SNOW)).toHaveCount(2);
			await expect(pauseButton(page)).toHaveCount(1);
			await expect(playButton(page)).toHaveCount(0);
			await expectMoving(page, who);
		});
	}

	test('a_closed_season_before_reveal_moves_the_same', async ({ page }) => {
		await openFrozen(page, { ...PARTICIPANT, closed: true });
		await expect(pauseButton(page)).toHaveCount(1);
		await expectMoving(page, '닫힌 시즌');
	});

	test('a_yard_without_people_moves_the_same', async ({ page }) => {
		await openFrozen(page, { others: [] });
		await expect(waitingPeople(page)).toHaveCount(0);
		await expect(pauseButton(page)).toHaveCount(1);
		await expectMoving(page, '0명');
	});

	test('the_layers_are_hidden_from_screen_readers_and_say_nothing', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await page.clock.runFor(3_000);
		const layers = page.locator(`${LIVING}, ${SNOW}`);
		expect(await layers.count()).toBeGreaterThan(2);
		for (const l of await layers.all()) {
			const facts = await l.evaluate((el) => ({
				hidden: el.closest('[aria-hidden="true"]') !== null,
				text: (el.textContent ?? '').trim(),
				// 사건 수·눈송이 수·답 유무를 접근 이름과 data-*에 싣지 않는다
				named: [el, ...Array.from(el.querySelectorAll('*'))].flatMap((e) =>
					Array.from(e.attributes)
						.filter((a) => /^(aria-label|title|alt)$/.test(a.name) || (a.name.startsWith('data-') && /\d|true|false/.test(a.value)))
						.map((a) => `${a.name}=${a.value}`)
				)
			}));
			expect(facts).toEqual({ hidden: true, text: '', named: [] });
		}
	});
});

test.describe('stop and play (18)', () => {
	test('the_stop_button_is_48px_and_covers_neither_the_chip_nor_a_person', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		const b = await pauseButton(page).boundingBox();
		if (!b) throw new Error('정지 단추 상자가 없다');
		expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(48);
		const others = [chip(page), ...OTHERS.map((name) => page.getByRole('button', { name, exact: true }))];
		for (const o of others) {
			const r = await o.boundingBox();
			if (!r) throw new Error('칩이나 사람 상자가 없다');
			const apart = r.x + r.width <= b.x || b.x + b.width <= r.x || r.y + r.height <= b.y || b.y + b.height <= r.y;
			expect(apart, `정지 단추와 겹치지 않는다: ${JSON.stringify(r)}`).toBe(true);
		}
		const c = await chip(page).boundingBox();
		expect(c?.x ?? Infinity, '칩은 정지 단추의 왼쪽').toBeLessThan(b.x);
	});

	test('stars_twinkle_and_stop_holds_events_snow_and_stars_together_until_play', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await page.clock.runFor(8_000);
		const clip = await viewportClip(page);
		const pictures = async (css: string) => {
			const out = new Set<string>();
			for (let t = 0; t < 6_000; t += 350) {
				out.add(await shot(page, clip, css, { scale: 'css' }));
				await page.clock.runFor(350);
			}
			return out.size;
		};
		expect(await pictures(WITHOUT_LAYERS), '움직일 때 별이 반짝인다').toBeGreaterThan(1);
		await pauseButton(page).click();
		await expect(playButton(page)).toBeVisible();
		await expect(pauseButton(page)).toHaveCount(0);
		await page.clock.runFor(500);
		await expectHeld(page, '정지');
		expect(await pictures(''), '정지 뒤 마당 전체 그림이 같다').toBe(1);
		await playButton(page).click();
		await expect(pauseButton(page)).toBeVisible();
		await expectMoving(page, '재생');
		expect(await pictures(WITHOUT_LAYERS), '재생 뒤 별이 다시 반짝인다').toBeGreaterThan(1);
	});

	test('play_continues_the_event_from_where_it_stopped', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		expect(await runUntil(page, async () => (await figureBox(page)) !== null, 6_000, 125), '첫 사건이 나온다').not.toBeNull();
		await pauseButton(page).click();
		await expect(playButton(page)).toBeVisible();
		const stopped = await figureBox(page);
		await page.clock.runFor(HOLD_MS);
		expect(await figureBox(page), '멈춘 동안 그대로').toEqual(stopped);
		await playButton(page).click();
		await page.clock.runFor(125);
		const after = await figureBox(page);
		if (!stopped || !after) throw new Error('재생하자마자 그림이 사라졌다(멈춘 동안 사건 시계가 갔다)');
		expect(Math.abs(after.x0 - stopped.x0), '재생 직후의 자리').toBeLessThanOrEqual(24);
		expect(Math.abs(after.x1 - stopped.x1), '재생 직후의 자리').toBeLessThanOrEqual(24);
	});
});

test.describe('reduced motion (24)', () => {
	test.use({ reducedMotion: 'reduce' });

	test('reduced_motion_shows_one_still_picture_no_snow_and_no_stop_button', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await page.clock.runFor(8_000);
		await expect(page.locator(SNOW).filter({ visible: true })).toHaveCount(0);
		await expect(pauseButton(page)).toHaveCount(0);
		await expect(playButton(page)).toHaveCount(0);
		// 크기 알림(ResizeObserver)은 진짜 시간에 오고 그리기는 멈춘 시계의 다음 프레임이다. 알림이 늦으면 앞에서 보낸 시계로는 그려지지 않는다
		expect(await runUntil(page, async () => (await figureBox(page)) !== null, 3_000), '정지 토끼와 발자국').not.toBeNull();
		const clip = await viewportClip(page);
		const first = await shot(page, clip, '', { scale: 'css' });
		for (const ms of [5_000, 8_000, 29_000]) {
			await page.clock.runFor(ms);
			expect(await shot(page, clip, '', { scale: 'css' }), `${ms}ms 더 지난 장면`).toBe(first);
		}
	});
});

test.describe('nothing new is revealed (22, 23, 25)', () => {
	test('a_person_who_has_not_joined_still_sees_only_back_figures_and_no_nickname', async ({ page }) => {
		const api = await openFrozen(page, { others: OTHERS });
		await page.clock.runFor(8_000);
		const calls = api.calls.length;
		await expectMoving(page, '함께하지 않은 사람');
		await page.clock.runFor(HOLD_MS);
		await expect(waitingPeople(page)).toHaveCount(OTHERS.length);
		const dom = await wholeDom(page);
		for (const name of OTHERS) expect(dom, name).not.toContain(name);
		expect(api.calls.slice(calls).map((c) => `${c.method} ${c.path}`), '움직임은 서버를 부르지 않는다').toEqual([]);
	});

	test('people_stay_still_while_the_yard_moves', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await page.clock.runFor(8_000);
		for (const name of OTHERS) {
			const b = await page.getByRole('button', { name, exact: true }).boundingBox();
			if (!b) throw new Error(`${name} 상자가 없다`);
			const seen = new Set<string>();
			for (let t = 0; t < 4_000; t += 500) {
				seen.add(await shot(page, b, WITHOUT_LAYERS, { scale: 'css' }));
				await page.clock.runFor(500);
			}
			expect(seen.size, `${name}의 그림`).toBe(1);
		}
	});

	test('snowflake_places_do_not_depend_on_how_many_people_are_there', async ({ browser }) => {
		const fifteen = Array.from({ length: 15 }, (_, i) => `손님${String.fromCodePoint(0xac00 + i * 28)}`);
		const pictures: string[] = [];
		for (const others of [[], ['몽글'], fifteen]) {
			const context = await browser.newContext({
				viewport: { width: 390, height: 844 },
				hasTouch: true,
				baseURL: test.info().project.use.baseURL ?? '',
				timezoneId: 'Asia/Seoul',
				locale: 'ko-KR'
			});
			const page = await context.newPage();
			await fixRandom(page, 3);
			await openFrozen(page, { others });
			await expect(page.locator(SNOW)).toHaveCount(2);
			// animations: disabled는 끝없는 애니메이션을 시작 자리로 돌린다. 눈송이의 시작 자리를 견준다
			pictures.push(await shot(page, await viewportClip(page), only(SNOW), { scale: 'css', animations: 'disabled' }));
			await context.close();
		}
		expect(new Set(pictures).size, '0명, 1명, 15명의 눈송이 자리').toBe(1);
	});

	test('passing_the_reveal_time_with_the_yard_open_changes_nothing_and_motion_goes_on', async ({ page }) => {
		// 공개는 서울 2026-12-25 00:00. 20초 앞에서 연다
		await openFrozen(page, PARTICIPANT, '2026-12-24T23:59:40+09:00');
		await page.clock.runFor(8_000);
		await pauseButton(page).click();
		await expect(playButton(page)).toBeVisible();
		await page.clock.runFor(500);
		await snowSettled(page);
		const clip = await viewportClip(page);
		const before = await shot(page, clip, '', { scale: 'css' });
		await page.clock.runFor(30_000);
		expect(await page.evaluate(() => Date.now()), '공개 시각이 지났다').toBeGreaterThan(Date.parse('2026-12-25T00:00:00+09:00'));
		expect(await shot(page, clip, '', { scale: 'css' }), '트리·칩·사람 그림').toBe(before);
		await expect(chip(page)).toBeVisible();
		await playButton(page).click();
		await expectMoving(page, '공개 시각 뒤');
		expect(await snowRunning(page)).toBeGreaterThan(0);
		await runUntilVisible(page, chip(page));
	});
});
