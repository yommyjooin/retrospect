// #675 5절: 시즌 관리 "질문 다듬기"의 평소 모드와 편집 모드.
// 명세: flows 10 "질문 다듬기의 편집 모드"(− 를 누르면(관리 세 줄), 되돌리기 토스트(관리), 단계별(관리) 편집 모드,
// 포커스와 키보드 6, 경계(관리 줄들)), 10-B 표 질문 다듬기 줄, flows 05 화면 순서 "다른 길"(관리), "지울 때 확인 시트",
// "주인의 보관·지우기 막힘"(Q0-170e). 계약은 바뀌지 않는다(seasons #280 보관·지우기·다시 보이기, #295 순서).
// ❓Q10-675b·d는 문서의 기본값 A로 본다(고치기 시트의 단추는 그대로, 공개 후·닫힘·지남도 "편집"이 있고 ≡ 없음).
import { expect, test, type Page } from "@playwright/test";
import {
  installApi,
  q,
  type FakeApi,
  type SeedSeason,
} from "../flow-04/fake-api";
import {
  addQuestionButton,
  dialog,
  escapeRe,
  manageRow,
} from "../flow-04/helpers";
import {
  ARCHIVED_TOAST,
  DELETE_CONFIRM_TITLE,
  LAST_QUESTION_GUIDE,
  ONLY_ANSWER_LINE,
  STALE_LINE,
  THIRTY_UNDO_MANAGE,
  allHandles,
  allMinus,
  doneButton,
  editButton,
  expectNoDialog,
  focusInside,
  handle,
  lineWith,
  minus,
  rowText,
  statusWith,
  textButton,
  undoButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const A = q("지난날 첫 질문은?", "past");
const B = q("답이 달린 지난날 질문은?", "past", { has_answers: true });
const C = q("지난날 셋째 질문은?", "past");
const D = q("오늘 첫 질문은?", "present");
const E = q("오늘 둘째 질문은?", "present");
const F = q("하나뿐인 다가올 날 질문은?", "future");
const G = q("보관한 지난날 질문은?", "past", { archived: true });
const VISIBLE = [A, B, C, D, E, F];

const seedQuestions = () => [A, B, C, G, D, E, F].map((x) => ({ ...x }));
const patches = (api: FakeApi) =>
  api.callsTo("PATCH /seasons/{id}/questions/{qid}");
const deletes = (api: FakeApi) =>
  api.callsTo("DELETE /seasons/{id}/questions/{qid}");
const REVEALED_AT = "2026-12-01T19:00:00+09:00";

async function openTidy(page: Page, seed: SeedSeason = {}): Promise<FakeApi> {
  const api = await installApi(page, {
    loggedIn: true,
    seasons: [{ questions: seedQuestions(), ...seed }],
  });
  await page.goto(`/i/${api.season.invite_code}/manage`);
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
  await manageRow(page, "질문").click();
  await expect(
    page.getByRole("heading", { name: "질문 목록", exact: true }),
  ).toBeVisible();
  return api;
}

async function enterEdit(page: Page): Promise<void> {
  await editButton(page).click();
  await expect(doneButton(page)).toBeVisible();
}

/** 확인 시트(지우기): 제목 "이 질문을 지울까요?"와 꽉 찬 "지우기" */
const deleteConfirm = (page: Page) =>
  dialog(page).filter({ hasText: DELETE_CONFIRM_TITLE });

test.describe("manage tidy: modes", () => {
  test("manage_normal_mode_has_no_minus_or_handle_and_shows_the_archived_group", async ({
    page,
  }) => {
    await openTidy(page);
    for (const x of VISIBLE)
      await expect(textButton(page, x.text), `[글 ›]: ${x.text}`).toHaveCount(
        1,
      );
    await expect(allMinus(page)).toHaveCount(0);
    await expect(allHandles(page)).toHaveCount(0);
    await expect(editButton(page)).toHaveCount(1);
    await expect(
      rowText(page, G.text),
      '"보관한 질문" 묶음은 평소 모드에 보인다',
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /다시 보이기/ })).toHaveCount(
      1,
    );
    await expect(addQuestionButton(page)).toBeVisible();
  });

  test("manage_edit_mode_rows_are_minus_text_handle_and_hide_add_and_the_archived_group", async ({
    page,
  }) => {
    await openTidy(page);
    await enterEdit(page);
    for (const x of VISIBLE) {
      await expect(minus(page, x.text), `− : ${x.text}`).toHaveCount(1);
      await expect(textButton(page, x.text)).toHaveCount(0);
    }
    for (const x of [A, B, C, D, E])
      await expect(handle(page, x.text)).toHaveCount(1);
    await expect(handle(page, F.text)).toHaveCount(0);
    await expect(addQuestionButton(page), "편집 모드: 더하기 없음").toHaveCount(
      0,
    );
    await expect(
      page.getByText(G.text, { exact: true }),
      '편집 모드: "보관한 질문" 묶음 없음',
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: /다시 보이기/ })).toHaveCount(
      0,
    );
    await rowText(page, A.text).click();
    await expectNoDialog(page);
  });

  test("manage_minus_names_say_remove_or_archive_by_the_answers_flag", async ({
    page,
  }) => {
    await openTidy(page);
    await enterEdit(page);
    const named = (text: string, verb: string) =>
      page.getByRole("button", {
        name: new RegExp(`^\\s*${escapeRe(text)}\\s*${verb}\\s*$`),
      });
    await expect(
      named(B.text, "보관하기"),
      '답이 달린 질문: "{글} 보관하기"',
    ).toHaveCount(1);
    await expect(
      named(A.text, "빼기"),
      '답 없는 질문: "{글} 빼기"',
    ).toHaveCount(1);
    await expect(named(B.text, "빼기")).toHaveCount(0);
  });

  test("manage_done_sends_nothing_and_reopening_starts_in_normal_mode", async ({
    page,
  }) => {
    const api = await openTidy(page);
    const n = api.calls.length;
    await enterEdit(page);
    await doneButton(page).click();
    await expect(editButton(page)).toBeVisible();
    await page.waitForTimeout(200);
    expect(api.calls.slice(n).filter((c) => c.method !== "GET")).toEqual([]);
    await enterEdit(page);
    await page.reload();
    await expect(page.getByRole("heading").first()).toBeVisible();
    if (
      await manageRow(page, "질문")
        .isVisible()
        .catch(() => false)
    )
      await manageRow(page, "질문").click();
    await expect(
      page.getByRole("heading", { name: "질문 목록", exact: true }),
    ).toBeVisible();
    await expect(editButton(page), "다시 열면 평소 모드").toBeVisible();
    await expect(doneButton(page)).toHaveCount(0);
    await expect(allMinus(page)).toHaveCount(0);
  });
});

test.describe("manage tidy: minus", () => {
  test("manage_minus_on_an_unanswered_question_asks_then_deletes_and_moves_focus_to_the_next_row", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    await minus(page, A.text).click();
    const confirm = deleteConfirm(page);
    await expect(confirm, '확인 시트 "이 질문을 지울까요?"').toBeVisible();
    expect(deletes(api)).toHaveLength(0);
    await confirm.getByRole("button", { name: "지우기", exact: true }).click();
    await expect.poll(() => deletes(api).length).toBe(1);
    expect(deletes(api)[0]?.path).toBe(
      `/seasons/${api.season.id}/questions/${A.id}`,
    );
    await expect(page.getByText(A.text, { exact: true })).toHaveCount(0);
    await expect(
      minus(page, B.text),
      "지웠으면 포커스는 같은 구역 다음 줄의 −",
    ).toBeFocused();
    await expect(doneButton(page)).toBeVisible();
  });

  test("manage_minus_confirm_keep_sends_nothing_and_returns_focus_to_the_minus", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    await minus(page, C.text).click();
    const confirm = deleteConfirm(page);
    await expect(confirm).toBeVisible();
    await confirm
      .getByRole("button", { name: "그대로 두기", exact: true })
      .click();
    await expectNoDialog(page);
    expect(deletes(api)).toHaveLength(0);
    await expect(rowText(page, C.text)).toBeVisible();
    await expect(
      minus(page, C.text),
      "시트를 닫으면 포커스는 누른 −",
    ).toBeFocused();
  });

  test("manage_minus_on_an_answered_question_archives_at_once_with_an_undo_toast", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    await minus(page, B.text).click();
    await expectNoDialog(page);
    await expect.poll(() => patches(api).length).toBe(1);
    expect(patches(api)[0]?.path).toBe(
      `/seasons/${api.season.id}/questions/${B.id}`,
    );
    expect(patches(api)[0]?.body).toEqual({ archived: true });
    await expect(
      page.getByText(B.text, { exact: true }),
      "편집 모드라 보관한 묶음도 안 보인다",
    ).toHaveCount(0);
    const toast = statusWith(page, ARCHIVED_TOAST);
    await expect(toast).toHaveCount(1);
    await expect(undoButton(page)).toBeVisible();
    expect(await focusInside(toast)).toBe(false);
    await expect(minus(page, C.text)).toBeFocused();
    expect(deletes(api)).toHaveLength(0);
  });

  test("manage_undo_of_an_archive_sends_archived_false_and_the_question_returns", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    await undoButton(page).click();
    await expect.poll(() => patches(api).length).toBe(2);
    expect(patches(api)[1]?.path).toBe(
      `/seasons/${api.season.id}/questions/${B.id}`,
    );
    expect(patches(api)[1]?.body).toEqual({ archived: false });
    await expect(rowText(page, B.text)).toBeVisible();
    await expect(minus(page, B.text), "돌아온 줄의 −로 포커스").toBeFocused();
  });

  test("manage_undo_after_done_still_works_and_the_returned_row_is_a_normal_row", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    await doneButton(page).click();
    await expect(statusWith(page, ARCHIVED_TOAST)).toHaveCount(1);
    await undoButton(page).click();
    await expect.poll(() => patches(api).length).toBe(2);
    await expect(textButton(page, B.text)).toHaveCount(1);
    await expect(textButton(page, B.text)).toBeFocused();
  });

  test("manage_minus_on_the_last_visible_question_sends_nothing_and_shows_the_last_question_guide", async ({
    page,
  }) => {
    const only = q("하나뿐인 질문은?", "present");
    const api = await openTidy(page, { questions: [only] });
    await enterEdit(page);
    await expect(
      minus(page, only.text),
      "마지막 질문의 −도 보인다(흐린 상태 없음)",
    ).toBeEnabled();
    await minus(page, only.text).click();
    const guide = dialog(page).filter({ hasText: LAST_QUESTION_GUIDE });
    await expect(guide).toBeVisible();
    await expect(
      guide.getByRole("button", { name: /시즌 지우기/ }),
    ).toBeVisible();
    await page.waitForTimeout(200);
    expect(deletes(api)).toHaveLength(0);
    expect(patches(api)).toHaveLength(0);
    await page.keyboard.press("Escape");
    await expectNoDialog(page);
    await expect(
      minus(page, only.text),
      "안내 시트를 닫으면 포커스는 누른 −",
    ).toBeFocused();
  });

  test("manage_last_question_is_counted_over_the_whole_season_not_the_zone", async ({
    page,
  }) => {
    const x = q("지난날 하나뿐인 질문은?", "past");
    const y = q("오늘 하나뿐인 질문은?", "present");
    const api = await openTidy(page, { questions: [x, y] });
    await enterEdit(page);
    await minus(page, x.text).click();
    await expect(
      dialog(page).filter({ hasText: LAST_QUESTION_GUIDE }),
    ).toHaveCount(0);
    await deleteConfirm(page)
      .getByRole("button", { name: "지우기", exact: true })
      .click();
    await expect.poll(() => deletes(api).length).toBe(1);
    await expect(
      minus(page, y.text),
      "구역이 비면 다음 구역 첫 줄의 −",
    ).toBeFocused();
  });

  test("manage_archived_questions_do_not_count_for_the_last_question", async ({
    page,
  }) => {
    const only = q("보이는 하나뿐인 질문은?", "past", { has_answers: true });
    const api = await openTidy(page, {
      questions: [only, q("보관해 둔 질문은?", "past", { archived: true })],
    });
    await enterEdit(page);
    await minus(page, only.text).click();
    await expect(
      dialog(page).filter({ hasText: LAST_QUESTION_GUIDE }),
    ).toBeVisible();
    await page.waitForTimeout(200);
    expect(patches(api)).toHaveLength(0);
  });

  test("manage_while_a_minus_request_is_pending_minus_handle_and_done_do_nothing", async ({
    page,
  }) => {
    const api = await openTidy(page);
    api.on("PATCH /seasons/{id}/questions/{qid}", (call, a) => ({
      ...a.defaultReply(call),
      delayMs: 1500,
    }));
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    await minus(page, A.text)
      .click({ timeout: 400 })
      .catch(() => undefined);
    await handle(page, D.text)
      .click({ timeout: 400 })
      .catch(() => undefined);
    await doneButton(page)
      .click({ timeout: 400 })
      .catch(() => undefined);
    await expect(statusWith(page, ARCHIVED_TOAST)).toHaveCount(1, {
      timeout: 5000,
    });
    await page.waitForTimeout(300);
    expect(patches(api), "요청 중 다른 ≡ 요청이 없다").toHaveLength(1);
    expect(deletes(api)).toHaveLength(0);
    await expect(
      deleteConfirm(page),
      "요청 중 −는 확인 시트도 열지 않는다",
    ).toHaveCount(0);
    await expect(
      doneButton(page),
      '요청 중 "완료"는 눌리지 않는다',
    ).toBeVisible();
    await expect(rowText(page, A.text)).toBeVisible();
  });

  test("manage_archive_failure_keeps_the_row_and_edit_mode_with_one_line", async ({
    page,
  }) => {
    const api = await openTidy(page);
    api.on("PATCH /seasons/{id}/questions/{qid}", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    await expect(lineWith(page, /\S/).first()).toBeVisible();
    await expect(rowText(page, B.text), "줄이 남는다").toBeVisible();
    await expect(doneButton(page), "편집 모드 그대로").toBeVisible();
    await expect(undoButton(page)).toHaveCount(0);
  });

  test("manage_archive_refused_for_holding_someones_only_answer_keeps_the_row_with_a_line_and_no_undo", async ({
    page,
  }) => {
    const api = await openTidy(page, { others: ["귤껍질"] });
    api.on("PATCH /seasons/{id}/questions/{qid}", () => ({
      status: 409,
      body: { error: "question_holds_last_visible_answer" },
    }));
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    await expect(lineWith(page, ONLY_ANSWER_LINE)).toHaveCount(1);
    await expect(rowText(page, B.text)).toBeVisible();
    await expect(undoButton(page), "되돌리기 없음").toHaveCount(0);
  });

  test("manage_delete_refused_for_holding_someones_only_answer_shows_the_same_line", async ({
    page,
  }) => {
    const api = await openTidy(page, { others: ["귤껍질"] });
    api.on("DELETE /seasons/{id}/questions/{qid}", () => ({
      status: 409,
      body: { error: "question_holds_last_visible_answer" },
    }));
    await enterEdit(page);
    await minus(page, A.text).click();
    await deleteConfirm(page)
      .getByRole("button", { name: "지우기", exact: true })
      .click();
    await expect.poll(() => deletes(api).length).toBe(1);
    await expect(lineWith(page, ONLY_ANSWER_LINE)).toHaveCount(1);
    await expect(rowText(page, A.text)).toBeVisible();
  });

  test("manage_minus_refused_because_another_device_changed_the_question_shows_the_reopen_line", async ({
    page,
  }) => {
    const api = await openTidy(page);
    api.on("DELETE /seasons/{id}/questions/{qid}", () => ({
      status: 404,
      body: { error: "not_found" },
    }));
    await enterEdit(page);
    await minus(page, A.text).click();
    await deleteConfirm(page)
      .getByRole("button", { name: "지우기", exact: true })
      .click();
    await expect.poll(() => deletes(api).length).toBe(1);
    await expect(lineWith(page, STALE_LINE)).toHaveCount(1);
  });

  test("manage_minus_refused_as_the_last_question_by_the_server_shows_the_last_question_guide", async ({
    page,
  }) => {
    const api = await openTidy(page);
    api.on("DELETE /seasons/{id}/questions/{qid}", () => ({
      status: 409,
      body: { error: "last_question" },
    }));
    await enterEdit(page);
    await minus(page, A.text).click();
    await deleteConfirm(page)
      .getByRole("button", { name: "지우기", exact: true })
      .click();
    await expect.poll(() => deletes(api).length).toBe(1);
    await expect(
      dialog(page).filter({ hasText: LAST_QUESTION_GUIDE }),
    ).toBeVisible();
    await expect(rowText(page, A.text)).toBeVisible();
  });
});

test.describe("manage tidy: undo refusals", () => {
  test("manage_undo_refused_at_thirty_shows_the_thirty_sentence", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    api.on("PATCH /seasons/{id}/questions/{qid}", () => ({
      status: 409,
      body: { error: "too_many_questions" },
    }));
    await undoButton(page).click();
    await expect.poll(() => patches(api).length).toBe(2);
    await expect(lineWith(page, THIRTY_UNDO_MANAGE)).toHaveCount(1);
    await expect(page.getByText(B.text, { exact: true })).toHaveCount(0);
  });

  test("manage_undo_request_failure_keeps_it_archived_with_a_line_and_show_again_remains", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    api.on("PATCH /seasons/{id}/questions/{qid}", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await undoButton(page).click();
    await expect.poll(() => patches(api).length).toBe(2);
    await expect(lineWith(page, /\S/).first()).toBeVisible();
    expect(api.season.questions.find((x) => x.id === B.id)?.archived).toBe(
      true,
    );
    await doneButton(page).click();
    await expect(
      rowText(page, B.text),
      '평소 모드 "보관한 질문" 묶음',
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /다시 보이기/ })).toHaveCount(
      2,
    );
  });
});

test.describe("manage tidy: by season stage", () => {
  const stages: [string, SeedSeason][] = [
    ["after_reveal", { revealAt: REVEALED_AT, others: ["귤껍질"] }],
    ["closed", { closed: true, others: ["귤껍질"] }],
    [
      "past",
      {
        revealAt: "2026-11-01T19:00:00+09:00",
        pastSeasonAt: "2026-11-15T19:00:00+09:00",
        others: ["귤껍질"],
      },
    ],
  ];
  for (const [id, seed] of stages) {
    test(`manage_${id}_has_edit_and_rows_are_minus_and_text_without_handle`, async ({
      page,
    }) => {
      await openTidy(page, seed);
      await expect(
        editButton(page),
        'Q10-675d 기본값 A: "편집"이 있다',
      ).toHaveCount(1);
      await expect(allHandles(page)).toHaveCount(0);
      await enterEdit(page);
      for (const x of VISIBLE) await expect(minus(page, x.text)).toHaveCount(1);
      await expect(
        allHandles(page),
        "순서 끌기가 안 되는 단계: ≡ 없음",
      ).toHaveCount(0);
    });
  }

  test("manage_after_reveal_minus_on_an_answered_question_still_archives", async ({
    page,
  }) => {
    const api = await openTidy(page, {
      revealAt: REVEALED_AT,
      others: ["귤껍질"],
    });
    await enterEdit(page);
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(1);
    expect(patches(api)[0]?.body).toEqual({ archived: true });
    await expect(statusWith(page, ARCHIVED_TOAST)).toHaveCount(1);
  });

  test("manage_reveal_passing_during_edit_mode_refuses_the_next_move_but_minus_still_works", async ({
    page,
  }) => {
    const api = await openTidy(page);
    await enterEdit(page);
    api.on("PATCH /seasons/{id}/questions/{qid}", (call, a) => {
      const body = call.body as Record<string, unknown>;
      return "zone_index" in body
        ? { status: 409, body: { error: "season_revealed" } }
        : a.defaultReply(call);
    });
    await handle(page, C.text).focus();
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => patches(api).length).toBe(1);
    await expect(lineWith(page, /\S/).first(), "지금 거절 한 줄").toBeVisible();
    await minus(page, B.text).click();
    await expect.poll(() => patches(api).length).toBe(2);
    expect(patches(api)[1]?.body).toEqual({ archived: true });
  });
});
