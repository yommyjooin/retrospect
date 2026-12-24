// 다이어리의 질문 상태와 닫힌 시즌(이슈 #360): 보관한 질문·지운 질문의 내 답 표시("시즌에서 보관된 질문"·"시즌에서 지워진 질문"),
// 그 답의 동작 시트 줄, 보관·지운 질문의 답은 보이는 답으로 세지 않음(공개 후 마지막 보이는 답), 닫힌 시즌 묶음 머리 "답 받기 멈춤",
// 지운 시즌이면서 닫힌 시즌은 "지운 시즌"만(Q-322a), 닫힌 시즌의 동작(나만 보기·지우기 됨, 고쳐 남기기·다시 남기기 없음), 연 채 닫힘 거절.
// 명세: contracts/diary.md "질문 상태와 닫힌 시즌 (#322)"·"화면이 셀 수 있는 것"·"질문 상태와 닫힌 시즌의 경계", contracts/answers.md
// "닫힌 시즌·보관한 질문 (#280)"(⑤a season_closed, hide_problem의 보이는 답), requirements/diary.md 분기표 2·3,
// flows 11절 "다이어리"(Q-322a), flows 5절 "보관·지우기를 했을 때 보이는 것", design/current/diary-more.md 3-1·3-4·3-5·4-5·4-6·4-7·4-13·4-14·
// "상태별 규칙"(묶음 머리)·"문구".
// #480(12-16): 묶음 머리의 꼬리표는 시즌 목록 화면의 시즌 줄(표지)과 시즌 안 화면 머리에 있다. 답은 시즌 안 화면에 있다.
import { expect, test, type Page } from "@playwright/test";
import fc from "fast-check";
import { findSmallText, findSmallTouchTargets } from "../../e2e/principles";
import type { FakeApi, QuestionState, SeedSeason } from "./fake-api";
import {
  ARCHIVED_Q_TAG,
  B1,
  B2,
  B3,
  BB1,
  BB2,
  CLOSED_TAG,
  CREATED_DEC9,
  DELETED_Q_TAG,
  DELETED_TAG,
  DELETE_CONFIRM,
  DELETE_LINE,
  DIARY_PATH,
  LAST_VISIBLE,
  PRIVATE_CONFIRM,
  PRIVATE_TAG,
  Q1,
  Q2,
  Q3,
  QB1,
  QB2,
  QB3,
  ROW_DELETE,
  ROW_EDIT,
  ROW_LEAVE_AGAIN,
  ROW_PRIVATE,
  TOAST_DELETED,
  TOAST_PRIVATE,
  TOAST_SEASON_CLOSED,
  T_BOOK,
  T_GONE,
  T_YEAR_END,
  actionRows,
  actionMenu,
  book,
  chooseAction,
  cover,
  deleteSheet,
  deletedHead,
  diaryAnswer,
  diaryHeading,
  docTop,
  enterSeason,
  expandAll,
  gone,
  lastPatch,
  openActions,
  openDiary,
  openDiaryList,
  privateSheet,
  toast,
  visibleText,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const patchCalls = (api: FakeApi) => api.callsTo("PATCH /answers/{answer_id}");
const deleteCalls = (api: FakeApi) =>
  api.callsTo("DELETE /answers/{answer_id}");
const diaryCalls = (api: FakeApi) => api.callsTo("GET /me/diary").length;

/** 닫힌 링크 시즌(공개 전, 12/24) */
const T_CLOSED = "겨울 뜨개 모임";
const REVEAL_CLOSED = "2026-12-24T19:00:00+09:00";
const QC1 = "올겨울 처음 뜬 것은?";
const QC2 = "뜨개 모임에서 가장 많이 한 이야기는?";
const BC1 = "엄지만 다른 색인 벙어리장갑";
const BC2 = "실 가게 할인 소식";
/** 지운 시즌이면서 닫힌 시즌(Q-322a) */
const T_CLOSED_GONE = "작년 송년 모임";
const REVEAL_CLOSED_GONE = "2026-03-01T19:00:00+09:00";
const QCG1 = "송년 모임에서 먹은 것은?";
const BCG1 = "따끈한 어묵탕";

/** 공개 전 링크 시즌: Q1 보이는 질문, Q2 보관한 질문, Q3 지운 질문(셋 다 나만 보는 답 아님) */
const yearEndStates = (): SeedSeason =>
  yearEnd([
    { question: Q1, body: B1, questionState: "visible" },
    {
      question: Q2,
      body: B2,
      createdAt: CREATED_DEC9,
      questionState: "archived",
    },
    {
      question: Q3,
      body: B3,
      createdAt: CREATED_DEC9,
      questionState: "deleted",
    },
  ]);

/** 공개 후 링크 시즌(11/30): QB1 보이는 질문, QB2 보관한 질문, QB3 지운 질문 */
const bookStates = (): SeedSeason =>
  book([
    { question: QB1, body: BB1, questionState: "visible" },
    {
      question: QB2,
      body: BB2,
      createdAt: CREATED_DEC9,
      questionState: "archived",
    },
    {
      question: QB3,
      body: B3,
      createdAt: CREATED_DEC9,
      phase: "after_reveal",
      questionState: "deleted",
    },
  ]);

const closedSeason = (answers?: SeedSeason["answers"]): SeedSeason => ({
  title: T_CLOSED,
  revealAt: REVEAL_CLOSED,
  closed: true,
  deleted: false,
  answers: answers ?? [
    { question: QC1, body: BC1, questionState: "visible" },
    {
      question: QC2,
      body: BC2,
      private: true,
      createdAt: CREATED_DEC9,
      questionState: "visible",
    },
  ],
});

const closedGoneSeason = (): SeedSeason => ({
  title: T_CLOSED_GONE,
  revealAt: REVEAL_CLOSED_GONE,
  closed: true,
  deleted: true,
  answers: [{ question: QCG1, body: BCG1, questionState: "visible" }],
});

const openYearEnd = (): SeedSeason => ({ ...yearEnd(), closed: false });

async function rowsOf(page: Page, question: string): Promise<string[]> {
  const sheet = await openActions(page, question);
  const rows = await actionRows(sheet);
  await page.keyboard.press("Escape");
  await expect(actionMenu(page)).toHaveCount(0);
  return rows;
}

const tagIn = (page: Page, question: string, tag: string) =>
  diaryAnswer(page, question).getByText(tag, { exact: true });
/** 시즌 줄(표지) 안의 꼬리표 */
const coverTag = (page: Page, title: string, tag: string) =>
  cover(page, title).getByText(tag, { exact: true });

const PHASES = [
  { id: "before_reveal", seasons: yearEndStates, q: [Q1, Q2, Q3] },
  { id: "after_reveal", seasons: bookStates, q: [QB1, QB2, QB3] },
] as const;

test.describe("question state marks", () => {
  for (const ph of PHASES) {
    test(`archived_question_answer_keeps_question_body_and_date_with_the_archived_mark_${ph.id}`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [ph.seasons()] });
      const [, archived] = ph.q;
      const a = diaryAnswer(page, archived);
      await expect(a).toHaveCount(1);
      await expect(a).toContainText(archived);
      await expect(a).toContainText(api.answer(archived).body);
      await expect(a).toContainText("12월 9일");
      await expect(tagIn(page, archived, ARCHIVED_Q_TAG)).toBeVisible();
      await expect(tagIn(page, archived, DELETED_Q_TAG)).toHaveCount(0);
      await expect(tagIn(page, archived, PRIVATE_TAG)).toHaveCount(0);
    });

    test(`deleted_question_answer_keeps_question_text_body_and_date_with_the_deleted_mark_${ph.id}`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [ph.seasons()] });
      const [, , deleted] = ph.q;
      const a = diaryAnswer(page, deleted);
      await expect(a).toHaveCount(1);
      // 지운 질문도 질문 글이 보인다(Q11-169a A)
      await expect(a).toContainText(deleted);
      await expect(a).toContainText(api.answer(deleted).body);
      await expect(a).toContainText("12월 9일");
      await expect(tagIn(page, deleted, DELETED_Q_TAG)).toBeVisible();
      await expect(tagIn(page, deleted, ARCHIVED_Q_TAG)).toHaveCount(0);
    });

    test(`visible_question_answer_has_neither_question_mark_${ph.id}`, async ({
      page,
    }) => {
      await openDiary(page, { seasons: [ph.seasons()] });
      const [visible] = ph.q;
      await expect(diaryAnswer(page, visible)).toBeVisible();
      await expect(tagIn(page, visible, ARCHIVED_Q_TAG)).toHaveCount(0);
      await expect(tagIn(page, visible, DELETED_Q_TAG)).toHaveCount(0);
      // 표시는 답마다 하나씩, 그 답에만
      await expect(page.getByText(ARCHIVED_Q_TAG, { exact: true })).toHaveCount(
        1,
      );
      await expect(page.getByText(DELETED_Q_TAG, { exact: true })).toHaveCount(
        1,
      );
    });
  }

  test("archived_private_answer_shows_both_the_only_me_and_archived_marks", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: B1, questionState: "visible" },
          {
            question: Q2,
            body: B2,
            private: true,
            questionState: "archived",
          },
        ]),
      ],
    });
    await expect(tagIn(page, Q2, PRIVATE_TAG)).toBeVisible();
    await expect(tagIn(page, Q2, ARCHIVED_Q_TAG)).toBeVisible();
    await expect(diaryAnswer(page, Q2)).toContainText(B2);
  });

  test("question_marks_do_not_change_the_server_order_of_answers", async ({
    page,
  }) => {
    // 질문 상태는 순서를 바꾸지 않는다(계약 "질문 상태와 닫힌 시즌"). 가짜 서버는 받은 차례 그대로 준다
    await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q2, body: B2, questionState: "archived" },
          { question: Q3, body: B3, questionState: "deleted" },
          { question: Q1, body: B1, questionState: "visible" },
        ]),
      ],
    });
    const tops = [];
    for (const q of [Q2, Q3, Q1]) tops.push(await docTop(diaryAnswer(page, q)));
    expect(tops[1]).toBeGreaterThan(tops[0] ?? 0);
    expect(tops[2]).toBeGreaterThan(tops[1] ?? 0);
  });

  test("a_bundle_with_only_a_deleted_question_answer_still_shows_under_its_season_head", async ({
    page,
  }) => {
    // 계약 경계 "지운 질문만 남은 묶음": 답은 지운 질문의 나만 보는 답 하나
    await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q2, body: B2, private: true, questionState: "deleted" },
        ]),
      ],
    });
    await expect(page.getByText(T_YEAR_END, { exact: true }).first()).toBeVisible();
    await expect(diaryAnswer(page, Q2)).toContainText(B2);
    await expect(tagIn(page, Q2, DELETED_Q_TAG)).toBeVisible();
    await expect(tagIn(page, Q2, PRIVATE_TAG)).toBeVisible();
  });
});

test.describe("action sheet rows by question state", () => {
  for (const ph of PHASES) {
    test(`archived_question_answer_offers_only_make_private_and_delete_${ph.id}`, async ({
      page,
    }) => {
      // 시안 4-5. 고치기·다시 남기기 없음(Q-322b)
      await openDiary(page, { seasons: [ph.seasons()] });
      expect(await rowsOf(page, ph.q[1])).toEqual([ROW_PRIVATE, ROW_DELETE]);
    });

    test(`deleted_question_answer_offers_only_delete_${ph.id}`, async ({
      page,
    }) => {
      // 시안 4-6
      await openDiary(page, { seasons: [ph.seasons()] });
      expect(await rowsOf(page, ph.q[2])).toEqual([ROW_DELETE]);
    });
  }

  test("archived_question_private_answer_offers_delete_without_edit_or_leave_again", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: B1, questionState: "visible" },
          {
            question: Q2,
            body: B2,
            private: true,
            questionState: "archived",
          },
        ]),
      ],
    });
    const rows = await rowsOf(page, Q2);
    expect(rows).toContain(ROW_DELETE);
    expect(rows).not.toContain(ROW_EDIT);
    expect(rows).not.toContain(ROW_LEAVE_AGAIN);
    expect(rows.at(-1)).toBe(ROW_DELETE);
  });

  test("deleted_question_private_answer_offers_only_delete", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: B1, questionState: "visible" },
          { question: Q3, body: B3, private: true, questionState: "deleted" },
        ]),
      ],
    });
    expect(await rowsOf(page, Q3)).toEqual([ROW_DELETE]);
  });

  test("visible_question_answer_in_the_same_season_keeps_its_full_rows", async ({
    page,
  }) => {
    // 반례: 질문 상태는 답마다다. 같은 묶음의 보이는 질문 답은 그대로(4-1)
    await openDiary(page, { seasons: [yearEndStates()] });
    expect(await rowsOf(page, Q1)).toEqual([ROW_EDIT, ROW_PRIVATE, ROW_DELETE]);
  });
});

test.describe("archived and deleted question answers are not visible answers", () => {
  test("archived_answer_does_not_count_so_the_only_visible_answer_is_blocked_after_reveal", async ({
    page,
  }) => {
    // QB1(보이는 질문)과 QB2(보관한 질문)가 둘 다 나만 보는 답이 아니다. 보이는 답은 QB1 하나(계약 171줄)
    const api = await openDiary(page, {
      seasons: [
        book([
          { question: QB1, body: BB1, questionState: "visible" },
          { question: QB2, body: BB2, questionState: "archived" },
        ]),
      ],
    });
    await chooseAction(page, QB1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await chooseAction(page, QB1, ROW_DELETE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(0);
    expect(deleteCalls(api)).toHaveLength(0);
  });

  test("deleted_question_answer_does_not_count_so_the_only_visible_answer_is_blocked_after_reveal", async ({
    page,
  }) => {
    const api = await openDiary(page, {
      seasons: [
        book([
          { question: QB1, body: BB1, questionState: "visible" },
          {
            question: QB3,
            body: B3,
            phase: "after_reveal",
            questionState: "deleted",
          },
        ]),
      ],
    });
    await chooseAction(page, QB1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(0);
  });

  test("before_reveal_archived_answer_does_not_count_so_the_only_visible_answer_is_blocked_but_the_archived_one_is_not", async ({
    page,
  }) => {
    // 12-15 #420: 공개 전에도 같은 셈. 보관한 질문의 답은 보이는 답이 아니라 막히지 않는다(수용 기준 6)
    const api = await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: B1, questionState: "visible" },
          { question: Q2, body: B2, questionState: "archived" },
        ]),
      ],
    });
    await chooseAction(page, Q1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(0);
    await chooseAction(page, Q2, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    expect(patchCalls(api)).toHaveLength(1);
    await expect(tagIn(page, Q2, PRIVATE_TAG)).toBeVisible();
  });

  test("archived_answer_can_be_made_private_after_reveal_even_with_one_visible_answer_left", async ({
    page,
  }) => {
    const api = await openDiary(page, {
      seasons: [
        book([
          { question: QB1, body: BB1, questionState: "visible" },
          { question: QB2, body: BB2, questionState: "archived" },
        ]),
      ],
    });
    const id = api.answer(QB2).id;
    await chooseAction(page, QB2, ROW_PRIVATE);
    await expect(privateSheet(page)).toBeVisible();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    expect(patchCalls(api).map((c) => c.path)).toEqual([`/answers/${id}`]);
    expect(lastPatch(api)["is_private"]).toBe(true);
    await expect(tagIn(page, QB2, PRIVATE_TAG)).toBeVisible();
    await expect(tagIn(page, QB2, ARCHIVED_Q_TAG)).toBeVisible();
  });

  test("archived_answer_that_is_the_only_non_private_answer_can_be_made_private_after_reveal", async ({
    page,
  }) => {
    // 보이는 답이 0개인 묶음: 보관한 질문의 답은 보이는 답이 아니라서 막지 않는다(Q0-169j)
    const api = await openDiary(page, {
      seasons: [
        book([
          { question: QB1, body: BB1, private: true, questionState: "visible" },
          { question: QB2, body: BB2, questionState: "archived" },
        ]),
      ],
    });
    await chooseAction(page, QB2, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
    expect(patchCalls(api)).toHaveLength(1);
  });

  test("archived_answer_can_be_deleted_after_reveal_with_the_plain_confirm", async ({
    page,
  }) => {
    const api = await openDiary(page, {
      seasons: [
        book([
          { question: QB1, body: BB1, questionState: "visible" },
          { question: QB2, body: BB2, questionState: "archived" },
        ]),
      ],
    });
    await chooseAction(page, QB2, ROW_DELETE);
    const sheet = deleteSheet(page);
    await expect(sheet.getByText(DELETE_LINE, { exact: true })).toBeVisible();
    await sheet
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(diaryAnswer(page, QB2)).toHaveCount(0);
    await expect(diaryAnswer(page, QB1)).toBeVisible();
    expect(deleteCalls(api)).toHaveLength(1);
  });

  test("deleted_question_answer_that_is_the_last_answer_can_be_deleted_after_reveal_and_the_bundle_goes_away", async ({
    page,
  }) => {
    const api = await openDiary(
      page,
      {
        seasons: [
          yearEnd(),
          book([
            {
              question: QB3,
              body: B3,
              phase: "after_reveal",
              questionState: "deleted",
            },
          ]),
        ],
      },
      T_BOOK,
    );
    await chooseAction(page, QB3, ROW_DELETE);
    await expect(deleteSheet(page)).toBeVisible();
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    // 마지막 답을 지우면 시즌 목록 화면으로 가고 그 줄은 없다(#480 flows 11절 "빈 상태·로딩·오류")
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    await expect(cover(page, T_BOOK)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
  });
});

test.describe("closed season", () => {
  test("closed_season_head_has_the_closed_mark_and_an_open_season_head_does_not", async ({
    page,
  }) => {
    // #480 acceptance-change: 묶음 머리 → 시즌 줄(표지)과 시즌 안 화면 머리. 서버 순서: 연말 회고(12/25, 열림) 다음 겨울 뜨개 모임(12/24, 닫힘)
    const api = await openDiaryList(page, {
      seasons: [openYearEnd(), closedSeason()],
    });
    await expect(coverTag(page, T_CLOSED, CLOSED_TAG)).toHaveCount(1);
    await expect(coverTag(page, T_CLOSED, CLOSED_TAG)).toBeVisible();
    await expect(coverTag(page, T_YEAR_END, CLOSED_TAG)).toHaveCount(0);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
    // 시즌 안 화면: 머리에 하나, 다이어리 답 안에는 없다
    await enterSeason(page, api, T_CLOSED);
    const tag = page.getByText(CLOSED_TAG, { exact: true });
    await expect(tag).toHaveCount(1);
    await expect(tag).toBeVisible();
    expect(await docTop(tag)).toBeLessThan(await docTop(diaryAnswer(page, QC1)));
    await expect(
      diaryAnswer(page, QC1).getByText(CLOSED_TAG, { exact: true }),
    ).toHaveCount(0);
  });

  test("open_season_alone_shows_no_closed_mark", async ({ page }) => {
    const api = await openDiaryList(page, { seasons: [openYearEnd()] });
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(0);
    await enterSeason(page, api, T_YEAR_END);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(0);
  });

  test("closed_revealed_season_head_also_has_the_closed_mark", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [{ ...book(), closed: true, deleted: false }],
    });
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
    await expect(diaryAnswer(page, QB1)).toContainText(BB1);
  });

  test("closed_season_answers_stay_as_they_are", async ({ page }) => {
    await openDiary(page, { seasons: [closedSeason()] });
    await expect(diaryAnswer(page, QC1)).toContainText(BC1);
    await expect(diaryAnswer(page, QC2)).toContainText(BC2);
    await expect(diaryAnswer(page, QC2)).toContainText("12월 9일");
    await expect(tagIn(page, QC2, PRIVATE_TAG)).toBeVisible();
    await expect(tagIn(page, QC1, PRIVATE_TAG)).toHaveCount(0);
  });

  test("deleted_and_closed_season_shows_only_the_deleted_season_mark", async ({
    page,
  }) => {
    // Q-322a(12-14 대표): is_deleted true, is_closed true → "지운 시즌"만. #480: 시즌 줄과 시즌 안 머리 둘 다
    const api = await openDiaryList(page, {
      seasons: [openYearEnd(), closedGoneSeason()],
    });
    await expandAll(page);
    await expect(coverTag(page, T_CLOSED_GONE, DELETED_TAG)).toHaveCount(1);
    await expect(coverTag(page, T_CLOSED_GONE, CLOSED_TAG)).toHaveCount(0);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(0);
    await enterSeason(page, api, T_CLOSED_GONE);
    await expect(page.getByText(DELETED_TAG, { exact: true })).toHaveCount(1);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(0);
    await expect(diaryAnswer(page, QCG1)).toContainText(BCG1);
  });

  test("closed_season_next_to_a_deleted_and_closed_season_keeps_its_own_closed_mark", async ({
    page,
  }) => {
    // 반례: "지운 시즌"만 보이는 규칙은 지운 시즌 줄에만 든다
    await openDiaryList(page, {
      seasons: [closedSeason(), closedGoneSeason(), gone()],
    });
    await expandAll(page);
    await expect(coverTag(page, T_CLOSED, CLOSED_TAG)).toHaveCount(1);
    await expect(coverTag(page, T_CLOSED, DELETED_TAG)).toHaveCount(0);
    for (const t of [T_CLOSED_GONE, T_GONE]) {
      await expect(coverTag(page, t, DELETED_TAG), t).toHaveCount(1);
      await expect(coverTag(page, t, CLOSED_TAG), t).toHaveCount(0);
    }
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
  });

  test("closed_season_visible_answer_offers_only_make_private_and_delete", async ({
    page,
  }) => {
    // 시안 4-7. 고쳐 남기기·다시 남기기 없음(answers 계약 ⑤a)
    await openDiary(page, { seasons: [closedSeason()] });
    expect(await rowsOf(page, QC1)).toEqual([ROW_PRIVATE, ROW_DELETE]);
  });

  test("closed_season_private_answer_has_no_leave_again_but_can_be_deleted", async ({
    page,
  }) => {
    // 시안 4-13: 다시 남기기 없음. "저장"(고치기 줄)은 closed-save.e2e.ts(#385)가 본다
    await openDiary(page, { seasons: [closedSeason()] });
    const rows = await rowsOf(page, QC2);
    expect(rows).not.toContain(ROW_LEAVE_AGAIN);
    expect(rows).not.toContain(ROW_PRIVATE);
    expect(rows.at(-1)).toBe(ROW_DELETE);
  });

  test("deleted_and_closed_season_answer_offers_only_delete", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [closedGoneSeason()] });
    expect(await rowsOf(page, QCG1)).toEqual([ROW_DELETE]);
  });

  test("closed_season_make_private_sends_only_is_private_true_and_succeeds", async ({
    page,
  }) => {
    // 나만 보기는 {is_private: true}만 본다(README "가정" 5). #353 뒤 ⑤b는 {body, is_private: true}도 받는다
    // 보이는 답을 하나 더 두어 QC1이 마지막 보이는 답이 아니게 한다(12-15 #420: 공개 전에도 마지막 보이는 답은 막힌다)
    const api = await openDiary(page, {
      seasons: [
        closedSeason([
          { question: QC1, body: BC1, questionState: "visible" },
          {
            question: QC2,
            body: BC2,
            private: true,
            createdAt: CREATED_DEC9,
            questionState: "visible",
          },
          {
            question: "닫기 전에 마지막으로 남긴 이야기는?",
            body: "다음 겨울에 또 만나요",
            questionState: "visible",
          },
        ]),
      ],
    });
    const id = api.answer(QC1).id;
    await chooseAction(page, QC1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    expect(patchCalls(api).map((c) => c.path)).toEqual([`/answers/${id}`]);
    expect(lastPatch(api)).toEqual({ is_private: true });
    await expect(tagIn(page, QC1, PRIVATE_TAG)).toBeVisible();
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
  });

  test("closed_season_answer_can_be_deleted", async ({ page }) => {
    const api = await openDiary(page, { seasons: [closedSeason()] });
    await chooseAction(page, QC2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(diaryAnswer(page, QC2)).toHaveCount(0);
    await expect(diaryAnswer(page, QC1)).toBeVisible();
    expect(deleteCalls(api)).toHaveLength(1);
  });

  test("closed_season_after_reveal_last_visible_answer_is_still_blocked", async ({
    page,
  }) => {
    // is_closed는 마지막 보이는 답 판정에 들지 않는다(계약 "화면이 셀 수 있는 것")
    const api = await openDiary(page, {
      seasons: [
        {
          ...book([
            { question: QB1, body: BB1, questionState: "visible" },
            {
              question: QB2,
              body: BB2,
              private: true,
              questionState: "visible",
            },
          ]),
          closed: true,
          deleted: false,
        },
      ],
    });
    await chooseAction(page, QB1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await chooseAction(page, QB1, ROW_DELETE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(0);
    expect(deleteCalls(api)).toHaveLength(0);
  });

  test("closed_season_before_reveal_last_visible_answer_is_blocked_too", async ({
    page,
  }) => {
    // 12-15 #420: 닫힌 시즌 × 마지막 보이는 답은 공개 전후 같다(contracts/diary.md "닫힌 시즌 × 마지막 보이는 답")
    const api = await openDiary(page, { seasons: [closedSeason()] });
    await chooseAction(page, QC1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await chooseAction(page, QC1, ROW_DELETE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(0);
    expect(deleteCalls(api)).toHaveLength(0);
    await expect(tagIn(page, QC1, PRIVATE_TAG)).toHaveCount(0);
  });

  test("season_closed_while_open_refuses_leave_again_with_one_toast_and_reloads_with_the_closed_mark", async ({
    page,
  }) => {
    // 분기표 3 "연 채 시즌이 닫힘", 시안 4-14: 거절 한 문장 + 목록 다시 불러오기
    const api = await openDiary(page, { seasons: [openYearEnd()] });
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(0);
    const before = diaryCalls(api);
    api.on("PATCH /answers/{answer_id}", (_call, a) => {
      a.season(T_YEAR_END).is_closed = true; // 다른 기기에서 시즌 주인이 닫았다
      return undefined; // 기본 동작: ⑤b 409 season_closed(#353)
    });
    await chooseAction(page, Q3, ROW_LEAVE_AGAIN);
    await expect(toast(page, TOAST_SEASON_CLOSED)).toBeVisible();
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
    await expect(tagIn(page, Q3, PRIVATE_TAG)).toBeVisible();
    await expect(actionMenu(page)).toHaveCount(0);
    expect(api.answer(Q3).is_private).toBe(true);
  });
});

test.describe("marks for any diary", () => {
  test("marks_follow_question_state_closed_and_deleted_for_any_list", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const api = await openDiary(page, { seasons: [] });
    const letters = "가나다라";
    const states: QuestionState[] = ["visible", "archived", "deleted"];
    const arb = fc.array(
      fc.record({
        deleted: fc.boolean(),
        closed: fc.boolean(),
        solo: fc.boolean(),
        revealed: fc.boolean(),
        answers: fc.array(
          fc.record({
            state: fc.constantFrom(...states),
            private: fc.boolean(),
          }),
          { minLength: 1, maxLength: 3 },
        ),
      }),
      { minLength: 1, maxLength: 4 },
    );
    await fc.assert(
      fc.asyncProperty(arb, async (list) => {
        const seeds: SeedSeason[] = list.map((s, i) => {
          const title = `숲속 시즌 ${letters[i] ?? "마"}`;
          return {
            title,
            revealAt: s.revealed
              ? "2026-11-30T19:00:00+09:00"
              : "2026-12-25T19:00:00+09:00",
            solo: s.solo,
            deleted: s.deleted,
            closed: s.closed,
            answers: s.answers.map((a, j) => ({
              question: `${title}의 질문 ${letters[j] ?? "마"}`,
              body: `${title}에 남긴 답 ${letters[j] ?? "마"}`,
              private: a.private,
              questionState: a.state,
            })),
          };
        });
        api.setSeasons(seeds);
        await page.goto(DIARY_PATH);
        await expect(diaryHeading(page)).toBeVisible();
        const top = api.seasons[0];
        if (top)
          await expect(
            cover(page, top.title).or(deletedHead(page)).first(),
          ).toBeVisible();
        await expandAll(page);
        // 시즌 목록 화면: 시즌 줄마다 꼬리표("지운 시즌"이 "답 받기 멈춤"보다 먼저, Q-322a)
        for (const [i, s] of list.entries()) {
          const seed = seeds[i];
          if (!seed) continue;
          await expect(cover(page, seed.title)).toHaveCount(1);
          await expect(coverTag(page, seed.title, CLOSED_TAG)).toHaveCount(
            s.closed && !s.deleted ? 1 : 0,
          );
          await expect(coverTag(page, seed.title, DELETED_TAG)).toHaveCount(
            s.deleted ? 1 : 0,
          );
        }
        await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(
          list.filter((s) => s.closed && !s.deleted).length,
        );
        // 시즌 안 화면: 답마다 표시, 머리에 꼬리표 하나
        for (const [i, s] of list.entries()) {
          const seed = seeds[i];
          if (!seed) continue;
          await enterSeason(page, api, seed.title);
          for (const [j, a] of s.answers.entries()) {
            const q = seed.answers[j]?.question ?? "";
            await expect(diaryAnswer(page, q)).toHaveCount(1);
            await expect(diaryAnswer(page, q)).toContainText(
              seed.answers[j]?.body ?? "",
            );
            await expect(tagIn(page, q, ARCHIVED_Q_TAG)).toHaveCount(
              a.state === "archived" ? 1 : 0,
            );
            await expect(tagIn(page, q, DELETED_Q_TAG)).toHaveCount(
              a.state === "deleted" ? 1 : 0,
            );
            await expect(tagIn(page, q, PRIVATE_TAG)).toHaveCount(
              a.private && !s.solo ? 1 : 0,
            );
          }
          await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(
            s.closed && !s.deleted ? 1 : 0,
          );
          await expect(page.getByText(DELETED_TAG, { exact: true })).toHaveCount(
            s.deleted ? 1 : 0,
          );
          await page.goBack();
          await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
          await expandAll(page);
        }
      }),
      { numRuns: 6 },
    );
  });
});

test.describe("principles with question state and closed season", () => {
  const noCounts = (text: string) => {
    expect(text).not.toMatch(/\d+\s*개/);
    expect(text).not.toMatch(/\d+\s*명/);
    expect(text).not.toMatch(/답\s*\d+/);
    expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
    expect(text).not.toMatch(/연속|랭킹|점수|달성/);
  };

  test("marks_add_no_counts_scores_or_progress", async ({ page }) => {
    const api = await openDiaryList(page, {
      seasons: [yearEndStates(), bookStates(), closedSeason(), closedGoneSeason()],
    });
    await expandAll(page);
    noCounts(await visibleText(page));
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(page.locator("progress")).toHaveCount(0);
    for (const t of [T_YEAR_END, T_BOOK, T_CLOSED]) {
      await enterSeason(page, api, t);
      noCounts(await visibleText(page));
      await expect(page.getByRole("progressbar")).toHaveCount(0);
      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    }
  });

  test("list_with_marks_and_closed_season_action_menu_meet_touch_and_text_rules", async ({
    page,
  }) => {
    const api = await openDiaryList(page, {
      seasons: [yearEndStates(), closedSeason(), closedGoneSeason()],
    });
    await expandAll(page);
    expect(await findSmallTouchTargets(page), "목록: 48px 미만").toEqual([]);
    expect(await findSmallText(page), "목록: 13px 미만").toEqual([]);
    await enterSeason(page, api, T_YEAR_END);
    expect(await findSmallTouchTargets(page), "시즌 안: 48px 미만").toEqual([]);
    expect(await findSmallText(page), "시즌 안: 13px 미만").toEqual([]);
    await page.goBack();
    await enterSeason(page, api, T_CLOSED);
    await openActions(page, QC1);
    await page.waitForTimeout(400);
    expect(await findSmallTouchTargets(page), "닫힌 시즌 답 동작 메뉴").toEqual(
      [],
    );
    expect(await findSmallText(page), "닫힌 시즌 답 동작 메뉴").toEqual([]);
  });
});
