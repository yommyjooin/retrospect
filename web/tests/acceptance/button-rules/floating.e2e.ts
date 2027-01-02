// 3절 단계 표 `--shadow` 2px 줄 (a) "위로 떠서 나타나는 것: ⋯ 메뉴, 확인창, 달력·시각 팝오버, 토스트, 말풍선, 넘겨보기 종이 한 장".
// 떠 있는 상자의 그림자는 `0 2px 0 #141414` 하나다(4px·3px·1px이 아니다, 두 겹이 아니다).
// 상자 = 그 요소 또는 가까운 조상 5단계 중 처음 불투명 바탕인 요소(measure.ts expectFloatingShadow).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi as installBeforeApi } from "../flow-02/fake-api";
import {
  SAME_YEAR_BEFORE_REVEAL,
  openYard,
  personBubble,
  pinDeviceClock,
} from "../flow-02/helpers";
import {
  PRIVATE_TITLE,
  Q2,
  ROW_PRIVATE,
  book,
  openActions,
  openDiary,
  yearEnd,
} from "../diary/helpers";
import { moreIn } from "../my-answer/helpers";
import {
  openLogoutSheet,
  openMoreScreen,
  sheetConfirm,
  toast,
} from "../more-logout/helpers";
import { openMine } from "../azit-bubble/world";
import { received } from "../azit-tab/fake-api";
import { installApi as installCreateApi } from "../flow-04/fake-api";
import { toStep3 } from "../flow-04/helpers";
import {
  DESKTOP,
  calendar,
  dateRow,
  timeList,
  timeRow,
} from "../date-time-desktop/helpers";
import {
  letNoticesPass,
  openYard as openAfterYard,
  said,
} from "../yard-letter/helpers";
import { expectFloatingShadow } from "./measure";
import { SCREENS } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(() => {
  test.skip(
    test.info().project.name !== "chromium-390",
    "버튼 규칙 표는 chromium-390에서 돈다",
  );
});

const screen = (id: string) => {
  const s = SCREENS.find((x) => x.id === id);
  if (!s) throw new Error(`화면 표에 ${id}가 없다`);
  return s;
};

/** 화면에서 가장 큰 종이색(밝은 불투명) 상자. 시트(dialog) 밖. 넘겨보기 종이 한 장을 찾는 데 쓴다 */
async function largestPaper(page: Page): Promise<Locator> {
  const marked = await page.evaluate(() => {
    let best: Element | null = null;
    let area = 0;
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const cs = getComputedStyle(el);
      const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
      if (!m || m[1] === undefined) continue;
      const [r = 0, g = 0, b = 0, a = 1] = m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
      if (a < 0.9 || r + g + b < 600) continue;
      const box = el.getBoundingClientRect();
      if (box.width >= innerWidth - 1 && box.height >= innerHeight - 1)
        continue;
      const vis =
        Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(box.top, 0)) *
        box.width;
      if (vis > area) {
        area = vis;
        best = el;
      }
    }
    if (!best) return false;
    best.setAttribute("data-br-leaf", "");
    return true;
  });
  expect(marked, "넘겨보기 종이(밝은 불투명 상자)를 찾지 못했다").toBe(true);
  return page.locator("[data-br-leaf]");
}

test.describe("floating things carry the one 2px shadow", () => {
  test("answer_actions_menu_in_diary_has_the_2px_shadow", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd(), book()] });
    const menu = await openActions(page, Q2);
    await expectFloatingShadow(menu, "다이어리 ⋯ 메뉴");
  });

  test("answer_actions_menu_on_my_answer_has_the_2px_shadow", async ({
    page,
  }) => {
    await screen("my_answer").open(page);
    await moreIn(page).click();
    await expectFloatingShadow(page.getByRole("menu"), "내 답 ⋯ 메뉴");
  });

  test("confirm_window_has_the_2px_shadow", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd(), book()] });
    const menu = await openActions(page, Q2);
    await menu
      .getByRole("menuitem", { name: ROW_PRIVATE, exact: true })
      .click();
    const win = page
      .getByRole("dialog", { name: PRIVATE_TITLE })
      .or(page.getByRole("alertdialog", { name: PRIVATE_TITLE }))
      .first();
    await expectFloatingShadow(
      win.getByText(PRIVATE_TITLE, { exact: true }),
      "확인창(나만 보기)",
    );
  });

  test("toast_has_the_2px_shadow", async ({ page }) => {
    await openMoreScreen(page);
    await openLogoutSheet(page);
    await sheetConfirm(page).click();
    await expect(toast(page, "로그아웃했어요")).toBeVisible();
    await expectFloatingShadow(
      toast(page, "로그아웃했어요").getByText("로그아웃했어요", {
        exact: true,
      }),
      "토스트(로그아웃했어요)",
    );
  });

  test("yard_person_bubble_has_the_2px_shadow", async ({ page }) => {
    await pinDeviceClock(page);
    await installBeforeApi(page, {
      ...SAME_YEAR_BEFORE_REVEAL,
      mine: [{ question: 0, body: "뜨개질" }],
      others: ["귤껍질"],
    });
    await openYard(page);
    await page
      .getByRole("button", { name: "귤껍질", exact: true })
      .click({ force: true });
    await expectFloatingShadow(
      personBubble(page, "귤껍질"),
      "마당 사람 말풍선",
    );
  });

  test("mailbox_words_have_the_2px_shadow", async ({ page }) => {
    // 공개 후 마당의 우체통(#871). 첫 안내가 떠 있는 동안은 말이 없다. 안내가 지나간 뒤 잰다
    const y = await openAfterYard(page);
    await letNoticesPass(page, y);
    await expectFloatingShadow(said(page), "우체통의 말");
  });

  test("azit_bubble_has_the_2px_shadow", async ({ page }) => {
    await openMine(page, {
      bubbles: ["오늘은 뜨개 하는 날"],
      keepsakes: [received(2025)],
    });
    await expectFloatingShadow(
      page.getByText("오늘은 뜨개 하는 날", { exact: true }).first(),
      "아지트 말풍선",
    );
  });

  test("flip_leaf_has_the_2px_shadow", async ({ page }) => {
    await screen("flip").open(page);
    await expectFloatingShadow(await largestPaper(page), "넘겨보기 종이 한 장");
  });
});

test.describe("calendar and time popovers on a computer", () => {
  test.use({ ...DESKTOP });

  test("calendar_popover_has_the_2px_shadow", async ({ page }) => {
    await installCreateApi(page, { loggedIn: true });
    await toStep3(page);
    await dateRow(page).click();
    await expectFloatingShadow(calendar(page), "달력 팝오버");
  });

  test("time_popover_has_the_2px_shadow", async ({ page }) => {
    await installCreateApi(page, { loggedIn: true });
    await toStep3(page);
    await timeRow(page).click();
    await expectFloatingShadow(timeList(page), "시각 팝오버");
  });
});
