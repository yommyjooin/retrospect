// 다이어리의 원칙: 남의 답·닉네임·답 수 같은 숫자가 없다. 누르는 것 48×48px 이상, 글자 13px 이상(입력칸 16px).
// 명세: AGENTS.md 원칙(점수·랭킹 없음, 남의 답), requirements/diary.md 자격 표("내 답만. 남의 답·닉네임·한마디 모음은 없다")·
// "데이터가 보이고 숨는 때"·"원칙 점검", design/current/diary-more.md "원칙 점검", frontend.md 3절, web-client-rules.md 1-3,
// 흐름 04 principles.e2e.ts 방식. #480 #483(12-16): 시즌 목록 화면과 시즌 안 화면 둘 다 보고, 동작은 ⋯ 옆 작은 메뉴·가운데 확인 창.
import { expect, test, type Page } from "@playwright/test";
import { findSmallText, findSmallTouchTargets } from "../../e2e/principles";
import { OTHER_BODY, OTHER_NICKNAME, installApi } from "./fake-api";
import {
  DIARY_PATH,
  LONG_BODY,
  Q1,
  Q2,
  Q3,
  ROW_DELETE,
  ROW_PRIVATE,
  TRY_AGAIN,
  T_BOOK,
  T_GONE,
  T_SOLO,
  T_YEAR_END,
  book,
  chooseAction,
  deleteSheet,
  diaryHeading,
  enterSeason,
  expandAll,
  gone,
  openActions,
  openDiary,
  openDiaryList,
  privateSheet,
  solo,
  visibleText,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function check(page: Page, screen: string): Promise<void> {
  expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
  expect(
    await findSmallText(page),
    `${screen}: 13px 미만 글자·16px 미만 입력칸`,
  ).toEqual([]);
}

test("diary_shows_only_my_answers_and_never_asks_for_season_answers_or_people", async ({
  page,
}) => {
  const api = await openDiaryList(page, {
    seasons: [yearEnd(), book(), solo(), gone()],
  });
  await expandAll(page);
  const listText = await visibleText(page);
  expect(listText).not.toContain(OTHER_NICKNAME);
  expect(listText).not.toContain(OTHER_BODY);
  // 시즌 안 화면마다 같다(#480)
  for (const t of [T_YEAR_END, T_BOOK, T_SOLO, T_GONE]) {
    await enterSeason(page, api, t);
    const text = await visibleText(page);
    expect(text, t).not.toContain(OTHER_NICKNAME);
    expect(text, t).not.toContain(OTHER_BODY);
    await page.goBack();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
  }
  // 다이어리는 GET /me/diary 하나로 그린다. 시즌 답·요약(남의 답·닉네임이 오는 곳)을 부르지 않는다
  expect(api.calls.filter((c) => c.path.startsWith("/invites/"))).toEqual([]);
});

/** 답 수·사람 수·진행·연속·점수가 없다 */
async function expectNoCounts(page: Page, screen: string): Promise<void> {
  const text = await visibleText(page);
  expect(text, screen).not.toMatch(/\d+\s*개/);
  expect(text, screen).not.toMatch(/\d+\s*명/);
  expect(text, screen).not.toMatch(/답\s*\d+/);
  expect(text, screen).not.toMatch(/\d+\s*\/\s*\d+/);
  expect(text, screen).not.toMatch(/연속|랭킹|점수|달성/);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.locator("progress")).toHaveCount(0);
}

test("diary_shows_no_answer_counts_people_counts_or_progress", async ({
  page,
}) => {
  const api = await openDiaryList(page, {
    seasons: [yearEnd(), book(), solo(), gone()],
  });
  await expandAll(page);
  await expectNoCounts(page, "시즌 목록 화면");
  for (const t of [T_YEAR_END, T_BOOK]) {
    await enterSeason(page, api, t);
    await expectNoCounts(page, `시즌 안 화면 ${t}`);
    await page.goBack();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
  }
});

test("diary_list_and_season_page_with_long_answer_meet_touch_and_text_rules", async ({
  page,
}) => {
  const api = await openDiaryList(page, {
    seasons: [
      yearEnd([
        { question: Q1, body: LONG_BODY },
        { question: Q2, body: "퇴근길 붕어빵" },
      ]),
      book(),
      gone(),
    ],
  });
  await expandAll(page);
  await check(page, "시즌 목록 화면");
  await enterSeason(page, api, T_YEAR_END);
  await check(page, "시즌 안 화면");
});

test("action_menu_and_confirm_windows_meet_touch_and_text_rules", async ({
  page,
}) => {
  await openDiary(page, { seasons: [yearEnd(), book()] });
  await openActions(page, Q1);
  await page.waitForTimeout(400);
  await check(page, "답 동작 메뉴");
  await page.keyboard.press("Escape");
  await chooseAction(page, Q1, ROW_PRIVATE);
  await expect(privateSheet(page)).toBeVisible();
  await page.waitForTimeout(400);
  await check(page, "나만 보기 확인 창");
  await page.keyboard.press("Escape");
  await expect(privateSheet(page)).toHaveCount(0);
  await chooseAction(page, Q3, ROW_DELETE);
  await expect(deleteSheet(page)).toBeVisible();
  await page.waitForTimeout(400);
  await check(page, "지우기 확인 창");
});

test("empty_state_meets_touch_and_text_rules", async ({ page }) => {
  await installApi(page, { seasons: [] });
  await page.goto(DIARY_PATH);
  await expect(diaryHeading(page)).toBeVisible();
  await page.waitForTimeout(400);
  await check(page, "빈 상태");
});

test("first_load_failure_state_meets_touch_and_text_rules", async ({
  page,
}) => {
  const api = await installApi(page, { seasons: [yearEnd()] });
  api.on("GET /me/diary", () => ({
    status: 503,
    body: { error: "unavailable" },
  }));
  await page.goto(DIARY_PATH);
  await expect(
    page.getByRole("button", { name: TRY_AGAIN, exact: true }),
  ).toBeVisible();
  await check(page, "처음 불러오기 실패");
});
