// 덮개를 누른 채 끌어 뗀 뒤(click 없음), 덮개를 다시 누르면 메뉴가 닫힌다(#700 QA 2차 반려, 12-22).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "열기" 표 "메뉴 밖 누르기(M-3·M-4)는 메뉴가 열린 뒤
// 새로 시작한 누르기만 센다", design/current/action-menu-1216.md M-3·M-4 "메뉴 밖 어디를 눌러도 닫힌다".
// 끝나지 않은 앞 누르기(끌기)를 세지 않으려고 둔 표시나 시간 창이, 그 뒤 새로 시작한 메뉴 밖 누르기까지 무시하면 안 된다.
// 둘째 누름은 앞 누름을 뗀 뒤 250ms에 시작해 250ms 누르고 뗀다(제자리 탭). 대조로 700ms 뒤에 시작한 같은 누름도 본다.
// 이 시간(250ms·700ms)은 시험의 조건이다(화면 상태를 기다리는 것이 아니다).
//
// Chromium: CDP 터치. WebKit: CDP 터치가 없어 마우스로 같은 꼴(places.ts unfinishedOutsidePress, 둘째 누름은 마우스 down·up 제자리).
import { expect, test, type Page } from "@playwright/test";
import {
  PLACES,
  Touch,
  actionMenu,
  menuStaysFor,
  openPlace,
  unfinishedOutsidePress,
  visibleWindows,
  type OutsidePoint,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const GAPS = [
  { id: "250ms", ms: 250 },
  { id: "700ms", ms: 700 },
] as const;

/** 덮개 위 같은 점을 hold ms 누르고 제자리에서 뗀다 */
async function pressInPlace(
  page: Page,
  p: OutsidePoint,
  hold: number,
  browserName: string,
): Promise<void> {
  if (browserName === "chromium") {
    const t = await Touch.open(page);
    await t.start(p.x, p.y);
    await page.waitForTimeout(hold);
    await t.end();
  } else {
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.waitForTimeout(hold);
    await page.mouse.up();
  }
}

for (const place of PLACES) {
  for (const g of GAPS) {
    test(`a_new_press_outside_${g.id}_after_an_unfinished_one_closes_the_menu_on_${place.replace("-", "_")}`, async ({
      page,
      browserName,
    }) => {
      const o = await openPlace(page, place);
      const windows = await visibleWindows(page).count();
      await o.more.tap();
      await expect(actionMenu(page)).toBeVisible();
      expect(await menuStaysFor(page, 400), "탭으로 연 메뉴가 남는다").toBe(true);
      const p = await unfinishedOutsidePress(page, o, browserName);
      // 끌기 누르기가 메뉴를 닫는지는 이 시험이 보지 않는다(명세에 끌기 누르기가 없다). 닫혔으면 둘째 누름이 볼 것이 없다
      test.skip(
        !(await actionMenu(page).isVisible()),
        "끌기 누르기로 이미 메뉴가 닫혔다",
      );
      await page.waitForTimeout(g.ms);
      await pressInPlace(page, p, 250, browserName);
      await expect(actionMenu(page), "새 메뉴 밖 누르기가 메뉴를 닫는다").toHaveCount(0);
      // 그 자리의 동작은 하지 않는다(M-4)
      await expect(visibleWindows(page)).toHaveCount(windows);
      await expect(o.more).toBeVisible();
    });
  }
}
