// 메뉴 밖 누름(#700, 12-22 대표 "표준방식으로 바꿔"): 메뉴가 열린 동안 메뉴 상자와 그 ⋯ 밖에서 시작한 포인터 누름은 시작될 때 메뉴를 닫고,
// 그 누름 아래의 요소는 동작하지 않는다. 그 뒤 새로 시작한 누름은 평소대로 동작한다.
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" 상태 이름 "메뉴 밖 누름", "메뉴 밖 누름" 표(시작될 때 닫힘,
// 아래 요소 동작 없음, 끌기로 이어짐, 끝난 뒤 새 누름, 메뉴 안에서 시작한 누름, 밖에서 시작해 안에서 뗌, 오른쪽·가운데 단추), 닫는 때 기준 ①,
// "열기" 표 "메뉴가 열린 채 같은 ⋯를 누르고 click 없이 끝남", "경계" 표(다른 답의 ⋯, 하단 탭, 끌어 뗀 뒤 ⋯ 짧은 탭), "시험" 2·3·7.
// M-3·M-4 "메뉴 밖 어디를 눌러도 닫힌다. 닫을 때 그 자리의 동작(탭 이동 포함)은 하지 않는다".
// 메뉴 밖을 무엇이 받는지(덮개 요소 등)는 가정하지 않는다. 누르는 점은 화면에서 잰다(places.ts outsidePoint).
//
// 누름의 시작·끝을 나눠야 하는 시험: Chromium은 CDP 터치, WebKit은 CDP 터치가 없어 마우스(down·up)로 본다.
// 시간(0·250·700ms)은 "앞 누름과의 시간 거리로 막지 않는다"를 보는 시험의 조건이다(화면 상태를 기다리는 것이 아니다).
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  DIARY_PATH,
  actionsButton,
  deleteSheet,
  diaryAnswer,
  KEEP,
  menuRow,
  ROW_DELETE,
  tabItem,
} from "../diary/helpers";
import { cardButton, onePage } from "../season-view/helpers";
import {
  CARD_QS,
  PLACES,
  Touch,
  actionMenu,
  centerOf,
  expectFirstRowFocused,
  isInBox,
  menuNeverAppearsFor,
  menuStaysFor,
  openPlace,
  outsideDrag,
  outsidePoint,
  visibleWindows,
  type Opened,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const pid = (place: string) => place.replace("-", "_");

/** 누름을 시작만 한다(Chromium 터치 / WebKit 마우스). 끝내는 함수를 돌려준다 */
async function startPress(
  page: Page,
  browserName: string,
  x: number,
  y: number,
): Promise<{
  moveTo: (x: number, y: number) => Promise<void>;
  end: () => Promise<void>;
}> {
  if (browserName === "chromium") {
    const t = await Touch.open(page);
    await t.start(x, y);
    let cx = x;
    let cy = y;
    return {
      moveTo: async (nx, ny) => {
        await t.drag(cx, cy, nx, ny, 6);
        cx = nx;
        cy = ny;
      },
      end: () => t.end(),
    };
  }
  await page.mouse.move(x, y);
  await page.mouse.down();
  return {
    moveTo: (nx, ny) => page.mouse.move(nx, ny, { steps: 6 }),
    end: () => page.mouse.up(),
  };
}

async function tapOpensAndStays(page: Page, o: Opened, why: string) {
  await o.more.tap();
  await expect(actionMenu(page), `${why}: 짧은 탭으로 열린다`).toBeVisible();
  expect(
    await menuStaysFor(page, 500),
    `${why}: 손을 뗀 뒤 500ms 동안 닫히지 않는다`,
  ).toBe(true);
}

/** 화면 안에서 메뉴 상자 밖에 가운데가 있는 첫 요소 */
async function firstOutsideMenu(
  page: Page,
  candidates: Locator[],
): Promise<Locator> {
  const m = await actionMenu(page).boundingBox();
  if (!m) throw new Error("메뉴가 보이지 않는다");
  const vh = page.viewportSize()?.height ?? 0;
  for (const l of candidates) {
    const b = await l.boundingBox();
    if (!b) continue;
    const c = { x: b.x + Math.min(24, b.width / 2), y: b.y + b.height / 2 };
    if (c.y > 0 && c.y < vh - 90 && !isInBox(m, c.x, c.y)) return l;
  }
  throw new Error("메뉴 밖에 보이는 후보가 없다");
}

for (const place of PLACES) {
  test.describe(`outside press on ${place}`, () => {
    test(`an_outside_press_closes_the_menu_when_it_starts_before_it_is_released_on_${pid(place)}`, async ({
      page,
      browserName,
    }) => {
      // "메뉴 밖 누름" 표 1줄: 메뉴 밖 누름이 시작됨 → 그때 메뉴가 닫힌다(끝나기 전에 본다)
      const o = await openPlace(page, place);
      const windows = await visibleWindows(page).count();
      await o.more.tap();
      expect(await menuStaysFor(page, 300)).toBe(true);
      const p = await outsidePoint(page, o);
      const press = await startPress(page, browserName, p.x, p.y);
      await expect(actionMenu(page), "누름이 시작될 때 닫힌다").toHaveCount(0);
      await press.end();
      expect(await menuNeverAppearsFor(page, 400), "다시 열리지 않는다").toBe(
        true,
      );
      // 그 누름 아래의 요소는 동작하지 않는다
      await expect(visibleWindows(page)).toHaveCount(windows);
      await expect(o.more, "포커스는 ⋯").toBeFocused();
    });

    test(`an_outside_press_that_turns_into_a_drag_closes_the_menu_and_it_stays_closed_on_${pid(place)}`, async ({
      page,
      browserName,
    }) => {
      // "메뉴 밖 누름" 표: 그 누름이 끌기로 이어짐 → 누름이 시작될 때 이미 닫혔다. 끌어 떼도 다시 열리지 않는다
      const o = await openPlace(page, place);
      await o.more.tap();
      expect(await menuStaysFor(page, 300)).toBe(true);
      await outsideDrag(page, o, browserName);
      await expect(actionMenu(page)).toHaveCount(0);
      expect(await menuNeverAppearsFor(page, 400), "다시 열리지 않는다").toBe(
        true,
      );
    });

    test(`after_an_outside_drag_a_short_tap_on_the_more_button_opens_the_menu_and_it_stays_on_${pid(place)}`, async ({
      page,
      browserName,
    }) => {
      // "경계" 표: 메뉴 밖 누름을 끌어 뗌(click 없음) 뒤 ⋯를 짧게 탭 → 탭이 메뉴를 열고 메뉴는 남는다(닫는 때 기준 ①)
      const o = await openPlace(page, place);
      await tapOpensAndStays(page, o, "첫 탭");
      await outsideDrag(page, o, browserName);
      await expect(actionMenu(page)).toHaveCount(0);
      await tapOpensAndStays(page, o, "끌기 뒤 탭");
    });

    for (const how of ["escape", "back", "pick_row"] as const) {
      test(`after_closing_by_${how}_then_dragging_outside_a_short_tap_on_${pid(place)}_opens_the_menu_and_it_stays`, async ({
        page,
        browserName,
      }) => {
        // "시험" 2: Esc·뒤로·줄 고르기로 닫은 뒤 메뉴 밖에서 끌어 뗀 경우도, ⋯ 짧은 탭이 열고 메뉴가 남는다(앞 누름이 뒤 누름을 바꾸지 않는다)
        test.skip(
          how === "back" && place !== "diary-card",
          "한 장 화면·마당 글쓰기에서는 뒤로 가기가 메뉴와 함께 그 창도 닫는다(#700 전에도 같음). 다시 누를 ⋯가 없다",
        );
        const o = await openPlace(page, place);
        await tapOpensAndStays(page, o, "첫 탭");
        const p = await outsidePoint(page, o);
        if (how === "escape") await page.keyboard.press("Escape");
        else if (how === "back") await page.evaluate(() => history.back());
        else {
          await menuRow(actionMenu(page), ROW_DELETE).click();
          await expect(deleteSheet(page)).toBeVisible();
          await deleteSheet(page)
            .getByRole("button", { name: KEEP, exact: true })
            .click();
          await expect(deleteSheet(page)).toHaveCount(0);
        }
        await expect(actionMenu(page)).toHaveCount(0);
        await expect(o.more).toBeVisible();
        const press = await startPress(page, browserName, p.x, p.y);
        await press.moveTo(p.x, p.y2);
        await press.end();
        await tapOpensAndStays(page, o, `${how}로 닫고 끈 뒤 탭`);
      });
    }

    test(`a_press_that_starts_outside_and_ends_on_a_menu_row_closes_the_menu_and_does_not_do_the_row_on_${pid(place)}`, async ({
      page,
      browserName,
    }) => {
      // "메뉴 밖 누름" 표: 메뉴 밖에서 시작해 메뉴 안에서 뗌 → 누름이 시작될 때 닫혔다. 줄 동작 없음
      const o = await openPlace(page, place);
      const windows = await visibleWindows(page).count();
      await o.more.click();
      await expect(actionMenu(page)).toBeVisible();
      const row = await centerOf(menuRow(actionMenu(page), ROW_DELETE));
      const p = await outsidePoint(page, o);
      const press = await startPress(page, browserName, p.x, p.y);
      await press.moveTo(row.x, row.y);
      await press.end();
      await expect(actionMenu(page)).toHaveCount(0);
      // 일어나지 않음을 보는 시간
      await page.waitForTimeout(400);
      await expect(deleteSheet(page), "지우기 창이 뜨지 않는다").toHaveCount(0);
      await expect(visibleWindows(page)).toHaveCount(windows);
    });

    test(`a_press_on_the_menu_border_does_not_close_the_menu_on_${pid(place)}`, async ({
      page,
    }) => {
      // "메뉴 밖 누름" 표: 메뉴 안(줄, 줄 사이 선, 테두리)에서 시작한 누름은 메뉴 밖 누름이 아니다. 닫지 않는다
      const o = await openPlace(page, place);
      await o.more.click();
      await expect(actionMenu(page)).toBeVisible();
      const m = await actionMenu(page).boundingBox();
      if (!m) throw new Error("메뉴가 보이지 않는다");
      await page.mouse.click(m.x + 2, m.y + 2);
      expect(await menuStaysFor(page, 400), "메뉴는 열린 채다").toBe(true);
      await page.touchscreen.tap(m.x + 2, m.y + m.height - 2);
      expect(await menuStaysFor(page, 400), "손가락으로 눌러도 열린 채다").toBe(
        true,
      );
    });
  });
}

test.describe("what is under an outside press on the diary card", () => {
  const VIA = ["tap", "mouse"] as const;
  const pressAt = async (page: Page, via: (typeof VIA)[number], l: Locator) => {
    const b = await l.boundingBox();
    if (!b) throw new Error("요소가 보이지 않는다");
    const x = b.x + Math.min(24, b.width / 2);
    const y = b.y + b.height / 2;
    if (via === "tap") await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };

  for (const via of VIA) {
    test(`an_outside_${via}_on_another_card_closes_the_menu_without_opening_that_card`, async ({
      page,
    }) => {
      // "메뉴 밖 누름" 표 2줄: 그 누름 아래의 요소(카드)는 동작하지 않는다. 그 누름 끝의 click도 닿지 않는다
      const o = await openPlace(page, "diary-card");
      const here = new URL(page.url()).pathname;
      await o.more.tap();
      expect(await menuStaysFor(page, 300)).toBe(true);
      const target = await firstOutsideMenu(page, [
        cardButton(page, CARD_QS[2] ?? ""),
        cardButton(page, CARD_QS[1] ?? ""),
      ]);
      await pressAt(page, via, target);
      await expect(actionMenu(page)).toHaveCount(0);
      await page.waitForTimeout(400);
      await expect(onePage(page), "한 장 화면이 열리지 않는다").toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(here);
    });

    test(`an_outside_${via}_on_another_more_button_closes_the_menu_and_does_not_open_another`, async ({
      page,
    }) => {
      // "경계" 표: 메뉴가 열린 채 다른 답의 ⋯를 누름 → 메뉴만 닫힌다. 다른 답의 메뉴는 열리지 않는다
      const o = await openPlace(page, "diary-card");
      await o.more.tap();
      expect(await menuStaysFor(page, 300)).toBe(true);
      const other = await firstOutsideMenu(page, [
        actionsButton(diaryAnswer(page, CARD_QS[2] ?? "")),
        actionsButton(diaryAnswer(page, CARD_QS[1] ?? "")),
      ]);
      await pressAt(page, via, other);
      await expect(actionMenu(page)).toHaveCount(0);
      expect(
        await menuNeverAppearsFor(page, 400),
        "다른 답의 메뉴가 열리지 않는다",
      ).toBe(true);
      await expect(other).not.toHaveAttribute("aria-expanded", "true");
    });
  }

  test("an_outside_tap_on_a_bottom_tab_closes_the_menu_without_moving", async ({
    page,
  }) => {
    // "경계" 표: 메뉴가 열린 채 하단 탭을 누름 → 메뉴만 닫힌다. 탭은 옮기지 않는다(마우스는 ../diary/action-menu.e2e.ts)
    const o = await openPlace(page, "diary-card");
    const here = new URL(page.url()).pathname;
    await o.more.tap();
    expect(await menuStaysFor(page, 300)).toBe(true);
    const c = await centerOf(tabItem(page, "시즌"));
    await page.touchscreen.tap(c.x, c.y);
    await expect(actionMenu(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe(here);
  });

  for (const button of ["right", "middle"] as const) {
    test(`a_${button}_button_press_outside_closes_the_menu`, async ({
      page,
    }) => {
      // "메뉴 밖 누름" 표: 마우스 오른쪽·가운데 단추로 메뉴 밖을 누름 → 닫힌다(브라우저 자체 메뉴는 막지 않는다. 그것은 보지 않는다)
      const o = await openPlace(page, "diary-card");
      const here = new URL(page.url()).pathname;
      await o.more.click();
      await expect(actionMenu(page)).toBeVisible();
      const p = await outsidePoint(page, o);
      await page.mouse.click(p.x, p.y, { button });
      await expect(actionMenu(page)).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(here);
    });
  }
});

test.describe("new press after an outside drag on the diary card", () => {
  for (const gap of [0, 250, 700] as const) {
    test(`a_new_tap_${gap}ms_after_an_outside_drag_on_the_bottom_tab_moves_to_that_tab`, async ({
      page,
      browserName,
    }) => {
      // "메뉴 밖 누름" 표: 메뉴 밖 누름이 끝난 뒤 새로 시작한 누름 → 평소대로 동작한다(하단 탭은 옮긴다). 앞 누름과의 시간 거리로 막지 않는다
      const o = await openPlace(page, "diary-card");
      await o.more.tap();
      expect(await menuStaysFor(page, 300)).toBe(true);
      await outsideDrag(page, o, browserName);
      await expect(actionMenu(page)).toHaveCount(0);
      if (gap > 0) await page.waitForTimeout(gap);
      const c = await centerOf(tabItem(page, "시즌"));
      await page.touchscreen.tap(c.x, c.y);
      await expect
        .poll(() => new URL(page.url()).pathname, { message: "탭이 옮긴다" })
        .not.toMatch(new RegExp(`^${DIARY_PATH}(/|$)`));
    });

    test(`a_new_tap_${gap}ms_after_an_outside_drag_on_another_more_button_opens_its_menu`, async ({
      page,
      browserName,
    }) => {
      // "메뉴 밖 누름" 표: 끝난 뒤 새 누름 → 다른 ⋯는 그 메뉴를 연다
      const o = await openPlace(page, "diary-card");
      await o.more.tap();
      expect(await menuStaysFor(page, 300)).toBe(true);
      await outsideDrag(page, o, browserName);
      await expect(actionMenu(page)).toHaveCount(0);
      if (gap > 0) await page.waitForTimeout(gap);
      const other = actionsButton(diaryAnswer(page, CARD_QS[1] ?? ""));
      await other.tap();
      await expect(actionMenu(page)).toBeVisible();
      expect(await menuStaysFor(page, 400)).toBe(true);
      await expect(other).toHaveAttribute("aria-expanded", "true");
    });
  }
});

test.describe("the open menu's own more button", () => {
  test("pressing_the_open_menus_more_button_and_sliding_off_without_a_click_keeps_the_menu_open", async ({
    page,
  }) => {
    // "열기" 표: 메뉴가 열린 채 같은 ⋯를 누르고 click 없이 끝남(끌어 뗌) → 메뉴는 열린 채다. ⋯는 메뉴 밖 누름이 아니다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const c = await centerOf(o.more);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await expect(
      actionMenu(page),
      "⋯ 누름이 시작돼도 닫히지 않는다",
    ).toBeVisible();
    await page.mouse.move(c.x - 150, c.y, { steps: 8 });
    await page.mouse.up();
    expect(await menuStaysFor(page, 400), "메뉴는 열린 채다").toBe(true);
  });
});

/** 화면 위 요소 맨 앞 80글자(한 장 화면에 보이는 답이 바뀌었는지 보는 데 쓴다) */
const headText = async (l: Locator) => (await l.innerText()).slice(0, 80);

/** 마우스로 가로로 끈다 */
async function swipe(page: Page, y: number, x0: number, x1: number) {
  await page.mouse.move(x0, y);
  await page.mouse.down();
  await page.mouse.move(x1, y, { steps: 8 });
  await page.mouse.up();
}

test.describe("an outside drag does not move what is under it", () => {
  // 손가락(CDP 터치) 가로 끌기는 메뉴가 없어도 이 화면에서 답을 넘기지 않았다(2026-12-22 대조 실패). 그래서 마우스로만 본다
  test(`an_outside_horizontal_mouse_drag_on_the_diary_page_closes_the_menu_and_does_not_turn_the_page`, async ({
    page,
  }) => {
    // "메뉴 밖 누름" 표 2줄(M-3·M-4): 그 누름 아래의 요소는 그 누름으로 동작하지 않는다. 한 장 화면의 가로 끌기(넘기기)도 같다
    const o = await openPlace(page, "diary-page");
    const sheet = onePage(page);
    const vw = page.viewportSize()?.width ?? 0;
    const x0 = vw - 60;
    const x1 = 40;
    const before = await headText(sheet);
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const p = await outsidePoint(page, o);
    for (const x of [x0, x1]) {
      const m = await actionMenu(page).boundingBox();
      if (!m) throw new Error("메뉴가 보이지 않는다");
      expect(isInBox(m, x, p.y), "끄는 길이 메뉴 밖").toBe(false);
    }
    await swipe(page, p.y, x0, x1);
    await expect(actionMenu(page)).toHaveCount(0);
    // 일어나지 않음을 보는 시간
    await page.waitForTimeout(500);
    expect(await headText(sheet), "답이 넘어가지 않는다").toBe(before);
    // 대조: 메뉴가 닫힌 채 같은 끌기는 답을 넘긴다(이 끌기가 넘기기 몸짓인지 확인)
    await swipe(page, p.y, x0, x1);
    await expect
      .poll(() => headText(sheet), {
        message: "대조: 메뉴가 없으면 같은 끌기로 넘어간다",
      })
      .not.toBe(before);
  });
  // 마당 내 답 읽기는 손잡이 있는 시트가 아니라 화면 전체 창이다(2026-12-22 화면 확인). 손잡이 끌기 시험은 둘 곳이 없다
});

for (const place of PLACES) {
  test(`after_an_outside_drag_closed_the_menu_a_bare_click_on_the_more_button_opens_it_with_focus_on_the_first_row_on_${pid(place)}`, async ({
    page,
    browserName,
  }) => {
    // "메뉴 밖 누름" 표 "끝난 뒤 새로 시작한 누름 → 평소대로", "열기" 표 "누름 없는 click → 열린다", "포커스" 표 "누름 없는 click → 첫 줄"(❓Q11-700b A)
    const o = await openPlace(page, place);
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    await outsideDrag(page, o, browserName);
    await expect(actionMenu(page)).toHaveCount(0);
    await o.more.evaluate((el) =>
      el.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
      ),
    );
    await expect(actionMenu(page), "누름 없는 click이 연다").toBeVisible();
    expect(await menuStaysFor(page, 300), "열린 채 남는다").toBe(true);
    await expectFirstRowFocused(page, "끌기 뒤 누름 없는 click");
  });
}
