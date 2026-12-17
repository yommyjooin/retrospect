// 남의 답 카드에서 한마디 쓰기·보기(#481 최소 범위).
// 명세: docs/design/flows/07-after-reveal.md "한마디" 표("쓰는 곳", "여러 개", "길이")와 "최소 범위 [12/25] (#481)"
// "쓰는 곳과 보이는 것"(남의 답 카드, 내가 쓴 한마디, 한마디 한 줄의 모양), 12-17 대표 결정(최신순, 쓰기 성공 = 맨 위·맨 위로 올림), docs/design/system.md 한마디 입력(높이 48)·8-2 키보드 속성,
// 계약 contracts/comments.md(POST 요청 {"body"}, 성공 201 CommentItem, 순서 created_at 내림차순).
import { expect, test } from "@playwright/test";
import { ME, q, seoulDay } from "../flow-03/fake-api";
import { toast } from "../flow-03/helpers";
import { expectAt, nextAnswer, openQuestionFlip, prevAnswer } from "../flow-03-flip/helpers";
import { COMMENT_MAX } from "./comment-rules";
import { POST_COMMENT } from "./fake-comments";
import {
  WROTE_TOAST,
  commentInput,
  commentItem,
  commentItems,
  commentList,
  deleteIn,
  hideIn,
  installHanmadi,
  itemTexts,
  meMark,
  sendButton,
} from "./helpers";
import { AT_EARLY_26, AT_LATE_25, C, manyMineOnGaram, manyOnGaram, othersOnGaram, withMineOnGaram } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEW_TEXT = "목도리 색이 정말 따뜻해 보여요";

test.describe("comment input on someone else's answer card", () => {
  test("others_answer_card_has_a_comment_input_with_the_nickname_placeholder_and_a_send_button", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expectAt(page, "가람", q(0));
    await expect(commentInput(page, "가람")).toBeVisible();
    await expect(sendButton(page)).toBeVisible();
  });

  test("comment_input_is_a_one_line_text_input_with_send_enter_key_and_no_autocomplete", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await expect(input).toBeVisible();
    expect(await input.evaluate((el) => el.tagName)).toBe("INPUT");
    await expect(input).toHaveAttribute("type", "text");
    await expect(input).toHaveAttribute("enterkeyhint", "send");
    await expect(input).toHaveAttribute("autocomplete", "off");
  });

  test("comment_input_is_48px_high_and_sits_at_the_bottom_of_the_screen", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const box = await commentInput(page, "가람").boundingBox();
    const vp = page.viewportSize();
    expect(box).not.toBeNull();
    expect(vp).not.toBeNull();
    if (!box || !vp) return;
    expect(Math.abs(box.height - 48)).toBeLessThan(0.5);
    // 맨 아래 고정: 입력칸이 화면 아래 4분의 1 안에 있다
    expect(box.y + box.height).toBeGreaterThan(vp.height * 0.75);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 0.5);
  });

  test("the_placeholder_follows_the_card_when_flipping_to_another_person", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentInput(page, "가람")).toBeVisible();
    await nextAnswer(page).click();
    await expectAt(page, "눈오리", q(0));
    await expect(commentInput(page, "눈오리")).toBeVisible();
    await expect(commentInput(page, "가람")).toHaveCount(0);
    // 가람 답의 한마디는 눈오리 카드에 없다
    await expect(page.getByText(C.skyOnGaram)).toHaveCount(0);
    await prevAnswer(page).click();
    await expectAt(page, "가람", q(0));
    await expect(commentItem(page, C.skyOnGaram)).toBeVisible();
  });
});

test.describe("comment list on someone else's answer card", () => {
  test("comments_show_newest_first_with_nickname_body_and_seoul_date", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentItems(page)).toHaveCount(2);
    const texts = await itemTexts(page);
    // 최신순(12-17): 눈오리(12-26 00:00 서울) → 하늘(12-25 23:59:59 서울). 넣은 순서는 쓴 순서다
    expect(texts[0]).toContain("눈오리");
    expect(texts[0]).toContain(C.duckOnGaram);
    expect(texts[0]).toContain(seoulDay(AT_EARLY_26));
    expect(texts[1]).toContain("하늘");
    expect(texts[1]).toContain(C.skyOnGaram);
    expect(texts[1]).toContain(seoulDay(AT_LATE_25));
  });

  test("my_comment_on_others_answer_is_placed_by_time_among_others_newest_first", async ({ page }) => {
    await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentItems(page)).toHaveCount(3);
    const texts = await itemTexts(page);
    expect(texts[0]).toContain(C.meOnGaram);
    expect(texts[1]).toContain(C.duckOnGaram);
    expect(texts[2]).toContain(C.skyOnGaram);
  });

  test("others_comments_on_others_answer_have_no_delete_or_hide", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const item = commentItem(page, C.skyOnGaram);
    await expect(item).toBeVisible();
    await expect(deleteIn(item)).toHaveCount(0);
    await expect(hideIn(item)).toHaveCount(0);
  });

  test("my_comment_shows_me_mark_and_delete_but_no_hide", async ({ page }) => {
    await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const mine = commentItem(page, C.meOnGaram);
    await expect(mine).toBeVisible();
    await expect(mine).toContainText(meMark(ME));
    await expect(deleteIn(mine)).toBeVisible();
    await expect(hideIn(mine)).toHaveCount(0);
    // 남의 한마디에는 "(나)"가 없다
    await expect(commentItem(page, C.skyOnGaram)).not.toContainText(/\(나\)/);
  });

  test("my_comment_hidden_by_the_answer_owner_still_shows_to_me_without_a_hidden_mark", async ({ page }) => {
    // 숨긴 한마디 × 쓴 사람: 그대로 보인다. 숨겼다고 알리지 않는다(서버도 is_hidden null)
    await installHanmadi(page, withMineOnGaram(true));
    await openQuestionFlip(page, q(0), "가람");
    const mine = commentItem(page, C.meOnGaram);
    await expect(mine).toBeVisible();
    await expect(mine).not.toContainText(/숨/);
    await expect(deleteIn(mine)).toBeVisible();
  });
});

test.describe("writing a comment", () => {
  test("writing_puts_my_comment_at_the_top_clears_the_input_and_shows_the_toast", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentItems(page)).toHaveCount(2);
    const input = commentInput(page, "가람");
    await input.fill(NEW_TEXT);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(3);
    const top = commentItems(page).first();
    await expect(top).toContainText(NEW_TEXT);
    await expect(top).toContainText(meMark(ME));
    await expect(commentItems(page).last()).toContainText(C.skyOnGaram);
    await expect(input).toHaveValue("");
    const posts = comments.callsTo(POST_COMMENT);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.path).toBe(`/answers/${comments.answerIdOf("가람", 0)}/comments`);
    expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe(NEW_TEXT);
  });

  test("writing_after_scrolling_down_a_long_list_scrolls_the_list_back_to_the_new_comment_at_the_top", async ({
    page,
  }) => {
    await installHanmadi(page, manyOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentItems(page)).toHaveCount(14);
    // 맨 아래(가장 오래된 것)까지 내린다. 맨 위 줄이 화면에서 벗어난다
    await commentItems(page).last().scrollIntoViewIfNeeded();
    await expect(commentItems(page).first()).not.toBeInViewport();
    await commentInput(page, "가람").fill(NEW_TEXT);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    const top = commentItems(page).first();
    await expect(top).toContainText(NEW_TEXT);
    await expect(top).toBeInViewport();
  });

  test("first_comment_on_an_answer_without_comments_shows_up_in_the_list", async ({ page }) => {
    await installHanmadi(page, []);
    await openQuestionFlip(page, q(0), "가람");
    await commentInput(page, "가람").fill(NEW_TEXT);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentList(page)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(1);
    await expect(commentItem(page, NEW_TEXT)).toContainText(meMark(ME));
  });

  test("enter_key_in_the_comment_input_sends_the_comment", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.fill(NEW_TEXT);
    await input.press("Enter");
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItem(page, NEW_TEXT)).toBeVisible();
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
  });

  test("leading_and_trailing_spaces_are_not_kept_in_the_shown_comment", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await commentInput(page, "가람").fill(`   ${NEW_TEXT}   `);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    const top = commentItems(page).first();
    await expect(top).toContainText(NEW_TEXT);
    // 서버가 앞뒤 공백을 뺀 글을 돌려준다. 화면은 받은 글을 보인다
    const text = await top.innerText();
    expect(text).not.toContain(`   ${NEW_TEXT}`);
  });
});

test.describe("no count limit (Q7-481b A)", () => {
  test("i_can_write_a_22nd_comment_on_one_answer", async ({ page }) => {
    // 가람 답에 내가 하루 전 21개를 썼다(요청 수 창 밖). 개수 상한이 없어 22번째도 써진다
    const { comments } = await installHanmadi(page, manyMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentItems(page)).toHaveCount(21);
    await commentInput(page, "가람").fill(NEW_TEXT);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(22);
    await expect(commentItems(page).first()).toContainText(NEW_TEXT);
    expect(comments.commentsOn(comments.answerIdOf("가람", 0)).filter((c) => c.by === ME)).toHaveLength(22);
  });
});

test.describe("send button guards", () => {
  test("send_is_disabled_while_the_input_is_empty", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentInput(page, "가람")).toHaveValue("");
    await expect(sendButton(page)).toBeDisabled();
    await sendButton(page).click({ force: true });
    await commentInput(page, "가람").press("Enter");
    await page.waitForTimeout(500);
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(0);
  });

  for (const [id, blank] of [
    ["spaces", "     "],
    ["tab_and_spaces", " \t  "],
    ["ideographic_space", "　　"],
  ] as const) {
    test(`send_is_disabled_when_the_input_has_only_whitespace_${id}`, async ({ page }) => {
      const { comments } = await installHanmadi(page, othersOnGaram());
      await openQuestionFlip(page, q(0), "가람");
      await commentInput(page, "가람").fill(blank);
      await expect(sendButton(page)).toBeDisabled();
      await sendButton(page).click({ force: true });
      await commentInput(page, "가람").press("Enter");
      await page.waitForTimeout(500);
      expect(comments.callsTo(POST_COMMENT)).toHaveLength(0);
    });
  }

  test("send_becomes_enabled_after_typing_and_disabled_again_after_clearing", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.fill("고마워요");
    await expect(sendButton(page)).toBeEnabled();
    await input.fill("");
    await expect(sendButton(page)).toBeDisabled();
  });

  test("typing_more_than_200_characters_stops_at_200_and_sends_exactly_200", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.click();
    await page.keyboard.type("눈".repeat(COMMENT_MAX + 5));
    await expect(input).toHaveValue("눈".repeat(COMMENT_MAX));
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    const posts = comments.callsTo(POST_COMMENT);
    expect(posts).toHaveLength(1);
    expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe("눈".repeat(COMMENT_MAX));
  });

  test("pasting_more_than_200_characters_keeps_at_most_200", async ({ page }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.click();
    await page.keyboard.insertText("별".repeat(COMMENT_MAX + 1));
    const value = await input.inputValue();
    expect([...value].length).toBeLessThanOrEqual(COMMENT_MAX);
  });

  test("send_cannot_be_pressed_again_while_sending", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    comments.on(POST_COMMENT, (call, fake) => ({ ...fake.defaultReply(call), delayMs: 1_500 }));
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.fill(NEW_TEXT);
    await sendButton(page).click();
    await expect(sendButton(page)).toBeDisabled();
    await sendButton(page).click({ force: true });
    await page.keyboard.press("Enter");
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await page.waitForTimeout(300);
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
    await expect(commentItems(page).filter({ hasText: NEW_TEXT })).toHaveCount(1);
  });
});
