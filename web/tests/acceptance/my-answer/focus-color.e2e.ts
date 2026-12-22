// 12-22 #691 초점 색(03 "글 칸을 눌러 고치기" "초점 표시", system.md 8-1 "초점 색"): 종이 위 키보드 초점 고리는
// 3px 실선 outline, 색 --focus #1F5FA8(rgb 31 95 168). 커서 caret-color도 같은 값. --cta 주황(#FF8A1F)·노랑(#F5C842)은 초점에 쓰지 않는다.
// 고리가 그 요소에 있든 가까운 조상(:focus-within)에 있든 받는다(README "모호한 점").
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import {
  closeRead,
  expectReadMode,
  mineRow,
  moreIn,
  paper,
  saveIn,
  settled,
  textareaFocused,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: "창문 열고 환기하기" },
];
const FOCUS_RGB = "rgb(31, 95, 168)";
const CTA_RGBS = ["rgb(255, 138, 31)", "rgb(245, 200, 66)"];

interface Ring {
  color: string;
  style: string;
  width: number;
}

/** el 또는 글쓰기 안의 가까운 조상 가운데 outline이 있는 첫 것의 고리 */
async function ringOf(loc: Locator): Promise<Ring | null> {
  return loc.evaluate((el) => {
    for (
      let e: Element | null = el;
      e && e.getAttribute("role") !== "dialog";
      e = e.parentElement
    ) {
      const s = getComputedStyle(e);
      if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0)
        return {
          color: s.outlineColor,
          style: s.outlineStyle,
          width: parseFloat(s.outlineWidth),
        };
    }
    return null;
  });
}

async function expectBlueRing(loc: Locator, what: string): Promise<void> {
  await expect(loc, `${what}에 초점`).toBeFocused();
  // 고리 색이 바뀌는 움직임(transition)이 있으면 끝난 뒤 계산값을 읽는다
  await settled(loc);
  const r = await ringOf(loc);
  expect(r, `${what}: 키보드 초점 고리가 보인다`).not.toBeNull();
  if (!r) return;
  expect(r.color, `${what}: 초점 색은 --focus 파랑`).toBe(FOCUS_RGB);
  expect(CTA_RGBS, `${what}: 주황·노랑이 아니다`).not.toContain(r.color);
  expect(r.style, `${what}: 실선`).toBe("solid");
  expect(r.width, `${what}: 3px`).toBeCloseTo(3, 0);
}

async function openRead(page: Page): Promise<void> {
  await installBeforeApi(page, { mine: TWO_VISIBLE });
  await openYard(page);
  await openSheet(page);
  await mineRow(page, q(0)).click();
  await expectReadMode(page, MY_Q0);
}

/** 키보드로(Tab·Shift+Tab) target에 초점을 옮긴다. 최대 n번 */
async function tabTo(
  page: Page,
  target: Locator,
  key: "Tab" | "Shift+Tab",
  n = 10,
): Promise<void> {
  for (let i = 0; i < n; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target).toBeFocused();
}

test.describe("focus ring is blue on the answer screen (system.md 8-1)", () => {
  test("keyboard_focus_on_the_close_button_has_a_blue_3px_ring", async ({
    page,
  }) => {
    await openRead(page);
    // 연 직후 초점은 닫기 ×. 키보드로 한 번 나갔다 들어와 키보드 초점으로 만든다
    await page.keyboard.press("Shift+Tab");
    await tabTo(page, closeRead(page), "Tab");
    await expectBlueRing(closeRead(page), "닫기 ×");
  });

  test("keyboard_focus_on_the_more_button_has_a_blue_3px_ring", async ({
    page,
  }) => {
    await openRead(page);
    await tabTo(page, moreIn(page), "Tab");
    await expectBlueRing(moreIn(page), "머리 ⋯");
  });

  test("keyboard_focus_in_the_text_box_has_a_blue_ring_and_a_blue_caret", async ({
    page,
  }) => {
    await openRead(page);
    for (let i = 0; i < 8 && !(await textareaFocused(page)); i += 1)
      await page.keyboard.press("Tab");
    await expectBlueRing(paper(page), "글 칸");
    await settled(paper(page));
    const caret = await paper(page).evaluate(
      (el) => getComputedStyle(el).caretColor,
    );
    expect(caret, "커서 색도 --focus").toBe(FOCUS_RGB);
  });

  test("keyboard_focus_on_the_save_pill_has_a_blue_ring_not_an_orange_one", async ({
    page,
  }) => {
    // 주 버튼에 초점이 와도 주황 위 주황 고리가 아니다
    await openRead(page);
    for (let i = 0; i < 8 && !(await textareaFocused(page)); i += 1)
      await page.keyboard.press("Tab");
    await paper(page).press("End");
    await paper(page).pressSequentially("!");
    await expect(saveIn(page)).toBeVisible();
    await tabTo(page, saveIn(page), "Shift+Tab");
    await expectBlueRing(saveIn(page), '알약 "저장"');
  });

  test("selected_text_in_the_text_box_uses_the_focus_color", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "::selection 계산값은 Chromium에서만 읽을 수 있다",
    );
    await openRead(page);
    for (let i = 0; i < 8 && !(await textareaFocused(page)); i += 1)
      await page.keyboard.press("Tab");
    const bg = await paper(page).evaluate(
      (el) => getComputedStyle(el, "::selection").backgroundColor,
    );
    expect(bg, "고른 글 바탕은 --focus 22%").toMatch(
      /^rgba\(31, 95, 168, 0\.2\d*\)$/,
    );
  });
});
