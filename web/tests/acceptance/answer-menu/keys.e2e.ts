// 답 동작 메뉴의 키보드: 키보드로 엶과 포인터로 연 뒤의 키, 닫았다 다시 엶(#700). 두 브라우저에서 돈다.
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "포커스" 표(키보드로 엶 Enter·Space·↓·↑ → 첫 줄),
// "포인터로 연 뒤 키" 표(↓·↑ → 첫 줄, 그 뒤 한 줄씩, Enter·Space는 아무 일 없음, Esc는 닫고 ⋯로),
// "닫은 뒤와 다시 열기" 표(앞서 연 때의 강조가 남지 않는다).
// 키보드로 Enter를 눌러 연 첫 줄 포커스와 화살표 이동은 ../diary/action-menu.e2e.ts(keyboard 묶음)에도 있다.
import { expect, test, type Page } from "@playwright/test";
import {
  deleteSheet,
  menuRow,
  paper,
  ROW_DELETE,
  ROW_EDIT,
  ROW_PRIVATE,
} from "../diary/helpers";
import {
  PLACES,
  actionMenu,
  expectFirstRowFocused,
  expectPointerOpenedState,
  menuStaysFor,
  openPlace,
  visibleWindows,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 키 이름(ASCII id) → Playwright 키 */
const OPEN_KEYS = [
  { id: "enter", key: "Enter" },
  { id: "space", key: "Space" },
  { id: "arrow_down", key: "ArrowDown" },
  { id: "arrow_up", key: "ArrowUp" },
] as const;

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
  test.describe(`keyboard open on ${place}`, () => {
    for (const k of OPEN_KEYS) {
      test(`opening_with_${k.id}_puts_focus_on_the_first_row`, async ({
        page,
      }) => {
        // "포커스" 표 2줄: 키보드로 엶(Enter·Space·↓·↑) → 첫 줄에 포커스·강조
        const o = await openPlace(page, place);
        await o.more.focus();
        await page.keyboard.press(k.key);
        await expect(actionMenu(page), `${k.key}로 열린다`).toBeVisible();
        await expectFirstRowFocused(page, `${k.key}로 엶`);
      });
    }
  });

  test.describe(`keys after a pointer open on ${place}`, () => {
    for (const k of [
      { id: "enter", key: "Enter" },
      { id: "space", key: "Space" },
    ] as const) {
      test(`${k.id}_with_no_row_highlighted_does_nothing_and_keeps_the_menu_open`, async ({
        page,
      }) => {
        // "포인터로 연 뒤 키" 표: Enter·Space(강조된 줄 없음) → 아무 일도 없다. 메뉴는 열린 채다
        const o = await openPlace(page, place);
        const windows = await visibleWindows(page).count();
        const papers = await paper(page).filter({ visible: true }).count();
        await o.more.click();
        await expectPointerOpenedState(page);
        await page.keyboard.press(k.key);
        // 아무 일도 일어나지 않음을 보는 시간이다(메뉴가 그 사이 한 번도 닫히지 않는다)
        expect(await menuStaysFor(page, 500), "메뉴는 열린 채다").toBe(true);
        await expect(deleteSheet(page), "지우기 창이 뜨지 않는다").toHaveCount(
          0,
        );
        await expect(visibleWindows(page), "새 창이 없다").toHaveCount(windows);
        await expect(
          paper(page).filter({ visible: true }),
          "글쓰기가 새로 열리지 않는다",
        ).toHaveCount(papers);
        await expectPointerOpenedState(page, `${k.key} 뒤`);
      });
    }

    test("the_down_arrow_after_a_pointer_open_focuses_the_first_row", async ({
      page,
    }) => {
      // "포인터로 연 뒤 키" 표: ↓(아직 강조된 줄 없음) → 첫 줄에 포커스·강조
      const o = await openPlace(page, place);
      await o.more.click();
      await expectPointerOpenedState(page);
      await page.keyboard.press("ArrowDown");
      await expectFirstRowFocused(page, "포인터로 연 뒤 ↓");
    });

    test("escape_after_a_pointer_open_closes_the_menu_and_focus_returns_to_the_more_button", async ({
      page,
    }) => {
      // "포인터로 연 뒤 키" 표: Esc → 메뉴가 닫힌다. 포커스는 ⋯
      const o = await openPlace(page, place);
      const windows = await visibleWindows(page).count();
      await o.more.click();
      await expectPointerOpenedState(page);
      await page.keyboard.press("Escape");
      await expect(actionMenu(page)).toHaveCount(0);
      await expect(o.more).toBeFocused();
      await expect(visibleWindows(page), "메뉴만 닫힌다").toHaveCount(windows);
    });
  });
}

test.describe("arrow keys after a pointer open on the diary card", () => {
  test("after_a_pointer_open_the_down_arrow_starts_at_the_first_row_then_moves_one_row_at_a_time", async ({
    page,
  }) => {
    // "포인터로 연 뒤 키" 표: ↓ → 첫 줄. 그 뒤 ↓·↑는 지금 규칙(한 줄씩)
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expectPointerOpenedState(page);
    const menu = actionMenu(page);
    await page.keyboard.press("ArrowDown");
    await expect(menuRow(menu, ROW_EDIT)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menuRow(menu, ROW_PRIVATE)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menuRow(menu, ROW_DELETE)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(menuRow(menu, ROW_PRIVATE)).toBeFocused();
  });

  test("after_a_pointer_open_the_up_arrow_also_starts_at_the_first_row_not_the_last", async ({
    page,
  }) => {
    // "포인터로 연 뒤 키" 표: ↑도 첫 줄(끝 줄로 보내지 않는다, planner 판단)
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expectPointerOpenedState(page);
    await page.keyboard.press("ArrowUp");
    await expect(menuRow(actionMenu(page), ROW_EDIT)).toBeFocused();
    await expect(menuRow(actionMenu(page), ROW_DELETE)).not.toBeFocused();
  });

  test("enter_after_moving_to_a_row_with_the_arrow_does_that_rows_action", async ({
    page,
  }) => {
    // "포인터로 연 뒤 키" 표: 화살표로 강조된 줄이 생긴 뒤의 Enter는 그 줄을 고른다(지금 규칙)
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expectPointerOpenedState(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(menuRow(actionMenu(page), ROW_DELETE)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(deleteSheet(page)).toBeVisible();
  });
});

test.describe("closing and reopening", () => {
  test("a_pointer_reopen_after_a_keyboard_open_leaves_no_highlight", async ({
    page,
  }) => {
    // "닫은 뒤와 다시 열기" 표: 닫았다가 다시 엶 → 앞서 연 때의 강조가 남지 않는다. 이번에 연 길(포인터)을 따른다
    const o = await openPlace(page, "diary-card");
    await o.more.focus();
    await page.keyboard.press("Enter");
    await expectFirstRowFocused(page, "Enter로 엶");
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
    await o.more.click();
    await expectPointerOpenedState(page, "포인터로 다시 엶");
  });

  test("a_pointer_reopen_after_moving_with_arrow_keys_leaves_no_highlight", async ({
    page,
  }) => {
    // "닫은 뒤와 다시 열기" 표: 포인터로 연 뒤 화살표로 둘째 줄까지 → 바깥 누르기로 닫음 → 포인터로 다시 엶 → 강조 없음
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expectPointerOpenedState(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(menuRow(actionMenu(page), ROW_PRIVATE)).toBeFocused();
    const p = await outsidePoint(page);
    await page.mouse.click(p.x, p.y);
    await expect(actionMenu(page)).toHaveCount(0);
    await o.more.click();
    await expectPointerOpenedState(page, "포인터로 다시 엶");
  });

  test("a_keyboard_reopen_after_a_pointer_open_puts_focus_on_the_first_row", async ({
    page,
  }) => {
    // "닫은 뒤와 다시 열기" 표: 이번에 연 길(키보드)로 "포커스" 표를 새로 따른다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expectPointerOpenedState(page);
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
    await expect(o.more).toBeFocused();
    await page.keyboard.press("Space");
    await expectFirstRowFocused(page, "Space로 다시 엶");
  });
});
