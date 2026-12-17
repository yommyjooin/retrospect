// 내가 쓴 한마디 지우기, 내 답 카드(입력 줄·빈 자리·내 답에 쓰기·숨기기·숨긴 한마디 보기·다시 보이기)(#481 최소 범위, 12-17 동작 변경).
// 명세: docs/design/flows/07-after-reveal.md "한마디" 표("쓰는 곳", "내 답 카드", "여러 개", "내가 쓴 한마디", "내 답에 달린 남의 한마디",
// "숨긴 한마디 되돌리기"), 경계 표 "한마디 지우기·숨기기·다시 보이기 서버 실패", "최소 범위 [12/25] (#481)" "쓰는 곳과 보이는 것"(12-17판),
// 계약 contracts/comments.md(POST 자기 답 201 is_hidden false, 최신순, DELETE 204, PATCH {"is_hidden"}, 답 주인 자신의 한마디 PATCH 404).
// 12-17 대표 원문: "지금은 내 답에 내가 한마디 달 수는 있게 해줘. 그리고 최신순으로 정렬-인스타처럼".
import { expect, test } from "@playwright/test";
import { ME, q } from "../flow-03/fake-api";
import { toast } from "../flow-03/helpers";
import { expectAt, flipScreen, nextAnswer, openPersonFlipFromSheet, openQuestionFlip, prevAnswer } from "../flow-03-flip/helpers";
import { DELETE_COMMENT, PATCH_COMMENT, POST_COMMENT } from "./fake-comments";
import {
  OLD_MY_EMPTY_LINE,
  WROTE_TOAST,
  anyItem,
  commentInput,
  commentItem,
  commentItems,
  confirmDelete,
  deleteIn,
  deleteSheet,
  extraDialogs,
  hiddenItems,
  hideIn,
  installHanmadi,
  itemTexts,
  meMark,
  myCommentInput,
  noticeTexts,
  sendButton,
  showHiddenButton,
  unhideIn,
  waitForNotice,
} from "./helpers";
import { C, onMyAnswer, withMineOnGaram, withMineOnMyAnswer } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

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

const MY_TEXT = "다시 읽으니 그때 마음이 떠올라요";

test.describe("my answer card", () => {
  test("my_answer_card_has_the_my_answer_input_and_send_button", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    await expect(myCommentInput(page)).toBeVisible();
    await expect(sendButton(page)).toBeVisible();
    // 남의 카드 꼴 자리표시("털실님에게 한마디")가 아니다
    await expect(commentInput(page, ME)).toHaveCount(0);
  });

  test("my_answer_input_is_the_same_one_line_input_with_send_enter_key_and_48px_high", async ({ page }) => {
    await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), ME);
    const input = myCommentInput(page);
    await expect(input).toBeVisible();
    expect(await input.evaluate((el) => el.tagName)).toBe("INPUT");
    await expect(input).toHaveAttribute("type", "text");
    await expect(input).toHaveAttribute("enterkeyhint", "send");
    await expect(input).toHaveAttribute("autocomplete", "off");
    const box = await input.boundingBox();
    expect(Math.abs((box?.height ?? 0) - 48)).toBeLessThan(0.5);
  });

  test("my_answer_card_without_comments_shows_no_empty_sentence", async ({ page }) => {
    await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    await expect(myCommentInput(page)).toBeVisible();
    await expect(page.getByText(OLD_MY_EMPTY_LINE)).toHaveCount(0);
    await expect(commentItems(page)).toHaveCount(0);
  });

  test("the_placeholder_switches_between_my_card_and_others_card", async ({ page }) => {
    await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), ME);
    await expect(myCommentInput(page)).toBeVisible();
    await nextAnswer(page).click();
    await expectAt(page, "가람", q(0));
    await expect(commentInput(page, "가람")).toBeVisible();
    await expect(myCommentInput(page)).toHaveCount(0);
    await prevAnswer(page).click();
    await expectAt(page, ME, q(0));
    await expect(myCommentInput(page)).toBeVisible();
    await expect(commentInput(page, "가람")).toHaveCount(0);
  });

  test("my_answer_card_lists_others_comments_newest_first", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(3);
    const texts = await itemTexts(page);
    expect(texts[0]).toContain(C.duckOnMe);
    expect(texts[1]).toContain(C.skyOnMe);
    expect(texts[2]).toContain(C.garamOnMe);
  });

  test("my_answer_card_mixes_my_and_others_comments_newest_first", async ({ page }) => {
    await installHanmadi(page, withMineOnMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(4);
    const texts = await itemTexts(page);
    expect(texts[0]).toContain(C.duckOnMe);
    expect(texts[1]).toContain(C.meOnMe);
    expect(texts[2]).toContain(C.skyOnMe);
    expect(texts[3]).toContain(C.garamOnMe);
  });

  test("others_comments_on_my_answer_have_hide_and_no_delete", async ({ page }) => {
    await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    const item = commentItem(page, C.garamOnMe);
    await expect(hideIn(item)).toBeVisible();
    await expect(deleteIn(item)).toHaveCount(0);
  });

  test("my_own_comment_on_my_answer_has_me_mark_and_delete_but_no_hide", async ({ page }) => {
    await installHanmadi(page, withMineOnMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    const mine = commentItem(page, C.meOnMe);
    await expect(mine).toBeVisible();
    await expect(mine).toContainText(meMark(ME));
    await expect(deleteIn(mine)).toBeVisible();
    await expect(hideIn(mine)).toHaveCount(0);
    // 남이 쓴 것에는 "(나)"가 없다
    await expect(commentItem(page, C.skyOnMe)).not.toContainText(/\(나\)/);
  });

  test("my_private_answer_card_has_the_same_input_and_shows_its_comments", async ({ page }) => {
    // 내 답 카드(내 나만 보는 답)는 보이는 답의 내 답 카드와 같다. 사람별 넘겨보기는 내 나만 보는 답을 질문 순서대로 보인다(flip README 4-3)
    const { api } = await installHanmadi(page, onMyAnswer());
    api.makePrivate(ME, q(0));
    await openPersonFlipFromSheet(page, ME);
    await expectAt(page, ME, q(0));
    await expect(commentItem(page, C.garamOnMe)).toBeVisible();
    await expect(myCommentInput(page)).toBeVisible();
    await expect(sendButton(page)).toBeVisible();
  });
});

test.describe("writing on my own answer", () => {
  test("writing_on_my_answer_puts_it_at_the_top_with_me_mark_delete_and_no_hide", async ({ page }) => {
    const { comments } = await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(3);
    await myCommentInput(page).fill(MY_TEXT);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(4);
    const top = commentItems(page).first();
    await expect(top).toContainText(MY_TEXT);
    await expect(top).toContainText(meMark(ME));
    await expect(deleteIn(top)).toBeVisible();
    await expect(hideIn(top)).toHaveCount(0);
    await expect(myCommentInput(page)).toHaveValue("");
    const posts = comments.callsTo(POST_COMMENT);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.path).toBe(`/answers/${comments.answerIdOf(ME, 0)}/comments`);
    expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe(MY_TEXT);
  });

  test("first_comment_on_my_empty_answer_card_shows_up_in_the_list", async ({ page }) => {
    await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), ME);
    await myCommentInput(page).fill(MY_TEXT);
    await myCommentInput(page).press("Enter");
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(1);
    await expect(commentItem(page, MY_TEXT)).toContainText(meMark(ME));
  });

  test("send_on_my_answer_is_disabled_while_empty_or_whitespace", async ({ page }) => {
    const { comments } = await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), ME);
    await expect(sendButton(page)).toBeDisabled();
    await myCommentInput(page).fill("    ");
    await expect(sendButton(page)).toBeDisabled();
    await myCommentInput(page).press("Enter");
    await page.waitForTimeout(500);
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(0);
  });

  test("writing_on_my_private_answer_succeeds_at_the_top", async ({ page }) => {
    // 그 한마디는 답 주인 말고는 아무도 받지 않는다(계약 POST 7단계). 다른 계정 쪽은 comment-rules.test.ts가 본다
    const { api, comments } = await installHanmadi(page, onMyAnswer());
    api.makePrivate(ME, q(0));
    await openPersonFlipFromSheet(page, ME);
    await expectAt(page, ME, q(0));
    await myCommentInput(page).fill(MY_TEXT);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page).first()).toContainText(MY_TEXT);
    expect(comments.comments.filter((c) => c.body === MY_TEXT)).toHaveLength(1);
  });

  test("my_own_comment_on_my_answer_is_deleted_through_the_confirm_sheet", async ({ page }) => {
    const { comments } = await installHanmadi(page, withMineOnMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await deleteIn(commentItem(page, C.meOnMe)).click();
    await expect(deleteSheet(page)).toBeVisible();
    await confirmDelete(page).click();
    await expect(deleteSheet(page)).toBeHidden();
    await expect(commentItem(page, C.meOnMe)).toHaveCount(0);
    await expect(commentItems(page)).toHaveCount(3);
    expect(comments.callsTo(DELETE_COMMENT)).toHaveLength(1);
    expect(comments.callsTo(PATCH_COMMENT)).toHaveLength(0);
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
    // 맨 위가 아니라 쓴 시각 자리(가장 오래된 것이라 맨 아래)로 돌아온다
    const texts = await itemTexts(page);
    expect(texts).toHaveLength(3);
    expect(texts[2]).toContain(C.garamOnMe);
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

  test("unhidden_comment_returns_to_its_written_time_slot_not_the_top", async ({ page }) => {
    // 하늘 것은 쓴 시각으로 가운데(눈오리 → 하늘 → 가람)
    await installHanmadi(page, onMyAnswer(["하늘"]));
    await openQuestionFlip(page, q(0), ME);
    await expect(commentItems(page)).toHaveCount(2);
    await showHiddenButton(page).click();
    await unhideIn(anyItem(page, C.skyOnMe)).click();
    await expect(commentItems(page)).toHaveCount(3);
    const texts = await itemTexts(page);
    expect(texts[0]).toContain(C.duckOnMe);
    expect(texts[1]).toContain(C.skyOnMe);
    expect(texts[2]).toContain(C.garamOnMe);
  });

  test("hidden_comments_are_listed_newest_first", async ({ page }) => {
    await installHanmadi(page, onMyAnswer(["가람", "눈오리"]));
    await openQuestionFlip(page, q(0), ME);
    await showHiddenButton(page).click();
    await expect(hiddenItems(page)).toHaveCount(2);
    const texts = await hiddenItems(page).allInnerTexts();
    expect(texts[0]).toContain(C.duckOnMe);
    expect(texts[1]).toContain(C.garamOnMe);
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
