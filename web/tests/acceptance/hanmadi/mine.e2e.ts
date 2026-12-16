// 내가 쓴 한마디 지우기, 내 답 카드(입력 줄 없음·빈 상태·숨기기·숨긴 한마디 보기·다시 보이기)(#481 최소 범위).
// 명세: docs/design/flows/07-after-reveal.md "한마디" 표("내 답 카드", "내가 쓴 한마디", "내 답에 달린 남의 한마디",
// "숨긴 한마디 되돌리기"), 경계 표 "한마디 지우기·숨기기·다시 보이기 서버 실패", "최소 범위 [12/25] (#481)" "쓰는 곳과 보이는 것",
// 계약 contracts/comments.md(DELETE /comments/{id} 204, PATCH /comments/{id} {"is_hidden"}).
import { expect, test } from "@playwright/test";
import { ME, q } from "../flow-03/fake-api";
import { expectAt, flipScreen, nextAnswer, openPersonFlipFromSheet, openQuestionFlip } from "../flow-03-flip/helpers";
import { DELETE_COMMENT, PATCH_COMMENT } from "./fake-comments";
import {
  MY_EMPTY_LINE,
  anyCommentInput,
  anyItem,
  commentInput,
  commentItem,
  commentItems,
  confirmDelete,
  deleteIn,
  deleteSheet,
  escapeRe,
  extraDialogs,
  hideIn,
  installHanmadi,
  itemTexts,
  noticeTexts,
  sendButton,
  showHiddenButton,
  unhideIn,
  waitForNotice,
} from "./helpers";
import { C, onMyAnswer, withMineOnGaram } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_EMPTY_RE = new RegExp(`^\\s*${escapeRe(MY_EMPTY_LINE)}\\.?\\s*$`);

test.describe("deleting my comment", () => {
  test("delete_opens_a_confirm_sheet_and_confirming_removes_my_comment", async ({ page }) => {
    const { comments } = await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const mine = commentItem(page, C.meOnGaram);
    await expect(mine).toBeVisible();
    await deleteIn(mine).click();
    await expect(deleteSheet(page)).toBeVisible();
    // 확인 전에는 지우지 않는다
    expect(comments.callsTo(DELETE_COMMENT)).toHaveLength(0);
    await confirmDelete(page).click();
    await expect(deleteSheet(page)).toBeHidden();
    await expect(commentItem(page, C.meOnGaram)).toHaveCount(0);
    // 남의 한마디는 그대로
    await expect(commentItems(page)).toHaveCount(2);
    const dels = comments.callsTo(DELETE_COMMENT);
    expect(dels).toHaveLength(1);
    const mineId = dels[0]?.path.split("/").at(-1);
    expect(comments.comments.some((c) => c.id === mineId)).toBe(false);
  });

  test("closing_the_delete_sheet_with_escape_keeps_my_comment", async ({ page }) => {
    const { comments } = await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await deleteIn(commentItem(page, C.meOnGaram)).click();
    await expect(deleteSheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(deleteSheet(page)).toBeHidden();
    await expect(commentItem(page, C.meOnGaram)).toBeVisible();
    expect(comments.callsTo(DELETE_COMMENT)).toHaveLength(0);
  });

  test("after_deleting_i_can_write_again_on_the_same_card", async ({ page }) => {
    await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await deleteIn(commentItem(page, C.meOnGaram)).click();
    await confirmDelete(page).click();
    await expect(commentItem(page, C.meOnGaram)).toHaveCount(0);
    await expect(commentInput(page, "가람")).toBeVisible();
    await commentInput(page, "가람").fill("지우고 다시 쓴 한마디");
    await sendButton(page).click();
    await expect(commentItem(page, "지우고 다시 쓴 한마디")).toBeVisible();
  });

  test("delete_server_failure_keeps_the_sheet_open_with_a_sentence_and_the_comment_stays", async ({ page }) => {
    const { comments } = await installHanmadi(page, withMineOnGaram());
    comments.on(DELETE_COMMENT, () => ({ status: 500, body: { error: "unavailable" } }));
    await openQuestionFlip(page, q(0), "가람");
    await deleteIn(commentItem(page, C.meOnGaram)).click();
    const sheet = deleteSheet(page);
    await expect(sheet).toBeVisible();
    const before = (await sheet.innerText()).trim();
    await confirmDelete(page).click();
    // 시트 안 한 문장(3절 나만 보기 실패와 같게): 시트 글이 늘어난다
    await expect.poll(async () => (await sheet.innerText()).trim().length, { timeout: 5_000 }).toBeGreaterThan(before.length);
    await expect(sheet).toBeVisible();
    expect(comments.callsTo(DELETE_COMMENT)).toHaveLength(1);
    expect(comments.comments.some((c) => c.body === C.meOnGaram)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(commentItem(page, C.meOnGaram)).toBeVisible();
  });

  test("delete_network_failure_keeps_the_sheet_open_and_the_comment_stays", async ({ page }) => {
    const { comments } = await installHanmadi(page, withMineOnGaram());
    comments.on(DELETE_COMMENT, () => ({ status: 0, abort: true }));
    await openQuestionFlip(page, q(0), "가람");
    await deleteIn(commentItem(page, C.meOnGaram)).click();
    const sheet = deleteSheet(page);
    const before = (await sheet.innerText()).trim();
    await confirmDelete(page).click();
    await expect.poll(async () => (await sheet.innerText()).trim().length, { timeout: 5_000 }).toBeGreaterThan(before.length);
    await page.keyboard.press("Escape");
    await expect(commentItem(page, C.meOnGaram)).toBeVisible();
  });
});

test.describe("my answer card", () => {
  test("my_answer_card_has_no_comment_input_or_send_button", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    await expect(commentItem(page, C.garamOnMe)).toBeVisible();
    await expect(anyCommentInput(page)).toHaveCount(0);
    await expect(flipScreen(page).getByRole("button", { name: "쓰기", exact: true })).toHaveCount(0);
  });

  test("my_answer_card_without_comments_shows_the_empty_line", async ({ page }) => {
    await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    await expect(flipScreen(page).getByText(MY_EMPTY_RE)).toBeVisible();
    await expect(anyCommentInput(page)).toHaveCount(0);
  });

  test("the_empty_line_is_only_on_my_answer_card_not_on_others_cards", async ({ page }) => {
    await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), ME);
    await expect(flipScreen(page).getByText(MY_EMPTY_RE)).toBeVisible();
    await nextAnswer(page).click();
    await expectAt(page, "가람", q(0));
    await expect(commentInput(page, "가람")).toBeVisible();
    await expect(flipScreen(page).getByText(MY_EMPTY_RE)).toHaveCount(0);
  });

  test("my_answer_card_lists_others_comments_in_written_order", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(3);
    const texts = await itemTexts(page);
    expect(texts[0]).toContain(C.garamOnMe);
    expect(texts[1]).toContain(C.skyOnMe);
    expect(texts[2]).toContain(C.duckOnMe);
    await expect(flipScreen(page).getByText(MY_EMPTY_RE)).toHaveCount(0);
  });

  test("others_comments_on_my_answer_have_hide_and_no_delete", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    const item = commentItem(page, C.garamOnMe);
    await expect(hideIn(item)).toBeVisible();
    await expect(deleteIn(item)).toHaveCount(0);
  });

  test("my_private_answer_card_also_shows_its_comments_without_an_input", async ({ page }) => {
    // 내 답 카드(내 나만 보는 답)는 내 답 카드와 같다. 사람별 넘겨보기는 내 나만 보는 답을 질문 순서대로 보인다(flip README 4-3)
    const { api } = await installHanmadi(page, onMyAnswer());
    api.makePrivate(ME, q(0));
    await openPersonFlipFromSheet(page, ME);
    await expectAt(page, ME, q(0));
    await expect(commentItem(page, C.garamOnMe)).toBeVisible();
    await expect(anyCommentInput(page)).toHaveCount(0);
  });
});

test.describe("hiding a comment on my answer", () => {
  test("show_hidden_button_is_absent_when_nothing_is_hidden", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(3);
    await expect(showHiddenButton(page)).toHaveCount(0);
  });

  test("hide_needs_no_confirm_and_removes_the_comment_from_the_list", async ({ page }) => {
    const { comments } = await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await hideIn(commentItem(page, C.garamOnMe)).click();
    await expect(commentItem(page, C.garamOnMe)).toHaveCount(0);
    await expect(commentItems(page)).toHaveCount(2);
    await expect(extraDialogs(page)).toHaveCount(0);
    const patches = comments.callsTo(PATCH_COMMENT);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual({ is_hidden: true });
    expect(comments.comments.find((c) => c.body === C.garamOnMe)?.isHidden).toBe(true);
    await expect(showHiddenButton(page)).toBeVisible();
  });

  test("show_hidden_lists_hidden_comments_and_unhide_puts_it_back_in_the_list", async ({ page }) => {
    const { comments } = await installHanmadi(page, onMyAnswer(["가람"]));
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(2);
    await expect(commentItem(page, C.garamOnMe)).toHaveCount(0);
    await showHiddenButton(page).click();
    const hidden = anyItem(page, C.garamOnMe);
    await expect(hidden).toBeVisible();
    await unhideIn(hidden).click();
    await expect(commentItem(page, C.garamOnMe)).toBeVisible();
    await expect(unhideIn(anyItem(page, C.garamOnMe))).toHaveCount(0);
    const patches = comments.callsTo(PATCH_COMMENT);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual({ is_hidden: false });
    // 숨긴 것이 없으니 "숨긴 한마디 보기"도 사라진다
    await expect(showHiddenButton(page)).toHaveCount(0);
    // 쓴 순서 자리로 돌아온다
    const texts = await itemTexts(page);
    expect(texts[0]).toContain(C.garamOnMe);
  });

  test("hide_then_show_hidden_then_unhide_round_trip", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await hideIn(commentItem(page, C.skyOnMe)).click();
    await expect(commentItem(page, C.skyOnMe)).toHaveCount(0);
    await showHiddenButton(page).click();
    await unhideIn(anyItem(page, C.skyOnMe)).click();
    await expect(commentItem(page, C.skyOnMe)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(3);
  });

  test("show_hidden_button_shows_no_count", async ({ page }) => {
    await installHanmadi(page, onMyAnswer(["가람", "하늘"]));
    await openQuestionFlip(page, q(0), ME);
    await expect(showHiddenButton(page)).toBeVisible();
    await expect(showHiddenButton(page)).not.toHaveText(/\d/);
    await showHiddenButton(page).click();
    await expect(anyItem(page, C.garamOnMe)).toBeVisible();
    await expect(anyItem(page, C.skyOnMe)).toBeVisible();
    expect(await flipScreen(page).innerText()).not.toMatch(/숨긴 한마디\s*[(:·]?\s*\d/);
  });

  test("hide_server_failure_shows_a_toast_and_the_comment_stays", async ({ page }) => {
    const { comments } = await installHanmadi(page, onMyAnswer());
    comments.on(PATCH_COMMENT, () => ({ status: 500, body: { error: "unavailable" } }));
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(3);
    expect(await noticeTexts(page)).toEqual([]);
    await hideIn(commentItem(page, C.garamOnMe)).click();
    await waitForNotice(page);
    await expect(commentItem(page, C.garamOnMe)).toBeVisible();
    await expect(showHiddenButton(page)).toHaveCount(0);
  });

  test("unhide_network_failure_shows_a_toast_and_the_comment_stays_hidden", async ({ page }) => {
    const { comments } = await installHanmadi(page, onMyAnswer(["가람"]));
    comments.on(PATCH_COMMENT, () => ({ status: 0, abort: true }));
    await openQuestionFlip(page, q(0), ME);
    await showHiddenButton(page).click();
    await unhideIn(anyItem(page, C.garamOnMe)).click();
    await waitForNotice(page);
    await expect(commentItem(page, C.garamOnMe)).toHaveCount(0);
  });
});
