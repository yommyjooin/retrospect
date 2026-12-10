// 질문별 넘겨보기(시안 4-1·4-2): 읽기 시트 답 카드에서 그 카드로 열림, 질문 안 차례(내 답 → 가나다순), 카드의 닉네임·서울 날짜,
// 머리 질문(접힘으로 시작, 누르면 펼침, 넘기면 다시 접힘), 끝 장("목록으로 돌아가기"), ←·Esc = 시트, 공개일 질문 구역 규칙.
// 명세: docs/design/flows/07-after-reveal.md "넘겨보기"·"누르는 곳 → 결과"(답 카드 → 질문별, ← = 시트)·Q7-3·Q7-4·Q7-11,
// design/current/flow-03-reveal.md 4-1·4-2, "기존 시안과 다른 점"(4-* 날짜, 4-1·4-2 머리 질문), "디자이너가 판단한 것"(353·358행), 접근성.
import { expect, test } from "@playwright/test";
import { BODY, ME, REVEAL_QUESTION, installApi, q, seoulDay, standardSeeds } from "../flow-03/fake-api";
import { questionSequence } from "./flip-rules";
import {
  END,
  expectAt,
  flipBack,
  flipScreen,
  headQuestion,
  lineOf,
  nextAnswer,
  openQuestionFlip,
  prevAnswer,
  readSheet,
  stateAfter,
  stateStays,
  swipe,
  toListButton,
  toTreeButton,
  walkToEnd,
  flipState,
} from "./helpers";
import { RQ_BODY, readableCards, withRevealAnswers } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("question flip opens from an answer card (4-1)", () => {
  test("tapping_an_answer_card_opens_the_question_flip_at_that_answer", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), "가람");
    await expectAt(page, "가람", q(0));
    await expect(flipScreen(page).getByText(BODY.garamQ0, { exact: true })).toBeVisible();
  });

  test("question_flip_reads_my_answer_first_then_others_in_ganada_order", async ({ page }) => {
    const api = await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    const want = questionSequence(readableCards(api), q(0).id).map((c) => lineOf(c.by, q(0)));
    // 서버 순서(created_at)는 하늘 → 가람 → 털실 → 눈오리다. 화면은 털실 → 가람 → 눈오리 → 하늘
    expect(want).toEqual([ME, "가람", "눈오리", "하늘"].map((n) => lineOf(n, q(0))));
    const seen: string[] = [await flipState(page)];
    for (let i = 1; i < want.length; i += 1) {
      await nextAnswer(page).click();
      seen.push(await stateAfter(page, seen.at(-1) ?? ""));
    }
    expect(seen).toEqual(want);
  });

  test("turning_back_from_a_middle_card_reaches_my_answer", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), "가람");
    await expectAt(page, "가람", q(0));
    await prevAnswer(page).click();
    await expectAt(page, ME, q(0));
    await expect(flipScreen(page).getByText(BODY.meQ0, { exact: true })).toBeVisible();
  });

  test("the_first_card_does_not_turn_back_any_further", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    const before = await flipState(page);
    await page.keyboard.press("ArrowLeft");
    await stateStays(page, before);
    await swipe(page, flipScreen(page).getByText(BODY.meQ0, { exact: true }), 160);
    await stateStays(page, before);
    if (await prevAnswer(page).isEnabled()) await prevAnswer(page).click();
    await stateStays(page, before);
  });

  test("question_flip_cards_show_the_nickname_and_the_seoul_day_it_was_first_left", async ({ page }) => {
    // Q7-11: created_at의 서울 날짜. 하늘 12-01 14:59:59Z = "12월 1일", 가람 12-01 15:00:00Z = "12월 2일"
    await installApi(page);
    await openQuestionFlip(page, q(0), "하늘");
    await expectAt(page, "하늘", q(0));
    await expect(flipScreen(page)).toContainText("하늘");
    await expect(flipScreen(page)).toContainText("12월 1일");
    await prevAnswer(page).click();
    await expectAt(page, "눈오리", q(0));
    await prevAnswer(page).click();
    await expectAt(page, "가람", q(0));
    await expect(flipScreen(page)).toContainText("가람");
    await expect(flipScreen(page)).toContainText(seoulDay("2026-12-01T15:00:00Z"));
  });
});

test.describe("question flip head question (4-1, 4-2, Q7-4)", () => {
  test("head_question_shows_the_question_and_starts_folded", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await expect(headQuestion(page, q(0))).toBeVisible();
    await expect(headQuestion(page, q(0))).toHaveAttribute("aria-expanded", "false");
  });

  test("tapping_the_head_question_unfolds_it", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await headQuestion(page, q(0)).click();
    await expect(headQuestion(page, q(0))).toHaveAttribute("aria-expanded", "true");
  });

  test("turning_to_the_next_card_folds_the_head_question_again", async ({ page }) => {
    // 시안 "디자이너가 판단한 것": 펼친 채 넘기면 다음 장은 다시 두 줄
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await headQuestion(page, q(0)).click();
    await expect(headQuestion(page, q(0))).toHaveAttribute("aria-expanded", "true");
    await nextAnswer(page).click();
    await expectAt(page, "가람", q(0));
    await expect(headQuestion(page, q(0))).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("question flip end card and leaving (4-*, flows 7)", () => {
  test("the_last_before_reveal_question_ends_on_an_end_card_without_reveal_question_answers", async ({ page }) => {
    await installApi(page, { seeds: withRevealAnswers() });
    await openQuestionFlip(page, q(2), "하늘");
    const seen = await walkToEnd(page);
    expect(seen).toEqual([lineOf("하늘", q(2)), END]);
    for (const b of Object.values(RQ_BODY)) {
      await expect(flipScreen(page).getByText(b, { exact: true })).toHaveCount(0);
    }
  });

  test("end_card_reached_from_the_sheet_offers_back_to_the_list", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(2), "하늘");
    await walkToEnd(page);
    await expect(toListButton(page)).toBeVisible();
    await expect(toTreeButton(page)).toHaveCount(0);
    await toListButton(page).click();
    await expect(readSheet(page)).toBeVisible();
    await expect(flipBack(page)).toBeHidden();
  });

  test("back_arrow_returns_to_the_reading_sheet", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), "가람");
    await flipBack(page).click();
    await expect(flipBack(page)).toBeHidden();
    await expect(readSheet(page)).toBeVisible();
  });

  test("escape_returns_to_the_reading_sheet", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), "가람");
    await expectAt(page, "가람", q(0));
    await page.keyboard.press("Escape");
    await expect(flipBack(page)).toBeHidden();
    await expect(readSheet(page)).toBeVisible();
  });
});

test.describe("reveal question in the question flip (flow-03-reveal.md 353)", () => {
  test("reveal_question_flip_is_marked_reveal_question_and_reads_only_its_answers", async ({ page }) => {
    const api = await installApi(page, { seeds: withRevealAnswers() });
    await openQuestionFlip(page, REVEAL_QUESTION, ME);
    await expect(flipScreen(page).getByText("공개일 질문", { exact: true }).first()).toBeVisible();
    const want = questionSequence(readableCards(api), REVEAL_QUESTION.id).map((c) => lineOf(c.by, REVEAL_QUESTION));
    expect(want).toEqual([ME, "가람", "하늘"].map((n) => lineOf(n, REVEAL_QUESTION)));
    expect(await walkToEnd(page)).toEqual([...want, END]);
  });

  test("reveal_question_end_card_does_not_continue_to_another_question", async ({ page }) => {
    await installApi(page, { seeds: withRevealAnswers() });
    await openQuestionFlip(page, REVEAL_QUESTION, "하늘");
    await walkToEnd(page);
    await expect(flipScreen(page).getByRole("button", { name: /^다음 구역/ })).toHaveCount(0);
    await page.keyboard.press("ArrowRight");
    await stateStays(page, END);
    if (await nextAnswer(page).isEnabled()) await nextAnswer(page).click();
    await stateStays(page, END);
    for (const b of [BODY.meQ0, BODY.garamQ0, BODY.skyQ0]) {
      await expect(flipScreen(page).getByText(b, { exact: true })).toHaveCount(0);
    }
  });
});

test.describe("question flip with the standard season only", () => {
  test("a_question_card_never_shows_another_persons_private_answer", async ({ page }) => {
    // 몽글은 질문 0·1에 나만 보는 답만 있다. 질문 1을 처음부터 끝까지 넘겨도 몽글이 없다
    const api = await installApi(page, { seeds: standardSeeds() });
    await openQuestionFlip(page, q(1), ME);
    const seen = await walkToEnd(page);
    const want = questionSequence(readableCards(api), q(1).id).map((c) => lineOf(c.by, q(1)));
    expect(seen.slice(0, want.length)).toEqual(want);
    expect(seen.join("\n")).not.toContain("몽글");
    const dom = await page.content();
    expect(dom).not.toContain(BODY.monglQ0);
    expect(dom).not.toContain(BODY.monglQ1);
  });
});
