// 손가락을 누르고·움직이고·떼는 사이를 나눠 보는 답 동작 메뉴 시험(#700).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "열기" 표("여는 때": ⋯에 click이 올 때 연다,
// "⋯를 길게 누르고 뗌": click이 오면 열리고 오지 않으면 열리지 않는다, 끌어 스크롤, ⋯ 밖으로 미끄러져 뗌), "줄 누르기" 표(누른 채 줄 밖으로
// 미끄러져 뗌, 누른 채 끌어 스크롤, 줄을 길게 누르고 뗌), "시험" 1·6.
// Playwright의 터치 API는 tap뿐이라 Chromium의 CDP 터치(places.ts Touch)를 쓴다. CDP 터치는 떼면 click을 보낸다(길게 눌러도, 2026-12-22 확인).
// 그래서 "click이 오지 않는 길게 누름"(아이폰 Safari)은 pointerdown·pointerup만 보내 만든다(places.ts pointerPressWithoutClick).
// 같은 규칙의 마우스 시험은 press.e2e.ts에 있고 두 브라우저에서 돈다.
import { expect, test } from "@playwright/test";
import {
  actionsButton,
  deleteSheet,
  diaryAnswer,
  menuRow,
  openDiary,
  paper,
  ROW_DELETE,
  ROW_EDIT,
  yearEnd,
} from "../diary/helpers";
import {
  Touch,
  actionMenu,
  centerOf,
  expectPointerOpenedState,
  menuNeverAppearsFor,
  menuStaysFor,
  openPlace,
  pointerPressWithoutClick,
  visibleWindows,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(({ browserName }) => {
  test.skip(
    browserName !== "chromium",
    "CDP 터치는 Chromium에만 있다. 같은 규칙의 마우스 시험(press.e2e.ts)은 WebKit에서도 돈다",
  );
});

/** 스크롤할 자리가 있는 다이어리 시즌 안 화면(답 열 개) */
const TEN = Array.from(
  { length: 10 },
  (_, i) => `${"가나다라마바사아자차"[i] ?? ""} 장면에서 떠올린 것은?`,
);
const tenAnswers = () =>
  yearEnd(
    TEN.map((question, i) => ({
      question,
      body: `${i + 1}번째 답: 창가에 앉아 귤을 까먹으며 오래 이야기를 나눈 저녁. 바깥은 눈이 왔다.`,
    })),
  );

test.describe("opening by touch phases", () => {
  test("the_menu_opens_when_the_finger_lifts_not_when_it_touches", async ({
    page,
  }) => {
    // "열기" 표 "여는 때": ⋯에 click이 올 때 연다. 누름이 시작될 때 열지 않는다. click은 손을 뗀 뒤에 오므로 결과는 "뗀 뒤 열림"이다("시험" 6)
    const o = await openPlace(page, "diary-card");
    const t = await Touch.open(page);
    const c = await centerOf(o.more);
    await t.start(c.x, c.y);
    expect(
      await menuNeverAppearsFor(page, 300),
      "손가락이 닿아 있는 동안은 열리지 않는다",
    ).toBe(true);
    await t.end();
    await expect(actionMenu(page), "손을 떼면 열린다").toBeVisible();
    expect(await menuStaysFor(page, 500), "뗀 뒤에도 남는다").toBe(true);
    await expectPointerOpenedState(page);
  });

  test("pointerdown_and_pointerup_without_a_click_on_the_more_button_do_not_open_the_menu", async ({
    page,
  }) => {
    // "시험" 1 (가), "열기" 표 "⋯를 길게 누르고 뗌": 브라우저가 click을 보내지 않으면 열리지 않는다(아이폰 Safari 길게 누름).
    // 앱이 길게 누름을 따로 잡아 열지 않는다
    const o = await openPlace(page, "diary-card");
    await pointerPressWithoutClick(page, o.more);
    expect(await menuNeverAppearsFor(page, 400), "열리지 않는다").toBe(true);
    // "경계" 표 "아이폰에서 길게 누름": 다시 짧게 누르면 열린다. 앞의 길게 누름은 뒤 누름에 영향이 없다
    await o.more.tap();
    await expect(actionMenu(page)).toBeVisible();
    expect(await menuStaysFor(page, 500), "뗀 뒤에도 남는다").toBe(true);
  });

  test("a_long_press_on_the_more_button_followed_by_a_click_opens_the_menu", async ({
    page,
  }) => {
    // "시험" 1 (나), "열기" 표 "⋯를 길게 누르고 뗌": 브라우저가 ⋯에 click을 보내면 열린다(CDP 터치는 길게 눌러도 click을 보낸다)
    const o = await openPlace(page, "diary-card");
    const t = await Touch.open(page);
    const c = await centerOf(o.more);
    await t.start(c.x, c.y);
    // 누르고 있는 시간(800ms) 자체가 이 시험의 조건이다
    await page.waitForTimeout(800);
    await t.end();
    await expect(actionMenu(page)).toBeVisible();
    expect(await menuStaysFor(page, 500), "뗀 뒤에도 남는다").toBe(true);
    await expectPointerOpenedState(page, "길게 눌러 엶");
  });

  test("dragging_from_the_more_button_to_scroll_does_not_open_the_menu", async ({
    page,
  }) => {
    // "열기" 표: ⋯를 누른 채 끌어 스크롤이 됨 → 열리지 않는다
    await openDiary(page, { seasons: [tenAnswers()] });
    const more = actionsButton(diaryAnswer(page, TEN[2] ?? ""));
    await more.scrollIntoViewIfNeeded();
    const scrolled = () =>
      page.evaluate(() =>
        Math.max(
          window.scrollY,
          ...[...document.querySelectorAll("*")].map((e) => e.scrollTop),
        ),
      );
    const before = await scrolled();
    const t = await Touch.open(page);
    const c = await centerOf(more);
    await t.start(c.x, c.y);
    await t.drag(c.x, c.y, c.x, c.y - 200, 12);
    await t.end();
    await expect
      .poll(scrolled, { message: "끌어서 화면이 스크롤됐다(시험의 전제)" })
      .toBeGreaterThan(before + 50);
    expect(await menuNeverAppearsFor(page, 500), "열리지 않는다").toBe(true);
  });

  test("sliding_off_the_more_button_before_lifting_does_not_open_the_menu", async ({
    page,
  }) => {
    // "열기" 표: ⋯를 누른 채 ⋯ 밖으로 미끄러져 뗌 → 열리지 않는다
    const o = await openPlace(page, "diary-card");
    const t = await Touch.open(page);
    const c = await centerOf(o.more);
    await t.start(c.x, c.y);
    await t.drag(c.x, c.y, c.x - 150, c.y);
    await t.end();
    expect(await menuNeverAppearsFor(page, 500), "열리지 않는다").toBe(true);
    await expect(visibleWindows(page)).toHaveCount(0);
  });
});

test.describe("row press by touch phases", () => {
  test("sliding_a_finger_off_a_row_out_of_the_menu_before_lifting_does_nothing_and_keeps_the_menu_open", async ({
    page,
  }) => {
    // "줄 누르기" 표: 누른 채 줄 밖(메뉴 밖)으로 미끄러져 뗌 → 아무 동작도 하지 않는다. 메뉴는 열린 채다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const row = menuRow(actionMenu(page), ROW_DELETE);
    const c = await centerOf(row);
    const m = await actionMenu(page).boundingBox();
    if (!m) throw new Error("메뉴가 보이지 않는다");
    const t = await Touch.open(page);
    await t.start(c.x, c.y);
    await t.drag(c.x, c.y, Math.max(8, m.x - 60), c.y);
    await t.end();
    expect(await menuStaysFor(page, 500), "메뉴는 열린 채다").toBe(true);
    await expect(deleteSheet(page), "지우기 창이 뜨지 않는다").toHaveCount(0);
    await expect(visibleWindows(page)).toHaveCount(0);
  });

  test("sliding_a_finger_from_one_row_to_another_before_lifting_does_nothing_and_keeps_the_menu_open", async ({
    page,
  }) => {
    // "줄 누르기" 표: 누른 채 줄 밖(다른 줄)으로 미끄러져 뗌 → 아무 동작도 하지 않는다(지우기 줄로 미끄러져 떼어 실수로 지우지 않게)
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const from = await centerOf(menuRow(actionMenu(page), ROW_EDIT));
    const to = await centerOf(menuRow(actionMenu(page), ROW_DELETE));
    const t = await Touch.open(page);
    await t.start(from.x, from.y);
    await t.drag(from.x, from.y, to.x, to.y);
    await t.end();
    expect(await menuStaysFor(page, 500), "메뉴는 열린 채다").toBe(true);
    await expect(deleteSheet(page), "지우기 창이 뜨지 않는다").toHaveCount(0);
    await expect(visibleWindows(page), "고치기도 하지 않는다").toHaveCount(0);
    await expect(paper(page), "글쓰기가 열리지 않는다").toHaveCount(0);
  });
});

test.describe("long press on a row", () => {
  test("a_long_press_on_a_row_followed_by_a_click_does_that_rows_action", async ({
    page,
  }) => {
    // "줄 누르기" 표 "줄을 길게 누르고 뗌": click이 오면 그 줄의 동작을 한다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    const c = await centerOf(menuRow(actionMenu(page), ROW_DELETE));
    const t = await Touch.open(page);
    await t.start(c.x, c.y);
    // 누르고 있는 시간(800ms) 자체가 이 시험의 조건이다
    await page.waitForTimeout(800);
    await t.end();
    await expect(deleteSheet(page)).toBeVisible();
    await expect(actionMenu(page)).toHaveCount(0);
  });

  test("pointerdown_and_pointerup_without_a_click_on_a_row_do_nothing_and_keep_the_menu_open", async ({
    page,
  }) => {
    // "줄 누르기" 표 "줄을 길게 누르고 뗌": click이 오지 않으면 동작 없음, 메뉴는 열린 채다
    const o = await openPlace(page, "diary-card");
    await o.more.click();
    await expect(actionMenu(page)).toBeVisible();
    await pointerPressWithoutClick(page, menuRow(actionMenu(page), ROW_DELETE));
    expect(await menuStaysFor(page, 400), "메뉴는 열린 채다").toBe(true);
    await expect(deleteSheet(page)).toHaveCount(0);
    await expect(visibleWindows(page)).toHaveCount(0);
  });
});
