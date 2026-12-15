// 사람별 넘겨보기(시안 4-3·4-6·4-7): [함께한 사람] 사람 줄·마당 이름표에서 열림, 머리에 그 사람 닉네임, 질문 순서,
// 카드의 질문·서울 날짜, 내 나만 보는 답은 회색 표시와 함께(내 것만), 남의 나만 보는 답 없음, 끝 장 "다음 사람"(함께한 사람 목록 순서),
// 끝 장의 돌아가기(시트에서 왔으면 "목록으로 돌아가기", 마당에서 왔으면 "트리로 돌아가기"), ←·Esc = 들어온 곳.
// 명세: docs/design/flows/07-after-reveal.md "넘겨보기"(사람별 "다음 사람", 끝 장, 왼쪽 위 ←)·"누르는 곳 → 결과"·읽기 시트 Q7-20 줄,
// design/current/flow-03-reveal.md 4-3·4-6·4-7, "기존 시안과 다른 점"(4-6, 4-7 문구), "문구" 끝 장·빈 장.
import { expect, test } from "@playwright/test";
import {
  BODY,
  ME,
  OWNER,
  PRE_CHANGE_ROSTER,
  installApi,
  q,
  seedsWithoutMe,
  seoulDay,
} from "../flow-03/fake-api";
import { NO_SHARED_ANSWER, openReadSheet, openYard, peopleTab, readTree, wholeDom } from "../flow-03/helpers";
import { personSequence } from "./flip-rules";
import {
  EMPTY_MINE_LINE,
  END,
  PERSON_END,
  WRITE_FROM_EMPTY,
  anyNextPersonButton,
  expectAt,
  flipBack,
  flipScreen,
  lineOf,
  nextAnswer,
  nextPersonButton,
  openPersonFlipFromSheet,
  openPersonFlipFromYard,
  readSheet,
  toListButton,
  toTreeButton,
  walkToEnd,
} from "./helpers";
import { QUESTION_ORDER, questionById, readableCards, withMyPrivate } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("person flip from the people tab (4-3)", () => {
  test("a_person_row_opens_that_persons_flip_with_their_nickname_on_top", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, "하늘");
    await expect(flipScreen(page)).toContainText("하늘");
    await expectAt(page, "하늘", q(0));
    await expect(flipScreen(page).getByText(BODY.skyQ0, { exact: true })).toBeVisible();
  });

  test("person_flip_reads_that_persons_answers_in_question_order", async ({ page }) => {
    const api = await installApi(page);
    await openPersonFlipFromSheet(page, "하늘");
    const want = personSequence(readableCards(api), "하늘", QUESTION_ORDER).map((c) =>
      lineOf(c.by, questionById(c.questionId)),
    );
    expect(want).toEqual([lineOf("하늘", q(0)), lineOf("하늘", q(2))]);
    expect(await walkToEnd(page)).toEqual([...want, END]);
  });

  test("person_flip_cards_show_the_question_and_the_seoul_day", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, "하늘");
    await expectAt(page, "하늘", q(0));
    await expect(flipScreen(page)).toContainText(q(0).text);
    await expect(flipScreen(page)).toContainText(seoulDay("2026-12-01T14:59:59Z"));
    await nextAnswer(page).click();
    await expectAt(page, "하늘", q(2));
    await expect(flipScreen(page)).toContainText(q(2).text);
    await expect(flipScreen(page)).toContainText(seoulDay("2026-12-07T01:00:00Z"));
    await expect(flipScreen(page).getByText(BODY.skyQ2, { exact: true })).toBeVisible();
  });

  test("my_person_flip_shows_my_private_answer_with_the_private_label", async ({ page }) => {
    // flows 7 읽기 시트 Q7-20 줄: 사람별(내 것)에서는 회색 "나만 보는 답"과 함께 본다
    await installApi(page, { seeds: withMyPrivate(1) });
    await openPersonFlipFromSheet(page, ME);
    await expectAt(page, ME, q(0));
    await nextAnswer(page).click();
    await expectAt(page, ME, q(1));
    await expect(flipScreen(page).getByText(BODY.meQ1, { exact: true })).toBeVisible();
    await expect(flipScreen(page).getByText("나만 보는 답", { exact: true }).first()).toBeVisible();
  });

  test("a_person_with_only_private_answers_is_not_in_the_people_tab", async ({ page }) => {
    // 12-15 #420 A: 나만 보는 답만 있는 몽글은 함께한 사람이 아니다(전에는 목록에 있고 "아직 남겨 둔 답이 없어요" 카드였다)
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await peopleTab(page).click();
    await expect(readSheet(page).getByRole("listitem").filter({ hasText: "가람" })).toHaveCount(1);
    await expect(readSheet(page).getByRole("listitem").filter({ hasText: "몽글" })).toHaveCount(0);
    const dom = await wholeDom(page);
    expect(dom).not.toContain(BODY.monglQ0);
    expect(dom).not.toContain(BODY.monglQ1);
  });

  test("an_answerless_owner_row_shows_the_no_answers_yet_card", async ({ page }) => {
    // 답 없는 시즌 주인(솔방울)은 함께한 사람이다. 그 줄의 넘겨보기는 "아직 남겨 둔 답이 없어요"(시안 4-6)
    await installApi(page);
    await openPersonFlipFromSheet(page, OWNER);
    await expect(page.getByText(NO_SHARED_ANSWER, { exact: true }).first()).toBeVisible();
    await expect(toListButton(page)).toBeVisible();
  });

  test("answerless_owner_opening_their_own_row_gets_the_empty_card_with_a_write_button", async ({ page }) => {
    // 시안 4-7, flows 7 "[함께한 사람] 내 줄 × 내 답 없음"
    await installApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe() });
    await openPersonFlipFromSheet(page, ME);
    await expect(page.getByText(NO_SHARED_ANSWER, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(EMPTY_MINE_LINE, { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: WRITE_FROM_EMPTY, exact: true })).toBeVisible();
  });
});

test.describe("person flip end card (4-3, flows 7 next person)", () => {
  test("end_card_names_the_person_and_offers_the_next_person_in_people_order", async ({ page }) => {
    // 함께한 사람 목록: 털실(나) → 가람 → 눈오리 → 다온 → 솔방울 → 하늘(몽글은 나만 보는 답만 있어 없다, 12-15 #420)
    await installApi(page);
    await openPersonFlipFromSheet(page, "가람");
    await walkToEnd(page);
    await expect(flipScreen(page)).toContainText(PERSON_END);
    await expect(flipScreen(page)).toContainText("가람");
    await expect(nextPersonButton(page, "눈오리")).toBeVisible();
    await expect(toListButton(page)).toBeVisible();
  });

  test("my_end_card_offers_the_first_other_person_next", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, ME);
    await walkToEnd(page);
    await expect(flipScreen(page)).toContainText(PERSON_END);
    await expect(nextPersonButton(page, "가람")).toBeVisible();
  });

  test("next_person_button_continues_with_that_persons_first_answer", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, "가람");
    await walkToEnd(page);
    await nextPersonButton(page, "눈오리").click();
    await expectAt(page, "눈오리", q(0));
    await expect(flipScreen(page)).toContainText("눈오리");
    await expect(flipScreen(page).getByText(BODY.duckQ0, { exact: true })).toBeVisible();
  });

  test("the_last_person_in_the_list_has_no_next_person", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, "하늘");
    await walkToEnd(page);
    await expect(anyNextPersonButton(page)).toHaveCount(0);
    await expect(toListButton(page)).toBeVisible();
  });

  test("back_to_the_list_from_a_person_end_card_shows_the_people_tab", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, "하늘");
    await walkToEnd(page);
    await toListButton(page).click();
    await expect(readSheet(page)).toBeVisible();
    await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("leaving a person flip (flows 7: back goes where you came from)", () => {
  test("back_arrow_from_a_sheet_person_flip_returns_to_the_people_tab", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, "가람");
    await flipBack(page).click();
    await expect(flipBack(page)).toBeHidden();
    await expect(readSheet(page)).toBeVisible();
    await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
  });

  test("person_flip_from_the_yard_ends_with_back_to_the_tree", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromYard(page, "가람");
    await expectAt(page, "가람", q(0));
    await walkToEnd(page);
    await expect(toTreeButton(page)).toBeVisible();
    await expect(toListButton(page)).toHaveCount(0);
    await toTreeButton(page).click();
    await expect(flipBack(page)).toBeHidden();
    await expect(readTree(page)).toBeVisible();
    await expect(readSheet(page)).toHaveCount(0);
  });

  test("back_arrow_from_a_yard_person_flip_returns_to_the_yard", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromYard(page, "하늘");
    await flipBack(page).click();
    await expect(flipBack(page)).toBeHidden();
    await expect(readTree(page)).toBeVisible();
    await expect(readSheet(page)).toHaveCount(0);
  });

  test("escape_from_a_yard_person_flip_returns_to_the_yard", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromYard(page, ME, true);
    await expectAt(page, ME, q(0));
    await page.keyboard.press("Escape");
    await expect(flipBack(page)).toBeHidden();
    await expect(readTree(page)).toBeVisible();
    await expect(readSheet(page)).toHaveCount(0);
  });

  test("no_answers_yet_card_from_the_yard_offers_back_to_the_tree", async ({ page }) => {
    // 마당에서 답 없는 장식에 닿는 길은 배포 전에 고정된 명단(P10)의 몽글뿐이다(12-15 #420)
    await installApi(page, { roster: [...PRE_CHANGE_ROSTER] });
    await openPersonFlipFromYard(page, "몽글");
    await expect(page.getByText(NO_SHARED_ANSWER, { exact: true }).first()).toBeVisible();
    await expect(toTreeButton(page)).toBeVisible();
    await toTreeButton(page).click();
    await expect(readTree(page)).toBeVisible();
  });
});
