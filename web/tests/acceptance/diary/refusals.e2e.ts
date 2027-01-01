// 막힘과 실패: 마지막 보이는 답의 나만 보기·지우기는 공개 전후 시트 없이 토스트 한 문장(화면이 센다, 12-15 #420),
// 서버 409 last_visible_answer → 시트 닫고 같은 토스트 + 목록 다시 불러오기, 409 solo_season·season_deleted·404(다른 기기) → 토스트 + 다시 불러오기,
// 나만 보기·지우기 일반 실패(503·끊김) → 시트에 머묾 + 한 문장, 다시 누르면 다시 보냄. 다시 남기기 실패 → 토스트.
// 명세: contracts/diary.md "화면이 셀 수 있는 것", contracts/answers.md PATCH 검사 순서 ⑤⑥⑦·DELETE ③·hide_problem,
// requirements/diary.md "공개 후 마지막 보이는 답"·"막힐 때 모양"(B 정함 12-10 #207 10)·분기표 3·"빈 상태·로딩·오류",
// design/current/diary-more.md 5-4·5-10·6-1·6-3·4-14·"상태별 규칙"·"문구".
// #480 #483(12-16): 시즌 안 화면에서 본다. "다시 불러오기"는 시즌 안 화면의 다시 부름(flows 11절 "다시 부르기"), 동작은 ⋯ 옆 작은 메뉴.
import { expect, test } from "@playwright/test";
import type { FakeApi } from "./fake-api";
import {
  B1,
  B2,
  B3,
  BS1,
  OLD_LAST_VISIBLE,
  QS1,
  TOAST_EDITED,
  lastPatch,
  saveButton,
  paper,
  solo,
  BB1,
  BB2,
  DELETED_TAG,
  DELETE_CONFIRM,
  DELETE_FAILED,
  DELETE_UNSURE,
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
  menuRow,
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
const EDITED = "뜨개 가게 2층 작업대, 창가 자리";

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
});

/** 공개 전 링크 시즌: 보이는 답 하나(Q1) + 나만 보는 답 하나(Q3) */
const lastVisibleYearEnd = () =>
  yearEnd([
    { question: Q1, body: B1 },
    { question: Q3, body: B3, private: true },
  ]);
/** 공개 전 링크 시즌: 보이는 답 둘(Q1, Q2) */
const twoVisibleYearEnd = () =>
  yearEnd([
    { question: Q1, body: B1 },
    { question: Q2, body: B2 },
  ]);

// 12-15 #420 Q0-420a B: 마지막 보이는 답 규칙은 공개 전에도 같다(contracts/diary.md "마지막 보이는 답"은 revealed와 상관없다).
// 전의 "공개 전에는 규칙 없음"(before_reveal_the_only_visible_answer_can_still_be_made_private)을 덮는다.
test.describe("last visible answer before reveal (12-15 #420)", () => {
  test("before_reveal_make_private_on_the_last_visible_answer_shows_one_toast_without_a_sheet_or_request", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [lastVisibleYearEnd()] });
    await chooseAction(page, Q1, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(0);
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
  });

  test("before_reveal_delete_on_the_last_visible_answer_shows_one_toast_without_a_sheet_or_request", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [lastVisibleYearEnd()] });
    await chooseAction(page, Q1, ROW_DELETE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(deleteCalls(api)).toHaveLength(0);
    await expect(diaryAnswer(page, Q1)).toBeVisible();
    await expect(toast(page, TOAST_DELETED)).toHaveCount(0);
  });

  test("before_reveal_the_toast_is_the_same_sentence_and_has_no_numbers_or_old_words", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [lastVisibleYearEnd()] });
    await chooseAction(page, Q1, ROW_DELETE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    const text = await toast(page, LAST_VISIBLE).innerText();
    expect(text).not.toMatch(/[0-9]|하나 남았/);
    expect(text).not.toMatch(OLD_LAST_VISIBLE);
  });

  test("before_reveal_the_last_visible_answer_keeps_edit_make_private_and_delete_rows", async ({
    page,
  }) => {
    // 막힐 때 모양 B: 줄은 그대로 두고 누르면 토스트. 흐린 줄을 두지 않는다
    await openDiary(page, { seasons: [lastVisibleYearEnd()] });
    const menu = await openActions(page, Q1);
    expect(await actionRows(menu)).toEqual([ROW_EDIT, ROW_PRIVATE, ROW_DELETE]);
    for (const row of [ROW_PRIVATE, ROW_DELETE]) {
      await expect(menuRow(menu, row)).toBeEnabled();
      await expect(menuRow(menu, row)).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
  });

  test("before_reveal_the_last_visible_answer_can_still_be_edited", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [lastVisibleYearEnd()] });
    await chooseAction(page, Q1, ROW_EDIT);
    await paper(page).fill(EDITED);
    // 12-22 #691 Q3-691c A: 다이어리 고치기의 알약은 "저장"
    await saveButton(page).click();
    await expect(toast(page, TOAST_EDITED)).toBeVisible();
    expect(lastPatch(api)["body"]).toBe(EDITED);
    expect(lastPatch(api)["is_private"]).not.toBe(true);
    await expect(diaryAnswer(page, Q1)).toContainText(EDITED);
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
  });

  test("before_reveal_with_two_visible_answers_one_can_be_made_private_and_then_the_other_is_refused", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisibleYearEnd()] });
    await chooseAction(page, Q1, ROW_PRIVATE);
    await expect(privateSheet(page)).toBeVisible();
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
    expect(patchCalls(api)).toHaveLength(1);
    // 남은 Q2가 마지막 보이는 답: 나만 보기·지우기 모두 토스트, 요청 없음
    await chooseAction(page, Q2, ROW_PRIVATE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await chooseAction(page, Q2, ROW_DELETE);
    await expect(deleteSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchCalls(api)).toHaveLength(1);
    expect(deleteCalls(api)).toHaveLength(0);
  });

  test("before_reveal_with_two_visible_answers_one_can_be_deleted_and_then_the_other_is_refused", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisibleYearEnd()] });
    await chooseAction(page, Q2, ROW_DELETE);
    await expect(deleteSheet(page)).toBeVisible();
    await expect(
      deleteSheet(page).getByText(/함께한 사람에서도 빠져요/),
    ).toHaveCount(0);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(diaryAnswer(page, Q2)).toHaveCount(0);
    await chooseAction(page, Q1, ROW_DELETE);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(deleteCalls(api)).toHaveLength(1);
    await expect(diaryAnswer(page, Q1)).toBeVisible();
  });

  test("before_reveal_a_private_answer_next_to_the_last_visible_answer_can_still_be_deleted", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [lastVisibleYearEnd()] });
    await chooseAction(page, Q3, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(diaryAnswer(page, Q3)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
  });

  test("before_reveal_solo_season_last_answer_can_be_deleted_with_the_plain_confirm", async ({
    page,
  }) => {
    // 혼자 시즌에는 규칙이 들지 않는다(12-10 대표 결정 9, 공개 전후)
    const api = await openDiary(page, {
      seasons: [solo([{ question: QS1, body: BS1 }])],
    });
    await chooseAction(page, QS1, ROW_DELETE);
    const sheet = deleteSheet(page);
    await expect(sheet).toBeVisible();
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
    await expect(sheet.getByText(/함께한 사람에서도 빠져요/)).toHaveCount(0);
    await sheet
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(diaryAnswer(page, QS1)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
  });

  test("before_reveal_server_last_visible_refusal_on_make_private_closes_the_sheet_shows_the_toast_and_reloads", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisibleYearEnd()] });
    // 다른 기기에서 Q2를 먼저 나만 보기로 바꿨다(Q0-169h, 공개 전에도)
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.answer(Q2).is_private = true;
      return { status: 409, body: { error: "last_visible_answer" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(
      diaryAnswer(page, Q2).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
  });

  test("before_reveal_server_last_visible_refusal_on_delete_closes_the_sheet_shows_the_toast_and_reloads", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisibleYearEnd()] });
    api.on("DELETE /answers/{answer_id}", (_c, a) => {
      a.answer(Q2).is_private = true;
      return { status: 409, body: { error: "last_visible_answer" } };
    });
    const before = diaryCalls(api);
    await chooseAction(page, Q1, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api)).toBeGreaterThan(before);
    await expect(diaryAnswer(page, Q1)).toBeVisible();
    await expect(toast(page, TOAST_DELETED)).toHaveCount(0);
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
    // 12-26 #454 W-454f acceptance-change: 응답을 받지 못했다. 앞 판은 5xx와 같은 문장
    await expect(sheet.getByText(DELETE_UNSURE)).toBeVisible();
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
