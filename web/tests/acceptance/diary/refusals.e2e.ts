// 막힘과 실패: 공개 후 마지막 보이는 답의 나만 보기·지우기는 시트 없이 토스트 한 문장(화면이 센다),
// 서버 409 last_visible_answer → 시트 닫고 같은 토스트 + 목록 다시 불러오기, 409 solo_season·season_deleted·404(다른 기기) → 토스트 + 다시 불러오기,
// 나만 보기·지우기 일반 실패(503·끊김) → 시트에 머묾 + 한 문장, 다시 누르면 다시 보냄. 다시 남기기 실패 → 토스트.
// 명세: contracts/diary.md "화면이 셀 수 있는 것", contracts/answers.md PATCH 검사 순서 ⑤⑥⑦·DELETE ③·hide_problem,
// requirements/diary.md "공개 후 마지막 보이는 답"·"막힐 때 모양"(B 정함 12-10 #207 10)·분기표 3·"빈 상태·로딩·오류",
// design/current/diary-more.md 5-4·5-10·6-1·6-3·4-14·"상태별 규칙"·"문구".
import { expect, test } from "@playwright/test";
import type { FakeApi } from "./fake-api";
import {
  B1,
  B3,
  BB1,
  BB2,
  DELETED_TAG,
  DELETE_CONFIRM,
  DELETE_FAILED,
  LAST_VISIBLE,
  LEAVE_AGAIN_FAILED,
  PRIVATE_CONFIRM,
  PRIVATE_FAILED,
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
  TOAST_LEAVE_AGAIN,
  TOAST_PRIVATE,
  T_YEAR_END,
  actionRows,
  anyStatusText,
  book,
  chooseAction,
  deleteSheet,
  diaryAnswer,
  openActions,
  openDiary,
  privateSheet,
  toast,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const patchCalls = (api: FakeApi) => api.callsTo("PATCH /answers/{answer_id}");
const deleteCalls = (api: FakeApi) =>
  api.callsTo("DELETE /answers/{answer_id}");
const diaryCalls = (api: FakeApi) => api.callsTo("GET /me/diary").length;

/** 공개 후 링크 시즌: 보이는 답 하나(QB1) + 나만 보는 답 하나(QB2) */
const lastVisibleBook = () =>
  book([
    { question: QB1, body: BB1 },
    { question: QB2, body: BB2, private: true },
  ]);
/** 공개 후 링크 시즌: 보이는 답 둘(QB1, QB3) */
const twoVisibleBook = () =>
  book([
    { question: QB1, body: BB1 },
    { question: QB3, body: B3, phase: "after_reveal" },
  ]);

test.describe("last visible answer after reveal (screen counts)", () => {
  test("make_private_on_the_last_visible_answer_shows_one_toast_without_a_sheet_or_request", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [lastVisibleBook()] });
    await chooseAction(page, QB1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(0);
    await expect(
      diaryAnswer(page, QB1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
  });

  test("delete_on_the_last_visible_answer_shows_one_toast_without_a_sheet_or_request", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [lastVisibleBook()] });
    await chooseAction(page, QB1, ROW_DELETE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(deleteCalls(api)).toHaveLength(0);
    await expect(diaryAnswer(page, QB1)).toBeVisible();
  });

  test("the_toast_has_no_numbers", async ({ page }) => {
    await openDiary(page, { seasons: [lastVisibleBook()] });
    await chooseAction(page, QB1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    expect(await toast(page, LAST_VISIBLE).innerText()).not.toMatch(
      /[0-9]|하나 남았/,
    );
  });

  test("with_two_visible_answers_make_private_opens_the_confirm_sheet", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [twoVisibleBook()] });
    await chooseAction(page, QB1, ROW_PRIVATE);
    await expect(privateSheet(page)).toBeVisible();
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
  });

  test("before_reveal_the_only_visible_answer_can_still_be_made_private", async ({
    page,
  }) => {
    // 공개 전에는 마지막 보이는 답 규칙이 없다(diary.md 분기표 1 아래)
    const api = await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: B1 },
          { question: Q3, body: B3, private: true },
        ]),
      ],
    });
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    expect(patchCalls(api)).toHaveLength(1);
  });
});

test.describe("server refusals", () => {
  test("server_last_visible_refusal_on_make_private_closes_the_sheet_shows_the_toast_and_reloads", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisibleBook()] });
    // 다른 기기에서 QB3을 먼저 나만 보기로 바꿨다(Q0-169h)
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.answer(QB3).is_private = true;
      return { status: 409, body: { error: "last_visible_answer" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, QB1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(
      diaryAnswer(page, QB3).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
    await expect(
      diaryAnswer(page, QB1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
  });

  test("server_last_visible_refusal_on_delete_closes_the_sheet_shows_the_toast_and_reloads", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisibleBook()] });
    api.on("DELETE /answers/{answer_id}", (_c, a) => {
      a.answer(QB3).is_private = true;
      return { status: 409, body: { error: "last_visible_answer" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, QB1, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(diaryAnswer(page, QB1)).toBeVisible();
    await expect(toast(page, TOAST_DELETED)).toHaveCount(0);
  });

  test("solo_season_refusal_closes_the_sheet_shows_a_toast_and_reloads_without_make_private", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    // 연 채로 시즌 주인이 혼자 시즌으로 바꿨다(분기표 3)
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(T_YEAR_END).is_solo = true;
      return { status: 409, body: { error: "solo_season" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(anyStatusText(page).first()).toBeVisible();
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    // 다시 불러온 목록에서는 혼자 시즌: 표시 없음, 나만 보기 줄 없음
    await expect(page.getByText(PRIVATE_TAG, { exact: true })).toHaveCount(0);
    const sheet = await openActions(page, Q1);
    expect(await actionRows(sheet)).toEqual([ROW_EDIT, ROW_DELETE]);
  });

  test("season_deleted_refusal_on_leave_again_shows_a_toast_and_reloads_as_deleted_season", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(T_YEAR_END).is_deleted = true;
      return { status: 409, body: { error: "season_deleted" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, Q3, ROW_LEAVE_AGAIN);
    await expect(anyStatusText(page).first()).toBeVisible();
    await expect(toast(page, TOAST_LEAVE_AGAIN)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(page.getByText(DELETED_TAG, { exact: true })).toBeVisible();
    const sheet = await openActions(page, Q1);
    expect(await actionRows(sheet)).toEqual([ROW_DELETE]);
  });

  test("answer_gone_on_another_device_closes_the_delete_sheet_shows_a_toast_and_reloads", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    api.on("DELETE /answers/{answer_id}", (_c, a) => {
      const s = a.season(T_YEAR_END);
      s.answers.splice(s.answers.indexOf(a.answer(Q2)), 1);
      return { status: 404, body: { error: "not_found" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, Q2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(deleteSheet(page)).toHaveCount(0);
    await expect(anyStatusText(page).first()).toBeVisible();
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(diaryAnswer(page, Q2)).toHaveCount(0);
    await expect(diaryAnswer(page, Q1)).toBeVisible();
  });
});

test.describe("plain failures stay in the sheet", () => {
  test("make_private_failure_stays_in_the_sheet_with_one_sentence_and_resends_on_press", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    let failed = false;
    api.on("PATCH /answers/{answer_id}", () => {
      if (failed) return undefined;
      failed = true;
      return { status: 503, body: { error: "unavailable" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, Q1, ROW_PRIVATE);
    const sheet = privateSheet(page);
    await sheet
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(sheet.getByText(PRIVATE_FAILED)).toBeVisible();
    await expect(sheet).toBeVisible();
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
    expect(patchCalls(api)).toHaveLength(1);
    expect(diaryCalls(api)).toBe(before);
    await sheet
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    expect(patchCalls(api)).toHaveLength(2);
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
  });

  test("delete_network_drop_stays_in_the_sheet_with_one_sentence_and_resends_on_press", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    let failed = false;
    api.on("DELETE /answers/{answer_id}", () => {
      if (failed) return undefined;
      failed = true;
      return { status: 0, abort: true };
    });
    await chooseAction(page, Q2, ROW_DELETE);
    const sheet = deleteSheet(page);
    await sheet
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(sheet.getByText(DELETE_FAILED)).toBeVisible();
    await expect(sheet).toBeVisible();
    await expect(diaryAnswer(page, Q2)).toBeVisible();
    await sheet
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(diaryAnswer(page, Q2)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(2);
  });

  test("delete_server_error_stays_in_the_sheet", async ({ page }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    api.on("DELETE /answers/{answer_id}", () => ({
      status: 500,
      body: { error: "unavailable" },
    }));
    await chooseAction(page, Q2, ROW_DELETE);
    const sheet = deleteSheet(page);
    await sheet
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(sheet.getByText(DELETE_FAILED)).toBeVisible();
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
  });

  test("leave_again_failure_shows_a_toast_and_keeps_the_only_me_tag", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    api.on("PATCH /answers/{answer_id}", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await chooseAction(page, Q3, ROW_LEAVE_AGAIN);
    await expect(
      page.getByRole("status").filter({ hasText: LEAVE_AGAIN_FAILED }),
    ).toBeVisible();
    await expect(toast(page, TOAST_LEAVE_AGAIN)).toHaveCount(0);
    await expect(
      diaryAnswer(page, Q3).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
    expect(patchCalls(api)).toHaveLength(1);
  });
});
