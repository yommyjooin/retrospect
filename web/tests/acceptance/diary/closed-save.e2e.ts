// 다이어리: 닫힌 시즌의 나만 보는 답 "저장"과 연 채 질문이 보관·지워졌을 때의 거절(이슈 #385, #360 후속).
// 명세: contracts/answers.md "PATCH /answers/{answer_id}" 검사 순서와 "닫힌 시즌·보관한 질문"의 "PATCH 검사 순서 표"(#353:
// ⑤a question_deleted·question_archived, ⑤b season_closed, Q-322b·Q-322c), contracts/diary.md "화면이 셀 수 있는 것",
// requirements/diary.md 분기표 2(보관한 질문의 답, 닫힌 시즌)·분기표 3("연 채 시즌이 닫힘, 질문이 보관·지워짐"),
// flows 3절 "질문이 그 사이 보관·지워짐"(글쓰기: 글은 입력칸에 남는다), design/current/diary-more.md 4-7·4-10·4-13·4-14·"문구".
// 가짜 API는 #353 계약대로 거절한다(fake-api.ts patchAnswer). 거절 테스트는 가짜 API가 실제로 준 코드(lastPatchSent)도 본다.
// 그래서 가짜 API가 거절 코드를 주지 않으면 이 테스트가 실패한다(README "#385 반례").
import { expect, test, type Page } from "@playwright/test";
import type { FakeApi, QuestionState, SeedSeason } from "./fake-api";
import {
  ARCHIVED_Q_TAG,
  B1,
  B2,
  B3,
  CLOSED_TAG,
  CREATED_DEC9,
  DELETED_Q_TAG,
  DIARY_PATH,
  PRIVATE_CONFIRM,
  PRIVATE_TAG,
  Q1,
  Q2,
  Q3,
  QUESTION_GONE_LINE,
  REVEAL_BOOK,
  ROW_DELETE,
  ROW_EDIT,
  ROW_LEAVE_AGAIN,
  ROW_PRIVATE,
  TOAST_EDITED,
  TOAST_LEAVE_AGAIN,
  TOAST_PRIVATE,
  TOAST_QUESTION_GONE,
  TOAST_SAVED_PRIVATE,
  TOAST_SEASON_CLOSED,
  actionRows,
  actionSheet,
  chooseAction,
  diaryAnswer,
  lastPatch,
  lastPatchSent,
  leaveButton,
  openActions,
  openDiary,
  paper,
  privateSheet,
  saveButton,
  toast,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEW_TEXT = "실 고르는 데만 한 시간";

const patchCalls = (api: FakeApi) => api.callsTo("PATCH /answers/{answer_id}");
const diaryCalls = (api: FakeApi) => api.callsTo("GET /me/diary").length;

/** 닫힌 링크 시즌(공개 전 12/24): QC1 보이는 답, QC2 나만 보는 답 */
const T_CLOSED = "겨울 뜨개 모임";
const REVEAL_CLOSED = "2026-12-24T19:00:00+09:00";
const QC1 = "올겨울 처음 뜬 것은?";
const QC2 = "뜨개 모임에서 가장 많이 한 이야기는?";
const BC1 = "엄지만 다른 색인 벙어리장갑";
const BC2 = "실 가게 할인 소식";

/** 닫힌 시즌. revealed면 공개일이 지난 11/30(공개 후) */
const closedSeason = (
  revealed: boolean,
  states: { c1?: QuestionState; c2?: QuestionState } = {},
): SeedSeason => ({
  title: T_CLOSED,
  revealAt: revealed ? REVEAL_BOOK : REVEAL_CLOSED,
  closed: true,
  deleted: false,
  answers: [
    { question: QC1, body: BC1, questionState: states.c1 ?? "visible" },
    {
      question: QC2,
      body: BC2,
      private: true,
      createdAt: CREATED_DEC9,
      questionState: states.c2 ?? "visible",
    },
  ],
});

/** 열린 공개 전 링크 시즌: Q1 보이는 답, Q3 나만 보는 답(모두 보이는 질문) */
const openYearEnd = (): SeedSeason => ({
  ...yearEnd([
    { question: Q1, body: B1, questionState: "visible" },
    { question: Q3, body: B3, private: true, questionState: "visible" },
  ]),
  closed: false,
});

/** 열린 공개 전 링크 시즌, 보이는 답 둘(Q1, Q2) + 나만 보는 답(Q3). Q1이 마지막 보이는 답이 아니다(12-15 #420: 공개 전에도 마지막 보이는 답은 나만 보기 안 됨) */
const openYearEndTwoVisible = (): SeedSeason => ({
  ...yearEnd([
    { question: Q1, body: B1, questionState: "visible" },
    { question: Q2, body: B2, questionState: "visible" },
    { question: Q3, body: B3, private: true, questionState: "visible" },
  ]),
  closed: false,
});

const PHASES = [
  { id: "before_reveal", revealed: false },
  { id: "after_reveal", revealed: true },
] as const;

async function rowsOf(page: Page, question: string): Promise<string[]> {
  const sheet = await openActions(page, question);
  const rows = await actionRows(sheet);
  await page.keyboard.press("Escape");
  await expect(actionSheet(page)).toHaveCount(0);
  return rows;
}

const tagIn = (page: Page, question: string, tag: string) =>
  diaryAnswer(page, question).getByText(tag, { exact: true });

test.describe("closed season private answer save (Q-322c)", () => {
  for (const ph of PHASES) {
    test(`closed_season_private_answer_offers_edit_and_delete_without_leave_again_${ph.id}`, async ({
      page,
    }) => {
      // 시안 4-13: 고치기(머리 "저장") · 지우기. 다시 남기기 없음(⑤b season_closed)
      await openDiary(page, { seasons: [closedSeason(ph.revealed)] });
      expect(await rowsOf(page, QC2)).toEqual([ROW_EDIT, ROW_DELETE]);
    });
  }

  test("closed_season_private_answer_edit_opens_the_writer_with_the_body_and_a_save_head", async ({
    page,
  }) => {
    // 시안 4-10·4-13: 머리 "저장", "남기기" 없음
    await openDiary(page, { seasons: [closedSeason(false)] });
    await chooseAction(page, QC2, ROW_EDIT);
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(BC2);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
  });

  for (const ph of PHASES) {
    test(`closed_season_private_save_sends_body_without_is_private_false_and_returns_to_diary_with_the_saved_toast_${ph.id}`, async ({
      page,
    }) => {
      const api = await openDiary(page, {
        seasons: [closedSeason(ph.revealed)],
      });
      const id = api.answer(QC2).id;
      await chooseAction(page, QC2, ROW_EDIT);
      await paper(page).fill(NEW_TEXT);
      await saveButton(page).click();
      await expect(toast(page, TOAST_SAVED_PRIVATE)).toBeVisible();
      await expect(paper(page)).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
      expect(patchCalls(api).map((c) => c.path)).toEqual([`/answers/${id}`]);
      const body = lastPatch(api);
      expect(body["body"]).toBe(NEW_TEXT);
      // is_private: false(다시 남기기)는 닫힌 시즌에서 409 season_closed다. 키가 없거나 true만 받는다
      expect(
        body["is_private"] === undefined || body["is_private"] === true,
      ).toBe(true);
      expect(lastPatchSent(api)).toEqual({ status: 200 });
      expect(api.answer(QC2).body).toBe(NEW_TEXT);
      expect(api.answer(QC2).is_private).toBe(true);
      await expect(diaryAnswer(page, QC2)).toContainText(NEW_TEXT);
      await expect(tagIn(page, QC2, PRIVATE_TAG)).toBeVisible();
      await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
      await expect(toast(page, TOAST_SEASON_CLOSED)).toHaveCount(0);
      // 같은 묶음의 보이는 답은 그대로
      expect(api.answer(QC1).body).toBe(BC1);
    });
  }

  test("season_closed_while_editing_still_saves_a_private_answer", async ({
    page,
  }) => {
    // 분기표 3: 시즌이 닫혀도 나만 보는 답의 "저장"은 된다(⑤b)
    const api = await openDiary(page, { seasons: [openYearEnd()] });
    await chooseAction(page, Q3, ROW_EDIT);
    await expect(saveButton(page)).toBeVisible();
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(yearEnd().title).is_closed = true; // 다른 기기에서 시즌 주인이 닫았다
      return undefined; // 기본 동작(#353 계약): 200
    });
    await paper(page).fill(NEW_TEXT);
    await saveButton(page).click();
    await expect(toast(page, TOAST_SAVED_PRIVATE)).toBeVisible();
    expect(lastPatchSent(api)).toEqual({ status: 200 });
    expect(lastPatch(api)["is_private"]).not.toBe(false);
    expect(api.answer(Q3).body).toBe(NEW_TEXT);
    expect(api.answer(Q3).is_private).toBe(true);
    await expect(toast(page, TOAST_SEASON_CLOSED)).toHaveCount(0);
  });
});

test.describe("closed season visible answer stays without edit (regression)", () => {
  for (const ph of PHASES) {
    test(`closed_season_visible_answer_has_neither_edit_nor_leave_again_${ph.id}`, async ({
      page,
    }) => {
      // 시안 4-7. Q-322c는 나만 보는 답의 "저장"만 연다. 보이는 답의 고쳐 남기기는 ⑤b season_closed
      await openDiary(page, { seasons: [closedSeason(ph.revealed)] });
      expect(await rowsOf(page, QC1)).toEqual([ROW_PRIVATE, ROW_DELETE]);
    });
  }
});

test.describe("archived question answer in a closed season (5a before 5b)", () => {
  for (const ph of PHASES) {
    test(`archived_question_private_answer_in_a_closed_season_has_no_edit_or_leave_again_${ph.id}`, async ({
      page,
    }) => {
      // 닫힌 시즌 × 보관한 질문 × 나만 보는 답의 {body} → 409 question_archived(answers 계약 "겹치는 경우의 응답")
      await openDiary(page, {
        seasons: [closedSeason(ph.revealed, { c2: "archived" })],
      });
      const rows = await rowsOf(page, QC2);
      expect(rows).not.toContain(ROW_EDIT);
      expect(rows).not.toContain(ROW_LEAVE_AGAIN);
      expect(rows.at(-1)).toBe(ROW_DELETE);
    });
  }

  test("deleted_question_private_answer_in_a_closed_season_offers_only_delete", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [closedSeason(false, { c2: "deleted" })],
    });
    expect(await rowsOf(page, QC2)).toEqual([ROW_DELETE]);
  });

  test("archived_question_visible_answer_in_a_closed_season_offers_only_make_private_and_delete", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [closedSeason(false, { c1: "archived" })],
    });
    expect(await rowsOf(page, QC1)).toEqual([ROW_PRIVATE, ROW_DELETE]);
  });

  test("visible_question_private_answer_next_to_an_archived_one_keeps_edit_in_a_closed_season", async ({
    page,
  }) => {
    // 반례: 질문 상태는 답마다다. 같은 닫힌 묶음의 보이는 질문 나만 보는 답은 "고치기"가 그대로
    await openDiary(page, {
      seasons: [closedSeason(false, { c1: "archived" })],
    });
    expect(await rowsOf(page, QC2)).toEqual([ROW_EDIT, ROW_DELETE]);
  });
});

const GONE = [
  {
    id: "archived",
    state: "archived" as QuestionState,
    error: "question_archived",
    tag: ARCHIVED_Q_TAG,
  },
  {
    id: "deleted",
    state: "deleted" as QuestionState,
    error: "question_deleted",
    tag: DELETED_Q_TAG,
  },
] as const;

test.describe("question archived or deleted while the diary is open (4-14)", () => {
  for (const g of GONE) {
    test(`question_${g.id}_while_open_refuses_leave_again_with_the_question_gone_toast_and_reloads_with_the_mark`, async ({
      page,
    }) => {
      // 분기표 3 "연 채 … 질문이 보관·지워짐", 시안 4-14: 시트 닫힘 + 거절 한 문장 토스트 + 목록 다시 불러오기
      const api = await openDiary(page, { seasons: [openYearEnd()] });
      await expect(tagIn(page, Q3, g.tag)).toHaveCount(0);
      const before = diaryCalls(api);
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        a.answer(Q3).question_state = g.state; // 다른 기기에서 시즌 주인이 보관·지웠다
        return undefined; // 기본 동작(#353 계약 ⑤a)
      });
      await chooseAction(page, Q3, ROW_LEAVE_AGAIN);
      await expect(toast(page, TOAST_QUESTION_GONE)).toBeVisible();
      expect(lastPatchSent(api)).toEqual({ status: 409, error: g.error });
      await expect(actionSheet(page)).toHaveCount(0);
      await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
      // 다시 불러온 목록에만 있는 표시: 다시 불러오지 않으면 보이지 않는다
      await expect(tagIn(page, Q3, g.tag)).toBeVisible();
      await expect(tagIn(page, Q3, PRIVATE_TAG)).toBeVisible();
      await expect(toast(page, TOAST_LEAVE_AGAIN)).toHaveCount(0);
      await expect(toast(page, TOAST_SEASON_CLOSED)).toHaveCount(0);
      expect(api.answer(Q3).is_private).toBe(true);
      // 다시 불러온 목록의 동작 시트: 고치기·다시 남기기 없음
      api.off("PATCH /answers/{answer_id}");
      const rows = await rowsOf(page, Q3);
      expect(rows).not.toContain(ROW_EDIT);
      expect(rows).not.toContain(ROW_LEAVE_AGAIN);
      expect(rows.at(-1)).toBe(ROW_DELETE);
    });
  }

  test("question_deleted_while_open_refuses_make_private_closes_the_confirm_sheet_shows_the_toast_and_reloads", async ({
    page,
  }) => {
    // 지운 질문의 답은 나만 보기도 409 question_deleted(⑤a, 요청 키와 상관없음)
    const api = await openDiary(page, { seasons: [openYearEndTwoVisible()] });
    const before = diaryCalls(api);
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.answer(Q1).question_state = "deleted";
      return undefined;
    });
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_QUESTION_GONE)).toBeVisible();
    expect(lastPatchSent(api)).toEqual({
      status: 409,
      error: "question_deleted",
    });
    await expect(privateSheet(page)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(tagIn(page, Q1, DELETED_Q_TAG)).toBeVisible();
    await expect(tagIn(page, Q1, PRIVATE_TAG)).toHaveCount(0);
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
    expect(api.answer(Q1).is_private).toBe(false);
    api.off("PATCH /answers/{answer_id}");
    expect(await rowsOf(page, Q1)).toEqual([ROW_DELETE]);
  });

  test("question_archived_while_open_still_lets_make_private_without_a_refusal", async ({
    page,
  }) => {
    // 반례: 보관한 질문의 답은 {is_private: true}만이면 200(⑤a). 거절 토스트를 띄우지 않는다
    const api = await openDiary(page, { seasons: [openYearEndTwoVisible()] });
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.answer(Q1).question_state = "archived";
      return undefined;
    });
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    expect(lastPatch(api)).toEqual({ is_private: true });
    expect(lastPatchSent(api)).toEqual({ status: 200 });
    await expect(toast(page, TOAST_QUESTION_GONE)).toHaveCount(0);
    expect(api.answer(Q1).is_private).toBe(true);
  });
});

/** 글쓰기에서 거절: 고쳐 남기기(보이는 답), "저장"(나만 보는 답), 닫힌 시즌의 "저장"(⑤a가 ⑤b보다 먼저) */
const WRITER_CASES = [
  {
    id: "archived_edit_of_a_visible_answer",
    seasons: () => [openYearEnd()],
    question: Q1,
    body: B1,
    state: "archived" as QuestionState,
    error: "question_archived",
    head: "leave",
    done: TOAST_EDITED,
  },
  {
    id: "deleted_save_of_a_private_answer",
    seasons: () => [openYearEnd()],
    question: Q3,
    body: B3,
    state: "deleted" as QuestionState,
    error: "question_deleted",
    head: "save",
    done: TOAST_SAVED_PRIVATE,
  },
  {
    id: "archived_save_of_a_private_answer_in_a_closed_season",
    seasons: () => [closedSeason(false)],
    question: QC2,
    body: BC2,
    state: "archived" as QuestionState,
    error: "question_archived",
    head: "save",
    done: TOAST_SAVED_PRIVATE,
  },
] as const;

test.describe("question archived or deleted while writing (flows 3)", () => {
  for (const w of WRITER_CASES) {
    test(`question_gone_while_writing_keeps_the_writer_and_text_with_the_question_gone_line_${w.id}`, async ({
      page,
    }) => {
      // flows 3절 "질문이 그 사이 보관·지워짐": 서버 거절 "이 질문은 이제 없어요", 글은 입력칸에 남긴다. 답은 그대로
      const api = await openDiary(page, { seasons: w.seasons() });
      await chooseAction(page, w.question, ROW_EDIT);
      await expect(paper(page)).toHaveValue(w.body);
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        a.answer(w.question).question_state = w.state;
        return undefined; // 기본 동작(#353 계약 ⑤a)
      });
      await paper(page).fill(NEW_TEXT);
      await (w.head === "leave" ? leaveButton(page) : saveButton(page)).click();
      await expect(page.getByText(QUESTION_GONE_LINE).first()).toBeVisible();
      expect(lastPatchSent(api)).toEqual({ status: 409, error: w.error });
      await expect(paper(page)).toBeVisible();
      await expect(paper(page)).toHaveValue(NEW_TEXT);
      await expect(toast(page, w.done)).toHaveCount(0);
      await expect(page.getByText(TOAST_SEASON_CLOSED)).toHaveCount(0);
      expect(api.answer(w.question).body).toBe(w.body);
    });
  }
});
