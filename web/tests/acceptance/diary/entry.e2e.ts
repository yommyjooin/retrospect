// 다이어리로 들어오는 길: /diary 화면의 아래 탭(다이어리가 지금 탭). 로그인 전에는 들어오지 못한다. 마당의 아래 탭은 #260.
// #489(acceptance-change): 탭은 아지트·다이어리·시즌·더보기 넷(12-16 대표). 대비책(`AZIT_TAB_ON` 꺼짐)이면 다이어리·시즌·더보기 셋.
// 탭 이름과 순서는 helpers.ts TAB_NAMES 한 곳이 이 설정을 따른다.
// 명세: flows 11절 "다이어리" 들어가는 길(Q11-5 A, D-196a A 탭 순서), flows 2절 "아래 탭: 로그인한 사람에게만",
// requirements/diary.md "들어오는 길"·자격 표(처음 온 사람: 없음), design/current/diary-more.md 1-1·"흐름과 탭 수",
// web-client.md 1-2(로그인 필요 경로는 로그인 전이면 `/`. `/more/delete`와 같게, README "가정").
// #480(12-16): 다이어리 탭 첫 화면은 시즌 목록 화면이다(openDiaryList).
import { expect, test } from "@playwright/test";
import { installApi } from "./fake-api";
import {
  B1,
  DIARY_PATH,
  TAB_NAMES,
  book,
  diaryHeading,
  openDiaryList,
  tabBar,
  tabItem,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("bottom tab", () => {
  test("diary_screen_has_the_bottom_tabs_in_order_from_the_left", async ({
    page,
  }) => {
    await openDiaryList(page, { seasons: [yearEnd()] });
    await expect(tabBar(page).first()).toBeVisible();
    for (const name of TAB_NAMES)
      await expect(tabItem(page, name)).toBeVisible();
    const tops = [];
    const lefts = [];
    for (const name of TAB_NAMES) {
      const box = await tabItem(page, name).boundingBox();
      if (!box) throw new Error(`탭이 보이지 않는다: ${name}`);
      lefts.push(box.x);
      tops.push(box.y);
    }
    // 왼쪽부터 아지트 · 다이어리 · 시즌 · 더보기(#489, 12-16 대표). 대비책이면 다이어리 · 시즌 · 더보기(정함 12-10 #207 5)
    for (let i = 1; i < lefts.length; i += 1)
      expect(lefts[i - 1], `${TAB_NAMES[i - 1]} 다음에 ${TAB_NAMES[i]}`).toBeLessThan(lefts[i] ?? 0);
    // 탭 이름 밖의 탭이 없다
    const links = await tabBar(page).first().getByRole("link").allInnerTexts();
    expect(links.map((t) => t.trim()).filter((t) => t !== "")).toEqual([...TAB_NAMES]);
    // 아래 탭: 화면 아래쪽 한 줄
    const vh = page.viewportSize()?.height ?? 0;
    for (const y of tops) expect(y).toBeGreaterThan(vh / 2);
  });

  test("diary_tab_is_marked_as_the_current_tab_on_the_diary_screen", async ({
    page,
  }) => {
    await openDiaryList(page, { seasons: [yearEnd()] });
    const diary = tabItem(page, "다이어리");
    const current = await diary.evaluate(
      (el) =>
        el.getAttribute("aria-current") === "page" ||
        el.getAttribute("aria-selected") === "true",
    );
    expect(
      current,
      '다이어리 탭에 aria-current="page" 또는 aria-selected="true"',
    ).toBe(true);
    for (const name of TAB_NAMES.filter((n) => n !== "다이어리")) {
      const other = await tabItem(page, name).evaluate(
        (el) =>
          el.getAttribute("aria-current") === "page" ||
          el.getAttribute("aria-selected") === "true",
      );
      expect(other, `${name} 탭은 지금 탭이 아니다`).toBe(false);
    }
  });
});

test.describe("logged out", () => {
  test("logged_out_person_opening_the_diary_address_lands_on_the_first_address_without_tabs", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: false, seasons: [yearEnd(), book()] });
    await page.goto(DIARY_PATH);
    // 로그인 전이면 웹 첫 주소(로그인 화면)로 보낸다(`/more/delete`와 같게, README "가정")
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    await expect(
      page.getByRole("button", { name: "휴대폰 번호로 로그인", exact: true }),
    ).toBeVisible();
    await expect(diaryHeading(page)).toHaveCount(0);
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await expect(page.getByRole("tablist")).toHaveCount(0);
    await expect(page.getByText(B1)).toHaveCount(0);
  });
});
