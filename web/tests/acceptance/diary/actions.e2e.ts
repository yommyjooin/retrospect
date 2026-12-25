// 다이어리 답 ⋯ → 답 동작 메뉴(분기표. #483: ⋯ 옆 작은 메뉴, 확인은 가운데 작은 창), 나만 보기(확인 시트 → PATCH is_private true → "이제 나만 봐요"), 다시 남기기(확인 없이 → "다시 남겼어요"),
// 지우기(확인 시트 → DELETE → 답 빠짐, 마지막 답이면 묶음 빠짐), 고치기(같은 종이 글쓰기 → PATCH body → 다이어리 + "고쳐 남겼어요",
// 나만 보는 답은 머리 "저장" → "나만 보기로 저장했어요").
// 명세: requirements/diary.md 화면 순서 7–9·분기표 1·2·"지우기", design/current/diary-more.md 4-1·4-3·4-4·4-6·4-9–4-11·5-1–5-6·5-9·6-4·
// "상태별 규칙"·"문구", flows 3절 "나만 보기와 다시 남기기"(문구), contracts/answers.md PATCH·DELETE, contracts/diary.md "화면이 셀 수 있는 것".
// #480 #483(12-16): 내 답은 시즌 안 화면(/diary/{시즌 id})에 있다. 그 시즌 마지막 답을 지우면 시즌 목록 화면으로 간다(flows 11절 "빈 상태·로딩·오류").
import { expect, test, type Page } from "@playwright/test";
import type { FakeApi } from "./fake-api";
import {
  B1,
  B3,
  BB1,
  BG1,
  BS1,
  DELETE_CONFIRM,
  DELETE_LINE,
  DIARY_PATH,
  KEEP,
  PRIVATE_CONFIRM,
  PRIVATE_DESC_AFTER,
  PRIVATE_DESC_BEFORE,
  PRIVATE_TAG,
  PRIVATE_TITLE,
  Q1,
  Q2,
  Q3,
  QB1,
  QB2,
  QB3,
  QG1,
  QS1,
  QS2,
  ROW_DELETE,
  ROW_EDIT,
  ROW_LEAVE_AGAIN,
  ROW_PRIVATE,
  TOAST_DELETED,
  TOAST_EDITED,
  TOAST_LEAVE_AGAIN,
  TOAST_PRIVATE,
  TOAST_SAVED_PRIVATE,
  T_BOOK,
  T_GONE,
  T_SOLO,
  T_YEAR_END,
  actionMenu,
  actionRows,
  actionsButton,
  book,
  chooseAction,
  cover,
  deleteSheet,
  diaryAnswer,
  expandAll,
  gone,
  menuRow,
  oldActionSheet,
  lastPatch,
  leaveButton,
  openActions,
  openDiary,
  paper,
  privateSheet,
  saveButton,
  seasonPathOf,
  solo,
  toast,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEW_TEXT = "실 고르는 데만 한 시간";

const patchCalls = (api: FakeApi) => api.callsTo("PATCH /answers/{answer_id}");
const deleteCalls = (api: FakeApi) =>
  api.callsTo("DELETE /answers/{answer_id}");

async function rowsOf(page: Page, question: string): Promise<string[]> {
  const sheet = await openActions(page, question);
  const rows = await actionRows(sheet);
  await page.keyboard.press("Escape");
  await expect(actionMenu(page)).toHaveCount(0);
  return rows;
}

test.describe("action menu rows (branch table)", () => {
  test("before_reveal_visible_answer_offers_edit_make_private_delete", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    expect(await rowsOf(page, Q1)).toEqual([ROW_EDIT, ROW_PRIVATE, ROW_DELETE]);
  });

  test("private_answer_offers_edit_leave_again_delete", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    expect(await rowsOf(page, Q3)).toEqual([
      ROW_EDIT,
      ROW_LEAVE_AGAIN,
      ROW_DELETE,
    ]);
  });

  test("solo_season_answers_offer_only_edit_and_delete", async ({ page }) => {
    await openDiary(page, { seasons: [solo()] });
    expect(await rowsOf(page, QS1)).toEqual([ROW_EDIT, ROW_DELETE]);
    // 링크 시즌 때 나만 보기로 둔 답도 혼자 시즌에서는 같다(Q0-169g (b) B)
    expect(await rowsOf(page, QS2)).toEqual([ROW_EDIT, ROW_DELETE]);
  });

  test("deleted_season_answers_offer_only_delete", async ({ page }) => {
    await openDiary(page, {
      seasons: [
        gone([
          { question: QG1, body: BG1 },
          { question: QS1, body: BS1, private: true },
        ]),
      ],
    });
    expect(await rowsOf(page, QG1)).toEqual([ROW_DELETE]);
    expect(await rowsOf(page, QS1)).toEqual([ROW_DELETE]);
  });

  test("after_reveal_answer_with_another_visible_answer_offers_edit_make_private_delete", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [book()] });
    expect(await rowsOf(page, QB1)).toEqual([
      ROW_EDIT,
      ROW_PRIVATE,
      ROW_DELETE,
    ]);
  });

  test("after_reveal_last_visible_answer_keeps_the_same_rows", async ({
    page,
  }) => {
    // 막힐 때 모양 B: 줄은 그대로 두고 누르면 토스트(6-1). 흐린 줄을 두지 않는다
    await openDiary(page, {
      seasons: [
        book([
          { question: QB1, body: BB1 },
          { question: QB2, body: B3, private: true },
        ]),
      ],
    });
    expect(await rowsOf(page, QB1)).toEqual([
      ROW_EDIT,
      ROW_PRIVATE,
      ROW_DELETE,
    ]);
    const menu = await openActions(page, QB1);
    for (const row of [ROW_EDIT, ROW_PRIVATE, ROW_DELETE]) {
      await expect(menuRow(menu, row)).toBeEnabled();
    }
  });

  test("action_menu_closes_with_escape_returning_focus_to_the_more_button_and_no_action_sheet_opens", async ({
    page,
  }) => {
    // #483 acceptance-change: 앞 판 action_sheet_names_the_answer_and_closes_with_escape_returning_focus_to_the_more_button.
    // 작은 메뉴에는 "이 답" 제목과 질문 글이 없다(action-menu-1216.md 안 ①). 동작 시트(dialog "이 답")는 열리지 않는다
    await openDiary(page, { seasons: [yearEnd()] });
    await openActions(page, Q1);
    await expect(oldActionSheet(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
    await expect(actionsButton(diaryAnswer(page, Q1))).toBeFocused();
  });
});

test.describe("make private", () => {
  test("before_reveal_confirm_sheet_uses_flow3_words_and_two_buttons", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q1, ROW_PRIVATE);
    const sheet = privateSheet(page);
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(PRIVATE_TITLE, { exact: true })).toBeVisible();
    await expect(
      sheet.getByText(PRIVATE_DESC_BEFORE, { exact: true }),
    ).toBeVisible();
    await expect(sheet.getByText(PRIVATE_DESC_AFTER)).toHaveCount(0);
    await expect(
      sheet.getByRole("button", { name: PRIVATE_CONFIRM, exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: KEEP, exact: true }),
    ).toBeVisible();
  });

  test("after_reveal_confirm_sheet_uses_the_after_reveal_sentence", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [book()] });
    await chooseAction(page, QB1, ROW_PRIVATE);
    const sheet = privateSheet(page);
    await expect(
      sheet.getByText(PRIVATE_DESC_AFTER, { exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByText(PRIVATE_DESC_BEFORE, { exact: true }),
    ).toHaveCount(0);
  });

  test("confirm_sends_patch_is_private_true_then_toast_and_only_me_tag", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    const id = api.answer(Q1).id;
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    expect(patchCalls(api)).toHaveLength(1);
    expect(patchCalls(api)[0]?.path).toBe(`/answers/${id}`);
    const body = lastPatch(api);
    expect(body["is_private"]).toBe(true);
    if ("body" in body) expect(body["body"]).toBe(B1);
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, T_YEAR_END));
  });

  test("keep_as_is_closes_without_any_request", async ({ page }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: KEEP, exact: true })
      .click();
    await expect(privateSheet(page)).toHaveCount(0);
    expect(patchCalls(api)).toHaveLength(0);
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
  });
});

test.describe("leave again", () => {
  test("leave_again_sends_patch_is_private_false_without_a_confirm_sheet_then_toast", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    const id = api.answer(Q3).id;
    await chooseAction(page, Q3, ROW_LEAVE_AGAIN);
    await expect(toast(page, TOAST_LEAVE_AGAIN)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(deleteSheet(page)).toHaveCount(0);
    await expect(actionMenu(page)).toHaveCount(0);
    expect(patchCalls(api)).toHaveLength(1);
    expect(patchCalls(api)[0]?.path).toBe(`/answers/${id}`);
    expect(lastPatch(api)["is_private"]).toBe(false);
    await expect(
      diaryAnswer(page, Q3).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
    await expect(diaryAnswer(page, Q3)).toContainText(B3);
  });
});

test.describe("delete", () => {
  test("delete_confirm_sheet_has_title_line_red_delete_and_keep", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q2, ROW_DELETE);
    const sheet = deleteSheet(page);
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(DELETE_LINE, { exact: true })).toBeVisible();
    await expect(sheet.getByText(/함께한 사람에서도 빠져요/)).toHaveCount(0);
    await expect(
      sheet.getByRole("button", { name: DELETE_CONFIRM, exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: KEEP, exact: true }),
    ).toBeVisible();
  });

  test("confirm_delete_sends_delete_removes_the_answer_and_shows_toast", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    const id = api.answer(Q2).id;
    await chooseAction(page, Q2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(deleteSheet(page)).toHaveCount(0);
    expect(deleteCalls(api).map((c) => c.path)).toEqual([`/answers/${id}`]);
    await expect(diaryAnswer(page, Q2)).toHaveCount(0);
    await expect(diaryAnswer(page, Q1)).toBeVisible();
    // 남은 답이 있으면 시즌 안 화면에 머문다
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, T_YEAR_END));
  });

  test("keep_as_is_on_delete_sends_nothing", async ({ page }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: KEEP, exact: true })
      .click();
    await expect(deleteSheet(page)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(0);
    await expect(diaryAnswer(page, Q2)).toBeVisible();
  });

  test("before_reveal_private_only_bundle_deleting_the_last_answer_uses_the_plain_line_and_the_bundle_goes_away", async ({
    page,
  }) => {
    // 12-15 #420: 공개 전 마지막 답 확인 문장은 필요 없어졌다(요구사항 diary.md). 링크 시즌에서 그 시즌 마지막 답을 지우는 일은
    // 나만 보는 답만 있는 사람(배포 전 데이터)에게만 생기고, 그 사람은 이미 함께한 사람이 아니다
    const api = await openDiary(page, {
      seasons: [yearEnd([{ question: Q3, body: B3, private: true }]), book()],
    });
    await chooseAction(page, Q3, ROW_DELETE);
    const sheet = deleteSheet(page);
    await expect(sheet.getByText(DELETE_LINE, { exact: true })).toBeVisible();
    // 옛 "공개 전 마지막 답" 확인 문장(12-15 #420 뒤 없음)이 나오지 않는다
    await expect(sheet.getByText(/함께한 사람에서도 빠져요/)).toHaveCount(0);
    await sheet
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    // 그 시즌의 마지막 답: 시즌 목록 화면으로 가고 그 줄은 없다(flows 11절 "빈 상태·로딩·오류")
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expect(cover(page, T_BOOK)).toBeVisible();
    await expect(cover(page, T_YEAR_END)).toHaveCount(0);
    await expect(diaryAnswer(page, Q3)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
  });

  test("private_answer_can_be_deleted_after_reveal_with_the_normal_confirm", async ({
    page,
  }) => {
    const api = await openDiary(page, {
      seasons: [
        book([
          { question: QB1, body: BB1 },
          { question: QB2, body: B3, private: true },
        ]),
      ],
    });
    await chooseAction(page, QB2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect(diaryAnswer(page, QB2)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
  });

  test("after_reveal_link_season_deleting_the_only_answer_left_which_is_private_uses_the_plain_line", async ({
    page,
  }) => {
    // 공개 전 마지막 답 문장은 공개 전에만 든다. 공개 후 나만 보는 답만 남은 묶음은 보통 문장(QA 12-11)
    const api = await openDiary(
      page,
      {
        seasons: [
          yearEnd(),
          book([{ question: QB2, body: B3, private: true }]),
        ],
      },
      T_BOOK,
    );
    await chooseAction(page, QB2, ROW_DELETE);
    const sheet = deleteSheet(page);
    await expect(sheet.getByText(DELETE_LINE, { exact: true })).toBeVisible();
    // 옛 "공개 전 마지막 답" 확인 문장(12-15 #420 뒤 없음)이 나오지 않는다
    await expect(sheet.getByText(/함께한 사람에서도 빠져요/)).toHaveCount(0);
    await sheet
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    await expect(cover(page, T_BOOK)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
  });

  test("solo_season_last_answer_after_reveal_opens_the_normal_delete_confirm", async ({
    page,
  }) => {
    // 혼자 시즌에는 마지막 보이는 답 규칙이 없다(6-4, Q0-169k 정함)
    const api = await openDiary(page, {
      seasons: [
        {
          ...solo([{ question: QS1, body: BS1 }]),
          revealAt: "2026-12-01T19:00:00+09:00",
        },
        book(),
      ],
    });
    await chooseAction(page, QS1, ROW_DELETE);
    await expect(deleteSheet(page)).toBeVisible();
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(diaryAnswer(page, QS1)).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expect(cover(page, T_SOLO)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
  });

  test("deleted_season_last_answer_opens_the_normal_delete_confirm_and_the_bundle_goes_away", async ({
    page,
  }) => {
    // 지운 시즌에는 마지막 보이는 답 규칙이 들지 않는다(C-176a)
    const api = await openDiary(page, { seasons: [yearEnd(), gone()] }, T_GONE);
    await chooseAction(page, QG1, ROW_DELETE);
    await expect(deleteSheet(page)).toBeVisible();
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_DELETED)).toBeVisible();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    await expandAll(page);
    await expect(cover(page, T_GONE)).toHaveCount(0);
    expect(deleteCalls(api)).toHaveLength(1);
  });
});

test.describe("edit", () => {
  test("edit_opens_the_paper_writer_with_the_body_and_the_save_pill_from_the_start_and_save_sends_patch_body_then_returns_to_diary", async ({
    page,
  }) => {
    // #691 acceptance-change: 앞 판 edit_opens_the_paper_writer_with_the_body_and_leave_sends_patch_body_then_returns_to_diary("남기기").
    // 12-22 Q3-691c A: 다이어리 ⋯ "고치기"로 연 글쓰기는 처음부터 알약 "저장"(보이는 답도)
    const api = await openDiary(page, { seasons: [yearEnd()] });
    const id = api.answer(Q1).id;
    await chooseAction(page, Q1, ROW_EDIT);
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(B1);
    await expect(page.getByText(Q1).first()).toBeVisible();
    await expect(saveButton(page), "바뀐 글이 없어도 처음부터").toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
    // 글쓰기 안만 센다: 글쓰기 뒤(inert) 다이어리 카드의 ⋯는 이 줄의 대상이 아니다
    await expect(
      page
        .getByRole("dialog")
        .filter({ has: paper(page) })
        .getByRole("button", { name: "이 답에 할 수 있는 것", exact: true }),
      "다이어리 글쓰기 머리에는 ⋯가 없다",
    ).toHaveCount(0);
    await paper(page).fill(NEW_TEXT);
    await saveButton(page).click();
    await expect(toast(page, TOAST_EDITED)).toBeVisible();
    await expect(paper(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, T_YEAR_END));
    expect(patchCalls(api).map((c) => c.path)).toEqual([`/answers/${id}`]);
    const body = lastPatch(api);
    expect(body["body"]).toBe(NEW_TEXT);
    expect(
      body["is_private"] === undefined || body["is_private"] === false,
    ).toBe(true);
    await expect(diaryAnswer(page, Q1)).toContainText(NEW_TEXT);
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
  });

  test("editing_a_private_answer_has_save_head_and_keeps_it_private", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q3, ROW_EDIT);
    await expect(paper(page)).toHaveValue(B3);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
    await paper(page).fill(NEW_TEXT);
    await saveButton(page).click();
    await expect(toast(page, TOAST_SAVED_PRIVATE)).toBeVisible();
    await expect(paper(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, T_YEAR_END));
    const body = lastPatch(api);
    expect(body["body"]).toBe(NEW_TEXT);
    expect(
      body["is_private"] === undefined || body["is_private"] === true,
    ).toBe(true);
    expect(api.answer(Q3).is_private).toBe(true);
    await expect(diaryAnswer(page, Q3)).toContainText(NEW_TEXT);
    await expect(
      diaryAnswer(page, Q3).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
  });

  test("after_reveal_last_visible_answer_can_still_be_edited", async ({
    page,
  }) => {
    const api = await openDiary(page, {
      seasons: [book([{ question: QB3, body: B3, phase: "after_reveal" }])],
    });
    await chooseAction(page, QB3, ROW_EDIT);
    await paper(page).fill(NEW_TEXT);
    await saveButton(page).click();
    await expect(toast(page, TOAST_EDITED)).toBeVisible();
    expect(lastPatch(api)["body"]).toBe(NEW_TEXT);
  });

  test("edit_failure_keeps_the_writer_open_with_the_text", async ({ page }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    api.on("PATCH /answers/{answer_id}", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await chooseAction(page, Q1, ROW_EDIT);
    await paper(page).fill(NEW_TEXT);
    await saveButton(page).click();
    await expect.poll(() => patchCalls(api).length).toBe(1);
    await page.waitForTimeout(500);
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(NEW_TEXT);
    await expect(toast(page, TOAST_EDITED)).toHaveCount(0);
  });
});
