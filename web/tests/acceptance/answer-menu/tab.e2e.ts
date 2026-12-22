// 메뉴가 열린 채 Tab·Shift+Tab(#700 QA 반려 2, 12-22).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "포인터로 연 뒤 키" 표 "Tab: 이 절은 바꾸지 않는다".
// 바꾸지 않는 "지금 규칙"은 #483 메뉴(design/current/action-menu-1216.md "WAI-ARIA 메뉴 버튼 패턴", Bits UI DropdownMenu)다:
// Tab·Shift+Tab은 메뉴를 닫고, 포커스는 기본 순서대로 ⋯의 다음·이전 요소로 간다. ⋯로 돌려주지 않는다(PM 브리핑 12-22).
// 포인터로 연 경우와 키보드로 연 경우 둘 다 본다.
//
// "⋯의 다음·이전 요소"는 구현을 가정하지 않으려고 그 화면에서 잰다: 메뉴를 열기 전에 ⋯에 포커스를 두고 Tab(Shift+Tab)을 눌러
// 브라우저가 옮긴 요소에 표시를 붙인다. WebKit은 Tab이 버튼을 건너뛸 수 있어(#439) 브라우저마다 다른 요소일 수 있다.
import { expect, test, type Page } from "@playwright/test";
import {
  PLACES,
  actionMenu,
  expectFirstRowFocused,
  expectPointerOpenedState,
  openPlace,
  type Opened,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MARK = "data-td700-target";

/**
 * ⋯에서 key를 눌렀을 때 포커스가 가는 요소에 표시를 붙이고 포커스를 내려놓는다.
 * 포커스가 문서 밖(body)으로 가면(WebKit은 Tab이 버튼을 건너뛸 수 있다) 표시를 붙이지 않고 false를 준다.
 */
async function markNativeTarget(
  page: Page,
  o: Opened,
  key: string,
): Promise<boolean> {
  await o.more.focus();
  await page.keyboard.press(key);
  const marked = await page.evaluate((mark) => {
    const a = document.activeElement;
    if (!a || a === document.body) return false;
    a.setAttribute(mark, "");
    return true;
  }, MARK);
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  return marked;
}

async function expectFocusLikeFromMore(
  page: Page,
  o: Opened,
  key: string,
  marked: boolean,
) {
  await expect(actionMenu(page), `${key}로 메뉴가 닫힌다`).toHaveCount(0);
  await expect(o.more, "⋯로 돌려주지 않는다").not.toBeFocused();
  if (marked) {
    await expect(
      page.locator(`[${MARK}]`),
      `포커스는 ⋯에서 ${key}로 갈 자리`,
    ).toBeFocused();
  } else {
    // ⋯에서 눌러도 문서 밖으로 나가는 브라우저: 메뉴 안이나 ⋯에 갇히지 않는다
    const where = await page.evaluate(() => {
      const a = document.activeElement;
      return a === null || a === document.body
        ? "body"
        : a.closest('[role="menu"]')
          ? "menu"
          : "other";
    });
    expect(where, "포커스가 메뉴 안에 남지 않는다").not.toBe("menu");
  }
}

const TAB_KEYS = [
  { id: "tab", key: "Tab" },
  { id: "shift_tab", key: "Shift+Tab" },
] as const;

for (const place of PLACES) {
  test.describe(`tab on ${place}`, () => {
    for (const k of TAB_KEYS) {
      test(`${k.id}_in_a_pointer_opened_menu_closes_it_and_moves_focus_like_from_the_more_button`, async ({
        page,
      }) => {
        const o = await openPlace(page, place);
        const marked = await markNativeTarget(page, o, k.key);
        await o.more.click();
        await expectPointerOpenedState(page);
        await page.keyboard.press(k.key);
        await expectFocusLikeFromMore(page, o, k.key, marked);
      });

      test(`${k.id}_in_a_keyboard_opened_menu_closes_it_and_moves_focus_like_from_the_more_button`, async ({
        page,
      }) => {
        const o = await openPlace(page, place);
        const marked = await markNativeTarget(page, o, k.key);
        await o.more.focus();
        await page.keyboard.press("Enter");
        await expectFirstRowFocused(page, "Enter로 엶");
        await page.keyboard.press(k.key);
        await expectFocusLikeFromMore(page, o, k.key, marked);
      });
    }
  });
}
