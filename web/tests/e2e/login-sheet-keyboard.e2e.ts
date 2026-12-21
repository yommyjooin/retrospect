// #640 iOS 카카오톡 인앱 브라우저: 번호 로그인 시트의 입력칸을 누르면 화면이 시트 아래 빈 곳으로 밀림.
// 실제 iOS 키보드는 흉내 낼 수 없다(Playwright WebKit은 키보드가 없다). 원인과 고침이 기대는 두 가지를 본다.
// 1) 시트가 올라오는 중에 하는 프로그램 포커스는 preventScroll이다(iOS가 칸을 화면 밖 아래로 보고 화면을 밀지 않게). 번호·인증번호 단계 모두.
// 2) visualViewport가 줄고 아래로 밀린 상태(키보드 + iOS 팬)를 가짜로 만들면 시트가 보이는 영역 안에 놓이고, 돌려놓으면 제자리로 돌아온다.
import { expect, test, type Page } from '@playwright/test';
import { installApi } from '../acceptance/flow-01c/fake-api';
import { PHONE_DIGITS, dialog, otpField, phoneField, phoneLogin, requestCode } from '../acceptance/flow-01c/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

type Spy = { inDialog: boolean; preventScroll?: boolean };
type FakeVV = EventTarget & { height: number; offsetTop: number };

async function plantSpies(page: Page) {
	await page.addInitScript(() => {
		const w = window as unknown as { __focus: Spy[]; __vv: FakeVV };
		w.__focus = [];
		// eslint-disable-next-line @typescript-eslint/unbound-method -- 아래에서 this를 넘겨 부른다
		const origFocus = HTMLElement.prototype.focus;
		HTMLElement.prototype.focus = function (this: HTMLElement, opts?: FocusOptions) {
			w.__focus.push({ inDialog: !!this.closest('[role=dialog]'), preventScroll: opts?.preventScroll });
			return origFocus.call(this, opts);
		};
		// 가짜 visualViewport(watchKeyboard가 이것을 듣는다)
		const vv = Object.assign(new EventTarget(), {
			height: innerHeight,
			width: innerWidth,
			offsetTop: 0,
			offsetLeft: 0,
			pageTop: 0,
			pageLeft: 0,
			scale: 1
		}) as FakeVV;
		Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
		w.__vv = vv;
	});
}

async function setVisual(page: Page, height: number, offsetTop: number) {
	await page.evaluate(
		([h, t]: [number, number]) => {
			const vv = (window as unknown as { __vv: FakeVV }).__vv;
			vv.height = h;
			vv.offsetTop = t;
			vv.dispatchEvent(new Event('resize'));
		},
		[height, offsetTop] as [number, number]
	);
}

const box = async (page: Page) => {
	const b = await page.getByRole('dialog').boundingBox();
	if (!b) throw new Error('no dialog');
	return { top: b.y, bottom: b.y + b.height };
};

test('sheet_focus_calls_do_not_scroll_on_phone_and_otp_steps', async ({ page }) => {
	await plantSpies(page);
	await installApi(page);
	await page.goto('/');
	await phoneLogin(page).click();
	await expect(phoneField(dialog(page))).toBeFocused();
	await phoneField(dialog(page)).pressSequentially(PHONE_DIGITS);
	await requestCode(dialog(page)).click();
	await expect(otpField(dialog(page))).toBeFocused();
	const calls = await page.evaluate(() => (window as unknown as { __focus: Spy[] }).__focus);
	const inSheet = calls.filter((c) => c.inDialog);
	expect(inSheet.length).toBeGreaterThanOrEqual(3); // 닫기 버튼, 번호 칸, 인증번호 칸
	for (const c of inSheet) expect(c.preventScroll).toBe(true);
});

test('sheet_stays_inside_the_visible_area_while_keyboard_pans_and_returns_after', async ({ page }) => {
	await plantSpies(page);
	await installApi(page);
	await page.goto('/');
	await phoneLogin(page).click();
	await expect(phoneField(dialog(page))).toBeVisible();
	// 올라오는 움직임(220ms)이 끝나 위치가 자리 잡을 때까지 기다린다
	await expect.poll(async () => (await box(page)).bottom).toBeCloseTo(await page.evaluate(() => innerHeight), 0);
	const before = await box(page);
	const h = await page.evaluate(() => innerHeight);

	// 키보드 300px + iOS가 보이는 영역을 200px 아래로 민 상태
	await setVisual(page, h - 300 - 200, 200);
	await expect.poll(async () => (await box(page)).bottom).toBeCloseTo(h - 300, 0);
	// 위끝은 보이는 영역 위끝(200) + 56px. top 전환(220ms)이 끝날 때까지 본다
	await expect.poll(async () => (await box(page)).top).toBeCloseTo(200 + 56, 0);
	await expect(phoneField(dialog(page))).toBeInViewport();
	// 시트 바탕이 키보드 뒤 화면 맨 아래까지 닿는다(::after 높이 = 키보드 300px, 맨 아래 한 점이 시트 것)
	const tail = () =>
		page.evaluate(() => {
			const d = document.querySelector('[role=dialog]')!;
			const hit = document.elementFromPoint(innerWidth / 2, innerHeight - 2);
			return { height: getComputedStyle(d, '::after').height, hitsSheet: !!hit?.closest('[role=dialog]') };
		});
	expect(await tail()).toEqual({ height: '300px', hitsSheet: true });

	// 키보드가 닫히면 제자리
	await setVisual(page, h, 0);
	await expect.poll(async () => (await box(page)).bottom).toBeCloseTo(h, 0);
	await expect.poll(async () => (await box(page)).top).toBeCloseTo(before.top, 0);
	expect((await tail()).height).toBe('0px');
});
