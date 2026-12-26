// #458 Q3-458b A(12-17 대표): 임시 저장된 글 — 띠 문장, 내 답 읽기의 임시 저장 줄, [불러와 고치기]·[지우기], 지워지는 때.
// 명세: docs/design/flows/03-answer.md "이미 답이 있는 질문에 새 답 남기기 — 두 답 고르기 전 (#458)" 표와 "절대 일어나지 않는다",
// "임시 저장된 글"(표, 보이지 않는 곳, 지워지는 때, 경계 표), "글쓰기 모양 셋"(내 답 읽기 × 임시 저장 줄),
// 요구사항 docs/product/requirements/my-answer-read-edit.md "임시 저장된 글". 문구 docs/content/my-answer-read-edit-copy.md 9–13과
// 덧붙임(나가기 확인 시트 보조 줄). 모양 design/current/my-answer-479.md 7절(role=region "임시 저장된 글", 처음 포커스 "그대로 두기").
// 바꿔 남기기 확인 시트(불러온 고치기에서 남기기)는 replace-confirm.e2e.ts가 본다.
// 계약: 새 계약 없음. 임시 저장 줄과 [지우기]는 기기 안의 일이다(서버 요청 없음).
import { expect, test, type Browser, type Page } from "@playwright/test";
import { installClock } from "../clock";
import { q as qBefore, type FakeApi as BeforeApi } from "../flow-02/fake-api";
import { openSheet, openYard, questionSheet } from "../flow-02/helpers";
import { BODY, SEEN_AT, q as qAfter, standardSeeds } from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openAfterYard,
  outsiderTree,
  writeChip,
} from "../flow-03/helpers";
import { installBefore, setSeasonClosed } from "../closed-season/helpers";
import { installReadSheetApi } from "../read-sheet-login/helpers";
import { markTourSeen } from "../tour-seen";
import {
  ALREADY_BAND,
  DELETE_SUB,
  DISCARD_SUB,
  OLD_ALREADY_BAND,
  TEMP_NOTE,
  alreadyBand,
  alreadyLink,
  answerWrites,
  appendText,
  browserBack,
  closeEdit,
  closeNew,
  closeRead,
  deleteConfirm,
  deleteKeep,
  deleteSheet,
  deviceHas,
  discardConfirm,
  discardSheet,
  expectChanged,
  expectEditMode,
  expectReadMode,
  expectTempRow,
  installBeforeWithLogin,
  leaveIn,
  makeTempSaved,
  mineRow,
  newRow,
  nonGetCalls,
  paper,
  patches,
  phoneLoginFromLeave,
  privateMineRow,
  replaceSheet,
  routeSameApi,
  saveIn,
  tapToEdit,
  tempDelete,
  tempLoad,
  tempRegion,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 다른 기기에서 먼저 남긴 답(서버 본문) */
const EXISTING = "다른 기기에서 먼저 남긴 목도리 이야기";
/** 이 기기에서 같은 질문에 쓰다 409를 받은 글(임시 저장된 글) */
const WRITTEN = "이 기기에서 방금 쓴 털장갑 이야기";
const TAIL = " 그리고 눈사람";
const DAY = 86_400_000;

const serverBody = (api: BeforeApi) =>
  api.mine.find((a) => a.question_id === qBefore(0).id)?.body;

/** 띠까지 만든 뒤 "남긴 답 보기" → 내 답 읽기 */
async function tempSavedReadMode(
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
  return api;
}

/** 띠까지 만든 뒤 글쓰기를 닫는다(질문 시트로) */
async function tempSavedThenClose(page: Page): Promise<BeforeApi> {
  const api = await makeTempSaved(page, {
    written: WRITTEN,
    existing: EXISTING,
  });
  await closeNew(page).click();
  await expect(writer(page)).toHaveCount(0);
  return api;
}

/** 질문 시트(없으면 연다) → 질문 0 "내 답" → 내 답 읽기 */
async function openMine(
  page: Page,
  body = EXISTING,
  o: { editable?: boolean } = {},
): Promise<void> {
  if (!(await questionSheet(page).isVisible())) await openSheet(page);
  await mineRow(page, qBefore(0)).click();
  await expectReadMode(page, body, o);
}

/** 같은 가짜 API(같은 서버 상태)를 다른 기기(새 브라우저 문맥, 기기 저장소가 비었다)에 잇는다 */
async function otherDevice(
  browser: Browser,
  page: Page,
  api: BeforeApi,
): Promise<Page> {
  const ctx = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    timezoneId: "Asia/Seoul",
    locale: "ko-KR",
    viewport: page.viewportSize(),
  });
  const other = await ctx.newPage();
  await markTourSeen(other);
  await routeSameApi(other, api);
  return other;
}

test.describe("band sentence after 409 (문구 9, 12-17 대표)", () => {
  test("band_says_the_written_text_was_temp_saved_on_this_device_and_offers_the_view_link", async ({
    page,
  }) => {
    const api = await makeTempSaved(page, {
      written: WRITTEN,
      existing: EXISTING,
    });
    await expect(alreadyBand(page)).toHaveText(
      new RegExp(ALREADY_BAND.replace(/[.]/g, "\\.")),
    );
    await expect(alreadyLink(page)).toBeVisible();
    await expect(
      page.getByText(OLD_ALREADY_BAND),
      "앞 판 띠 문장은 쓰지 않는다",
    ).toHaveCount(0);
    await expect(paper(page), "쓴 글 그대로").toHaveValue(WRITTEN);
    expect(patches(api)).toHaveLength(0);
    expect(await deviceHas(page, WRITTEN)).toBe(true);
  });

  test("after_phone_login_409_the_band_link_shows_read_mode_with_the_temp_saved_row", async ({
    page,
  }) => {
    // 생기는 길 (a): 로그인 전에 쓰고 "남기기" → 번호 로그인 → 409
    const api = await installBeforeWithLogin(page, {
      mine: [
        { question: 0, body: EXISTING },
        { question: 1, body: "창문 열고 환기하기" },
      ],
    });
    await openYard(page);
    await openSheet(page);
    await newRow(page, qBefore(0)).click();
    await paper(page).fill(WRITTEN);
    await leaveIn(page).click();
    await phoneLoginFromLeave(page);
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    expect(patches(api)).toHaveLength(0);
  });
});

test.describe("temp saved row in my answer read mode (03 임시 저장된 글 표, 문구 10–12)", () => {
  test("band_link_opens_read_mode_with_the_temp_saved_row_title_buttons_and_note_without_the_text", async ({
    page,
  }) => {
    const api = await tempSavedReadMode(page);
    await expectTempRow(page, WRITTEN);
    await expect(writer(page)).not.toContainText(WRITTEN);
    expect(answerWrites(api).filter((c) => c.method !== "POST")).toHaveLength(
      0,
    );
    expect(await deviceHas(page, WRITTEN), "임시 저장된 글은 기기에").toBe(
      true,
    );
  });

  test("temp_saved_row_shows_every_time_my_answer_opens_and_after_reload", async ({
    page,
  }) => {
    await tempSavedThenClose(page);
    await openMine(page);
    await expectTempRow(page, WRITTEN);
    await closeRead(page).click();
    await expect(writer(page)).toHaveCount(0);
    await openMine(page);
    await expectTempRow(page, WRITTEN);
    await closeRead(page).click();
    await page.reload();
    await openYard(page);
    await openMine(page);
    await expectTempRow(page, WRITTEN);
  });

  test("temp_saved_row_shows_on_a_private_existing_answer_read_mode", async ({
    page,
  }) => {
    await makeTempSaved(page, {
      written: WRITTEN,
      existing: EXISTING,
      existingPrivate: true,
    });
    await closeNew(page).click();
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await privateMineRow(page, qBefore(0)).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
  });

  test("question_sheet_and_preview_never_show_the_temp_saved_row_or_text", async ({
    page,
  }) => {
    await tempSavedThenClose(page);
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await expect(mineRow(page, qBefore(0))).toBeVisible();
    await expect(questionSheet(page)).not.toContainText(WRITTEN);
    await expect(
      questionSheet(page).getByRole("region", { name: "임시 저장된 글" }),
    ).toHaveCount(0);
    await expect(questionSheet(page)).not.toContainText(TEMP_NOTE);
  });

  test("pressing_the_text_box_uses_the_server_body_and_the_temp_saved_row_hides_only_while_the_text_is_changed", async ({
    page,
  }) => {
    // 03 #691 화면 표: 고치기(바뀐 글 없음)은 임시 저장 줄이 "있으면 보임", 고치기(바뀐 글 있음)은 "숨김".
    // 기준 글로 되돌리면 돌아온다(아래 줄·임시 저장 줄은 머리와 같은 때 바뀐다)
    const api = await tempSavedReadMode(page);
    await tapToEdit(page);
    await expectEditMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    await appendText(page, "눈");
    await expectChanged(page, `${EXISTING}눈`);
    await expect(tempRegion(page), "바뀐 글 있음에는 줄이 없다").toHaveCount(0);
    await page.keyboard.press("Backspace");
    await expectEditMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    await appendText(page, TAIL);
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    expect(patches(api)).toHaveLength(0);
    expect(await deviceHas(page, WRITTEN)).toBe(true);
  });

  test("plain_edit_and_save_does_not_ask_patches_the_server_body_and_keeps_the_temp_saved_text", async ({
    page,
  }) => {
    // 03 "글 칸을 누름(임시 저장 줄을 두고, 12-22 #691)": 묻지 않는다. 고쳐 남긴 뒤에도 임시 저장 줄은 남는다
    const api = await tempSavedReadMode(page);
    await tapToEdit(page);
    await expectEditMode(page, EXISTING);
    await appendText(page, TAIL);
    await saveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(replaceSheet(page), "바꿔 남기기 확인 시트 없음").toHaveCount(
      0,
    );
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect((sent[0]?.body as { body?: unknown }).body).toBe(
      `${EXISTING}${TAIL}`,
    );
    expect(await deviceHas(page, WRITTEN), "임시 저장된 글은 그대로").toBe(
      true,
    );
    await openMine(page, `${EXISTING}${TAIL}`);
    await expectTempRow(page, WRITTEN);
  });
});

test.describe("load and edit (03 [불러와 고치기])", () => {
  test("load_and_edit_fills_the_field_with_the_temp_saved_text_and_sends_nothing", async ({
    page,
  }) => {
    const api = await tempSavedReadMode(page);
    const before = nonGetCalls(api).length;
    await tempLoad(page).click();
    // 불러온 고치기: 처음부터 알약 "저장", ⋯ 없음(03 #691 10)
    await expectChanged(page, WRITTEN);
    await expect(tempRegion(page), "불러온 고치기에는 줄이 없다").toHaveCount(
      0,
    );
    await page.waitForTimeout(500);
    expect(nonGetCalls(api).length, "서버에 아무것도 보내지 않는다").toBe(
      before,
    );
    expect(serverBody(api)).toBe(EXISTING);
  });

  test("load_and_edit_private_existing_answer_has_the_save_button", async ({
    page,
  }) => {
    await tempSavedReadMode(page, { existingPrivate: true });
    await tempLoad(page).click();
    await expectChanged(page, WRITTEN);
  });

  test("load_and_edit_then_close_asks_and_stop_editing_returns_to_read_mode_with_the_row_again", async ({
    page,
  }) => {
    // 03 "불러온 고치기 × 나가기": 바뀐 글의 기준은 서버 본문 → 바로 나가도 확인 시트. "나가기" → 읽기 + 줄
    const api = await tempSavedReadMode(page);
    await tempLoad(page).click();
    await expectChanged(page, WRITTEN);
    await closeEdit(page).click();
    await expect(discardSheet(page)).toBeVisible();
    await expect(
      discardSheet(page).getByText(DISCARD_SUB, { exact: false }),
      "보조 줄(12-17 대표)",
    ).toBeVisible();
    await discardConfirm(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    expect(answerWrites(api).filter((c) => c.method !== "POST")).toHaveLength(
      0,
    );
    expect(
      await deviceHas(page, WRITTEN),
      "임시 저장된 글은 그대로 남는다",
    ).toBe(true);
  });

  test("load_edit_change_then_stop_editing_drops_only_the_change_and_keeps_the_temp_saved_text", async ({
    page,
  }) => {
    await tempSavedReadMode(page);
    await tempLoad(page).click();
    await appendText(page, TAIL);
    await page.waitForTimeout(900);
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    await expect
      .poll(() => deviceHas(page, `${WRITTEN}${TAIL}`), {
        message: "불러온 뒤 고친 부분은 사라진다",
      })
      .toBe(false);
    expect(await deviceHas(page, WRITTEN)).toBe(true);
    // 다시 불러오면 처음 임시 저장된 글
    await tempLoad(page).click();
    await expectChanged(page, WRITTEN);
  });
});

test.describe("delete the temp saved text (03 [지우기], 문구 13)", () => {
  test("delete_opens_the_confirm_sheet_with_title_note_buttons_and_focus_on_keep", async ({
    page,
  }) => {
    const api = await tempSavedReadMode(page);
    await tempDelete(page).click();
    const sheet = deleteSheet(page);
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(DELETE_SUB, { exact: false })).toBeVisible();
    await expect(deleteKeep(page)).toBeVisible();
    await expect(deleteConfirm(page)).toBeVisible();
    await expect(deleteKeep(page), '처음 포커스 "그대로 두기"').toBeFocused();
    expect(await deviceHas(page, WRITTEN)).toBe(true);
    expect(patches(api)).toHaveLength(0);
  });

  test("delete_confirm_removes_the_temp_saved_text_and_the_row_without_any_request", async ({
    page,
  }) => {
    const api = await tempSavedReadMode(page);
    const before = nonGetCalls(api).length;
    await tempDelete(page).click();
    await deleteConfirm(page).click();
    await expect(deleteSheet(page)).toHaveCount(0);
    await expect(tempRegion(page), "줄이 사라진다").toHaveCount(0);
    await expectReadMode(page, EXISTING);
    await expect
      .poll(() => deviceHas(page, WRITTEN), {
        message: "임시 저장된 글을 지운다",
      })
      .toBe(false);
    expect(nonGetCalls(api).length, "서버에 아무것도 보내지 않는다").toBe(
      before,
    );
    expect(serverBody(api), "남긴 답은 그대로").toBe(EXISTING);
    // 다시 열어도, 새로고침해도 줄이 없다
    await closeRead(page).click();
    await openMine(page);
    await expect(tempRegion(page)).toHaveCount(0);
    await closeRead(page).click();
    await page.reload();
    await openYard(page);
    await openMine(page);
    await expect(tempRegion(page)).toHaveCount(0);
  });

  for (const how of ["keep_button", "esc", "sheet_close", "back"] as const) {
    test(`delete_sheet_${how}_closes_only_the_sheet_and_deletes_nothing`, async ({
      page,
    }) => {
      const api = await tempSavedReadMode(page);
      const before = nonGetCalls(api).length;
      await tempDelete(page).click();
      await expect(deleteSheet(page)).toBeVisible();
      if (how === "keep_button") await deleteKeep(page).click();
      else if (how === "esc") await page.keyboard.press("Escape");
      else if (how === "sheet_close")
        await deleteSheet(page)
          .getByRole("button", { name: "닫기", exact: true })
          .click();
      else await browserBack(page);
      await expect(deleteSheet(page)).toHaveCount(0);
      await page.waitForTimeout(400);
      await expect(writer(page), "내 답 읽기는 열린 채").toBeVisible();
      await expectTempRow(page, WRITTEN);
      expect(await deviceHas(page, WRITTEN)).toBe(true);
      expect(nonGetCalls(api).length).toBe(before);
    });
  }

  test("reload_with_the_delete_sheet_open_reopens_read_mode_with_the_row_and_keeps_the_temp_saved_text", async ({
    page,
  }) => {
    // 03 경계 표 "지우기 확인 시트(임시 저장된 글)가 열린 채 새로고침"(planner 판단 12-17 #508, A):
    // 시트는 닫힌 채 내 답 읽기(서버 본문), 포커스는 닫기 ×, 임시 저장 줄 보임, 임시 저장된 글 그대로, 보낸 것 없음
    const api = await tempSavedReadMode(page);
    await tempDelete(page).click();
    await expect(deleteSheet(page)).toBeVisible();
    const before = nonGetCalls(api).length;
    await page.reload();
    await expect(writer(page)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(deleteSheet(page), "시트는 닫힌 채").toHaveCount(0);
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    expect(
      await deviceHas(page, WRITTEN),
      "임시 저장된 글이 말없이 지워지지 않는다",
    ).toBe(true);
    expect(nonGetCalls(api).length, "아무것도 보내지 않았다").toBe(before);
    expect(serverBody(api)).toBe(EXISTING);
    // 줄은 그대로 쓴다: [지우기]는 시트를 다시 연다
    await tempDelete(page).click();
    await expect(deleteSheet(page)).toBeVisible();
    await expect(deleteKeep(page)).toBeFocused();
  });
});

test.describe("where the temp saved row does not show (03 보이지 않는 곳, 경계)", () => {
  test("closed_season_read_mode_has_no_temp_saved_row_and_keeps_the_text_on_the_device", async ({
    page,
  }) => {
    const api = await makeTempSaved(page, {
      written: WRITTEN,
      existing: EXISTING,
      install: (p, opts) => installBefore(p, { ...opts, closed: false }),
    });
    await closeNew(page).click();
    setSeasonClosed(api, true);
    await page.reload();
    await openYard(page);
    await openMine(page, EXISTING, { editable: false });
    await expect(tempRegion(page), "닫힌 시즌에는 줄이 없다").toHaveCount(0);
    expect(await deviceHas(page, WRITTEN), "글은 기기에 남는다").toBe(true);
    // 다시 열면 줄이 다시 보인다
    setSeasonClosed(api, false);
    await closeRead(page).click();
    await page.reload();
    await openYard(page);
    await openMine(page);
    await expectTempRow(page, WRITTEN);
  });

  test("another_device_has_no_temp_saved_row", async ({ page, browser }) => {
    const api = await tempSavedThenClose(page);
    const other = await otherDevice(browser, page, api);
    await openYard(other);
    await openMine(other);
    await expect(tempRegion(other)).toHaveCount(0);
    await other.context().close();
  });

  test("when_the_existing_answer_is_deleted_write_fills_the_new_answer_with_the_temp_saved_text", async ({
    page,
  }) => {
    // 03 경계 "그 뒤 내 답이 지워짐": 질문 줄이 "쓰기", 누르면 새 답 쓰기에 임시 저장된 글
    const api = await tempSavedThenClose(page);
    const at = api.mine.findIndex((a) => a.question_id === qBefore(0).id);
    api.mine.splice(at, 1);
    await page.reload();
    await openYard(page);
    await openSheet(page);
    await newRow(page, qBefore(0)).click();
    await expect(paper(page)).toHaveValue(WRITTEN);
    await expect(paper(page)).toBeEditable();
    await expect(tempRegion(page)).toHaveCount(0);
  });

  test("after_reveal_band_link_shows_the_temp_saved_row_in_an_open_season", async ({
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
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });
});

test.describe("when the temp saved text is removed (03 지워지는 때: 마지막으로 고친 때부터 30일)", () => {
  /** 브라우저 시계를 지금에 두고(흐름) 임시 저장된 글을 만든 뒤 글쓰기를 닫는다. 공개일은 넉 달 뒤 */
  async function tempSavedWithClock(page: Page): Promise<{
    api: BeforeApi;
    t0: number;
  }> {
    const t0 = Date.now();
    await installClock(page, { time: t0 });
    const api = await makeTempSaved(page, {
      written: WRITTEN,
      existing: EXISTING,
      revealAt: new Date(t0 + 120 * DAY).toISOString(),
    });
    await closeNew(page).click();
    await expect(writer(page)).toHaveCount(0);
    await page.waitForTimeout(600);
    return { api, t0 };
  }

  async function jumpAndReload(page: Page, at: number): Promise<void> {
    await page.clock.setSystemTime(at);
    await page.reload();
    expect(
      await page.evaluate(() => Date.now()),
      "브라우저 시계가 옮겨졌다(테스트 준비)",
    ).toBeGreaterThanOrEqual(at);
    await openYard(page);
  }

  test("temp_saved_row_still_shows_29_days_and_23_hours_after_writing", async ({
    page,
  }) => {
    const { t0 } = await tempSavedWithClock(page);
    await jumpAndReload(page, t0 + 30 * DAY - 3_600_000);
    await openMine(page);
    await expectTempRow(page, WRITTEN);
    expect(
      await deviceHas(page, WRITTEN),
      "30일이 지나기 전에는 기기에 남는다",
    ).toBe(true);
  });

  test("temp_saved_text_is_removed_after_30_days_and_the_row_is_gone", async ({
    page,
  }) => {
    const { api, t0 } = await tempSavedWithClock(page);
    await jumpAndReload(page, t0 + 30 * DAY + 5 * 60_000);
    await openMine(page);
    await expect(tempRegion(page)).toHaveCount(0);
    await expect
      .poll(() => deviceHas(page, WRITTEN), {
        message: "30일이 지난 임시 저장된 글은 지운다",
      })
      .toBe(false);
    expect(serverBody(api)).toBe(EXISTING);
  });

  test("load_and_edit_does_not_restart_the_30_days", async ({ page }) => {
    // 03 "[불러와 고치기]는 30일을 다시 세지 않는다(임시 저장된 글 자체를 고치지 않는다)"
    const { t0 } = await tempSavedWithClock(page);
    await jumpAndReload(page, t0 + 20 * DAY);
    await openMine(page);
    await tempLoad(page).click();
    await appendText(page, TAIL);
    await page.waitForTimeout(900);
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    await closeRead(page).click();
    await jumpAndReload(page, t0 + 30 * DAY + 5 * 60_000);
    await openMine(page);
    await expect(tempRegion(page)).toHaveCount(0);
    await expect.poll(() => deviceHas(page, WRITTEN)).toBe(false);
  });
});
