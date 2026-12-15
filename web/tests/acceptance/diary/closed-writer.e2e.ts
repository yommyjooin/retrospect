// 다이어리 "고치기"로 연 글쓰기: 닫힌 시즌의 나만 보는 답에는 "다시 남기기" 링크가 없다, 질문 보관·지움 거절 뒤 닫으면 목록을 다시 불러온다(이슈 #397, #385 후속).
// 명세(PM 판단 12-15, 이슈 #397 댓글):
// 1. 닫힌 시즌의 나만 보는 답 글쓰기는 아래 줄의 " · 다시 남기기" 링크를 숨기고 "나만 보는 답이에요"는 남긴다. 흐린 링크는 두지 않는다.
//    열린 시즌의 나만 보는 답은 지금처럼 링크가 있다. 근거: flows 00 67줄(닫힌 시즌에서 안 되는 것: 다시 남기기), 시안 diary-more 4-13,
//    flows 03 76·90줄(나만 보는 답 글쓰기 아래 줄), 혼자 시즌의 숨김 선례(Q0-169g), answers 계약 ⑤b(닫힌 시즌의 is_private: false는 409 season_closed).
// 2. 글쓰기에서 409 question_archived·question_deleted 거절을 받은 뒤 글쓰기를 닫으면 GET /me/diary를 다시 불러 질문 상태 표시를 맞춘다.
//    거절을 받지 않고 닫으면 다시 부르지 않는다. 근거: README 가정 4(서버 거절 뒤 다시 불러오기), flows 03 97·117줄, answers 계약 ⑤a.
// 다른 기기의 바뀜은 덮는 함수 안에서 가짜 서버 상태만 바꾸고, 거절 코드는 #353 계약을 따르는 가짜 API가 정한다(README 가정 6).
import { expect, test, type Page } from "@playwright/test";
import type { FakeApi, QuestionState, SeedSeason } from "./fake-api";
import {
  ARCHIVED_Q_TAG,
  B1,
  B3,
  CREATED_DEC9,
  DELETED_Q_TAG,
  DIARY_PATH,
  PRIVATE_TAG,
  Q1,
  Q3,
  QUESTION_GONE_LINE,
  REVEAL_BOOK,
  ROW_EDIT,
  TOAST_SAVED_PRIVATE,
  buttonOrLink,
  chooseAction,
  diaryAnswer,
  lastPatch,
  lastPatchSent,
  leaveButton,
  openDiary,
  paper,
  saveButton,
  toast,
  visibleText,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEW_TEXT = "실 고르는 데만 한 시간";
/** flows 03 76·90줄 "나만 보는 답이에요 · 다시 남기기"의 앞 글 */
const PRIVATE_LINE = "나만 보는 답이에요";
const LEAVE_AGAIN = "다시 남기기";
/** 고치기 글쓰기의 닫기(flows 03 14줄 "고치기면 '고치지 않고 닫기'") */
const CLOSE_WRITER = "고치지 않고 닫기";

const leaveAgainLink = (p: Page) => buttonOrLink(p, LEAVE_AGAIN);
const closeWriter = (p: Page) => buttonOrLink(p, CLOSE_WRITER);
const diaryCalls = (api: FakeApi) => api.callsTo("GET /me/diary").length;
const tagIn = (page: Page, question: string, tag: string) =>
  diaryAnswer(page, question).getByText(tag, { exact: true });

/** 닫힌 링크 시즌(closed-save.e2e.ts와 같은 모양): QC1 보이는 답, QC2 나만 보는 답 */
const T_CLOSED = "겨울 뜨개 모임";
const REVEAL_CLOSED = "2026-12-24T19:00:00+09:00";
const QC1 = "올겨울 처음 뜬 것은?";
const QC2 = "뜨개 모임에서 가장 많이 한 이야기는?";
const BC1 = "엄지만 다른 색인 벙어리장갑";
const BC2 = "실 가게 할인 소식";

const closedSeason = (revealed: boolean): SeedSeason => ({
  title: T_CLOSED,
  revealAt: revealed ? REVEAL_BOOK : REVEAL_CLOSED,
  closed: true,
  deleted: false,
  answers: [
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

/** 열린 공개 전 링크 시즌: Q1 보이는 답, Q3 나만 보는 답(모두 보이는 질문) */
const openYearEnd = (): SeedSeason => ({
  ...yearEnd([
    { question: Q1, body: B1, questionState: "visible" },
    { question: Q3, body: B3, private: true, questionState: "visible" },
  ]),
  closed: false,
});

const PHASES = [
  { id: "before_reveal", revealed: false },
  { id: "after_reveal", revealed: true },
] as const;

/** 고치기로 글쓰기를 열고 본문이 채워질 때까지 */
async function openWriter(
  page: Page,
  question: string,
  body: string,
): Promise<void> {
  await chooseAction(page, question, ROW_EDIT);
  await expect(paper(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(body);
}

test.describe("closed season private answer writer has no leave again link (#397 1)", () => {
  for (const ph of PHASES) {
    test(`closed_season_private_answer_writer_keeps_the_private_line_without_the_leave_again_link_${ph.id}`, async ({
      page,
    }) => {
      const api = await openDiary(page, {
        seasons: [closedSeason(ph.revealed)],
      });
      await openWriter(page, QC2, BC2);
      await expect(saveButton(page)).toBeVisible();
      await expect(
        page.getByText(PRIVATE_LINE, { exact: false }).first(),
      ).toBeVisible();
      // 링크도, 꺼진 링크도, 글자만 남은 "다시 남기기"도 없다(PM 판단: 흐린 링크는 두지 않는다)
      await expect(leaveAgainLink(page)).toHaveCount(0);
      await expect(page.getByText(LEAVE_AGAIN)).toHaveCount(0);
      // 링크를 숨긴 뒤 가운뎃점이 혼자 남지 않는다
      expect(await visibleText(page)).not.toMatch(
        new RegExp(`${PRIVATE_LINE}\\s*·`),
      );
      // 글쓰기를 연 것만으로는 아무것도 보내지 않는다
      expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
    });
  }

  test("closed_season_private_answer_writer_still_saves_without_is_private_false", async ({
    page,
  }) => {
    // 링크가 없어도 "저장"은 그대로다(시안 4-13 고치기 = 머리 "저장")
    const api = await openDiary(page, { seasons: [closedSeason(false)] });
    await openWriter(page, QC2, BC2);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await paper(page).fill(NEW_TEXT);
    await saveButton(page).click();
    await expect(toast(page, TOAST_SAVED_PRIVATE)).toBeVisible();
    expect(lastPatch(api)["is_private"]).not.toBe(false);
    expect(lastPatchSent(api)).toEqual({ status: 200 });
    expect(api.answer(QC2).is_private).toBe(true);
  });

  test("open_season_private_answer_writer_still_shows_the_leave_again_link", async ({
    page,
  }) => {
    // 반례: 열린 시즌의 나만 보는 답은 지금처럼 아래 줄 "나만 보는 답이에요 · 다시 남기기"
    await openDiary(page, { seasons: [openYearEnd()] });
    await openWriter(page, Q3, B3);
    await expect(saveButton(page)).toBeVisible();
    await expect(
      page.getByText(PRIVATE_LINE, { exact: false }).first(),
    ).toBeVisible();
    await expect(leaveAgainLink(page)).toHaveCount(1);
    await expect(leaveAgainLink(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toBeEnabled();
  });

  test("open_season_private_answer_leave_again_link_still_sends_is_private_false", async ({
    page,
  }) => {
    // 반례: 열린 시즌의 링크는 눌러도 거절되지 않는다(⑤b는 닫힌 시즌만)
    const api = await openDiary(page, { seasons: [openYearEnd()] });
    await openWriter(page, Q3, B3);
    await leaveAgainLink(page).click();
    await expect
      .poll(() => api.callsTo("PATCH /answers/{answer_id}").length)
      .toBe(1);
    expect(lastPatch(api)["is_private"]).toBe(false);
    expect(lastPatchSent(api)).toEqual({ status: 200 });
    expect(api.answer(Q3).is_private).toBe(false);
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
    tag: ARCHIVED_Q_TAG,
    head: "leave",
  },
  {
    id: "deleted_save_of_a_private_answer",
    seasons: () => [openYearEnd()],
    question: Q3,
    body: B3,
    state: "deleted" as QuestionState,
    error: "question_deleted",
    tag: DELETED_Q_TAG,
    head: "save",
  },
  {
    id: "archived_save_of_a_private_answer_in_a_closed_season",
    seasons: () => [closedSeason(false)],
    question: QC2,
    body: BC2,
    state: "archived" as QuestionState,
    error: "question_archived",
    tag: ARCHIVED_Q_TAG,
    head: "save",
  },
] as const;

test.describe("closing the writer after a question gone refusal reloads the diary (#397 2)", () => {
  for (const w of WRITER_CASES) {
    test(`closing_the_writer_after_${w.id}_refusal_reloads_the_diary_once_and_shows_the_question_mark`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: w.seasons() });
      await expect(tagIn(page, w.question, w.tag)).toHaveCount(0);
      await openWriter(page, w.question, w.body);
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        a.answer(w.question).question_state = w.state; // 다른 기기에서 시즌 주인이 보관·지웠다
        return undefined; // 기본 동작(#353 계약 ⑤a)
      });
      await paper(page).fill(NEW_TEXT);
      await (w.head === "leave" ? leaveButton(page) : saveButton(page)).click();
      await expect(page.getByText(QUESTION_GONE_LINE).first()).toBeVisible();
      expect(lastPatchSent(api)).toEqual({ status: 409, error: w.error });
      api.off("PATCH /answers/{answer_id}");
      // 거절 직후에 늦게 오는 요청까지 기다린 뒤 센다(글쓰기에 머무는 동안의 다시 불러오기는 보지 않는다. README #385 모호한 점 1)
      await page.waitForTimeout(800);
      const before = diaryCalls(api);
      await closeWriter(page).click();
      await expect(paper(page)).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
      // 닫으면 한 번 더 부른다
      await expect.poll(() => diaryCalls(api)).toBe(before + 1);
      // 다시 불러온 목록에만 있는 표시: 다시 부르지 않으면 보이지 않는다
      await expect(tagIn(page, w.question, w.tag)).toBeVisible();
      // 거절 뒤 답은 그대로다(flows 03 117줄)
      await expect(diaryAnswer(page, w.question)).toContainText(w.body);
      await expect(diaryAnswer(page, w.question)).not.toContainText(NEW_TEXT);
      // 한 번뿐이다
      await page.waitForTimeout(800);
      expect(diaryCalls(api)).toBe(before + 1);
    });
  }

  test("closing_the_writer_after_a_refusal_keeps_the_private_mark_next_to_the_question_mark", async ({
    page,
  }) => {
    // 나만 보는 답의 거절 뒤 다시 불러온 목록: "나만 보는 답"과 질문 상태 표시가 함께 붙는다(#360 README 표)
    const api = await openDiary(page, { seasons: [openYearEnd()] });
    await openWriter(page, Q3, B3);
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.answer(Q3).question_state = "archived";
      return undefined;
    });
    await paper(page).fill(NEW_TEXT);
    await saveButton(page).click();
    await expect(page.getByText(QUESTION_GONE_LINE).first()).toBeVisible();
    expect(lastPatchSent(api)).toEqual({
      status: 409,
      error: "question_archived",
    });
    api.off("PATCH /answers/{answer_id}");
    await closeWriter(page).click();
    await expect(paper(page)).toHaveCount(0);
    await expect(tagIn(page, Q3, ARCHIVED_Q_TAG)).toBeVisible();
    await expect(tagIn(page, Q3, PRIVATE_TAG)).toBeVisible();
  });

  /** 한 페이지 안에서: 거절 뒤 닫기(다시 부름) → 다른 답의 글쓰기를 거절 없이 닫기(다시 부르지 않음). 거절 표시는 닫을 때 꺼진다 */
  const AFTER_REFUSAL = [
    {
      id: "archived",
      first: { question: Q1, body: B1, head: "leave" },
      second: { question: Q3, body: B3 },
      state: "archived" as QuestionState,
      error: "question_archived",
      tag: ARCHIVED_Q_TAG,
    },
    {
      id: "deleted",
      first: { question: Q3, body: B3, head: "save" },
      second: { question: Q1, body: B1 },
      state: "deleted" as QuestionState,
      error: "question_deleted",
      tag: DELETED_Q_TAG,
    },
  ] as const;

  for (const c of AFTER_REFUSAL) {
    test(`after_a_${c.id}_refusal_and_close_closing_another_writer_without_a_refusal_does_not_reload_again`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [openYearEnd()] });
      // ① 글쓰기에서 거절을 받는다
      await openWriter(page, c.first.question, c.first.body);
      api.on("PATCH /answers/{answer_id}", (_c, a) => {
        a.answer(c.first.question).question_state = c.state;
        return undefined; // 기본 동작(#353 계약 ⑤a)
      });
      await paper(page).fill(NEW_TEXT);
      await (c.first.head === "leave"
        ? leaveButton(page)
        : saveButton(page)
      ).click();
      await expect(page.getByText(QUESTION_GONE_LINE).first()).toBeVisible();
      expect(lastPatchSent(api)).toEqual({ status: 409, error: c.error });
      api.off("PATCH /answers/{answer_id}");
      await page.waitForTimeout(800);
      // ② 닫으면 정확히 한 번 더 부른다
      const before = diaryCalls(api);
      await closeWriter(page).click();
      await expect(paper(page)).toHaveCount(0);
      await expect.poll(() => diaryCalls(api)).toBe(before + 1);
      await expect(tagIn(page, c.first.question, c.tag)).toBeVisible();
      await page.waitForTimeout(800);
      const afterFirst = diaryCalls(api);
      expect(afterFirst).toBe(before + 1);
      // ③ 다른 답의 글쓰기를 열고 거절 없이 ④ 닫는다: 다시 부르지 않는다
      await openWriter(page, c.second.question, c.second.body);
      await page.waitForTimeout(500);
      await closeWriter(page).click();
      await expect(paper(page)).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
      await page.waitForTimeout(1_200);
      expect(diaryCalls(api)).toBe(afterFirst);
      expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(1);
    });
  }

  test("closing_the_writer_without_a_refusal_does_not_reload_the_diary", async ({
    page,
  }) => {
    // 반례: 거절을 받지 않고 닫으면 다시 부르지 않는다. 다른 기기에서 질문을 보관했어도 목록은 그대로다
    const api = await openDiary(page, { seasons: [openYearEnd()] });
    await openWriter(page, Q1, B1);
    await paper(page).fill(NEW_TEXT);
    api.answer(Q1).question_state = "archived"; // 다른 기기의 바뀜(이 화면은 모른다)
    await page.waitForTimeout(500);
    const before = diaryCalls(api);
    await closeWriter(page).click();
    await expect(paper(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expect(diaryAnswer(page, Q1)).toBeVisible();
    await page.waitForTimeout(1_200);
    expect(diaryCalls(api)).toBe(before);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
    await expect(tagIn(page, Q1, ARCHIVED_Q_TAG)).toHaveCount(0);
  });

  test("closing_the_private_writer_of_a_closed_season_without_a_refusal_does_not_reload_the_diary", async ({
    page,
  }) => {
    // 반례: 닫힌 시즌 나만 보는 답 글쓰기도 거절 없이 닫으면 다시 부르지 않는다
    const api = await openDiary(page, { seasons: [closedSeason(false)] });
    await openWriter(page, QC2, BC2);
    await page.waitForTimeout(500);
    const before = diaryCalls(api);
    await closeWriter(page).click();
    await expect(paper(page)).toHaveCount(0);
    await expect(diaryAnswer(page, QC2)).toBeVisible();
    await page.waitForTimeout(1_200);
    expect(diaryCalls(api)).toBe(before);
  });
});
