// #675 5절: 시즌 만들기 2단계 "질문 다듬기"의 평소 모드와 편집 모드.
// 명세: flows 10 "질문 다듬기의 편집 모드"(공통 상태, 두 모드에서 누를 수 있는 것, "편집" 단추, − 를 누르면(만들기),
// 되돌리기 토스트, 포커스와 키보드, 경계), 10 단계 표 2단계, 분기표("질문 0개로 다음", "오류가 보인 뒤 질문을 하나 더함"),
// flows 05 확정 표(평소 줄 [글 ›], 편집 모드에서만 −·≡), 화면 순서 "다른 길". 대표 12-22 #675 "p2 ios 그대로로 해줘".
// ≡ 동작 자체(들기·놓기·끌기·화살표)는 ../flow-04/question-drag.e2e.ts(#674)가 본다. 여기서는 모드와 −·토스트·포커스를 본다.
import fc from "fast-check";
import { expect, test, type Page } from "@playwright/test";
import { installApi, type FakeApi } from "../flow-04/fake-api";
import {
  STEP2,
  STEP3,
  THIRTY_LINE,
  SMALL_SET,
  addQuestion,
  addQuestionButton,
  alertWith,
  beforeOf,
  createButton,
  dialog,
  lastCreateBody,
  next,
  seasonNameField,
  setCard,
  stepHeading,
  toStep2,
} from "../flow-04/helpers";
import {
  REMOVED_TOAST,
  THIRTY,
  allHandles,
  allMinus,
  backButton,
  boxOf,
  doneButton,
  editButton,
  expectNoDialog,
  focusInside,
  handle,
  isBefore,
  liftedHandles,
  minus,
  rowText,
  setYearEndQuestions,
  statusWith,
  textButton,
  undoButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const [P1, P2, P3, P4, NOW_Q, NEXT_Q] = SMALL_SET.map((x) => x.text) as [
  string,
  string,
  string,
  string,
  string,
  string,
];
const ALL = [P1, P2, P3, P4, NOW_Q, NEXT_Q];

async function screenOrder(page: Page, texts: string[]): Promise<string[]> {
  const ys = await Promise.all(
    texts.map(async (t) => {
      const box = await page
        .getByText(t, { exact: true })
        .first()
        .boundingBox();
      return { t, y: box ? box.y : Number.NaN };
    }),
  );
  if (ys.some((x) => Number.isNaN(x.y))) return [];
  return ys.sort((a, b) => a.y - b.y).map((x) => x.t);
}
const expectOrder = (page: Page, texts: string[], msg?: string) =>
  expect.poll(() => screenOrder(page, texts), { message: msg }).toEqual(texts);

async function openStep2(page: Page, set = "연말 회고"): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true });
  setYearEndQuestions(api, SMALL_SET);
  await toStep2(page, set);
  return api;
}

async function enterEdit(page: Page): Promise<void> {
  await editButton(page).click();
  await expect(doneButton(page)).toBeVisible();
}

async function leaveEdit(page: Page): Promise<void> {
  await doneButton(page).click();
  await expect(editButton(page)).toBeVisible();
}

/** 2단계에서 끝까지 가서 만들기 요청의 공개 전 질문 글을 돌려준다 */
async function finishCreate(page: Page, api: FakeApi): Promise<string[]> {
  const before = api.callsTo("POST /seasons").length;
  await next(page).click();
  await expect(stepHeading(page, STEP3)).toBeVisible();
  await seasonNameField(page).fill("우리 연말");
  await next(page).click();
  await createButton(page).click();
  await expect.poll(() => api.callsTo("POST /seasons").length).toBe(before + 1);
  return beforeOf(lastCreateBody(api)).map((x) => x.text);
}

test.describe("create step 2: normal mode", () => {
  test("create_normal_rows_are_only_the_question_button_without_minus_or_handle", async ({
    page,
  }) => {
    await openStep2(page);
    for (const t of ALL)
      await expect(
        textButton(page, t),
        `평소 줄은 [글 ›] 버튼: ${t}`,
      ).toHaveCount(1);
    await expect(allMinus(page), "평소 모드에는 − 가 없다").toHaveCount(0);
    await expect(
      allHandles(page),
      '평소 모드에는 ≡ 도 없다(12-22 대표 "평소에는 ≡도 보이지 않는다")',
    ).toHaveCount(0);
    await expect(editButton(page)).toHaveCount(1);
    await expect(doneButton(page)).toHaveCount(0);
    await expect(addQuestionButton(page)).toBeVisible();
  });

  test("create_pressing_a_question_in_normal_mode_opens_its_edit_sheet", async ({
    page,
  }) => {
    await openStep2(page);
    await textButton(page, P2).click();
    await expect(dialog(page)).toBeVisible();
    // Q10-675b 기본값 A: 고치기 시트의 "이 질문 빼기"는 그대로 있다
    await expect(
      dialog(page).getByRole("button", { name: "이 질문 빼기", exact: true }),
    ).toBeVisible();
  });

  test("create_edit_button_is_one_48px_text_button_on_the_top_zone_heading_line_to_its_right", async ({
    page,
  }) => {
    await openStep2(page);
    await expect(
      editButton(page),
      "Q10-675a 기본값 A: 화면에 하나",
    ).toHaveCount(1);
    const b = await boxOf(editButton(page));
    const h = await boxOf(page.getByText("지난날", { exact: true }).first());
    expect(b.height, "높이 48").toBeGreaterThanOrEqual(47.5);
    expect(b.x, "머리글 오른쪽").toBeGreaterThanOrEqual(h.x + h.width);
    const bc = b.y + b.height / 2;
    const hc = h.y + h.height / 2;
    expect(
      Math.abs(bc - hc),
      "맨 위 구역 머리글과 같은 줄",
    ).toBeLessThanOrEqual(Math.max(b.height, h.height) / 2);
    // 둘째·셋째 구역 머리글 줄에는 없다
    const today = await boxOf(page.getByText("오늘", { exact: true }).first());
    expect(Math.abs(bc - (today.y + today.height / 2))).toBeGreaterThan(
      today.height,
    );
  });

  test("create_edit_button_is_absent_with_zero_questions_and_appears_after_adding_one", async ({
    page,
  }) => {
    await openStep2(page, "직접 짓기");
    await expect(
      editButton(page),
      '보이는 질문이 0개면 "편집"이 없다',
    ).toHaveCount(0);
    await addQuestion(page, "직접 지은 질문은?");
    await expect(editButton(page)).toHaveCount(1);
  });
});

test.describe("create step 2: edit mode", () => {
  test("create_pressing_edit_turns_it_into_done_keeps_focus_and_has_no_aria_pressed", async ({
    page,
  }) => {
    await openStep2(page);
    await editButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(doneButton(page), '글자가 "완료"로 바뀐다').toHaveCount(1);
    await expect(editButton(page)).toHaveCount(0);
    await expect(doneButton(page), "포커스는 그 단추에 남는다").toBeFocused();
    await expect(
      doneButton(page),
      "aria-pressed를 쓰지 않는다",
    ).not.toHaveAttribute("aria-pressed", /.*/);
    await page.keyboard.press("Enter");
    await expect(editButton(page)).toBeFocused();
    await expect(editButton(page)).not.toHaveAttribute("aria-pressed", /.*/);
  });

  test("create_edit_mode_rows_are_minus_text_handle_and_the_text_is_not_a_button", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    for (const t of ALL) {
      await expect(minus(page, t), `− : ${t}`).toHaveCount(1);
      await expect(
        textButton(page, t),
        `편집 모드의 글은 버튼이 아니다: ${t}`,
      ).toHaveCount(0);
    }
    // ≡ 는 구역에 둘 이상일 때만(#674): 지난날 넷
    for (const t of [P1, P2, P3, P4])
      await expect(handle(page, t)).toHaveCount(1);
    await expect(handle(page, NOW_Q)).toHaveCount(0);
    await expect(handle(page, NEXT_Q)).toHaveCount(0);
    // 읽기 순서: "{글} 빼기 버튼, {글}, {글} 옮기기 버튼"
    expect(await isBefore(minus(page, P2), rowText(page, P2))).toBe(true);
    expect(await isBefore(rowText(page, P2), handle(page, P2))).toBe(true);
    // 자리: − 왼쪽(48×48), ≡ 오른쪽
    const m = await boxOf(minus(page, P2));
    const t = await boxOf(rowText(page, P2));
    const h = await boxOf(handle(page, P2));
    expect(m.width).toBeGreaterThanOrEqual(47.5);
    expect(m.height).toBeGreaterThanOrEqual(47.5);
    expect(m.x + m.width / 2).toBeLessThan(t.x);
    expect(h.x + h.width / 2).toBeGreaterThan(t.x + t.width / 2);
  });

  test("create_pressing_the_text_in_edit_mode_does_nothing", async ({
    page,
  }) => {
    const api = await openStep2(page);
    await enterEdit(page);
    await rowText(page, P3).click();
    await expectNoDialog(page);
    await expect(doneButton(page), "편집 모드 그대로").toBeVisible();
    await expectOrder(page, ALL);
    expect(await finishCreate(page, api)).toEqual(ALL);
  });

  test("create_edit_mode_hides_add_question_and_done_brings_it_back", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    await expect(
      addQuestionButton(page),
      '편집 모드에서는 "+ 질문 더하기"가 없다',
    ).toHaveCount(0);
    await leaveEdit(page);
    await expect(addQuestionButton(page)).toBeVisible();
    await expect(allMinus(page)).toHaveCount(0);
    await expect(allHandles(page)).toHaveCount(0);
  });

  test("create_done_sends_nothing", async ({ page }) => {
    const api = await openStep2(page);
    const n = api.calls.length;
    await enterEdit(page);
    await leaveEdit(page);
    await page.waitForTimeout(200);
    expect(api.calls.slice(n).filter((c) => c.method !== "GET")).toEqual([]);
  });
});

test.describe("create step 2: minus and undo", () => {
  test("create_minus_removes_at_once_without_a_sheet_and_shows_an_undo_toast_that_does_not_take_focus", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    await minus(page, P2).click();
    await expectNoDialog(page);
    await expect(
      page.getByText(P2, { exact: true }),
      "확인 없이 바로 빠진다",
    ).toHaveCount(0);
    const toast = statusWith(page, REMOVED_TOAST);
    await expect(toast, '토스트 role=status "질문을 뺐어요"').toHaveCount(1);
    await expect(undoButton(page)).toBeVisible();
    expect(await focusInside(toast), "토스트는 포커스를 가져가지 않는다").toBe(
      false,
    );
    await expect(doneButton(page), "편집 모드 그대로").toBeVisible();
  });

  test("create_undo_puts_the_question_back_in_its_zone_and_place_and_focuses_its_minus", async ({
    page,
  }) => {
    const api = await openStep2(page);
    await enterEdit(page);
    await minus(page, P2).click();
    await expect(page.getByText(P2, { exact: true })).toHaveCount(0);
    await undoButton(page).click();
    await expectOrder(page, ALL, "되돌리면 제자리(12-22 대표)");
    await expect(
      minus(page, P2),
      "포커스는 돌아온 줄의 −(편집 모드)",
    ).toBeFocused();
    await expect(undoButton(page)).toHaveCount(0);
    expect(await finishCreate(page, api)).toEqual(ALL);
  });

  test("create_removing_another_row_replaces_the_toast_and_the_first_removal_cannot_be_undone", async ({
    page,
  }) => {
    const api = await openStep2(page);
    await enterEdit(page);
    await minus(page, P1).click();
    await expect(page.getByText(P1, { exact: true })).toHaveCount(0);
    await minus(page, NOW_Q).click();
    await expect(page.getByText(NOW_Q, { exact: true })).toHaveCount(0);
    await expect(
      statusWith(page, REMOVED_TOAST),
      "앞 토스트가 사라지고 새 토스트 하나",
    ).toHaveCount(1);
    await expect(undoButton(page)).toHaveCount(1);
    await undoButton(page).click();
    await expect(rowText(page, NOW_Q)).toBeVisible();
    await expect(
      page.getByText(P1, { exact: true }),
      "앞의 빼기는 되돌릴 수 없다",
    ).toHaveCount(0);
    expect(await finishCreate(page, api)).toEqual([P2, P3, P4, NOW_Q, NEXT_Q]);
  });

  test("create_done_keeps_the_toast_and_undo_returns_a_normal_row_with_focus_on_its_text", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    await minus(page, P3).click();
    await leaveEdit(page);
    await expect(
      statusWith(page, REMOVED_TOAST),
      '"완료"를 눌러도 토스트는 남는다',
    ).toHaveCount(1);
    await undoButton(page).click();
    await expectOrder(page, ALL);
    await expect(
      textButton(page, P3),
      "돌아온 줄은 평소 모드 모양",
    ).toHaveCount(1);
    await expect(allMinus(page)).toHaveCount(0);
    await expect(
      textButton(page, P3),
      "포커스는 글 버튼(평소 모드)",
    ).toBeFocused();
  });

  const leaveCases = [
    { id: "next", heading: STEP3 },
    { id: "back", heading: "무엇을 돌아볼까요?" },
  ] as const;
  for (const { id, heading } of leaveCases) {
    test(`create_leaving_by_${id}_drops_the_toast_keeps_the_removal_and_comes_back_in_normal_mode`, async ({
      page,
    }) => {
      await openStep2(page);
      await enterEdit(page);
      await minus(page, P4).click();
      await expect(undoButton(page)).toBeVisible();
      if (id === "next") await next(page).click();
      else await backButton(page).click();
      await expect(stepHeading(page, heading)).toBeVisible();
      await expect(
        statusWith(page, REMOVED_TOAST),
        "화면을 떠나면 토스트가 사라진다",
      ).toHaveCount(0);
      await expect(undoButton(page)).toHaveCount(0);
      if (id === "next") await backButton(page).click();
      else await next(page).click();
      await expect(stepHeading(page, STEP2)).toBeVisible();
      await expect(
        editButton(page),
        "돌아오면 평소 모드(편집 모드는 기억하지 않는다)",
      ).toBeVisible();
      await expect(doneButton(page)).toHaveCount(0);
      await expect(allMinus(page)).toHaveCount(0);
      await expect(
        page.getByText(P4, { exact: true }),
        "뺀 것은 그대로",
      ).toHaveCount(0);
    });
  }

  test("create_reload_opens_question_tidying_in_normal_mode", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    await page.reload();
    const step2 = stepHeading(page, STEP2);
    await expect(
      step2.or(stepHeading(page, "무엇을 돌아볼까요?")),
    ).toBeVisible();
    if (!(await step2.isVisible())) {
      await setCard(page, "연말 회고").click();
      await next(page).click();
      await expect(step2).toBeVisible();
    }
    await expect(editButton(page)).toBeVisible();
    await expect(doneButton(page)).toHaveCount(0);
  });
});

test.describe("create step 2: zero and thirty", () => {
  test("create_removing_the_last_question_ends_edit_mode_shows_add_and_focuses_it_then_next_shows_the_zero_error", async ({
    page,
  }) => {
    const api = await openStep2(page, "직접 짓기");
    const ONLY = "하나뿐인 질문은?";
    await addQuestion(page, ONLY);
    await enterEdit(page);
    await minus(page, ONLY).click();
    await expectNoDialog(page);
    await expect(page.getByText(ONLY, { exact: true })).toHaveCount(0);
    await expect(doneButton(page), "0개가 되면 편집 모드가 끝난다").toHaveCount(
      0,
    );
    await expect(editButton(page), '"편집" 단추도 없어진다').toHaveCount(0);
    await expect(addQuestionButton(page)).toBeVisible();
    await expect(
      addQuestionButton(page),
      '줄이 하나도 없으면 포커스는 "+ 질문 더하기"',
    ).toBeFocused();
    await expect(statusWith(page, REMOVED_TOAST)).toHaveCount(1);
    await next(page).click();
    await expect(alertWith(page), '0개로 "다음": 오류 한 문장').toHaveCount(1);
    await expect(stepHeading(page, STEP2)).toBeVisible();
    expect(api.callsTo("POST /seasons")).toHaveLength(0);
  });

  test("create_undo_from_zero_brings_the_row_back_in_normal_mode_and_clears_the_zero_error", async ({
    page,
  }) => {
    await openStep2(page, "직접 짓기");
    const ONLY = "하나뿐인 질문은?";
    await addQuestion(page, ONLY);
    await enterEdit(page);
    await minus(page, ONLY).click();
    await next(page).click();
    await expect(alertWith(page)).toHaveCount(1);
    await undoButton(page).click();
    await expect(rowText(page, ONLY)).toBeVisible();
    await expect(textButton(page, ONLY), "평소 모드 줄").toHaveCount(1);
    await expect(editButton(page)).toBeVisible();
    await expect(alertWith(page), "0개 오류가 사라진다").toHaveCount(0);
    await next(page).click();
    await expect(stepHeading(page, STEP3)).toBeVisible();
  });

  test("create_thirty_in_edit_mode_hides_the_thirty_line_and_after_one_removal_done_shows_add", async ({
    page,
  }) => {
    const api = await installApi(page, { loggedIn: true });
    setYearEndQuestions(api, THIRTY);
    await toStep2(page, "연말 회고");
    await expect(
      page.getByText(THIRTY_LINE, { exact: true }),
      "평소 모드 30개: 30개 문장",
    ).toBeVisible();
    await expect(addQuestionButton(page)).toHaveCount(0);
    await enterEdit(page);
    await expect(
      page.getByText(THIRTY_LINE, { exact: true }),
      "편집 모드: 30개 문장도 숨는다",
    ).toHaveCount(0);
    await minus(page, THIRTY[0]?.text ?? "").click();
    await expect(
      addQuestionButton(page),
      "편집 모드에서는 29개여도 더하기가 없다",
    ).toHaveCount(0);
    await leaveEdit(page);
    await expect(
      addQuestionButton(page),
      '"완료" 뒤 29개: "+ 질문 더하기"가 돌아온다',
    ).toBeVisible();
    await expect(page.getByText(THIRTY_LINE, { exact: true })).toHaveCount(0);
  });

  test("create_undo_with_thirty_visible_is_refused_with_the_thirty_line", async ({
    page,
  }) => {
    const api = await installApi(page, { loggedIn: true });
    setYearEndQuestions(api, THIRTY);
    await toStep2(page, "연말 회고");
    const gone = THIRTY[3]?.text ?? "";
    await enterEdit(page);
    await minus(page, gone).click();
    await leaveEdit(page);
    await addQuestion(page, "서른째로 더한 질문은?");
    await expect(
      undoButton(page),
      '"완료"·더하기 뒤에도 토스트의 되돌리기가 남아 있어야 이 경계를 볼 수 있다',
    ).toBeVisible();
    await undoButton(page).click();
    await expect(
      statusWith(page, THIRTY_LINE),
      "되돌리지 않고 30개 토스트",
    ).toHaveCount(1);
    await expect(page.getByText(gone, { exact: true })).toHaveCount(0);
    const sent = await finishCreate(page, api);
    expect(sent).toHaveLength(30);
    expect(sent).not.toContain(gone);
  });
});

test.describe("create step 2: focus and keyboard", () => {
  test("create_focus_after_minus_goes_to_next_row_then_previous_row_then_next_zone_then_previous_zone", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    // 같은 구역 다음 줄
    await minus(page, P2).click();
    await expect(minus(page, P3)).toBeFocused();
    // 구역 끝 줄: 앞 줄
    await minus(page, P4).click();
    await expect(minus(page, P3)).toBeFocused();
    // 구역이 빔(오늘 하나뿐): 다음 구역 첫 줄
    await minus(page, NOW_Q).click();
    await expect(minus(page, NEXT_Q)).toBeFocused();
    // 마지막 구역이 빔: 앞 구역 끝 줄
    await minus(page, NEXT_Q).click();
    await expect(minus(page, P3)).toBeFocused();
  });

  test("create_tab_order_in_edit_mode_is_done_then_minus_then_handle_row_by_row", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "WebKit은 기본 설정에서 Tab이 단추를 건너뛴다(azit-bubble README 6)",
    );
    await openStep2(page);
    await editButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(doneButton(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(minus(page, P1)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(handle(page, P1)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      minus(page, P2),
      "글은 버튼이 아니라 Tab이 서지 않는다",
    ).toBeFocused();
    await handle(page, P4).focus();
    await page.keyboard.press("Tab");
    await expect(minus(page, NOW_Q), "다음 구역").toBeFocused();
    await page.keyboard.press("Tab");
    await expect(minus(page, NEXT_Q), "≡ 없는 줄은 − 다음 줄로").toBeFocused();
    await page.keyboard.press("Tab");
    await expect(next(page), '마지막 구역 뒤 "다음"').toBeFocused();
  });

  test("create_escape_cancels_only_the_lift_and_keeps_edit_mode", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    await handle(page, P2).click();
    await expect(handle(page, P2)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(liftedHandles(page)).toHaveCount(0);
    await expect(
      doneButton(page),
      "Esc는 편집 모드를 끝내지 않는다",
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      doneButton(page),
      "들린 것이 없을 때 Esc도 편집 모드를 끝내지 않는다",
    ).toBeVisible();
    await expect(minus(page, P1)).toHaveCount(1);
  });

  test("create_minus_while_lifted_cancels_the_lift_and_removes", async ({
    page,
  }) => {
    const api = await openStep2(page);
    await enterEdit(page);
    await handle(page, P1).click();
    await expect(handle(page, P1)).toHaveAttribute("aria-pressed", "true");
    await minus(page, P3).click();
    await expect(page.getByText(P3, { exact: true })).toHaveCount(0);
    await expect(liftedHandles(page)).toHaveCount(0);
    await expectOrder(page, [P1, P2, P4, NOW_Q, NEXT_Q], "들린 줄은 제자리");
    expect(await finishCreate(page, api)).toEqual([P1, P2, P4, NOW_Q, NEXT_Q]);
  });

  test("create_done_while_lifted_cancels_the_lift_and_ends_edit_mode", async ({
    page,
  }) => {
    await openStep2(page);
    await enterEdit(page);
    await handle(page, P4).click();
    await leaveEdit(page);
    await expect(allHandles(page)).toHaveCount(0);
    await expectOrder(page, ALL);
    await textButton(page, P1).click();
    await expect(
      dialog(page),
      "평소 모드: 글 누르기 = 고치기 시트",
    ).toBeVisible();
  });

  test("create_next_while_lifted_cancels_the_lift_and_goes_on_with_the_same_order", async ({
    page,
  }) => {
    const api = await openStep2(page);
    await enterEdit(page);
    await handle(page, P4).click();
    expect(
      await finishCreate(page, api),
      '"다음"은 편집 모드를 끝내고 그 일을 한다',
    ).toEqual(ALL);
  });
});

test.describe("create step 2: properties", () => {
  test("create_any_removals_with_an_optional_undo_send_the_remaining_questions_in_their_order", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const api = await installApi(page, { loggedIn: true });
    setYearEndQuestions(api, SMALL_SET);
    await fc.assert(
      fc.asyncProperty(
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5], { minLength: 1, maxLength: 5 }),
        fc.boolean(),
        async (picks, undo) => {
          await toStep2(page, "연말 회고");
          await enterEdit(page);
          const removed = picks.map((i) => ALL[i] ?? "");
          for (const t of removed) {
            await minus(page, t).click();
            await expect(page.getByText(t, { exact: true })).toHaveCount(0);
          }
          const last = removed.at(-1);
          if (undo) {
            await undoButton(page).click();
            await expect(rowText(page, last ?? "")).toBeVisible();
          }
          const want = ALL.filter(
            (t) => !removed.includes(t) || (undo && t === last),
          );
          await expectOrder(page, want);
          expect(await finishCreate(page, api)).toEqual(want);
        },
      ),
      { numRuns: 6, seed: 675 },
    );
  });
});
