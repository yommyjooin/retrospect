// 다이어리 시즌 안 화면(/diary/{시즌 id})에만 있는 것(#568).
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "한마디를 부르는 답"(다이어리 × 공개 전·지운 시즌·보관·지운 질문은 부르지 않는다,
// 그 밖은 부른다), "다이어리" "한마디 자리 [12/25]" 표(혼자 시즌, 나만 보는 답, 닫힌 시즌), "다이어리 시즌 안 화면에만 있는 것" 표
// (⋯ 는 한 장을 열지 않음, 한 장의 ⋯, 나만 보기 성공은 다시 부르지 않고 열린 채, 지우기 성공은 한 장을 닫고 다음 카드),
// "미리보기할 한마디"(숨김 표시가 아닌 첫 한마디), 경계 표 "답 주인이 한 장에서 최근 한마디를 숨김".
// 07-after-reveal.md "다이어리의 한마디 표시 [12/25]", "`409`가 생기는 경우" 4. features.json steps 6·7·8.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  DELETE_CONFIRM,
  PRIVATE_CONFIRM,
  PRIVATE_TAG,
  ROW_DELETE,
  ROW_PRIVATE,
  actionMenu,
  deleteSheet,
  menuRow,
  privateSheet,
} from "../diary/helpers";
import { DIARY_REVEAL_FUTURE, GET_COMMENTS, ME, PATCH_COMMENT } from "./fake";
import {
  ACTIONS_NAME,
  C_HIDDEN,
  C_MINE,
  C_NEW,
  C_OLD,
  MY_PLACEHOLDER,
  OPEN_WORD,
  answers,
  card,
  commentAt,
  expectShown,
  meMark,
  nextButton,
  onePage,
  openCard,
  openList,
  pageBack,
  pageItems,
  prevButton,
  settle,
  twoOn,
  visibleInputs,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const S = "diary" as const;

// 공개 전 안내 한 줄(flows 11 "다이어리 시즌 안 화면에만 있는 것" "공개 전 시즌", docs/content/diary-before-reveal-note-copy.md).
// 문장이 다시 바뀌면 이 두 상수만 고친다. 혼자 시즌 문장(2-A)은 content-writer가 다시 볼 수 있다.
const REVEAL_DAY = "12월 25일";
const NOTE_LINKED = `${REVEAL_DAY}에 함께 열려요. 그 전에는 다른 사람이 볼 수 없어요.`;
const NOTE_SOLO = `이 시즌은 나만 봐요. ${REVEAL_DAY}에 한마디를 쓸 수 있어요.`;
/** 어느 안내 문장의 조각이든(공개 후에는 없어야 한다) */
const ANY_NOTE =
  /함께 열려요|그 전에는|볼 수 없어요|한마디를 쓸 수 있어요|나만 봐요/;

/** 안내 줄이 목록 맨 위(첫 카드 위)에 있다 */
async function expectNoteAboveFirstCard(
  page: Page,
  note: Locator,
  firstQuestion: string,
): Promise<void> {
  await expect(note).toHaveCount(1);
  await expect(note).toBeVisible();
  const n = await note.boundingBox();
  const c = await card(page, firstQuestion).boundingBox();
  expect(
    (n?.y ?? 0) + (n?.height ?? 0),
    "안내 줄은 첫 카드 위",
  ).toBeLessThanOrEqual((c?.y ?? 0) + 1);
}

test.describe("diary answers that never load comments", () => {
  test("a_season_before_reveal_loads_no_comments_and_its_pages_have_no_input", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(3),
      diarySeason: { revealAt: DIARY_REVEAL_FUTURE, title: "2026 연말 회고" },
    });
    await settle(page, 1_500);
    for (const q of o.questions)
      await expect(card(page, q)).toContainText(OPEN_WORD);
    await openCard(page, o.questions[0] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await expect(pageItems(page)).toHaveCount(0);
    await expect(nextButton(page)).toBeVisible();
    await nextButton(page).click();
    await expectShown(page, o.questions, o.questions[1] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await settle(page);
    expect(
      o.comments.callsTo(GET_COMMENTS),
      "공개 전 시즌은 한마디를 부르지 않는다",
    ).toHaveLength(0);
  });

  test("a_deleted_season_loads_no_comments_and_its_pages_have_no_input", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      diarySeason: { deleted: true, title: "지난봄 모임" },
    });
    await settle(page, 1_500);
    await expect(card(page, o.questions[0] ?? "")).toContainText(OPEN_WORD);
    await openCard(page, o.questions[0] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await nextButton(page).click();
    await expect(visibleInputs(page)).toHaveCount(0);
    await settle(page);
    expect(o.comments.callsTo(GET_COMMENTS)).toHaveLength(0);
  });

  test("answers_to_archived_or_deleted_questions_load_no_comments_and_have_no_input", async ({
    page,
  }) => {
    const base = answers(3);
    const o = await openList(page, S, {
      answers: [
        { ...(base[0] ?? { q: "", body: "" }) },
        { ...(base[1] ?? { q: "", body: "" }), questionState: "archived" },
        { ...(base[2] ?? { q: "", body: "" }), questionState: "deleted" },
      ],
      comments: twoOn(S, 0),
    });
    await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
    await settle(page);
    expect(o.ids.map((id) => o.comments.getsOf(id))).toEqual([1, 0, 0]);
    await expect(card(page, o.questions[1] ?? "")).toContainText(OPEN_WORD);
    await expect(card(page, o.questions[2] ?? "")).toContainText(OPEN_WORD);
    await openCard(page, o.questions[1] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await nextButton(page).click();
    await expectShown(page, o.questions, o.questions[2] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await prevButton(page).click();
    await prevButton(page).click();
    await expectShown(page, o.questions, o.questions[0] ?? "");
    await expect(visibleInputs(page)).toHaveCount(1);
    await settle(page);
    expect(o.ids.map((id) => o.comments.getsOf(id))).toEqual([1, 0, 0]);
  });
});

test.describe("diary note above the list before reveal", () => {
  test("a_linked_season_before_reveal_shows_the_together_note_above_the_list", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      diarySeason: { revealAt: DIARY_REVEAL_FUTURE, title: "2026 연말 회고" },
    });
    const note = page.getByText(NOTE_LINKED, { exact: true });
    await expectNoteAboveFirstCard(page, note, o.questions[0] ?? "");
    await expect(page.getByText(NOTE_SOLO)).toHaveCount(0);
  });

  test("a_solo_season_before_reveal_shows_the_solo_note_without_together", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      diarySeason: {
        revealAt: DIARY_REVEAL_FUTURE,
        solo: true,
        title: "혼자 쓰는 겨울 노트",
      },
    });
    const note = page.getByText(NOTE_SOLO, { exact: true });
    await expectNoteAboveFirstCard(page, note, o.questions[0] ?? "");
    // 혼자 시즌에는 "함께"·"다른 사람"이 맞지 않는다(copy 문서 "문제 두 가지" 2, 2-B를 버린 이유)
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).not.toMatch(/함께/);
    expect(text).not.toMatch(/다른 사람/);
    await expect(page.getByText(NOTE_LINKED)).toHaveCount(0);
  });
});

test.describe("diary answers that load comments", () => {
  test("my_private_answer_shows_comments_and_an_input_for_me", async ({
    page,
  }) => {
    const base = answers(2);
    const o = await openList(page, S, {
      answers: [
        { ...(base[0] ?? { q: "", body: "" }), private: true },
        base[1] ?? { q: "", body: "" },
      ],
      comments: [{ on: 0, by: ME, body: C_MINE, at: commentAt(S, 1) }],
    });
    const c = card(page, o.questions[0] ?? "");
    await expect(c).toContainText(PRIVATE_TAG);
    await expect(c).toContainText(C_MINE);
    await expect(c).toContainText(meMark(ME));
    await openCard(page, o.questions[0] ?? "");
    await expect(onePage(page)).toContainText(PRIVATE_TAG);
    await expect(
      onePage(page).getByPlaceholder(MY_PLACEHOLDER, { exact: true }),
    ).toBeVisible();
  });

  test("a_closed_season_keeps_the_preview_and_the_input", async ({ page }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: twoOn(S, 0),
      diarySeason: { closed: true },
    });
    await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
    // 공개 후 시즌에는 공개 전 안내 줄이 없다
    await expect(page.getByText(ANY_NOTE)).toHaveCount(0);
    await openCard(page, o.questions[0] ?? "");
    await expect(
      onePage(page).getByPlaceholder(MY_PLACEHOLDER, { exact: true }),
    ).toBeVisible();
  });

  test("a_solo_season_after_reveal_shows_my_comment_and_an_input", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: [{ on: 0, by: ME, body: C_MINE, at: commentAt(S, 1) }],
      diarySeason: { solo: true, title: "혼자 쓰는 겨울 노트" },
    });
    await expect(card(page, o.questions[0] ?? "")).toContainText(C_MINE);
    await expect(card(page, o.questions[0] ?? "")).not.toContainText(
      PRIVATE_TAG,
    );
    await expect(page.getByText(ANY_NOTE)).toHaveCount(0);
    await openCard(page, o.questions[0] ?? "");
    await expect(
      onePage(page).getByPlaceholder(MY_PLACEHOLDER, { exact: true }),
    ).toBeVisible();
    await expect(
      onePage(page).getByRole("button", {
        name: "숨긴 한마디 보기",
        exact: true,
      }),
    ).toHaveCount(0);
  });

  test("a_hidden_comment_is_never_the_preview", async ({ page }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: [
        { on: 0, by: "하늘", body: C_OLD, at: commentAt(S, 0) },
        {
          on: 0,
          by: "눈오리",
          body: C_HIDDEN,
          at: commentAt(S, 3),
          hidden: true,
        },
        {
          on: 1,
          by: "눈오리",
          body: C_HIDDEN,
          at: commentAt(S, 3),
          hidden: true,
        },
      ],
    });
    const c0 = card(page, o.questions[0] ?? "");
    await expect(c0).toContainText(C_OLD);
    await expect(c0).not.toContainText(C_HIDDEN);
    // 숨긴 한마디만 있는 답은 "열기"
    await expect(card(page, o.questions[1] ?? "")).toContainText(OPEN_WORD);
    await expect(card(page, o.questions[1] ?? "")).not.toContainText(C_HIDDEN);
  });

  test("hiding_the_preview_comment_on_a_page_moves_the_preview_to_the_next_one", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: twoOn(S, 0),
    });
    const q = o.questions[0] ?? "";
    await expect(card(page, q)).toContainText(C_NEW);
    await openCard(page, q);
    await pageItems(page)
      .filter({ hasText: C_NEW })
      .getByRole("button", { name: /숨기기/ })
      .click();
    await expect.poll(() => o.comments.callsTo(PATCH_COMMENT).length).toBe(1);
    await expect(pageItems(page).filter({ hasText: C_NEW })).toHaveCount(0);
    await pageBack(page).click();
    await expect(card(page, q)).toContainText(C_OLD);
    await expect(card(page, q)).not.toContainText(C_NEW);
  });
});

test.describe("diary actions menu with the one page", () => {
  test("the_actions_button_on_a_card_opens_the_menu_not_the_page", async ({
    page,
  }) => {
    const o = await openList(page, S, { answers: answers(2) });
    await card(page, o.questions[0] ?? "")
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await expect(actionMenu(page)).toBeVisible();
    await settle(page, 500);
    await expect(onePage(page)).toHaveCount(0);
  });

  test("the_page_has_the_same_actions_button", async ({ page }) => {
    const o = await openList(page, S, { answers: answers(2) });
    await openCard(page, o.questions[0] ?? "");
    await onePage(page)
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await expect(actionMenu(page)).toBeVisible();
    await expect(menuRow(actionMenu(page), ROW_DELETE)).toBeVisible();
  });

  test("deleting_from_a_page_closes_it_and_shows_the_next_card", async ({
    page,
  }) => {
    const o = await openList(page, S, { answers: answers(3) });
    const [, q1, q2] = o.questions as [string, string, string];
    await openCard(page, q1);
    await onePage(page)
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await menuRow(actionMenu(page), ROW_DELETE).click();
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(onePage(page)).toHaveCount(0);
    await expect(card(page, q1)).toHaveCount(0);
    await expect(card(page, q2)).toBeInViewport();
  });

  test("making_private_from_a_page_keeps_it_open_and_does_not_reload_comments", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(3),
      comments: twoOn(S, 0),
    });
    const q0 = o.questions[0] ?? "";
    await expect(card(page, q0)).toContainText(C_NEW);
    await openCard(page, q0);
    await onePage(page)
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await menuRow(actionMenu(page), ROW_PRIVATE).click();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(onePage(page)).toContainText(PRIVATE_TAG);
    await expectShown(page, o.questions, q0);
    await expect(pageItems(page)).toHaveCount(2);
    await settle(page);
    expect(o.comments.getsOf(o.ids[0] ?? "")).toBe(1);
    await pageBack(page).click();
    await expect(card(page, q0)).toContainText(PRIVATE_TAG);
    await expect(card(page, q0)).toContainText(C_NEW);
  });
});
