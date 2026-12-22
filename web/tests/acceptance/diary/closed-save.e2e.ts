// 다이어리: 닫힌 시즌의 나만 보는 답(본문 고치기 없음, #426)과 연 채 질문이 보관·지워졌을 때의 거절(이슈 #385, #360 후속).
// #426(Q-426a 12-15 대표): 닫힌 시즌에서는 보이는 답도 나만 보는 답도 본문을 고칠 수 없다. "저장" 없음. 나만 보기(본문 없이)·지우기는 된다.
// 앞 판(#385, Q-322c)은 닫힌 시즌의 나만 보는 답 "저장"이 된다고 보았다. 바꾼 테스트는 README "#426 바꾼 테스트".
// 명세: contracts/answers.md "PATCH /answers/{answer_id}" 검사 순서와 "닫힌 시즌·보관한 질문"의 "PATCH 검사 순서 표"(#353·#426:
// ⑤a question_deleted·question_archived, ⑤b season_closed, Q-322b·Q-426a), contracts/diary.md "화면이 셀 수 있는 것",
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
  CREATED_DEC9,
  DELETED_Q_TAG,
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
  actionMenu,
  anyStatusText,
  chooseAction,
  diaryAnswer,
  expectReadOnlyDiaryWriter,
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
import { expectFocusStaysInsideWriter } from "../closed-season/helpers";
import { expectReallyVisible } from "../visible";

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
  await expect(actionMenu(page)).toHaveCount(0);
  return rows;
}

const tagIn = (page: Page, question: string, tag: string) =>
  diaryAnswer(page, question).getByText(tag, { exact: true });

test.describe("closed season private answer has no save (Q-426a)", () => {
  for (const ph of PHASES) {
    test(`closed_season_private_answer_offers_only_delete_${ph.id}`, async ({
      page,
    }) => {
      // #426 acceptance-change: 앞 판 closed_season_private_answer_offers_edit_and_delete_without_leave_again_*([고치기, 지우기], Q-322c).
      // 요구사항 diary.md 분기표 2 "닫힌 시즌"·flows 11절(PM 판단 12-15 #426, C-426d): 나만 보는 답의 동작 시트는 [지우기]만("고치기" 줄 없음).
      // 앞 판 closed_season_private_answer_edit_opens_the_writer_with_the_body_and_a_save_head와
      // closed_season_private_save_sends_body_without_is_private_false_and_returns_to_diary_with_the_saved_toast_*는 뺐다(글쓰기를 열 줄이 없다)
      const api = await openDiary(page, {
        seasons: [closedSeason(ph.revealed)],
      });
      expect(await rowsOf(page, QC2)).toEqual([ROW_DELETE]);
      expect(patchCalls(api)).toHaveLength(0);
      expect(api.answer(QC2)).toMatchObject({ body: BC2, is_private: true });
    });
  }

  const CLOSED_WHILE_EDITING = [
    {
      id: "save_of_a_private_answer",
      question: Q3,
      body: B3,
      head: "save",
      done: TOAST_SAVED_PRIVATE,
    },
    {
      id: "edit_of_a_visible_answer",
      question: Q1,
      body: B1,
      head: "leave",
      done: TOAST_EDITED,
    },
  ] as const;

  for (const w of CLOSED_WHILE_EDITING) {
    test(`season_closed_while_editing_refuses_the_${w.id}_with_the_closed_toast_and_turns_the_writer_read_only`, async ({
      page,
    }) => {
      // #426 acceptance-change(private 쪽): 앞 판 season_closed_while_editing_still_saves_a_private_answer(저장 200).
      // 요구사항 diary.md 분기표 3 "연 채 시즌이 닫힘": 본문이 있는 요청은 409 season_closed, 거절 한 문장 + 목록 다시 불러오기,
      // 거절 뒤 글쓰기는 닫힌 시즌 모양(읽기 전용). flows 3절: 서버 본문, 다시 보내지 않는다
      const api = await openDiary(page, { seasons: [openYearEnd()] });
      await chooseAction(page, w.question, ROW_EDIT);
      await expect(paper(page)).toHaveValue(w.body);
      const before = diaryCalls(api);
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        a.season(yearEnd().title).is_closed = true; // 다른 기기에서 시즌 주인이 닫았다
        return undefined; // 기본 동작(#426 계약 ⑤b): 409 season_closed
      });
      await paper(page).fill(NEW_TEXT);
      // 12-22 #691 Q3-691c A: 다이어리 고치기의 알약은 보이는 답도 "저장"
      await saveButton(page).click();
      // 토스트 글은 자리 문구다(flows 3절 "위 줄 문구", content-writer). 글은 보지 않는다
      await expect(anyStatusText(page).first()).toBeVisible();
      expect(await toast(page, w.done).count(), "성공 토스트 없음").toBe(0);
      expect(lastPatchSent(api)).toEqual({
        status: 409,
        error: "season_closed",
      });
      await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
      await expectReadOnlyDiaryWriter(page, w.body);
      api.off("PATCH /answers/{answer_id}");
      await page.waitForTimeout(800);
      expect(patchCalls(api), "다시 보내지 않는다").toHaveLength(1);
      expect(api.answer(w.question).body).toBe(w.body);
    });
  }
});

test.describe("closed season visible answer stays without edit (regression)", () => {
  for (const ph of PHASES) {
    test(`closed_season_visible_answer_has_neither_edit_nor_leave_again_${ph.id}`, async ({
      page,
    }) => {
      // 시안 4-7. 보이는 답의 고쳐 남기기는 ⑤b season_closed(#426: 닫힌 시즌은 어느 답이든 본문을 고칠 수 없다)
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

  test("visible_question_private_answer_next_to_an_archived_one_keeps_edit_in_an_open_season", async ({
    page,
  }) => {
    // #426 acceptance-change: 앞 판 visible_question_private_answer_next_to_an_archived_one_keeps_edit_in_a_closed_season.
    // 닫힌 시즌에서는 이제 "저장"이 없어 질문 상태의 차이를 볼 수 없다. 같은 반례(질문 상태는 답마다)를 열린 시즌에서 본다
    await openDiary(page, {
      seasons: [
        {
          ...yearEnd([
            { question: Q1, body: B1, questionState: "archived" },
            { question: Q3, body: B3, private: true, questionState: "visible" },
          ]),
          closed: false,
        },
      ],
    });
    const rows = await rowsOf(page, Q3);
    expect(rows).toContain(ROW_EDIT);
    expect(rows).toContain(ROW_LEAVE_AGAIN);
    expect(rows.at(-1)).toBe(ROW_DELETE);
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
      await expect(actionMenu(page)).toHaveCount(0);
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

/** 글쓰기에서 거절: 고쳐 남기기(보이는 답), "저장"(나만 보는 답).
 * #426 acceptance-change: 앞 판의 세 번째 경우 archived_save_of_a_private_answer_in_a_closed_season(닫힌 시즌의 "저장" → ⑤a)는 뺐다.
 * 닫힌 시즌 글쓰기에는 이제 "저장"이 없다. ⑤a가 ⑤b보다 먼저인 것은 서버 인수 테스트가 본다 */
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
      // 12-22 #691 Q3-691c A: 다이어리 고치기의 알약은 보이는 답도 "저장"
      await saveButton(page).click();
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

test.describe("closed season writer opened from the diary keeps focus inside (#426)", () => {
  // 다이어리에서는 닫힌 시즌의 글쓰기를 여는 줄이 없다(분기표 2). 닫힌 시즌 글쓰기는 연 채 시즌이 닫혀 409를 받은 뒤에만 생긴다.
  // system.md 6절 "열면 포커스는 안으로"·8절 "종이 글쓰기 저절로 포커스": 글쓰기가 닫힌 시즌 모양으로 바뀐 뒤에도 포커스가 글쓰기 안에 있고,
  // Tab 한 번 뒤에도 안에 남는다(누른 "남기기"·"저장"이 없어져 포커스가 뒤 화면이나 body로 빠지지 않는다). 어느 요소인지는 보지 않는다
  for (const w of [
    { id: "private_save", question: Q3, body: B3, head: "save" },
    { id: "visible_edit", question: Q1, body: B1, head: "leave" },
  ] as const) {
    test(`focus_stays_inside_the_writer_after_a_season_closed_refusal_of_the_${w.id}`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [openYearEnd()] });
      await chooseAction(page, w.question, ROW_EDIT);
      await expect(paper(page)).toHaveValue(w.body);
      await expectReallyVisible(paper(page));
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        a.season(yearEnd().title).is_closed = true; // 다른 기기에서 시즌 주인이 닫았다
        return undefined; // 기본 동작(#426 계약 ⑤b): 409 season_closed
      });
      await paper(page).fill(NEW_TEXT);
      // 12-22 #691 Q3-691c A: 다이어리 고치기의 알약은 보이는 답도 "저장"
      await saveButton(page).click();
      await expect(anyStatusText(page).first()).toBeVisible();
      await expect(paper(page)).toHaveValue(w.body);
      await expect(paper(page)).not.toBeEditable();
      await expectFocusStaysInsideWriter(page);
    });
  }
});

test.describe("season closed while editing in the diary shows the body now on the server (#426)", () => {
  // requirements/diary.md 분기표 3 "연 채 시즌이 닫힘"·flows 3절 "글쓰기를 연 사이 시즌이 닫힘": 409 season_closed 뒤 목록을 다시 불러오고,
  // 글쓰기는 읽기 전용 + 서버의 지금 본문. 다른 기기가 본문을 바꾼 뒤 닫아서 서버 본문 ≠ 처음 연 본문 ≠ 쓰던 글이다(QA 2차 #426)
  const ELSEWHERE = "다른 기기에서 고친 새 본문";
  for (const w of [
    {
      id: "save_of_a_private_answer",
      question: Q3,
      body: B3,
      head: "save",
      done: TOAST_SAVED_PRIVATE,
    },
    {
      id: "edit_of_a_visible_answer",
      question: Q1,
      body: B1,
      head: "leave",
      done: TOAST_EDITED,
    },
  ] as const) {
    test(`season_closed_after_another_device_changed_the_body_refuses_the_${w.id}_and_shows_the_new_server_body_read_only`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [openYearEnd()] });
      await chooseAction(page, w.question, ROW_EDIT);
      await expect(paper(page)).toHaveValue(w.body);
      const before = diaryCalls(api);
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        // 다른 기기에서 내가 본문을 바꾸고, 시즌 주인이 닫았다
        a.answer(w.question).body = ELSEWHERE;
        a.season(yearEnd().title).is_closed = true;
        return undefined; // 기본 동작(#426 계약 ⑤b): 409 season_closed
      });
      await paper(page).fill(NEW_TEXT);
      // 12-22 #691 Q3-691c A: 다이어리 고치기의 알약은 보이는 답도 "저장"
      await saveButton(page).click();
      await expect(anyStatusText(page).first()).toBeVisible();
      expect(await toast(page, w.done).count(), "성공 토스트 없음").toBe(0);
      expect(lastPatchSent(api)).toEqual({
        status: 409,
        error: "season_closed",
      });
      await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
      await expectReadOnlyDiaryWriter(page, ELSEWHERE);
      await expect(paper(page), "처음 연 본문이 아니다").not.toHaveValue(
        w.body,
      );
      await expect(paper(page), "쓰던 글이 아니다").not.toHaveValue(NEW_TEXT);
      api.off("PATCH /answers/{answer_id}");
      await page.waitForTimeout(800);
      expect(patchCalls(api), "다시 보내지 않는다").toHaveLength(1);
      expect(api.answer(w.question).body).toBe(ELSEWHERE);
    });
  }

  for (const w of [
    { id: "save_of_a_private_answer", question: Q3, body: B3, head: "save" },
    { id: "edit_of_a_visible_answer", question: Q1, body: B1, head: "leave" },
  ] as const) {
    test(`season_closed_refusal_of_the_${w.id}_turns_the_writer_read_only_even_if_reloading_the_diary_fails`, async ({
      page,
    }) => {
      // 409 season_closed는 그 자체로 시즌이 닫혔다는 답이다. 목록 다시 받기가 실패해도 글쓰기가 고칠 수 있는 채로 남지 않는다.
      // 입력칸 값은 보지 않는다(다시 받지 못해 서버의 지금 본문을 모른다. README "#426 QA 2차 뒤 모호한 점" 8)
      const api = await openDiary(page, { seasons: [openYearEnd()] });
      await chooseAction(page, w.question, ROW_EDIT);
      await expect(paper(page)).toHaveValue(w.body);
      const before = diaryCalls(api);
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        a.season(yearEnd().title).is_closed = true; // 다른 기기에서 시즌 주인이 닫았다
        a.on("GET /me/diary", () => ({
          status: 500,
          body: { error: "internal" },
        })); // 다시 받기만 실패한다
        return undefined; // 기본 동작(#426 계약 ⑤b): 409 season_closed
      });
      await paper(page).fill(NEW_TEXT);
      // 12-22 #691 Q3-691c A: 다이어리 고치기의 알약은 보이는 답도 "저장"
      await saveButton(page).click();
      await expect(anyStatusText(page).first()).toBeVisible();
      expect(lastPatchSent(api)).toEqual({
        status: 409,
        error: "season_closed",
      });
      await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
      await expect(paper(page)).toBeVisible();
      await expect(paper(page), "입력칸 읽기 전용").not.toBeEditable();
      await expect(saveButton(page)).toHaveCount(0);
      await expect(leaveButton(page)).toHaveCount(0);
      api.off("PATCH /answers/{answer_id}");
      await page.waitForTimeout(800);
      expect(patchCalls(api), "다시 보내지 않는다").toHaveLength(1);
      expect(api.answer(w.question).body).toBe(w.body);
    });
  }
});
