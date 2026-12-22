// 답 동작 메뉴를 마우스(포인터)로 누르고·떼고·미끄러지는 시험(#700). 두 브라우저에서 돈다.
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "열기" 표(여는 때 = ⋯에 click이 올 때, ⋯ 밖으로 미끄러져 뗌,
// 열린 채 같은 ⋯를 다시 누름, 빠르게 두 번), "포커스" 표(포인터로 엶: 메뉴 상자, 고리 없음, 메뉴 이름), "줄 누르기" 표(누른 채 줄 밖으로
// 미끄러져 뗌, 눌림 모양은 떼면 사라짐, 마우스 올림 = ❓Q11-700a 추천 A), "닫은 뒤와 다시 열기" 표(포인터로 닫음),
// "경계" 표(컴퓨터에서 마우스로 엶 = 포인터로 엶).
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  deleteSheet,
  menuRow,
  paper,
  ROW_DELETE,
  ROW_EDIT,
} from "../diary/helpers";
import {
  ACTIONS_NAME,
  PLACES,
  actionMenu,
  centerOf,
  expectFirstRowFocused,
  expectPointerOpenedState,
  highlightState,
  menuNeverAppearsFor,
  menuStaysFor,
  openPlace,
  visibleWindows,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 모양을 견줄 때 쓰는 계산된 모양 */
async function look(l: Locator): Promise<string> {
  return l.evaluate((el) => {
    const s = getComputedStyle(el);
    const outline =
      s.outlineStyle === "none" || parseFloat(s.outlineWidth) === 0
        ? "none"
        : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`;
    return [s.backgroundColor, s.color, s.boxShadow, outline].join(" | ");
  });
}

/** 요소에 포커스 고리가 그려져 있는가(outline이 있거나 :focus-visible) */
async function hasFocusRing(l: Locator): Promise<boolean> {
  return l.evaluate((el) => {
    const s = getComputedStyle(el);
    const outline =
      s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
    return outline || el.matches(":focus-visible");
  });
}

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
  test.describe(`mouse open on ${place}`, () => {
    test("a_mouse_opened_menu_has_no_row_highlighted_and_focus_on_the_menu_box", async ({
      page,
    }) => {
      // "포커스" 표 1줄, "경계" 표 "컴퓨터에서 마우스로 엶 = 포인터로 엶"
      const o = await openPlace(page, place);
      await o.more.click();
      await expectPointerOpenedState(page);
    });

    test("the_menu_box_is_named_like_the_more_button", async ({ page }) => {
      // "포커스" 표 1줄 화면 읽기: 메뉴 이름은 ⋯의 읽는 이름과 같다("이 답에 할 수 있는 것")
      const o = await openPlace(page, place);
      await o.more.click();
      await expect(actionMenu(page)).toHaveAccessibleName(ACTIONS_NAME);
    });
  });
}

test.describe("when the press opens the menu", () => {
  test("the_menu_opens_when_the_mouse_button_is_released_not_when_pressed", async ({
    page,
  }) => {
    // "열기" 표 "여는 때": ⋯에 click이 올 때 연다. 누름이 시작될 때(pointerdown) 열지 않는다.
    // click은 단추를 뗀 뒤에 오므로 결과는 "뗀 뒤 열림"이다("시험" 6: 결과 그대로, 근거만 click)
    const o = await openPlace(page, "diary-card");
    const c = await centerOf(o.more);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    expect(
      await menuNeverAppearsFor(page, 300),
      "버튼이 눌려 있는 동안은 열리지 않는다",
    ).toBe(true);
    await page.mouse.up();
    await expect(actionMenu(page), "떼면 열린다").toBeVisible();
    expect(await menuStaysFor(page, 300)).toBe(true);
  });

  test("pressing_the_more_button_and_sliding_off_before_release_does_not_open_the_menu", async ({
    page,
  }) => {
    // "열기" 표: ⋯를 누른 채 ⋯ 밖으로 미끄러져 뗌 → 열리지 않는다
    const o = await openPlace(page, "diary-card");
    const c = await centerOf(o.more);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x - 150, c.y, { steps: 8 });
    await page.mouse.up();
    expect(await menuNeverAppearsFor(page, 500), "열리지 않는다").toBe(true);
  });

  test("pressing_the_same_more_button_again_while_open_closes_the_menu_and_it_stays_closed", async ({
    page,
  }) => {
    // "열기" 표: 메뉴가 열린 채 같은 ⋯를 다시 누름 → 닫힌다. 다시 열리지 않는다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const c = await centerOf(o.more);
    await page.mouse.click(c.x, c.y);
    await expect(actionMenu(page)).toHaveCount(0);
    expect(await menuNeverAppearsFor(page, 500), "다시 열리지 않는다").toBe(
      true,
    );
    await expect(visibleWindows(page)).toHaveCount(0);
  });

  test("a_double_click_on_the_more_button_ends_with_the_menu_closed", async ({
    page,
  }) => {
    // "열기" 표: 빠르게 두 번 누름 → 첫 누름이 열고 둘째 누름이 닫는다. 닫힌 채 끝난다
    const o = await openPlace(page, "diary-card");
    const c = await centerOf(o.more);
    await page.mouse.dblclick(c.x, c.y);
    await expect(actionMenu(page)).toHaveCount(0);
    expect(await menuNeverAppearsFor(page, 500), "닫힌 채 끝난다").toBe(true);
  });
});

test.describe("focus ring and open look", () => {
  test("the_menu_box_draws_no_focus_ring_when_opened_by_pointer", async ({
    page,
  }) => {
    // "포커스" 표 1줄: 메뉴 상자에는 포커스 고리를 그리지 않는다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expectPointerOpenedState(page);
    expect(await hasFocusRing(actionMenu(page))).toBe(false);
  });

  test("after_a_pointer_close_the_more_button_has_focus_but_no_focus_ring_and_no_open_look", async ({
    page,
  }) => {
    // "닫은 뒤와 다시 열기" 표: 닫히면 포커스는 ⋯. 포인터로 닫음 → ⋯에 포커스 고리 없음(:focus-visible),
    // ⋯의 눌린 색(열림 표시)도 사라진다(대표가 본 "회색 칠"이 ⋯에 남지 않게)
    const o = await openPlace(page, "diary-card");
    await page.mouse.move(1, 1);
    const before = await look(o.more);
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const p = await outsidePoint(page);
    await page.mouse.click(p.x, p.y);
    await expect(actionMenu(page)).toHaveCount(0);
    await expect(o.more, "포커스는 ⋯").toBeFocused();
    expect(await hasFocusRing(o.more), "⋯에 포커스 고리가 없다").toBe(false);
    await expect(o.more).not.toHaveAttribute("aria-expanded", "true");
    expect(await look(o.more), "열기 전 모양과 같다(눌린 색 없음)").toBe(
      before,
    );
  });
});

test.describe("pressing a row", () => {
  test("pressing_a_row_and_sliding_out_of_the_menu_before_release_does_nothing_and_keeps_it_open", async ({
    page,
  }) => {
    // "줄 누르기" 표: 누른 채 줄 밖(메뉴 밖)으로 미끄러져 뗌 → 눌림 모양이 사라진다. 아무 동작도 하지 않는다. 메뉴는 열린 채다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const row = menuRow(actionMenu(page), ROW_DELETE);
    const m = await actionMenu(page).boundingBox();
    if (!m) throw new Error("메뉴가 보이지 않는다");
    const c = await centerOf(row);
    const away = { x: Math.max(8, m.x - 60), y: c.y };
    await page.mouse.move(away.x, away.y);
    const rowLook = await look(row);
    await page.mouse.move(c.x, c.y, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(away.x, away.y, { steps: 8 });
    await page.mouse.up();
    expect(await menuStaysFor(page, 500), "메뉴는 열린 채다").toBe(true);
    await expect(deleteSheet(page), "지우기 창이 뜨지 않는다").toHaveCount(0);
    await expect(visibleWindows(page)).toHaveCount(0);
    expect(await look(row), "눌림 모양이 사라졌다").toBe(rowLook);
    const s = await highlightState(page);
    expect(s.highlighted, "강조된 줄이 없다").toBe(0);
    expect(s.focusOnRow, "줄에 포커스가 없다").toBe(false);
  });

  test("pressing_a_row_and_sliding_to_another_row_before_release_does_nothing_and_keeps_it_open", async ({
    page,
  }) => {
    // "줄 누르기" 표: 누른 채 다른 줄로 미끄러져 뗌 → 아무 동작도 하지 않는다(지우기 줄로 미끄러져 실수로 지우지 않게)
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const from = await centerOf(menuRow(actionMenu(page), ROW_EDIT));
    const to = await centerOf(menuRow(actionMenu(page), ROW_DELETE));
    await page.mouse.move(from.x, from.y, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    expect(await menuStaysFor(page, 500), "메뉴는 열린 채다").toBe(true);
    await expect(deleteSheet(page), "지우기 창이 뜨지 않는다").toHaveCount(0);
    await expect(visibleWindows(page), "고치기도 하지 않는다").toHaveCount(0);
    await expect(paper(page), "글쓰기가 열리지 않는다").toHaveCount(0);
  });

  test("pressing_and_releasing_on_the_same_row_does_that_rows_action", async ({
    page,
  }) => {
    // "줄 누르기" 표: 같은 줄 위에서 뗌 → 그 줄의 동작을 한다. 메뉴가 닫힌다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    await menuRow(actionMenu(page), ROW_DELETE).click();
    await expect(deleteSheet(page)).toBeVisible();
    await expect(actionMenu(page)).toHaveCount(0);
  });
});

test.describe("mouse hover on a row (Q11-700a A)", () => {
  // 터치를 켠 설정(playwright.config.ts hasTouch)에서는 브라우저가 hover: none으로 답한다. 마우스만 있는 컴퓨터로 본다
  test.use({ hasTouch: false });
  test("hovering_a_row_with_a_mouse_draws_no_focus_ring_and_the_down_arrow_still_starts_at_the_first_row", async ({
    page,
  }) => {
    // ❓Q11-700a 추천 A(브리핑대로): 마우스 올림 모양은 강조(포커스 고리)와 다른 모양이다. 올림은 강조가 아니므로
    // "포인터로 연 뒤 키" 표 "↓(아직 강조된 줄 없음) → 첫 줄"이 그대로다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expectPointerOpenedState(page);
    const del = menuRow(actionMenu(page), ROW_DELETE);
    const c = await centerOf(del);
    await page.mouse.move(c.x, c.y, { steps: 4 });
    // 강조는 포커스 고리가 보이는 모양이다(상태 이름 표). 올린 줄에는 고리가 없다
    expect(await hasFocusRing(del), "올린 줄에 포커스 고리가 없다").toBe(
      false,
    );
    await page.keyboard.press("ArrowDown");
    await expectFirstRowFocused(page, "올린 뒤 ↓");
  });

  test("on_a_hover_capable_device_hovering_a_row_shows_a_hover_look", async ({
    page,
  }) => {
    // ❓Q11-700a 추천 A: 마우스처럼 올릴 수 있는 기기(hover: hover)에서만 옅은 올림 모양. 모양은 designer라 "바뀐다"만 본다
    const o = await openPlace(page, "diary-card");
    test.skip(
      !(await page.evaluate(() => matchMedia("(hover: hover)").matches)),
      "이 브라우저 설정은 hover: hover가 아니다",
    );
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const del = menuRow(actionMenu(page), ROW_DELETE);
    const m = await actionMenu(page).boundingBox();
    if (!m) throw new Error("메뉴가 보이지 않는다");
    const c = await centerOf(del);
    await page.mouse.move(Math.max(8, m.x - 60), c.y);
    const off = await look(del);
    await page.mouse.move(c.x, c.y, { steps: 4 });
    await expect.poll(() => look(del), "올리면 모양이 바뀐다").not.toBe(off);
  });
});
