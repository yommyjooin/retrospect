// 한마디가 보이지 않아야 하는 곳(#481 최소 범위).
// 명세: docs/design/flows/07-after-reveal.md "최소 범위 [12/25] (#481)" "쓰는 곳과 보이는 것"
// ("개수": 한마디 개수를 어디에도 보이지 않는다. 읽기 시트 답 카드, [함께한 사람] 펼친 목록, 마당에 한마디 표시가 없다.
//  "함께하지 않은 사람·처음 온 사람": 넘겨보기를 열지 못하므로 한마디 목록·입력 줄이 없다), "권한" 표,
// 계약 contracts/comments.md(공개 전 409 not_revealed, 볼 수 있는 계정이 아니면 403), AGENTS.md 원칙(점수·랭킹 없음).
import { expect, test, type Page } from "@playwright/test";
import { ME, q, seedsWithoutMe } from "../flow-03/fake-api";
import {
  answerCards,
  closeReadSheet,
  openReadSheet,
  openYard,
  outsiderTree,
  peopleTab,
  readSheet,
  unfold,
  unfoldPerson,
} from "../flow-03/helpers";
import { questionSheet } from "../flow-01/helpers";
import { flipBack, flipScreen, openQuestionFlip } from "../flow-03-flip/helpers";
import { countLeaks } from "./comment-rules";
import {
  anyCommentInput,
  anyCommentList,
  commentItems,
  installHanmadi,
  textAndLabelsOf,
} from "./helpers";
import { onMyAnswer, withMineOnGaram } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 공개 전: 공개일을 NOW(12-26) 뒤로 */
const LATER_REVEAL_AT = "2026-12-31T19:00:00+09:00";

/** 날짜 글("12월 26일")은 숫자가 원래 있는 글이라 개수 검사에서 뺀다 */
const datesIn = (text: string): string[] => text.match(/\d{1,2}월\s*\d{1,2}일/gu) ?? [];

async function expectNoCountInFlip(page: Page, count: number): Promise<void> {
  await expect(commentItems(page)).toHaveCount(count);
  const text = await textAndLabelsOf(flipScreen(page));
  expect(countLeaks(text, count, datesIn(text))).toEqual([]);
}

/** 한마디 입력 줄·목록이 어디에도 없다 */
async function expectNoHanmadiUi(page: Page): Promise<void> {
  await expect(anyCommentInput(page)).toHaveCount(0);
  await expect(anyCommentList(page)).toHaveCount(0);
}

test.describe("comment count is never shown as a number", () => {
  test("others_answer_card_with_three_comments_shows_no_count", async ({ page }) => {
    await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expectNoCountInFlip(page, 3);
  });

  test("my_answer_card_with_three_comments_shows_no_count", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expectNoCountInFlip(page, 3);
  });

  test("read_sheet_answer_cards_show_no_comment_mark", async ({ page }) => {
    await installHanmadi(page, [...withMineOnGaram(), ...onMyAnswer()]);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(0));
    await expect(answerCards(page).first()).toBeVisible();
    const text = await textAndLabelsOf(readSheet(page));
    expect(text).not.toMatch(/한마디/);
    expect(countLeaks(text, 3, datesIn(text))).toEqual([]);
  });

  test("people_tab_unfolded_answer_lines_show_no_comment_mark", async ({ page }) => {
    await installHanmadi(page, [...withMineOnGaram(), ...onMyAnswer()]);
    await openYard(page);
    await openReadSheet(page);
    await peopleTab(page).click();
    const garam = await unfoldPerson(page, "가람");
    const mine = await unfoldPerson(page, ME);
    for (const panel of [garam, mine]) {
      const text = await textAndLabelsOf(panel);
      expect(text).not.toMatch(/한마디/);
      expect(countLeaks(text, 3, datesIn(text))).toEqual([]);
    }
  });

  test("yard_shows_no_comment_mark_after_reading_comments", async ({ page }) => {
    await installHanmadi(page, [...withMineOnGaram(), ...onMyAnswer()]);
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentItems(page)).toHaveCount(3);
    await flipBack(page).click();
    await expect(readSheet(page)).toBeVisible();
    await closeReadSheet(page);
    // 닫힌 화면이 DOM에 남아도 보이지 않으면 된다: 보이는 글만 본다
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/한마디/);
    expect(countLeaks(text, 3, datesIn(text))).toEqual([]);
  });
});

test.describe("no comments before reveal or for people who have not joined", () => {
  test("before_reveal_yard_and_question_sheet_have_no_comment_input_or_list", async ({ page }) => {
    const { comments } = await installHanmadi(page, [], { revealAt: LATER_REVEAL_AT });
    await openYard(page, outsiderTree);
    await expectNoHanmadiUi(page);
    await outsiderTree(page).click({ force: true });
    await expect(questionSheet(page)).toBeVisible();
    await expectNoHanmadiUi(page);
    await page.waitForTimeout(500);
    expect(comments.calls).toHaveLength(0);
  });

  test("logged_in_person_who_has_not_joined_sees_no_comment_input_or_list", async ({ page }) => {
    const { comments } = await installHanmadi(page, [], { seeds: seedsWithoutMe() });
    await openYard(page, outsiderTree);
    await expectNoHanmadiUi(page);
    await openReadSheet(page, outsiderTree);
    await expectNoHanmadiUi(page);
    await peopleTab(page).click();
    await expectNoHanmadiUi(page);
    await page.waitForTimeout(500);
    expect(comments.calls).toHaveLength(0);
  });

  test("first_visitor_not_logged_in_sees_no_comment_input_or_list", async ({ page }) => {
    const { comments } = await installHanmadi(page, [], { loggedIn: false, seeds: seedsWithoutMe() });
    await openYard(page, outsiderTree);
    await expectNoHanmadiUi(page);
    await openReadSheet(page, outsiderTree);
    await expectNoHanmadiUi(page);
    await page.waitForTimeout(500);
    expect(comments.calls).toHaveLength(0);
  });
});
