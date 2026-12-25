// 답 동작(#483 ①): ⋯ 옆 작은 메뉴(팝오버). ⋯에 붙어 열림, 폰 화면을 덮지 않을 만큼 작음, 아래 자리가 없으면 위로, 바깥을 누르면
// 닫히고 그 자리의 동작은 하지 않음, Esc·뒤로 가기로 닫힘, 포커스(키보드로 열면 첫 줄, 닫으면 ⋯. 포인터로 열 때는 ../answer-menu/, #700), 화살표 키 이동, 줄 하나뿐인 답도 같은 ⋯,
// 동작 시트(아래에서 올라오는 창) 없음, 지우기·나만 보기 확인은 화면 가운데 작은 창(왼쪽 "그대로 두기", 오른쪽 동작).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 (12-16 #483)"(정함 12-16 대표 "1안으로 하자": 줄 높이 52px(12-22 system.md 6-0이 48로 바꿈), 화면 오른쪽 끝에서
// 10px 안쪽, 아래 자리가 없으면 위로, 바깥을 누르면 닫힘, 지우기 확인은 화면 가운데 작은 창, 동작 시트를 쓰지 않음),
// design/current/action-menu-1216.md 안 ① "위치"·"닫는 법"·"접근성", 2차 "모바일 다듬은 안 ①" 1–7, "지우기 확인 (두 안에 맞춘 모양)",
// WAI-ARIA 메뉴 버튼 패턴(같은 문서 사례 표).
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { FakeApi, SeedSeason } from "./fake-api";
import {
  DELETE_LINE,
  DELETE_CONFIRM,
  KEEP,
  PRIVATE_CONFIRM,
  QG1,
  ROW_DELETE,
  ROW_EDIT,
  ROW_PRIVATE,
  T_GONE,
  T_YEAR_END,
  actionMenu,
  actionsButton,
  deleteSheet,
  diaryAnswer,
  gone,
  menuRow,
  oldActionSheet,
  openActions,
  openDiary,
  paper,
  privateSheet,
  seasonPathOf,
  tabItem,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 보이는 답 열 개(모두 보이는 질문, 나만 보는 답 아님): 줄은 고치기·나만 보기로 바꾸기·지우기 */
const QS = Array.from(
  { length: 10 },
  (_, i) => `${"가나다라마바사아자차"[i] ?? ""} 장면에서 떠올린 것은?`,
);
const tenAnswers = (): SeedSeason =>
  yearEnd(
    QS.map((q, i) => ({
      question: q,
      body: `${i + 1}번째 답: 창가에 앉아 귤을 까먹으며 오래 이야기를 나눈 저녁. 바깥은 눈이 왔다.`,
    })),
  );

const patchOrDelete = (api: FakeApi) =>
  api.calls.filter((c) => c.method === "PATCH" || c.method === "DELETE");

type Box = { x: number; y: number; width: number; height: number };
async function box(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  if (!b) throw new Error("요소가 보이지 않는다");
  return b;
}
/**
 * 자리가 멈춘 뒤의 상자(R2): 두 애니메이션 프레임 사이에 0.5px 넘게 움직이지 않을 때까지 잰다.
 * 열리는 움직임 중간을 재지 않으려는 것이고, 기대 값은 바꾸지 않는다.
 */
async function stableBox(page: Page, l: Locator): Promise<Box> {
  let prev = await box(l);
  for (let i = 0; i < 40; i += 1) {
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    const now = await box(l);
    const same =
      Math.abs(now.x - prev.x) <= 0.5 &&
      Math.abs(now.y - prev.y) <= 0.5 &&
      Math.abs(now.width - prev.width) <= 0.5 &&
      Math.abs(now.height - prev.height) <= 0.5;
    if (same) return now;
    prev = now;
  }
  throw new Error("메뉴 자리가 멈추지 않는다");
}
function viewport(page: Page): { w: number; h: number } {
  const v = page.viewportSize();
  if (!v) throw new Error("뷰포트 크기가 없다");
  return { w: v.width, h: v.height };
}

/**
 * 그 답의 ⋯가 뷰포트에서 위 끝 y에 오도록 스크롤한다(스크롤하는 조상 또는 창). 놓인 자리를 돌려준다.
 * 다이어리 답이 열 개라 화면 가운데 답은 위아래로 움직일 자리가 있다.
 */
async function placeMoreButton(
  page: Page,
  question: string,
  y: number,
): Promise<Box> {
  const btn = actionsButton(diaryAnswer(page, question));
  await btn.scrollIntoViewIfNeeded();
  for (let i = 0; i < 4; i += 1) {
    const top = (await box(btn)).y;
    const d = top - y;
    if (Math.abs(d) < 2) break;
    await btn.evaluate((el, dy) => {
      for (
        let n = el.parentElement;
        n && n !== document.body;
        n = n.parentElement
      ) {
        const cs = getComputedStyle(n);
        if (
          /(auto|scroll)/.test(cs.overflowY) &&
          n.scrollHeight > n.clientHeight
        ) {
          n.scrollBy(0, dy);
          return;
        }
      }
      window.scrollBy(0, dy);
    }, d);
    await page.waitForTimeout(150);
  }
  const b = await stableBox(page, btn);
  expect(Math.abs(b.y - y), `⋯를 y=${y}에 두지 못했다(y=${b.y})`).toBeLessThan(
    6,
  );
  return b;
}

/** 메뉴가 화면 안, 좌우 10px 여백 안에 있다(M-2 "오른쪽 가장자리에서 10px 안쪽", 안 ① "좌우 10px 여백") */
function expectInsideScreen(page: Page, m: Box): void {
  const { w, h } = viewport(page);
  expect(m.x, "왼쪽 여백 10px").toBeGreaterThanOrEqual(10 - 0.5);
  expect(m.x + m.width, "오른쪽 여백 10px").toBeLessThanOrEqual(w - 10 + 0.5);
  expect(m.y, "화면 위 안").toBeGreaterThanOrEqual(0);
  expect(m.y + m.height, "화면 아래 안").toBeLessThanOrEqual(h);
}

test.describe("menu shape and place", () => {
  test("more_button_announces_a_menu_and_its_open_state", async ({ page }) => {
    // WAI-ARIA 메뉴 버튼(M-7): aria-haspopup="menu", 열리면 aria-expanded="true"
    await openDiary(page, { seasons: [tenAnswers()] });
    const btn = actionsButton(diaryAnswer(page, QS[0] ?? ""));
    expect(["menu", "true"]).toContain(await btn.getAttribute("aria-haspopup"));
    expect(await btn.getAttribute("aria-expanded")).not.toBe("true");
    await btn.click();
    await expect(actionMenu(page)).toBeVisible();
    expect(await btn.getAttribute("aria-expanded")).toBe("true");
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
    expect(await btn.getAttribute("aria-expanded")).not.toBe("true");
  });

  test("menu_opens_below_the_more_button_and_stays_small_without_any_sheet_or_dialog", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [tenAnswers()] });
    const q = QS[2] ?? "";
    const k = await placeMoreButton(page, q, 150);
    const menu = await openActions(page, q);
    const m = await stableBox(page, menu);
    const { w, h } = viewport(page);
    // ⋯ 아래로 열린다(아래 자리가 있다)
    expect(m.y, "⋯ 아래").toBeGreaterThanOrEqual(k.y + k.height - 4);
    expect(m.y - (k.y + k.height), "⋯ 바로 아래").toBeLessThanOrEqual(24);
    // ⋯와 가로로 겹친다(⋯에 붙는다)
    expect(m.x).toBeLessThanOrEqual(k.x + k.width);
    expect(m.x + m.width).toBeGreaterThanOrEqual(k.x);
    expectInsideScreen(page, m);
    // 작다: 폭은 화면의 3/4 아래, 높이는 화면의 30% 아래(지금 시트는 37%, 대표 원문 "창이 너무 크고")
    expect(m.width, "메뉴 폭").toBeLessThanOrEqual(w * 0.75);
    expect(m.height, "메뉴 높이").toBeLessThanOrEqual(h * 0.3);
    // 줄 높이 48(system.md 6-0 "⋯ 메뉴" 12-22 대표: 48, 전 52. 모든 ⋯ 메뉴에 같다. 시안 rules.md 표 "⋯ 메뉴 줄" diary/AnswerMenu 52 → 48)
    for (const row of [ROW_EDIT, ROW_PRIVATE, ROW_DELETE]) {
      const r = await box(menuRow(menu, row));
      expect(Math.abs(r.height - 48), `${row} 줄 높이 48`).toBeLessThanOrEqual(1);
    }
    // 동작 시트·가림막 창이 없다. 다이어리 답은 그대로 보인다
    await expect(oldActionSheet(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(diaryAnswer(page, q)).toBeVisible();
  });

  test("menu_opens_upward_when_there_is_no_room_below", async ({ page }) => {
    // M-3 "⋯ 아래 남는 자리가 (메뉴 높이 + 탭 줄 56px)보다 작으면 위로 연다"
    await openDiary(page, { seasons: [tenAnswers()] });
    const q = QS[4] ?? "";
    const { h } = viewport(page);
    const k = await placeMoreButton(page, q, h - 90 - 48);
    const menu = await openActions(page, q);
    const m = await stableBox(page, menu);
    expect(m.y + m.height, "⋯ 위").toBeLessThanOrEqual(k.y + 4);
    expect(k.y - (m.y + m.height), "⋯ 바로 위").toBeLessThanOrEqual(24);
    expect(m.x).toBeLessThanOrEqual(k.x + k.width);
    expect(m.x + m.width).toBeGreaterThanOrEqual(k.x);
    expectInsideScreen(page, m);
  });

  test("menu_opens_upward_when_the_room_below_fits_the_menu_but_not_the_menu_and_the_tab_bar", async ({
    page,
  }) => {
    // M-3 "⋯ 아래 남는 자리가 (메뉴 높이 + 탭 줄 56px)보다 작으면 위로 연다": 메뉴만 들어가는 자리여도 위로(탭 줄에 가리지 않게)
    await openDiary(page, { seasons: [tenAnswers()] });
    const { h } = viewport(page);
    // 아래 자리가 넉넉한 곳에서 메뉴 높이를 잰다
    const q0 = QS[2] ?? "";
    await placeMoreButton(page, q0, 150);
    const H = (await stableBox(page, await openActions(page, q0))).height;
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
    // 아래 자리 = 메뉴 높이 + 28(메뉴 높이 이상, 메뉴 높이 + 56 미만)
    const q = QS[4] ?? "";
    const kh = (await box(actionsButton(diaryAnswer(page, q)))).height;
    const k = await placeMoreButton(page, q, h - (H + 28) - kh);
    const below = h - (k.y + k.height);
    expect(below, "아래 자리").toBeGreaterThanOrEqual(H + 4);
    expect(below, "아래 자리").toBeLessThan(H + 56 - 4);
    const m = await stableBox(page, await openActions(page, q));
    expect(m.y + m.height, "⋯ 위").toBeLessThanOrEqual(k.y + 4);
    expect(k.y - (m.y + m.height), "⋯ 바로 위").toBeLessThanOrEqual(24);
    expectInsideScreen(page, m);
    // 아래 탭 줄에 가리지 않는다
    const tab = await box(tabItem(page, "시즌"));
    expect(m.y + m.height, "탭 줄 위").toBeLessThanOrEqual(tab.y);
  });

  test("answer_with_only_delete_has_the_same_more_button_and_a_one_row_menu", async ({
    page,
  }) => {
    // flows 11절: 동작이 지우기 하나뿐인 답도 진입점은 같다. action-menu-1216.md 1-5(높이 약 57)
    await openDiary(page, { seasons: [yearEnd(), gone()] }, T_GONE);
    const btn = actionsButton(diaryAnswer(page, QG1));
    await expect(btn).toBeVisible();
    const menu = await openActions(page, QG1);
    await expect(menu.getByRole("menuitem")).toHaveCount(1);
    await expect(menuRow(menu, ROW_DELETE)).toBeVisible();
    expect((await box(menu)).height).toBeLessThanOrEqual(
      viewport(page).h * 0.15,
    );
    expectInsideScreen(page, await box(menu));
  });

  test("choosing_a_row_closes_the_menu", async ({ page }) => {
    await openDiary(page, { seasons: [tenAnswers()] });
    await (
      await openActions(page, QS[0] ?? "")
    )
      .getByRole("menuitem", {
        name: ROW_EDIT,
        exact: true,
      })
      .click();
    await expect(actionMenu(page)).toHaveCount(0);
    await expect(paper(page)).toBeVisible();
  });
});

test.describe("closing the menu", () => {
  test("pressing_outside_on_a_bottom_tab_closes_the_menu_without_moving_to_that_tab", async ({
    page,
  }) => {
    // M-4 "메뉴 밖 어디를 눌러도 닫힌다. 닫을 때 그 자리의 동작(탭 이동 포함)은 하지 않는다"
    const api = await openDiary(page, { seasons: [tenAnswers()] });
    const here = seasonPathOf(api, T_YEAR_END);
    await openActions(page, QS[0] ?? "");
    const tab = await box(tabItem(page, "시즌"));
    await page.mouse.click(tab.x + tab.width / 2, tab.y + tab.height / 2);
    await expect(actionMenu(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe(here);
    expect(patchOrDelete(api)).toEqual([]);
  });

  test("pressing_another_answers_more_button_while_open_only_closes_the_menu", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [tenAnswers()] });
    await openActions(page, QS[0] ?? "");
    const other = await box(actionsButton(diaryAnswer(page, QS[1] ?? "")));
    await page.mouse.click(
      other.x + other.width / 2,
      other.y + other.height / 2,
    );
    await expect(actionMenu(page)).toHaveCount(0);
  });

  test("pressing_on_empty_space_closes_the_menu_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [tenAnswers()] });
    await openActions(page, QS[0] ?? "");
    // #568: 목록 카드가 높아져(4줄 흐림 + 아래 띠) n번째 카드의 가운데가 화면 밖일 수 있다.
    // 누르는 점은 화면 안, 메뉴 밖, 아래 탭 위(위 줄 테스트가 따로 본다)에 고른다. 화면 왼쪽 끝 12px, 메뉴 아래(자리가 없으면 위) 40px
    const m = await stableBox(page, actionMenu(page));
    const vh = page.viewportSize()?.height ?? 0;
    const tabTop = (await box(tabItem(page, "시즌"))).y;
    const below = m.y + m.height + 40;
    const y = below < Math.min(vh, tabTop) - 8 ? below : m.y - 40;
    const x = 12;
    expect(y, "누르는 점이 화면 안").toBeGreaterThan(0);
    expect(y, "누르는 점이 아래 탭 위").toBeLessThan(Math.min(vh, tabTop));
    expect(x, "누르는 점이 메뉴 밖").toBeLessThan(m.x);
    await page.mouse.click(x, y);
    await expect(actionMenu(page)).toHaveCount(0);
    // 닫을 때 그 자리의 동작(카드를 눌러 한 장 화면 열기 등)은 하지 않는다(M-4)
    await page.waitForTimeout(300);
    await expect(page.getByRole("dialog").filter({ visible: true })).toHaveCount(0);
    expect(patchOrDelete(api)).toEqual([]);
  });

  test("escape_closes_the_menu_and_focus_returns_to_the_more_button", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [tenAnswers()] });
    const btn = actionsButton(diaryAnswer(page, QS[1] ?? ""));
    await openActions(page, QS[1] ?? "");
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
    await expect(btn).toBeFocused();
  });

  test("device_back_closes_the_menu_and_stays_on_the_season_page", async ({
    page,
  }) => {
    // M-6 "뒤로 가기와 Esc도 닫는다"
    const api = await openDiary(page, { seasons: [tenAnswers()] });
    await openActions(page, QS[0] ?? "");
    await page.goBack();
    await expect(actionMenu(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, T_YEAR_END));
    await expect(diaryAnswer(page, QS[0] ?? "")).toBeVisible();
  });
});

test.describe("keyboard", () => {
  test("opening_the_menu_with_the_keyboard_puts_focus_on_the_first_row_and_arrow_keys_move_between_rows", async ({
    page,
  }) => {
    // flows 11 "답 동작 메뉴 열기와 포커스 (12-22 #700)" "포커스" 표: 키보드로 엶(Enter) → 첫 줄 포커스. 위·아래 화살표 키로 이동.
    // (옛 근거 안 ① 접근성·M-6 "열면 포커스는 첫 줄"은 #700이 덮었다. 포인터로 연 경우는 ../answer-menu/)
    await openDiary(page, { seasons: [tenAnswers()] });
    const btn = actionsButton(diaryAnswer(page, QS[0] ?? ""));
    await btn.focus();
    await page.keyboard.press("Enter");
    const menu = actionMenu(page);
    await expect(menu).toBeVisible();
    await expect(menuRow(menu, ROW_EDIT)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menuRow(menu, ROW_PRIVATE)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menuRow(menu, ROW_DELETE)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(menuRow(menu, ROW_PRIVATE)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(actionMenu(page)).toHaveCount(0);
    await expect(privateSheet(page)).toBeVisible();
  });
});

/** 확인 창이 화면 가운데의 작은 창이다(flows 11절 "지우기 확인은 화면 가운데 작은 창", action-menu-1216.md 1-6) */
async function expectSmallCenteredWindow(
  page: Page,
  win: Locator,
  action: string,
): Promise<void> {
  await expect(win).toBeVisible();
  await page.waitForTimeout(400);
  const b = await box(win);
  const { w, h } = viewport(page);
  expect(
    Math.abs(b.x + b.width / 2 - w / 2),
    "가로 가운데",
  ).toBeLessThanOrEqual(3);
  expect(
    Math.abs(b.y + b.height / 2 - h / 2),
    "세로 가운데",
  ).toBeLessThanOrEqual(h * 0.15);
  // 폭 = 화면 − 40, 높이는 작다. 아래 끝에 붙은 시트가 아니다
  expect(b.width, "폭").toBeLessThanOrEqual(w - 40 + 1);
  expect(b.height, "높이").toBeLessThanOrEqual(h * 0.4);
  expect(b.y + b.height, "아래에 붙지 않음").toBeLessThan(h - 20);
  // 버튼 둘이 가로로: 왼쪽 "그대로 두기", 오른쪽 동작
  const keep = await box(win.getByRole("button", { name: KEEP, exact: true }));
  const act = await box(win.getByRole("button", { name: action, exact: true }));
  expect(Math.abs(keep.y - act.y), "한 줄").toBeLessThanOrEqual(2);
  expect(keep.x, "그대로 두기가 왼쪽").toBeLessThan(act.x);
}

test.describe("confirm windows", () => {
  test("delete_confirm_is_a_small_window_in_the_middle_with_keep_on_the_left", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [tenAnswers()] });
    const { h } = viewport(page);
    // 아래쪽 답에서 열어도 창은 가운데
    await placeMoreButton(page, QS[4] ?? "", h - 90 - 48);
    const menu = await openActions(page, QS[4] ?? "");
    await menuRow(menu, ROW_DELETE).click();
    await expect(actionMenu(page)).toHaveCount(0);
    const win = deleteSheet(page);
    await expectSmallCenteredWindow(page, win, DELETE_CONFIRM);
    await expect(win.getByText(DELETE_LINE, { exact: true })).toBeVisible();
  });

  test("make_private_confirm_is_the_same_small_window_in_the_middle", async ({
    page,
  }) => {
    // action-menu-1216.md "나만 보기로 바꾸기 확인(flows 3절 문구)도 같은 모양이다"
    await openDiary(page, { seasons: [tenAnswers()] });
    const menu = await openActions(page, QS[0] ?? "");
    await menuRow(menu, ROW_PRIVATE).click();
    await expectSmallCenteredWindow(page, privateSheet(page), PRIVATE_CONFIRM);
  });

  test("keep_on_the_delete_window_closes_it_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [tenAnswers()] });
    const menu = await openActions(page, QS[0] ?? "");
    await menuRow(menu, ROW_DELETE).click();
    await deleteSheet(page)
      .getByRole("button", { name: KEEP, exact: true })
      .click();
    await expect(deleteSheet(page)).toHaveCount(0);
    expect(patchOrDelete(api)).toEqual([]);
    await expect(diaryAnswer(page, QS[0] ?? "")).toBeVisible();
  });
});
