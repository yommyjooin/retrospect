// 시트 끌기·뒤로 가기·움직임 줄이기(web-client-parts.md 1-3·1-4 2, proto-yard.md "질문 시트 두 높이").
// 데모 페이지 /demo/sheet(README "데모 페이지")에서 앱과 같은 shallow routing으로 연다.
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';

const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');

test.use({ bypassCSP: true });

const dialog = (page: Page) => page.getByRole('dialog', { name: '질문에 답하기' });
const handle = (page: Page) => dialog(page).getByRole('button', { name: /크게 보기|원래 크기로/ });

async function geometry(page: Page) {
	return page.evaluate(() => {
		const H = window.innerHeight;
		return { H, base: Math.max(56, H - 620) };
	});
}

async function sheetTop(page: Page): Promise<number> {
	const box = await dialog(page).boundingBox();
	if (!box) throw new Error('시트가 없다');
	return box.y;
}

async function settledTop(page: Page, want: number) {
	await expect.poll(() => sheetTop(page), { timeout: 3_000 }).toBeGreaterThan(want - 1.5);
	await expect.poll(() => sheetTop(page), { timeout: 3_000 }).toBeLessThan(want + 1.5);
}

async function open(page: Page) {
	await page.goto('/');
	await page.goto('/demo/sheet');
	await page.getByRole('button', { name: '시트 열기' }).click();
	await expect(dialog(page)).toBeVisible();
	const { base } = await geometry(page);
	await settledTop(page, base);
}

/**
 * 손잡이를 잡고 dy만큼 끈다. pauseMs > 0이면 놓기 전에 실제로 멈춘다(느린 끌기).
 * pauseMs가 0이면 빠른 끌기다. 판정이 쓰는 속도는 실제 시계가 아니라 포인터 이벤트의 timeStamp에서 나온다.
 * 그래서 이벤트 시각을 스텝당 10ms로 정해, 컴퓨터 부하와 상관없이 빠른 끌기가 되게 한다.
 * - 크로미움: CDP로 이벤트 시각을 직접 준다(#220).
 * - 그 밖(WebKit): page.mouse의 진짜 이벤트를 그대로 보내고, window 캡처 단계에서 그 이벤트의 timeStamp만
 *   정한 값으로 덮는다(#582). 앱 핸들러·포인터 캡처·Svelte 위임은 그대로 지난다.
 * stallMs는 마지막 move와 놓기 사이에 넣는 실제 지연이다. 느린 러너가 멈춘 경우를 흉내 낸다(#582).
 */
async function drag(page: Page, dy: number, { steps = 4, pauseMs = 0, stallMs = 0 } = {}) {
	const box = await handle(page).boundingBox();
	if (!box) throw new Error('손잡이가 없다');
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	if (pauseMs === 0 && page.context().browser()?.browserType().name() === 'chromium') {
		const cdp = await page.context().newCDPSession(page);
		try {
			const t0 = Date.now() / 1000;
			const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', py: number, i: number) =>
				cdp.send('Input.dispatchMouseEvent', {
					type,
					x,
					y: py,
					button: 'left',
					buttons: type === 'mouseReleased' ? 0 : 1,
					clickCount: 1,
					timestamp: t0 + (i * 10) / 1000
				});
			await send('mousePressed', y, 0);
			for (let i = 1; i <= steps; i += 1) await send('mouseMoved', y + (dy * i) / steps, i);
			if (stallMs) await page.waitForTimeout(stallMs);
			await send('mouseReleased', y + dy, steps + 1);
		} finally {
			await cdp.detach();
		}
		return;
	}
	await page.mouse.move(x, y);
	if (pauseMs === 0) await stampPointerEvents(page);
	try {
		await page.mouse.down();
		for (let i = 1; i <= steps; i += 1) {
			await page.mouse.move(x, y + (dy * i) / steps);
		}
		if (pauseMs) await page.waitForTimeout(pauseMs);
		if (stallMs) await page.waitForTimeout(stallMs);
		await page.mouse.up();
	} finally {
		if (pauseMs === 0) await unstampPointerEvents(page);
	}
}

const STAMP_KEY = '__sheetE2eUnstamp';

/** 이제부터 오는 pointerdown·move·up의 timeStamp를 10ms 간격 값으로 덮는다(#582). 진짜 이벤트 객체에 고유 속성을 더할 뿐이다. */
async function stampPointerEvents(page: Page) {
	await page.evaluate((key) => {
		const t0 = performance.now();
		let i = 0;
		const stamp = (e: Event) => {
			Object.defineProperty(e, 'timeStamp', { value: t0 + i * 10, configurable: true });
			i += 1;
		};
		const types = ['pointerdown', 'pointermove', 'pointerup'] as const;
		for (const t of types) window.addEventListener(t, stamp, { capture: true });
		(window as unknown as Record<string, () => void>)[key] = () => {
			for (const t of types) window.removeEventListener(t, stamp, { capture: true });
		};
	}, STAMP_KEY);
}

async function unstampPointerEvents(page: Page) {
	await page.evaluate((key) => (window as unknown as Record<string, (() => void) | undefined>)[key]?.(), STAMP_KEY);
}

test.describe('시트 끌기', () => {
	test('a fast drag up on the handle takes the sheet to the top (full)', async ({ page }) => {
		await open(page);
		await drag(page, -150);
		await settledTop(page, 0);
		await expect(handle(page)).toHaveAccessibleName('원래 크기로');
	});

	test('a fast flick down from base closes the sheet', async ({ page }) => {
		await open(page);
		await drag(page, 80);
		await expect(dialog(page)).toBeHidden();
	});

	test('a fast flick down from full returns to base, not closed', async ({ page }) => {
		await open(page);
		await handle(page).click();
		await settledTop(page, 0);
		await drag(page, 80);
		const { base } = await geometry(page);
		await settledTop(page, base);
	});

	// #582: 느린 러너가 마지막 move와 놓기 사이에 실제로 200ms 멈춰도 빠른 끌기는 빠른 끌기다.
	// 판정은 이벤트 시각으로 하므로, 실제 시계에 기대는 drag()라면 여기서 실패한다.
	test('a fast flick down from base still closes when the runner stalls 200ms before release', async ({ page }) => {
		await open(page);
		await drag(page, 80, { stallMs: 200 });
		await expect(dialog(page)).toBeHidden();
	});

	test('a fast flick down from full still returns to base when the runner stalls 200ms before release', async ({ page }) => {
		await open(page);
		await handle(page).click();
		await settledTop(page, 0);
		await drag(page, 80, { stallMs: 200 });
		const { base } = await geometry(page);
		await settledTop(page, base);
	});

	test('the top edge follows the finger and never goes above 0', async ({ page }) => {
		await open(page);
		const box = (await handle(page).boundingBox())!;
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x, y - 60, { steps: 3 });
		const { base } = await geometry(page);
		expect(Math.abs((await sheetTop(page)) - (base - 60))).toBeLessThan(2);
		await page.mouse.move(x, y - base - 200, { steps: 3 });
		expect(await sheetTop(page)).toBeGreaterThanOrEqual(-0.5);
		await page.mouse.up();
	});

	test('slow release 26pct below base closes', async ({ page }) => {
		await open(page);
		const { H, base } = await geometry(page);
		await drag(page, (H - base) * 0.26, { steps: 10, pauseMs: 150 });
		await expect(dialog(page)).toBeHidden();
	});

	test('slow release 24pct below base returns to base', async ({ page }) => {
		await open(page);
		const { H, base } = await geometry(page);
		await drag(page, (H - base) * 0.24, { steps: 10, pauseMs: 150 });
		await settledTop(page, base);
	});

	test('a quick move up then a 150ms pause is not a flick: snaps back to base', async ({ page }) => {
		await open(page);
		const { base } = await geometry(page);
		const dy = -Math.min(60, base / 2 - 10); // 기본 위끝 절반보다 아래에 멈춘다
		await drag(page, dy, { steps: 2, pauseMs: 150 });
		await settledTop(page, base);
	});

	test('slow release above half the base top goes full', async ({ page }) => {
		await open(page);
		const { base } = await geometry(page);
		await drag(page, -(base / 2 + 10), { steps: 10, pauseMs: 150 });
		await settledTop(page, 0);
	});

	test('dragging down below base fades the backdrop', async ({ page }) => {
		await open(page);
		const { base } = await geometry(page);
		const probe = () =>
			page.evaluate((y) => {
				const el = document.elementFromPoint(195, y) as HTMLElement | null;
				return el ? getComputedStyle(el).backgroundColor + '|' + getComputedStyle(el).opacity : '';
			}, base / 2);
		const before = await probe();
		const box = (await handle(page).boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 120, { steps: 5 });
		const during = await probe();
		await page.mouse.up();
		expect(during).not.toBe(before);
	});
});

test.describe('시트와 뒤로 가기', () => {
	test('opening adds one history entry: back once closes it and stays on the page', async ({ page }) => {
		await open(page);
		await page.goBack();
		await expect(dialog(page)).toBeHidden();
		expect(new URL(page.url()).pathname).toBe('/demo/sheet');
		await page.goBack();
		expect(new URL(page.url()).pathname).toBe('/');
	});

	test('changing height adds no history entries', async ({ page }) => {
		await open(page);
		await handle(page).click();
		await handle(page).click();
		await handle(page).click();
		await page.goBack();
		await expect(dialog(page)).toBeHidden();
		await page.goBack();
		expect(new URL(page.url()).pathname).toBe('/');
	});

	for (const [id, close] of [
		['escape', (p: Page) => p.keyboard.press('Escape')],
		['close_button', (p: Page) => dialog(p).getByRole('button', { name: '닫기' }).click()],
		['backdrop', (p: Page) => p.mouse.click(195, 20)]
	] as const) {
		test(`closing by ${id} uses history.back(): the next back leaves the page`, async ({ page }) => {
			await open(page);
			await close(page);
			await expect(dialog(page)).toBeHidden();
			expect(new URL(page.url()).pathname).toBe('/demo/sheet');
			await page.goBack();
			expect(new URL(page.url()).pathname).toBe('/');
		});
	}

	test('reopening after close starts at base height', async ({ page }) => {
		await open(page);
		await handle(page).click();
		await settledTop(page, 0);
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toBeHidden();
		await page.getByRole('button', { name: '시트 열기' }).click();
		const { base } = await geometry(page);
		await settledTop(page, base);
	});

	test('after closing, focus returns to the opener', async ({ page }) => {
		await open(page);
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toBeHidden();
		await expect(page.getByRole('button', { name: '시트 열기' })).toBeFocused();
	});
});

// #304: 포인터로 연 시트도 닫으면 연 버튼으로 포커스가 돌아간다(web-client-parts.md 1-3 접근성).
// WebKit(Safari)은 버튼을 눌러도 포커스를 옮기지 않는다. Playwright WebKit의 click·tap도 같다
// (12-15 확인: click·tap·mouse.click 뒤 document.activeElement가 body). 그래서 webkit-390에서 이 묶음이
// "열 때 포커스가 어디 있었나"에 기대지 않고 돌아가는지 본다. 열기 전에 포커스를 body로 둔다.
test.describe('시트를 닫으면 연 버튼으로 포커스가 돌아간다(포인터로 열기)', () => {
	const opener = (page: Page) => page.getByRole('button', { name: '시트 열기' });

	for (const [openId, openBy] of [
		['click', (p: Page) => opener(p).click()],
		['tap', (p: Page) => opener(p).tap()]
	] as const) {
		for (const [closeId, closeBy] of [
			['escape', (p: Page) => p.keyboard.press('Escape')],
			['close_button_click', (p: Page) => dialog(p).getByRole('button', { name: '닫기' }).click()],
			['close_button_tap', (p: Page) => dialog(p).getByRole('button', { name: '닫기' }).tap()],
			['backdrop_click', (p: Page) => p.mouse.click(195, 20)],
			['backdrop_tap', (p: Page) => p.touchscreen.tap(195, 20)]
		] as const) {
			test(`a sheet opened by ${openId} and closed by ${closeId} returns focus to the opener`, async ({ page }) => {
				await page.goto('/');
				await page.goto('/demo/sheet');
				await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
				await openBy(page);
				await expect(dialog(page)).toBeVisible();
				const { base } = await geometry(page);
				await settledTop(page, base);
				await closeBy(page);
				await expect(dialog(page)).toBeHidden();
				await expect(opener(page)).toBeFocused();
			});
		}
	}

	test('reopening by tap and closing again still returns focus to the opener', async ({ page }) => {
		await page.goto('/');
		await page.goto('/demo/sheet');
		for (let i = 0; i < 2; i += 1) {
			await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
			await opener(page).tap();
			await expect(dialog(page)).toBeVisible();
			const { base } = await geometry(page);
			await settledTop(page, base);
			await dialog(page).getByRole('button', { name: '닫기' }).tap();
			await expect(dialog(page)).toBeHidden();
			await expect(opener(page)).toBeFocused();
		}
	});
});

// #415(#304 후속): 포인터와 키보드가 섞인 경로. 다른 버튼을 누른 뒤, 연 버튼에 포커스를 두고 키로 시트를 연다.
// 시트를 닫으면 포커스는 키로 연 버튼(연 요소)으로 돌아가야 한다. 앞서 누른 다른 버튼으로 가면 안 된다.
// 명세: web-client-parts.md 1-3 접근성(연 버튼으로 포커스), ui/README "정한 약속"(#304). 키로 열면 연 버튼은 키를 받은 요소(포커스가 있던 요소)다(이슈 #415 3).
// 이 데모 페이지에는 버튼이 "시트 열기" 하나라, 테스트가 "다른 버튼"을 페이지에 더한다.
// QA 뮤턴트 c(키 입력에서 누른 기록을 비우지 않고, 누른 기록을 activeElement보다 앞세움)를 잡는다.
test.describe('키로 연 시트는 앞서 누른 다른 버튼이 아니라 연 버튼으로 포커스가 돌아간다', () => {
	const opener = (page: Page) => page.getByRole('button', { name: '시트 열기' });
	const other = (page: Page) => page.getByRole('button', { name: '다른 버튼', exact: true });

	async function withOtherButton(page: Page) {
		await page.goto('/');
		await page.goto('/demo/sheet');
		await expect(opener(page)).toBeVisible();
		await page.evaluate(() => {
			const b = document.createElement('button');
			b.type = 'button';
			b.textContent = '다른 버튼';
			b.style.cssText = 'position:fixed;left:20px;bottom:20px;min-width:120px;min-height:48px;z-index:1';
			document.body.appendChild(b);
		});
		await expect(other(page)).toBeVisible();
	}

	for (const [pressId, pressBy] of [
		['tap', (p: Page) => other(p).tap()],
		['click', (p: Page) => other(p).click()]
	] as const) {
		for (const [key, keyId] of [
			['Enter', 'enter'],
			[' ', 'space']
		] as const) {
			for (const [closeId, closeBy] of [
				['escape', (p: Page) => p.keyboard.press('Escape')],
				['close_button_tap', (p: Page) => dialog(p).getByRole('button', { name: '닫기' }).tap()]
			] as const) {
				test(`after ${pressId}_on_another_button_a_sheet_opened_by_${keyId}_on_the_focused_opener_and_closed_by_${closeId}_returns_focus_to_the_opener`, async ({ page }) => {
					await withOtherButton(page);
					await pressBy(page);
					await opener(page).focus();
					await expect(opener(page)).toBeFocused();
					await page.keyboard.press(key);
					await expect(dialog(page)).toBeVisible();
					const { base } = await geometry(page);
					await settledTop(page, base);
					await closeBy(page);
					await expect(dialog(page)).toBeHidden();
					await expect(opener(page)).toBeFocused();
					await expect(other(page)).not.toBeFocused();
				});
			}
		}
	}

	test('a_pointer_open_after_a_keyboard_open_still_returns_focus_to_the_pressed_opener', async ({ page }) => {
		// 반대 순서: 키로 한 번 열고 닫은 뒤 포인터로 다시 열어도 연 버튼으로 돌아간다(키 기록이 남아 방해하지 않는다)
		await withOtherButton(page);
		await opener(page).focus();
		await page.keyboard.press('Enter');
		await expect(dialog(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toBeHidden();
		await expect(opener(page)).toBeFocused();
		await other(page).tap();
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await opener(page).tap();
		await expect(dialog(page)).toBeVisible();
		const { base } = await geometry(page);
		await settledTop(page, base);
		await dialog(page).getByRole('button', { name: '닫기' }).tap();
		await expect(dialog(page)).toBeHidden();
		await expect(opener(page)).toBeFocused();
	});
});

test.describe('움직임', () => {
	test('normal motion: the height change animates', async ({ page }) => {
		await open(page);
		await handle(page).click();
		const n = await page.evaluate(() => document.getAnimations().length);
		expect(n).toBeGreaterThan(0);
	});

	test('reduced motion: no transition when the height changes or the sheet opens', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto('/');
		await page.goto('/demo/sheet');
		await page.getByRole('button', { name: '시트 열기' }).click();
		expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
		await handle(page).click();
		expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
		expect(await sheetTop(page)).toBeLessThan(1);
	});
});

test.describe('원칙(rules 1-3)', () => {
	test('with the sheet open: 48px targets, 13px text, AA contrast', async ({ page }) => {
		await open(page);
		const inDialog = async () => {
			const small = await findSmallTouchTargets(page);
			const text = await findSmallText(page);
			return { small, text };
		};
		expect(await inDialog()).toEqual({ small: [], text: [] });
		await page.addScriptTag({ path: AXE });
		const violations = await page.evaluate(async () => {
			const w = window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { nodes: { html: string }[] }[] }> } };
			const res = await w.axe.run(document.querySelector('[role=dialog]'), {
				runOnly: { type: 'rule', values: ['color-contrast'] },
				resultTypes: ['violations']
			});
			return res.violations.flatMap((v) => v.nodes.map((n) => n.html.slice(0, 80)));
		});
		expect(violations).toEqual([]);
	});

	test('the demo page has no placeholder anywhere', async ({ page }) => {
		await open(page);
		expect(await page.locator('[placeholder]').count()).toBe(0);
	});
});
