// 누름 없는 click(⋯에서 시작한 포인터 누름이 앞에 없이 ⋯에 온 click)도 메뉴를 연다(#700, 12-22 "표준방식").
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" 상태 이름 "누름 없는 click", "열기" 표 "여는 때"(⋯에 click이 올 때
// 연다, 한 길)·"누름 없는 click → 열린다. 앞의 포인터 누름과의 시간 거리로 막지 않는다"·"⋯를 길게 누르고 뗌 → click이 오지 않으면 열리지 않는다",
// "포커스" 표 "누름 없는 click → 첫 줄"(❓Q11-700b A), "경계" 표 "화면 읽기로 두 번 눌러 엶"·"아이폰에서 길게 누름 → 열리지 않는다. 다시 짧게 누르면 열린다".
// 시간을 기다리지 않고 이벤트 순서로 본다: (a) 문서를 연 바로 뒤 첫 click, (b) 포인터 탭으로 열고 닫은 바로 뒤의 click,
// (c) click이 따라오지 않은 pointerdown·pointerup(아이폰 길게 누름 꼴) → 열리지 않음 → 그 뒤의 click.
// 누름 없는 click은 detail 0 MouseEvent다(키보드·화면 읽기 click과 같은 꼴, places.ts bareClickOn).
// 끝 시험: 손가락 탭의 click이 MouseEvent(detail 1)로 오는 옛 브라우저 꼴은 포인터로 엶이다.
import { expect, test, type Page } from "@playwright/test";
import {
  ACTIONS_NAME,
  actionMenu,
  bareClickOn,
  expectPointerOpenedState,
  legacyMouseEventTap,
  centerOf,
  expectFirstRowFocused,
  menuNeverAppearsFor,
  menuStaysFor,
  openPlace,
  pointerPressWithoutClick,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 이름이 ⋯인 첫 버튼에 누름 없는 click(detail 0)을 보낸다(places.ts bareClickOn) */
async function bareClick(page: Page): Promise<void> {
  await bareClickOn(
    page.getByRole("button", { name: ACTIONS_NAME, exact: true }).first(),
  );
}

async function expectOpensAndStays(page: Page, why: string): Promise<void> {
  await expect(actionMenu(page), `${why}: click만으로 열린다`).toBeVisible();
  expect(await menuStaysFor(page, 300), `${why}: 열린 채 남는다`).toBe(true);
  // "포커스" 표 "누름 없는 click → 첫 줄"(❓Q11-700b A)
  await expectFirstRowFocused(page, why);
}

test("a_bare_click_without_pointer_events_right_after_the_document_opens_opens_the_menu", async ({
  page,
}) => {
  // (a) 시작 스크립트가 ⋯가 생기는 첫 프레임에 click을 보낸다.
  // 그때의 시각(문서를 연 뒤 ms)은 기록만 한다. 부하에 따라 달라서 조건으로 두지 않는다
  await openPlace(page, "diary-card");
  await page.addInitScript((name) => {
    const w = window as unknown as { __tdBareClickAt?: number };
    const tick = () => {
      const btn = [...document.querySelectorAll("button")].find(
        (b) => b.getAttribute("aria-label") === name,
      );
      if (btn) {
        w.__tdBareClickAt = performance.now();
        btn.dispatchEvent(
          // 누름 없는 click은 detail 0(places.ts bareClickOn과 같은 꼴)
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            detail: 0,
          }),
        );
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ACTIONS_NAME);
  await page.reload();
  const clickAt = () =>
    page.evaluate(
      () => (window as unknown as { __tdBareClickAt?: number }).__tdBareClickAt,
    );
  await expect.poll(clickAt).toBeGreaterThan(0);
  test.info().annotations.push({
    type: "bare-click-at-ms",
    description: String(await clickAt()),
  });
  await expectOpensAndStays(page, "문서를 연 바로 뒤");
});

test("a_bare_click_right_after_a_pointer_tap_opened_and_closed_the_menu_opens_it_again", async ({
  page,
}) => {
  // (b) 탭으로 열고, ⋯ 자리를 다시 탭해 닫는다(포인터 누르기가 막 끝남). 닫힘을 본 바로 다음 동작으로 click만 보낸다
  const o = await openPlace(page, "diary-card");
  await o.more.tap();
  expect(await menuStaysFor(page, 300), "탭으로 연 메뉴가 남는다").toBe(true);
  const c = await centerOf(o.more);
  await page.touchscreen.tap(c.x, c.y);
  await expect(actionMenu(page), "같은 ⋯ 탭이 닫는다").toHaveCount(0);
  await bareClick(page);
  await expectOpensAndStays(page, "포인터 탭으로 닫은 바로 뒤");
});

test("a_pointer_press_without_a_click_does_not_open_the_menu_and_a_bare_click_after_it_does", async ({
  page,
}) => {
  // (c) 아이폰 길게 누름처럼 ⋯에 pointerdown·pointerup만 오고 click은 오지 않은 누름 → 열리지 않는다("열기" 표 "⋯를 길게 누르고 뗌").
  // 그 뒤 누름 없는 click이 연다(앞의 누름은 뒤에 영향이 없다)
  const o = await openPlace(page, "diary-card");
  await pointerPressWithoutClick(page, o.more);
  expect(
    await menuNeverAppearsFor(page, 300),
    "click 없는 누름으로는 열리지 않는다",
  ).toBe(true);
  await bareClick(page);
  await expectOpensAndStays(page, "click 없는 누르기 뒤");
});

test("on_a_browser_whose_tap_click_is_a_plain_mouse_event_a_tap_still_opens_as_a_pointer_open", async ({
  page,
}) => {
  // "포커스" 표 "포인터로 엶 → 메뉴 상자, 강조 없음". 손가락 탭의 click이 PointerEvent가 아니라 MouseEvent(detail 1)로 오는 옛 브라우저
  // (예: iOS 16 Safari)에서도 앞에 ⋯ pointerdown·pointerup이 있으면 포인터로 엶이다. 누름 없는 click(detail 0)과 가른다
  const o = await openPlace(page, "diary-card");
  await legacyMouseEventTap(o.more);
  await expect(actionMenu(page), "열린다").toBeVisible();
  expect(await menuStaysFor(page, 300), "열린 채 남는다").toBe(true);
  await expectPointerOpenedState(page, "MouseEvent click 탭");
});
