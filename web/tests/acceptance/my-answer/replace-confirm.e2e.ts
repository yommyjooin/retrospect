// #458 Q3-458b(12-17 대표 "2로 하고, 문구는 바꾸기."): 바꿔 남기기 확인 시트.
// [불러와 고치기]로 연 고치기(불러온 고치기)에서 본문을 보내는 모든 누름은 이 시트의 확인을 거친 뒤에만 PATCH를 보낸다.
// 명세: docs/design/flows/03-answer.md "바꿔 남기기 확인 시트"(항목 표, "어느 누름이 이 시트를 거치나" 표, 보낼 때마다 묻는다),
// "planner 판단: 새로고침"(A 불러옴 표시를 되살린다), "planner 판단: 나만 보기"(A 두 시트를 차례로), 경계 표
// (새로고침, 시트가 열린 채 새로고침, 탭 닫기, 마지막 보이는 답, 네트워크 끊김, 공개 후), "절대 일어나지 않는다".
// 요구사항 docs/product/requirements/my-answer-read-edit.md "임시 저장된 글". 문구 docs/content/my-answer-read-edit-copy.md 14·15.
// 모양 design/current/my-answer-479.md 7절(처음 포커스 "계속 고치기", 닫기 ×·Esc·뒤로 = "계속 고치기").
// 계약: contracts/answers.md PATCH {"body"?, "is_private"?}. 새 계약 없음.
// 테스트하지 않는 것: 시트 가림막 누름(공개 이름 없음, README 모호한 점 4). 확인 뒤 401·404·409는 replace-confirm-401.e2e.ts(#506).
import { expect, test, type Page } from "@playwright/test";
import fc from "fast-check";
import { q as qBefore, type FakeApi as BeforeApi } from "../flow-02/fake-api";
import { openSheet, openYard, questionSheet } from "../flow-02/helpers";
import {
  BODY,
  ME,
  SEEN_AT,
  q as qAfter,
  standardSeeds,
} from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openAfterYard,
  outsiderTree,
  writeChip,
} from "../flow-03/helpers";
import { installReadSheetApi } from "../read-sheet-login/helpers";
import {
  LAST_VISIBLE,
  REPLACE_SUB,
  alreadyBand,
  alreadyLink,
  appendText,
  browserBack,
  closeEdit,
  closeTabAndOpenNew,
  deviceHas,
  discardSheet,
  escInWriter,
  expectChanged,
  expectEditMode,
  expectReadMode,
  expectTempRow,
  leaveAgainIn,
  leaveIn,
  makeTempSaved,
  mineRow,
  paper,
  patches,
  phoneLoginFromLeave,
  privateConfirmSheet,
  replaceKeep,
  replaceLeave,
  replaceSave,
  replaceSheet,
  replaceSheetLeaveAgain,
  replaceSheetPrivateAnswer,
  replaceSheetVisibleAnswer,
  saveIn,
  tempLoad,
  tapToEdit,
  tempRegion,
  toPrivateIn,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const EXISTING = "다른 기기에서 먼저 남긴 목도리 이야기";
const WRITTEN = "이 기기에서 방금 쓴 털장갑 이야기";
const TAIL = " 그리고 눈사람";

const mineQ0 = (api: BeforeApi) =>
  api.mine.find((a) => a.question_id === qBefore(0).id);

/** 임시 저장된 글을 만들고 "남긴 답 보기" → 내 답 읽기 → [불러와 고치기] → 불러온 고치기 */
async function loadedEdit(
  page: Page,
  o: { existingPrivate?: boolean; otherVisible?: boolean } = {},
): Promise<BeforeApi> {
  const api = await makeTempSaved(page, {
    written: WRITTEN,
    existing: EXISTING,
    ...o,
  });
  await alreadyLink(page).click();
  await expectReadMode(page, EXISTING);
  await expectTempRow(page, WRITTEN);
  await tempLoad(page).click();
  // 불러온 고치기는 처음부터 알약 "저장", ⋯ 없음(03 #691 10, Q3-691a B)
  await expectChanged(page, WRITTEN);
  return api;
}

/**
 * 시트가 바꿔 남기기 확인 시트다(12-22 #691): 보이는 답은 제목 14a "…저장할까요?", 나만 보는 답은 15a, 둘 다 버튼 "저장"·"계속 고치기".
 * 나만 보는 답의 아래 줄 "다시 남기기"(o.leaveAgain)는 누른 링크의 동사대로 앞 판 14a "…남길까요?"와 버튼 "남기기".
 * 보조 줄 14b, 처음 포커스 "계속 고치기".
 */
async function expectReplaceSheet(
  page: Page,
  o: { privateAnswer?: boolean; leaveAgain?: boolean } = {},
): Promise<void> {
  const sheet = o.leaveAgain
    ? replaceSheetLeaveAgain(page)
    : o.privateAnswer
      ? replaceSheetPrivateAnswer(page)
      : replaceSheetVisibleAnswer(page);
  await expect(sheet, "바꿔 남기기 확인 시트").toBeVisible();
  await expect(sheet.getByText(REPLACE_SUB, { exact: false })).toBeVisible();
  if (o.leaveAgain) {
    await expect(
      replaceLeave(page),
      '"다시 남기기" 길: "남기기"',
    ).toBeVisible();
    await expect(replaceSave(page)).toHaveCount(0);
  } else {
    await expect(replaceSave(page), '"저장"(Q3-691a B)').toBeVisible();
    await expect(replaceLeave(page)).toHaveCount(0);
  }
  await expect(replaceKeep(page), '처음 포커스 "계속 고치기"').toBeFocused();
}

/** 시트를 닫는 방법 넷(모두 "계속 고치기"와 같다) */
type Cancel = "keep_button" | "esc" | "sheet_close" | "back";
async function cancelReplace(page: Page, how: Cancel): Promise<void> {
  if (how === "keep_button") await replaceKeep(page).click();
  else if (how === "esc") await page.keyboard.press("Escape");
  else if (how === "sheet_close")
    await replaceSheet(page)
      .getByRole("button", { name: "닫기", exact: true })
      .click();
  else await browserBack(page);
  await expect(replaceSheet(page)).toHaveCount(0);
}

/** 불러온 고치기에 머문다: 글쓰기 열림, 글 그대로, 쓸 수 있음, 입력칸 포커스, 고치기 모양 */
async function expectStillLoadedEdit(page: Page, text: string): Promise<void> {
  await page.waitForTimeout(400);
  await expect(writer(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expect(paper(page), "입력칸에 포커스").toBeFocused();
  await expect(closeEdit(page)).toBeVisible();
  await expect(saveIn(page), "불러온 고치기의 알약 그대로").toBeVisible();
}

test.describe('save in loaded edit asks first (03 바꿔 남기기 확인 시트, 문구 14, #691 "저장")', () => {
  test("loaded_edit_save_opens_the_replace_sheet_before_any_request_even_without_changes", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await saveIn(page).click();
    await expectReplaceSheet(page);
    await page.waitForTimeout(500);
    expect(patches(api), "시트가 열린 동안 PATCH 없음").toHaveLength(0);
    expect(mineQ0(api)?.body).toBe(EXISTING);
  });

  test("loaded_edit_save_after_changing_the_text_also_opens_the_replace_sheet", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await appendText(page, TAIL);
    await saveIn(page).click();
    await expectReplaceSheet(page);
    expect(patches(api)).toHaveLength(0);
  });

  test("replace_sheet_save_patches_the_loaded_text_stays_on_the_question_sheet_and_clears_the_temp_saved_text", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await appendText(page, TAIL);
    await saveIn(page).click();
    await expectReplaceSheet(page);
    await replaceSave(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    // 12-24 #737 F4: 글쓰기만 닫히고 질문 시트에 머문다(앞 판: 마당)
    await expect(questionSheet(page), "질문 시트에 머문다").toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    const b = sent[0]?.body as Record<string, unknown>;
    expect(b["body"], "PATCH {body}").toBe(`${WRITTEN}${TAIL}`);
    if ("is_private" in b) expect(b["is_private"]).toBe(false);
    expect(mineQ0(api)?.body).toBe(`${WRITTEN}${TAIL}`);
    expect(mineQ0(api)?.id, "같은 답을 고쳤다(새 답 아님)").toBe(
      sent[0]?.path.split("/").at(-1),
    );
    // 임시 저장된 글과 고치기 저장분을 지운다. 줄이 다시 보이지 않는다
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await mineRow(page, qBefore(0)).click();
    await expectReadMode(page, `${WRITTEN}${TAIL}`);
    await expect(tempRegion(page)).toHaveCount(0);
    await tapToEdit(page);
    await expectEditMode(page, `${WRITTEN}${TAIL}`);
  });

  for (const how of ["keep_button", "esc", "sheet_close", "back"] as const) {
    test(`replace_sheet_${how}_sends_nothing_stays_in_loaded_edit_and_the_next_save_asks_again`, async ({
      page,
    }) => {
      const api = await loadedEdit(page);
      await appendText(page, TAIL);
      await saveIn(page).click();
      await expectReplaceSheet(page);
      await cancelReplace(page, how);
      await expectStillLoadedEdit(page, `${WRITTEN}${TAIL}`);
      expect(patches(api)).toHaveLength(0);
      // 불러온 고치기에 머무니 다시 "저장"도 묻는다
      await saveIn(page).click();
      await expectReplaceSheet(page);
      expect(patches(api)).toHaveLength(0);
      expect(mineQ0(api)?.body).toBe(EXISTING);
    });
  }

  test("property_any_sequence_of_edits_and_cancelled_leaves_never_patches", async ({
    page,
  }) => {
    // 성질: 불러온 고치기에서 글을 고치고 "저장" → 시트를 어떻게 닫든(계속 고치기·Esc·닫기 ×) PATCH는 0이다
    const api = await loadedEdit(page);
    const step = fc.record({
      add: fc.constantFrom("", "a", "눈", " ."),
      cancel: fc.constantFrom<Cancel>("keep_button", "esc", "sheet_close"),
    });
    await fc.assert(
      fc.asyncProperty(
        fc.array(step, { minLength: 1, maxLength: 3 }),
        async (steps) => {
          for (const s of steps) {
            if (s.add) await appendText(page, s.add);
            await saveIn(page).click();
            await expect(replaceSheet(page)).toBeVisible();
            await cancelReplace(page, s.cancel);
            await expect(writer(page)).toBeVisible();
            expect(patches(api)).toHaveLength(0);
          }
        },
      ),
      { numRuns: 3 },
    );
    expect(mineQ0(api)?.body).toBe(EXISTING);
  });

  test("private_existing_answer_loaded_edit_save_opens_the_private_replace_sheet_and_keeps_it_private", async ({
    page,
  }) => {
    const api = await loadedEdit(page, { existingPrivate: true });
    await saveIn(page).click();
    await expectReplaceSheet(page, { privateAnswer: true });
    expect(patches(api)).toHaveLength(0);
    await replaceSave(page).click();
    await expect(writer(page)).toHaveCount(0);
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    const b = sent[0]?.body as Record<string, unknown>;
    expect(b["body"]).toBe(WRITTEN);
    if ("is_private" in b) expect(b["is_private"]).toBe(true);
    expect(mineQ0(api)?.is_private, "나만 보는 채로").toBe(true);
    expect(mineQ0(api)?.body).toBe(WRITTEN);
  });
});

test.describe("make private and leave again in loaded edit (03 planner 판단: 나만 보기)", () => {
  test("loaded_edit_make_private_goes_through_the_replace_sheet_then_the_private_sheet_and_sends_body_and_is_private_true", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await toPrivateIn(page).click();
    await expectReplaceSheet(page);
    await expect(
      privateConfirmSheet(page),
      "나만 보기 시트는 아직 열리지 않는다",
    ).toHaveCount(0);
    await replaceSave(page).click();
    await expect(privateConfirmSheet(page)).toBeVisible();
    expect(
      patches(api),
      "두 시트를 모두 확인하기 전에는 PATCH 없음",
    ).toHaveLength(0);
    await privateConfirmSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toastExactly(page, "이제 나만 봐요")).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ body: WRITTEN, is_private: true });
    expect(mineQ0(api)?.body).toBe(WRITTEN);
    expect(mineQ0(api)?.is_private).toBe(true);
  });

  test("loaded_edit_make_private_keep_editing_on_the_replace_sheet_never_opens_the_private_sheet", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await toPrivateIn(page).click();
    await expectReplaceSheet(page);
    await replaceKeep(page).click();
    await expect(replaceSheet(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    await expect(privateConfirmSheet(page)).toHaveCount(0);
    await expectStillLoadedEdit(page, WRITTEN);
    expect(patches(api)).toHaveLength(0);
  });

  test("loaded_edit_make_private_cancelled_on_the_private_sheet_sends_nothing", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await toPrivateIn(page).click();
    await replaceSave(page).click();
    await expect(privateConfirmSheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(privateConfirmSheet(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(
      patches(api),
      "나만 보기 시트를 확인하지 않으면 보내지 않는다",
    ).toHaveLength(0);
    expect(mineQ0(api)?.body).toBe(EXISTING);
    expect(mineQ0(api)?.is_private).toBe(false);
  });

  test("loaded_edit_make_private_on_the_last_visible_answer_shows_only_the_toast", async ({
    page,
  }) => {
    // 03 경계 "불러온 고치기 × 마지막 보이는 답 × 나만 보기로 바꾸기": 토스트만, 시트 없음, 보내지 않음
    const api = await loadedEdit(page, { otherVisible: false });
    await toPrivateIn(page).click();
    await expect(toastExactly(page, LAST_VISIBLE)).toBeVisible();
    await expect(replaceSheet(page)).toHaveCount(0);
    await expect(privateConfirmSheet(page)).toHaveCount(0);
    expect(patches(api)).toHaveLength(0);
    await expect(paper(page)).toHaveValue(WRITTEN);
  });

  test("private_existing_answer_loaded_edit_leave_again_goes_through_the_replace_sheet_and_sends_body_and_is_private_false", async ({
    page,
  }) => {
    // "다시 남기기"는 보이는 답으로 남기 때문에 14a 꼴. 12-22 #691 뒤 이 길의 동사는 누른 링크와 같은 "남기기"(앞 판 14a "…남길까요?")
    const api = await loadedEdit(page, { existingPrivate: true });
    await leaveAgainIn(page).click();
    await expectReplaceSheet(page, { leaveAgain: true });
    expect(patches(api)).toHaveLength(0);
    await replaceLeave(page).click();
    await expect.poll(() => patches(api).length).toBe(1);
    expect(patches(api)[0]?.body).toEqual({
      body: WRITTEN,
      is_private: false,
    });
    expect(mineQ0(api)?.is_private).toBe(false);
    expect(mineQ0(api)?.body).toBe(WRITTEN);
  });

  test("private_existing_answer_loaded_edit_leave_again_cancelled_sends_nothing", async ({
    page,
  }) => {
    const api = await loadedEdit(page, { existingPrivate: true });
    await leaveAgainIn(page).click();
    await expectReplaceSheet(page, { leaveAgain: true });
    await cancelReplace(page, "esc");
    await page.waitForTimeout(400);
    expect(patches(api)).toHaveLength(0);
    expect(mineQ0(api)?.is_private).toBe(true);
  });
});

test.describe("plain edit never asks (03 글 칸을 눌러 연 고치기, 12-17 대표, #691)", () => {
  /** 임시 저장된 글이 있는 채 글 칸을 눌러 연 고치기(불러옴 표시 없음) */
  async function plainEdit(
    page: Page,
    o: { existingPrivate?: boolean } = {},
  ): Promise<BeforeApi> {
    const api = await makeTempSaved(page, {
      written: WRITTEN,
      existing: EXISTING,
      ...o,
    });
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    await tapToEdit(page);
    await expectEditMode(page, EXISTING);
    return api;
  }

  test("plain_edit_save_sends_without_the_replace_sheet", async ({ page }) => {
    const api = await plainEdit(page);
    await appendText(page, TAIL);
    await saveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(replaceSheet(page)).toHaveCount(0);
    expect(patches(api)).toHaveLength(1);
    expect(await deviceHas(page, WRITTEN), "임시 저장된 글은 그대로").toBe(
      true,
    );
  });

  test("plain_edit_make_private_opens_the_private_sheet_directly", async ({
    page,
  }) => {
    const api = await plainEdit(page);
    await toPrivateIn(page).click();
    await expect(privateConfirmSheet(page)).toBeVisible();
    await expect(replaceSheet(page)).toHaveCount(0);
    await privateConfirmSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toastExactly(page, "이제 나만 봐요")).toBeVisible();
    expect(patches(api)).toHaveLength(1);
    expect(mineQ0(api)?.body, "서버 본문(임시 저장된 글 아님)").toBe(EXISTING);
  });

  test("plain_edit_private_save_sends_without_the_replace_sheet", async ({
    page,
  }) => {
    const api = await plainEdit(page, { existingPrivate: true });
    await appendText(page, TAIL);
    await saveIn(page).click();
    await expect(writer(page)).toHaveCount(0);
    await expect(replaceSheet(page)).toHaveCount(0);
    expect(patches(api)).toHaveLength(1);
    expect(mineQ0(api)?.body).toBe(`${EXISTING}${TAIL}`);
  });

  test("plain_edit_leave_again_sends_without_the_replace_sheet", async ({
    page,
  }) => {
    const api = await plainEdit(page, { existingPrivate: true });
    await leaveAgainIn(page).click();
    await expect.poll(() => patches(api).length).toBe(1);
    await expect(replaceSheet(page)).toHaveCount(0);
    expect(mineQ0(api)?.is_private).toBe(false);
    expect(mineQ0(api)?.body).toBe(EXISTING);
  });
});

test.describe("reload, tab close and failure in loaded edit (03 planner 판단: 새로고침, 경계 표)", () => {
  test("reload_in_loaded_edit_reopens_loaded_edit_and_save_still_asks", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await appendText(page, TAIL);
    await page.waitForTimeout(1_200);
    await page.reload();
    await expect(writer(page)).toBeVisible();
    await expect(paper(page), "고치던 글").toHaveValue(`${WRITTEN}${TAIL}`);
    await expect(closeEdit(page), "고치기 모양").toBeVisible();
    await saveIn(page).click();
    await expectReplaceSheet(page);
    expect(patches(api), "새로고침 뒤에도 확인 없이 PATCH 없음").toHaveLength(
      0,
    );
    await replaceSave(page).click();
    await expect.poll(() => patches(api).length).toBe(1);
    expect((patches(api)[0]?.body as { body?: unknown }).body).toBe(
      `${WRITTEN}${TAIL}`,
    );
  });

  test("reload_in_loaded_edit_then_make_private_still_goes_through_the_replace_sheet", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await page.waitForTimeout(1_200);
    await page.reload();
    await expect(paper(page)).toHaveValue(WRITTEN);
    await toPrivateIn(page).click();
    await expectReplaceSheet(page);
    await expect(privateConfirmSheet(page)).toHaveCount(0);
    expect(patches(api)).toHaveLength(0);
  });

  test("reload_with_the_replace_sheet_open_reopens_loaded_edit_without_the_sheet_and_sends_nothing", async ({
    page,
  }) => {
    const api = await loadedEdit(page);
    await appendText(page, TAIL);
    await page.waitForTimeout(1_200);
    await saveIn(page).click();
    await expectReplaceSheet(page);
    await page.reload();
    await expect(writer(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(`${WRITTEN}${TAIL}`);
    await page.waitForTimeout(500);
    await expect(replaceSheet(page), "시트는 닫힌 채").toHaveCount(0);
    expect(patches(api)).toHaveLength(0);
    await saveIn(page).click();
    await expectReplaceSheet(page);
    expect(patches(api)).toHaveLength(0);
  });

  for (const fail of ["server_error", "network_down"] as const) {
    test(`after_confirm_a_failed_patch_${fail}_stays_in_loaded_edit_and_the_next_save_asks_again`, async ({
      page,
    }) => {
      const api = await loadedEdit(page);
      let failNext = true;
      api.on("PATCH /answers/{answer_id}", () => {
        if (!failNext) return undefined;
        failNext = false;
        return fail === "server_error"
          ? { status: 500, body: { error: "internal" } }
          : { status: 0, abort: true };
      });
      await appendText(page, TAIL);
      await saveIn(page).click();
      await expectReplaceSheet(page);
      await replaceSave(page).click();
      await expect.poll(() => patches(api).length).toBe(1);
      await expect(replaceSheet(page)).toHaveCount(0);
      await expect(writer(page), "고치기에 머문다").toBeVisible();
      await expect(paper(page), "글 그대로").toHaveValue(`${WRITTEN}${TAIL}`);
      await expect(closeEdit(page)).toBeVisible();
      expect(mineQ0(api)?.body).toBe(EXISTING);
      // 다시 "저장"은 다시 묻는다
      await saveIn(page).click();
      await expectReplaceSheet(page);
      expect(patches(api), "확인 전에는 다시 보내지 않는다").toHaveLength(1);
      await replaceSave(page).click();
      await expect.poll(() => patches(api).length).toBe(2);
      await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
      expect(mineQ0(api)?.body).toBe(`${WRITTEN}${TAIL}`);
    });
  }

  test("closing_the_tab_in_loaded_edit_then_my_answer_shows_read_mode_with_the_row_and_no_load_mark", async ({
    page,
  }) => {
    // 03 경계 "불러온 고치기 중 탭 닫기 → 다음에 '내 답'": 읽기(서버 본문) + 임시 저장 줄, 불러옴 표시는 지운다
    const api = await loadedEdit(page);
    await appendText(page, TAIL);
    const next = await closeTabAndOpenNew(page, api);
    await openYard(next);
    await openSheet(next);
    await mineRow(next, qBefore(0)).click();
    await expectReadMode(next, EXISTING);
    await expectTempRow(next, WRITTEN);
    // 글 칸을 눌러 연 고치기: 서버 본문, 불러옴 표시 없음 → 묻지 않고 보낸다
    await tapToEdit(next);
    await expectEditMode(next, EXISTING);
    await appendText(next, " 끝");
    await saveIn(next).click();
    await expect(toastExactly(next, "고쳐 남겼어요")).toBeVisible();
    await expect(replaceSheet(next)).toHaveCount(0);
    expect(patches(api)).toHaveLength(1);
    expect(mineQ0(api)?.body).toBe(`${EXISTING} 끝`);
    expect(await deviceHas(next, WRITTEN), "임시 저장된 글은 남는다").toBe(
      true,
    );
  });

  test("esc_in_loaded_edit_asks_the_discard_sheet_not_the_replace_sheet", async ({
    page,
  }) => {
    // 나가기는 나가기 확인 시트(03 "불러온 고치기 × 나가기"). 바꿔 남기기 확인 시트가 아니다
    const api = await loadedEdit(page);
    await escInWriter(page);
    await expect(discardSheet(page)).toBeVisible();
    await expect(replaceSheet(page)).toHaveCount(0);
    expect(patches(api)).toHaveLength(0);
  });
});

test.describe("loaded edit after reveal (03 경계 '불러온 고치기 × 공개 후')", () => {
  test("after_reveal_loaded_edit_save_goes_through_the_replace_sheet_before_patching", async ({
    page,
  }) => {
    const api = await installReadSheetApi(page, {
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    await openAfterYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, qAfter(0)).click();
    await paper(page).fill(WRITTEN);
    await leaveIn(page).click();
    await phoneLoginFromLeave(page);
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await alreadyLink(page).click();
    await expectReadMode(page, BODY.meQ0);
    await expectTempRow(page, WRITTEN);
    await tempLoad(page).click();
    await expectChanged(page, WRITTEN);
    await saveIn(page).click();
    await expectReplaceSheet(page);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
    await replaceSave(page).click();
    await expect
      .poll(() => api.callsTo("PATCH /answers/{answer_id}").length)
      .toBe(1);
    expect(
      api.answers
        .filter((a) => a.by === ME && a.question_id === qAfter(0).id)
        .map((a) => a.body),
    ).toEqual([WRITTEN]);
  });
});
