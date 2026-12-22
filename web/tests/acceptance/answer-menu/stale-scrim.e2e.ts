// 덮개를 누른 채 끌어 뗀 뒤(click 없음) 다른 길로 닫고 다시 짧게 탭해도 메뉴가 남는다(#700 QA 반려 1, 12-22).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "열기" 표 1줄(짧게 한 번 누르고 뗌 → 열리고 남는다)과
// "메뉴를 연 그 누르기 → 메뉴를 닫지 않는다. 메뉴 밖 누르기는 메뉴가 열린 뒤 새로 시작한 누르기만 센다", "닫은 뒤와 다시 열기" 표
// "닫았다가 다시 엶 → 앞서 연 때의 … 모양이 남지 않는다. 이번에 연 길로 새로 따른다".
// 앞서 연 때 덮개(메뉴 밖)에서 시작해 끝나지 않은 누르기(끌어서 click이 오지 않음)가 남아, 다음에 연 탭의 합성 click을
// "메뉴 밖 누르기"로 세면 #700 고장(짧은 탭이 열자마자 닫힘)이 다시 생긴다.
//
// Chromium: CDP 터치로 메뉴 아래 빈 자리를 누르고 40px 끌어 뗀다(탭이 아니라 click 없음).
// WebKit: CDP 터치가 없다. 마우스로 메뉴 밖을 누르고 메뉴 상자 위(줄이 아닌 테두리)로 끌어 뗀다. 누른 요소와 뗀 요소가 달라
// click이 덮개에 오지 않는 같은 꼴이다. 닫는 길은 Esc 하나만 본다(뒤로 가기·줄 고르기는 Chromium에서 본다).
// 2026-12-22 확인: 이 WebKit 마우스 꼴은 지금 구현(4549cf02)의 고장을 재현하지 못한다(통과). 고장은 Chromium 터치 시험이 잡는다.
// 뒤로 가기 길은 다이어리 목록 카드에서만 본다(한 장 화면·마당 글쓰기에서는 뒤로 가기가 그 창도 닫는다).
import { expect, test, type Page } from "@playwright/test";
import { deleteSheet, KEEP, menuRow, ROW_DELETE } from "../diary/helpers";
import {
  PLACES,
  Touch,
  actionMenu,
  menuStaysFor,
  openPlace,
  type Opened,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CLOSES = ["escape", "back", "pick_row"] as const;
type Close = (typeof CLOSES)[number];

/** 메뉴 밖(메뉴 아래 60px, 화면 왼쪽 20px)에서 시작해 끌어 뗀다. click이 덮개에 오지 않는 누르기 */
async function unfinishedOutsidePress(
  page: Page,
  browserName: string,
): Promise<void> {
  const m = await actionMenu(page).boundingBox();
  if (!m) throw new Error("메뉴가 보이지 않는다");
  const vh = page.viewportSize()?.height ?? 0;
  const below = m.y + m.height + 60;
  const y = below + 40 < vh - 90 ? below : Math.max(10, m.y - 100);
  expect(20, "누르는 점이 메뉴 밖").toBeLessThan(m.x);
  if (browserName === "chromium") {
    const t = await Touch.open(page);
    await t.start(20, y);
    await t.drag(20, y, 20, y + 40, 6);
    await t.end();
  } else {
    await page.mouse.move(20, y);
    await page.mouse.down();
    // 메뉴 상자의 왼쪽 위 테두리 안(줄이 아님)
    await page.mouse.move(m.x + 2, m.y + 2, { steps: 6 });
    await page.mouse.up();
  }
}

/** 메뉴를 닫는다(이미 닫혔으면 그대로). 줄 고르기는 "지우기" → 확인 창 "그대로 두기" */
async function closeBy(page: Page, how: Close): Promise<void> {
  if (how === "escape") {
    if (await actionMenu(page).isVisible()) await page.keyboard.press("Escape");
  } else if (how === "back") {
    if (await actionMenu(page).isVisible())
      await page.evaluate(() => history.back());
  } else {
    await menuRow(actionMenu(page), ROW_DELETE).click();
    await expect(deleteSheet(page)).toBeVisible();
    await deleteSheet(page).getByRole("button", { name: KEEP, exact: true }).click();
    await expect(deleteSheet(page)).toHaveCount(0);
  }
  await expect(actionMenu(page)).toHaveCount(0);
}

async function tapAndExpectStays(page: Page, o: Opened, why: string) {
  await o.more.tap();
  await expect(actionMenu(page), `${why}: 짧은 탭으로 열린다`).toBeVisible();
  expect(
    await menuStaysFor(page, 500),
    `${why}: 손을 뗀 뒤 500ms 동안 닫히지 않는다`,
  ).toBe(true);
}

for (const place of PLACES) {
  for (const how of CLOSES) {
    test(`after_an_unfinished_press_outside_then_closing_by_${how}_a_short_tap_on_${place.replace("-", "_")}_opens_the_menu_and_it_stays`, async ({
      page,
      browserName,
    }) => {
      test.skip(
        browserName !== "chromium" && how !== "escape",
        "WebKit은 마우스로 같은 꼴을 만들 수 있는 Esc 길만 본다",
      );
      test.skip(
        how === "back" && place !== "diary-card",
        "한 장 화면·마당 글쓰기에서는 뒤로 가기가 메뉴와 함께 그 창도 닫는다(#700 전에도 같음). 다시 누를 ⋯가 없다",
      );
      const o = await openPlace(page, place);
      // 앞: 깨끗한 상태에서 탭으로 열면 남는다(대조)
      await tapAndExpectStays(page, o, "첫 탭");
      // 끝나지 않은 메뉴 밖 누르기. 이 누르기가 메뉴를 닫는지는 이 시험이 보지 않는다(명세에 끌기 누르기가 없다).
      // 줄 고르기로 닫는 길은 메뉴가 열려 있어야 하므로, 닫혔으면 다시 연다
      await unfinishedOutsidePress(page, browserName);
      if (how === "pick_row" && !(await actionMenu(page).isVisible())) {
        await o.more.click();
        await expect(actionMenu(page)).toBeVisible();
      }
      await closeBy(page, how);
      await tapAndExpectStays(page, o, `${how}로 닫은 뒤 다시 탭`);
    });
  }
}
