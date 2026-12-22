// 답 동작 메뉴를 손가락으로 짧게 한 번 눌러 연다(#700, 12-22 대표 실기기: "가볍게 누르면 아래 선택 박스들 안 뜨고 길게 눌러야지 뜨고").
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "열기" 표(짧게 한 번 누르고 뗌, 여는 click 뒤 메뉴를 연 누름이
// 메뉴를 닫는 일은 없음, 열린 채 같은 ⋯에 click, 빠르게 두 번), "메뉴 밖 누름" 표, "포커스" 표(포인터로 엶),
// "경계" 표(키보드를 붙인 태블릿에서 손가락으로 엶), "줄 누르기" 표(그 줄에 click이 옴, 키보드로 엶 × 손가락으로 줄을 누름),
// 03-answer.md "내 답 읽기의 [지우기]"(마당 ⋯도 같은 규칙).
//
// 재현 방법: locator.tap()은 터치 시작·끝 뒤에 브라우저가 만드는 click까지 보낸다(Chromium·WebKit 모두, 2026-12-22 확인).
// 첫 판 구현은 손을 뗄 때(pointerup) 메뉴를 열고, 따라온 click을 메뉴 밖을 받는 요소가 받아 메뉴를 닫았다(#700 고장).
// 명세는 "⋯에 click이 올 때 연다"(12-22 대표 "표준방식")라 tap() 한 번으로 이 순서를 본다. 따로 click을 보내지 않는다.
// 그래서 이 파일은 WebKit job 목록에도 있다(실기기 iOS 버그).
import { expect, test, type Page } from "@playwright/test";
import { deleteSheet, menuRow, ROW_DELETE } from "../diary/helpers";
import {
  PLACES,
  actionMenu,
  centerOf,
  expectFirstRowFocused,
  expectPointerOpenedState,
  menuNeverAppearsFor,
  menuStaysFor,
  openPlace,
  rows,
  visibleWindows,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 메뉴 밖의 빈 자리 한 점: 화면 왼쪽 12px, 메뉴 아래 40px(자리가 없으면 메뉴 위 40px) */
async function outsidePoint(page: Page): Promise<{ x: number; y: number }> {
  const m = await actionMenu(page).boundingBox();
  if (!m) throw new Error("메뉴가 보이지 않는다");
  const vh = page.viewportSize()?.height ?? 0;
  const below = m.y + m.height + 40;
  const y = below < vh - 90 ? below : m.y - 40;
  expect(12, "누르는 점이 메뉴 밖").toBeLessThan(m.x);
  return { x: 12, y };
}

for (const place of PLACES) {
  test.describe(`short tap on ${place}`, () => {
    test("a_short_tap_on_the_more_button_opens_the_menu_and_it_stays_open_after_the_finger_lifts", async ({
      page,
    }) => {
      // "열기" 1줄: 짧게 한 번 누르고 뗌 → 열린다. 손을 뗀 뒤에도 열린 채 남는다
      const o = await openPlace(page, place);
      await o.more.tap();
      await expect(actionMenu(page), "짧은 탭 한 번에 열린다").toBeVisible();
      expect(
        await menuStaysFor(page, 500),
        "손을 뗀 뒤 500ms 동안 한 번도 닫히지 않는다",
      ).toBe(true);
      await expect(actionMenu(page)).toBeVisible();
      await expect(o.more).toHaveAttribute("aria-expanded", "true");
    });

    test("a_short_tap_opens_with_no_row_highlighted_and_focus_on_the_menu_box", async ({
      page,
    }) => {
      // "포커스" 표 1줄: 포인터로 엶 → 포커스는 메뉴 상자, 어느 줄도 강조 없음(12-22 대표 "떠도 고치기는 회색바탕")
      const o = await openPlace(page, place);
      await o.more.tap();
      await expectPointerOpenedState(page, "탭 직후");
      expect(await menuStaysFor(page, 400)).toBe(true);
      await expectPointerOpenedState(page, "탭 400ms 뒤");
    });

    test("after_a_tap_open_the_down_arrow_key_focuses_the_first_row", async ({
      page,
    }) => {
      // "경계" 표: 키보드를 붙인 태블릿에서 손가락으로 엶 → 포인터로 엶. 그 뒤 화살표를 누르면 첫 줄
      const o = await openPlace(page, place);
      await o.more.tap();
      await expectPointerOpenedState(page);
      await page.keyboard.press("ArrowDown");
      await expectFirstRowFocused(page, "탭으로 연 뒤 ↓");
    });

    test("tapping_the_delete_row_in_a_tap_opened_menu_opens_the_delete_window_and_it_stays", async ({
      page,
    }) => {
      // "줄 누르기" 표: 같은 줄 위에서 뗌 → 그 줄의 동작을 한다. 메뉴가 닫힌다.
      // 줄을 누른 탭의 합성 click이 새로 열린 창을 닫지 않는지도 본다(같은 모양의 고장)
      const o = await openPlace(page, place);
      await o.more.tap();
      await expect(actionMenu(page)).toBeVisible();
      expect(await menuStaysFor(page, 300)).toBe(true);
      await menuRow(actionMenu(page), ROW_DELETE).tap();
      const win = deleteSheet(page);
      await expect(win, "지우기 확인 창").toBeVisible();
      await expect(actionMenu(page)).toHaveCount(0);
      // 창이 열린 채 남는다(탭의 뒤따르는 click이 창을 닫지 않는다). 남는 것을 보는 시간이라 정해진 시간을 기다린다
      await page.waitForTimeout(500);
      await expect(win).toBeVisible();
    });
  });
}

test.describe("tap on the diary card more button", () => {
  test("tapping_the_more_button_again_while_open_closes_the_menu_and_it_stays_closed", async ({
    page,
  }) => {
    // "열기" 표: 메뉴가 열린 채 같은 ⋯를 다시 누름 → 닫힌다. 다시 열리지 않는다
    const o = await openPlace(page, "diary-card");
    await o.more.tap();
    await expect(actionMenu(page)).toBeVisible();
    expect(await menuStaysFor(page, 400), "첫 탭으로 열린 채 남는다").toBe(
      true,
    );
    // 열린 동안 ⋯ 위를 다른 요소가 덮을 수 있다(구현에 따라). 요소가 아니라 ⋯의 자리를 누른다
    const c = await centerOf(o.more);
    await page.touchscreen.tap(c.x, c.y);
    await expect(actionMenu(page), "둘째 탭이 닫는다").toHaveCount(0);
    expect(
      await menuNeverAppearsFor(page, 500),
      "닫힌 뒤 다시 열리지 않는다",
    ).toBe(true);
    await expect(o.more).not.toHaveAttribute("aria-expanded", "true");
  });

  test("two_quick_taps_on_the_more_button_end_with_the_menu_closed", async ({
    page,
  }) => {
    // "열기" 표: 빠르게 두 번 누름 → 첫 누름이 열고 둘째 누름이 닫는다. 닫힌 채 끝난다
    const o = await openPlace(page, "diary-card");
    const c = await centerOf(o.more);
    await page.touchscreen.tap(c.x, c.y);
    await page.touchscreen.tap(c.x, c.y);
    await expect(actionMenu(page)).toHaveCount(0);
    expect(await menuNeverAppearsFor(page, 500), "닫힌 채 끝난다").toBe(true);
  });

  test("tapping_outside_a_tap_opened_menu_closes_it_without_doing_the_action_there", async ({
    page,
  }) => {
    // M-3·M-4 "메뉴 밖 어디를 눌러도 닫힌다, 그 자리의 동작은 하지 않는다"(손가락으로)
    const o = await openPlace(page, "diary-card");
    await o.more.tap();
    await expect(actionMenu(page)).toBeVisible();
    expect(await menuStaysFor(page, 300)).toBe(true);
    const p = await outsidePoint(page);
    await page.touchscreen.tap(p.x, p.y);
    await expect(actionMenu(page)).toHaveCount(0);
    // 그 자리(카드를 누르면 한 장 화면)의 동작을 하지 않는다. 일어나지 않음을 보는 시간이라 정해진 시간을 기다린다
    await page.waitForTimeout(400);
    await expect(visibleWindows(page)).toHaveCount(0);
  });

  test("a_keyboard_opened_menu_then_tapping_a_row_does_that_rows_action", async ({
    page,
  }) => {
    // "줄 누르기" 표: 키보드로 엶 × 손가락으로 줄을 누름 → 강조는 그대로 두고, 누른 줄의 동작을 한다
    const o = await openPlace(page, "diary-card");
    await o.more.focus();
    await page.keyboard.press("Enter");
    await expectFirstRowFocused(page, "Enter로 엶");
    await expect(rows(page)).toHaveCount(3);
    await menuRow(actionMenu(page), ROW_DELETE).tap();
    await expect(deleteSheet(page)).toBeVisible();
    await expect(actionMenu(page)).toHaveCount(0);
  });
});
