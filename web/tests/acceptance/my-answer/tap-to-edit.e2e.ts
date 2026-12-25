// 12-22 #691 "글 칸을 눌러 고치기": 머리 [고치기]가 없다. 내 답 읽기에서 글 칸을 짧게 누르면 고치기(바뀐 글 없음)다.
// 머리 오른쪽은 바뀐 글이 없으면 ⋯, 있으면 알약 "저장". 끌기·고르기·길게 누름은 고치기가 아니다. 연필은 내 답 읽기에만.
// 명세: docs/design/flows/03-answer.md "글 칸을 눌러 고치기"(상태 이름, 화면 표, 1 들어가기 표, 2 커서, 3 나가기 표, 4 ⋯와 알약,
// 7 읽기 전용, 8 고칠 수 있다는 표시, 새로고침 표, "절대 일어나지 않는다" 1–4), 문구 docs/content/my-answer-read-edit-copy.md 26·27.
// 연필은 공개 이름이 없다(장식, aria-hidden). 찾는 법은 pencilBox(README "모호한 점").
// 이 파일은 WebKit 목록에도 있다(ci.yml). 터치 끌기(CDP)만 Chromium에서 돈다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import fc from "fast-check";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import { installBefore, setSeasonClosed } from "../closed-season/helpers";
import { Touch, centerOf, twoFrames } from "../answer-menu/places";
import {
  ACTIONS,
  CLOSED_LINE,
  EDIT_HINT,
  accessibleDescriptionOf,
  caretAtEnd,
  closeEdit,
  closeRead,
  deviceHas,
  discardSheet,
  editableFocused,
  expectChanged,
  expectEditMode,
  expectReadMode,
  leaveAgainIn,
  leaveIn,
  makeTempSaved,
  alreadyLink,
  expectTempRow,
  mineRow,
  moreIn,
  nonGetCalls,
  paper,
  patches,
  privateMineRow,
  readByline,
  saveIn,
  settled,
  tapToEdit,
  tempLoad,
  tempRegion,
  textBox,
  textOf,
  textareaFocused,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];
const PRIVATE_Q0 = [
  { question: 0, body: MY_Q0, is_private: true },
  { question: 1, body: MY_Q1 },
];
/** 끌어 스크롤할 만큼 긴 내 답 */
const LONG = Array.from(
  { length: 40 },
  (_, i) => `${i + 1}번째 줄: 겨울 아침의 작은 기쁨`,
).join("\n");
/** 고치기 아래 줄(화면 순서 5, 공개 전): "{닉네임}{으로/로} 남겨요" */
const EDIT_LINE = /털실로 남겨요/;

async function openRead(
  page: Page,
  mine: {
    question: number;
    body: string;
    is_private?: boolean;
  }[] = TWO_VISIBLE,
  body = MY_Q0,
) {
  const api = await installBeforeApi(page, { mine });
  await openYard(page);
  await openSheet(page);
  const first = mine[0];
  await (
    first?.is_private ? privateMineRow(page, q(0)) : mineRow(page, q(0))
  ).click();
  await expectReadMode(page, body);
  return api;
}

/** 내 답 읽기 그대로: 입력칸 포커스 없음, 머리 ⋯, 알약 없음, × 이름 "닫기" */
async function expectStillRead(page: Page, why: string): Promise<void> {
  expect(await editableFocused(page), `${why}: 입력칸 포커스 없음`).toBe(false);
  await expect(moreIn(page), `${why}: 머리 ⋯`).toBeVisible();
  await expect(saveIn(page), `${why}: 알약 없음`).toHaveCount(0);
  await expect(closeRead(page), `${why}: × 이름 "닫기"`).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };

/**
 * 좌표로 누르기·재기 전에 화면 전체의 끝이 있는 움직임(글쓰기 여는 움직임, 뒤 시트 닫힘 등)이 끝나기를 기다린다.
 * 움직이는 중에 좌표로 누르면 다른 요소가 그 자리를 덮고 있을 수 있다(12-22 검증: 닫힌 시즌 고르기가 그래서 실패했다).
 */
const settledAll = (page: Page) => settled(page.locator("body"));

/**
 * 연필(03 #691 화면 표 "글 칸 오른쪽 아래, 장식(aria-hidden)"): 글쓰기 안의 보이는 aria-hidden 요소 가운데
 * 크기 8–64px이고 가운데가 글 칸 상자(바깥 24px까지)의 오른쪽 아래 사분면에 있는 것. 없으면 null.
 */
async function pencilBox(page: Page): Promise<Box | null> {
  // 글쓰기가 열리거나 연필이 흐려지는 움직임 중에 재지 않는다
  await settledAll(page);
  return textBox(page).evaluate((tb) => {
    const d = tb.closest('[role="dialog"]') ?? document.body;
    const r = tb.getBoundingClientRect();
    const shown = (el: Element) => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (
          s.display === "none" ||
          s.visibility === "hidden" ||
          Number(s.opacity) === 0
        )
          return false;
      }
      return true;
    };
    for (const el of d.querySelectorAll('[aria-hidden="true"]')) {
      const b = el.getBoundingClientRect();
      if (b.width < 8 || b.height < 8 || b.width > 64 || b.height > 64)
        continue;
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      const inRightBottom =
        cx >= r.x + r.width / 2 &&
        cx <= r.right + 24 &&
        cy >= r.y + r.height / 2 &&
        cy <= r.bottom + 24;
      if (inRightBottom && shown(el))
        return { x: b.x, y: b.y, width: b.width, height: b.height };
    }
    return null;
  });
}

/** 지금 고른 글(입력칸이면 selectionStart–End, 아니면 문서 고르기) */
async function selectedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const t = document.querySelector<HTMLTextAreaElement>(
      '[role="dialog"] textarea',
    );
    const fromDoc = window.getSelection()?.toString() ?? "";
    if (fromDoc) return fromDoc;
    if (t && t.selectionStart !== t.selectionEnd)
      return t.value.slice(t.selectionStart, t.selectionEnd);
    return "";
  });
}

/** 마우스로 글 칸 첫 줄의 글을 끌어 고른다 */
async function mouseSelectFirstLine(page: Page): Promise<void> {
  await settledAll(page);
  const b = await textBox(page).boundingBox();
  if (!b) throw new Error("글 칸 상자가 없다");
  const y = b.y + 16;
  await page.mouse.move(b.x + 6, y);
  await page.mouse.down();
  await page.mouse.move(b.x + Math.min(b.width - 12, 180), y, { steps: 8 });
  await page.mouse.up();
  await twoFrames(page);
}

/**
 * 길게 눌러 고른 끝 모양: 글 칸 위 pointerdown(touch) → 그 사이 글이 골라짐 → pointerup → click.
 * 누름이 끝날 때 글 칸 안에 고른 글이 있다(03 #691 1 "누름이 끝날 때 글 칸 안에 고른 글이 있음").
 */
async function pressEndingWithSelection(
  page: Page,
  box: Locator,
): Promise<void> {
  const c = await centerOf(box);
  await box.evaluate(
    (el, [x, y]) => {
      const init = {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: 9,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: y,
        button: 0,
      };
      el.dispatchEvent(
        new PointerEvent("pointerdown", { ...init, buttons: 1 }),
      );
      // 길게 눌러 낱말이 골라졌다
      if (el instanceof HTMLTextAreaElement) {
        el.setSelectionRange(0, 3);
      } else {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const node = walker.nextNode();
        if (node) {
          const range = document.createRange();
          range.setStart(node, 0);
          range.setEnd(node, Math.min(3, node.textContent?.length ?? 0));
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      }
      el.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
      el.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          detail: 1,
          clientX: x,
          clientY: y,
        }),
      );
    },
    [c.x, c.y] as const,
  );
  await twoFrames(page);
}

test.describe("entering edit by pressing the text box (03 #691 1 들어가기)", () => {
  test("pressing_the_text_box_once_enters_unchanged_edit_with_focus_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openRead(page);
    const before = nonGetCalls(api).length;
    await tapToEdit(page);
    await expectEditMode(page, MY_Q0);
    await expect(paper(page), "글은 바뀌지 않는다").toHaveValue(MY_Q0);
    await twoFrames(page);
    expect(nonGetCalls(api).length, "서버에 아무것도 보내지 않는다").toBe(
      before,
    );
  });

  test("pressing_the_text_box_of_a_private_answer_enters_unchanged_edit_with_the_more_button", async ({
    page,
  }) => {
    // 9: 나만 보는 답도 같은 규칙
    await openRead(page, PRIVATE_Q0);
    await tapToEdit(page);
    await expectEditMode(page, MY_Q0);
  });

  test("tapping_the_text_box_with_a_finger_enters_unchanged_edit", async ({
    page,
  }) => {
    // 손가락 탭(hasTouch 프로젝트)
    await openRead(page);
    await textBox(page).tap();
    await expect(paper(page)).toBeFocused();
    await expectEditMode(page, MY_Q0);
  });

  test("right_after_opening_the_writer_it_is_read_mode_with_focus_on_close", async ({
    page,
  }) => {
    // 1 표 마지막 줄, 절대 2: 저절로 고치기가 되지 않는다
    await openRead(page);
    expect(await textareaFocused(page)).toBe(false);
    await expect(closeRead(page)).toBeFocused();
    await twoFrames(page);
    await expectStillRead(page, "연 직후");
  });

  test("mouse_drag_selecting_text_does_not_enter_edit_and_keeps_the_selection", async ({
    page,
  }) => {
    const api = await openRead(page);
    await mouseSelectFirstLine(page);
    expect(await selectedText(page), "글은 고를 수 있다(#479)").not.toBe("");
    await expectStillRead(page, "마우스로 끌어 고름");
    expect(nonGetCalls(api)).toHaveLength(0);
  });

  test("a_press_that_ends_with_selected_text_does_not_enter_edit_and_keeps_the_selection", async ({
    page,
  }) => {
    // 길게 눌러 고름(복사): 바뀌지 않는다. 키보드가 열리지 않는다. 고른 글은 남는다
    await openRead(page);
    await pressEndingWithSelection(page, textBox(page));
    await expectStillRead(page, "누름이 끝날 때 고른 글이 있음");
    expect(await selectedText(page), "고른 글은 복사할 수 있다").not.toBe("");
  });

  test("pressing_the_text_box_with_selected_text_only_clears_the_selection_and_the_next_press_enters_edit", async ({
    page,
  }) => {
    // 한 누름이 두 일을 하지 않는다
    await openRead(page);
    await mouseSelectFirstLine(page);
    expect(await selectedText(page)).not.toBe("");
    await settledAll(page);
    const c = await centerOf(textBox(page));
    await page.mouse.click(c.x, c.y);
    await twoFrames(page);
    await expectStillRead(page, "고른 글이 있는 채 누름");
    expect(await selectedText(page), "고르기만 풀린다").toBe("");
    await page.mouse.click(c.x, c.y);
    await expect(paper(page), "다음 짧은 누름이 고치기").toBeFocused();
    await expectEditMode(page, MY_Q0);
  });

  test("drag_scrolling_over_the_text_box_with_a_finger_does_not_enter_edit", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "터치 끌기는 CDP(Chromium)만 된다. 같은 규칙의 마우스 시험은 두 브라우저에서 돈다",
    );
    await openRead(page, [{ question: 0, body: LONG }], LONG);
    await settledAll(page);
    const b = await textBox(page).boundingBox();
    if (!b) throw new Error("글 칸 상자가 없다");
    const x = b.x + b.width / 2;
    const y0 = Math.min(b.y + b.height - 20, b.y + 300);
    const touch = await Touch.open(page);
    await touch.start(x, y0);
    await touch.drag(x, y0, x, Math.max(b.y + 10, y0 - 220), 10);
    await touch.end();
    await twoFrames(page);
    await expectStillRead(page, "끌어 스크롤");
  });

  test("pressing_the_pencil_enters_edit_like_pressing_the_text_box", async ({
    page,
  }) => {
    await openRead(page);
    const p = await pencilBox(page);
    expect(p, "내 답 읽기에는 연필이 있다").not.toBeNull();
    if (!p) return;
    await page.mouse.click(p.x + p.width / 2, p.y + p.height / 2);
    await expect(paper(page)).toBeFocused();
    await expectEditMode(page, MY_Q0);
  });

  test("pressing_the_empty_space_below_a_short_text_inside_the_text_box_enters_edit", async ({
    page,
  }) => {
    // 글 칸 = 입력칸 상자 전체
    const SHORT = "짧은 글";
    await openRead(page, [{ question: 0, body: SHORT }], SHORT);
    await settledAll(page);
    const b = await textBox(page).boundingBox();
    if (!b) throw new Error("글 칸 상자가 없다");
    await page.mouse.click(b.x + b.width / 3, b.y + b.height - 6);
    await expect(paper(page)).toBeFocused();
    await expectEditMode(page, SHORT);
  });

  for (const c of [
    {
      id: "question_line",
      at: (p: Page) => writer(p).getByText(q(0).text).first(),
    },
    {
      id: "bottom_line",
      at: (p: Page) => writer(p).getByText(readByline("털실"), { exact: true }),
    },
  ]) {
    test(`pressing_the_${c.id}_does_not_enter_edit`, async ({ page }) => {
      const api = await openRead(page);
      await expect(c.at(page)).toBeVisible();
      await c.at(page).click();
      await twoFrames(page);
      await expectStillRead(page, c.id);
      expect(nonGetCalls(api)).toHaveLength(0);
    });
  }

  test("pressing_the_blank_of_the_temp_saved_row_does_not_enter_edit", async ({
    page,
  }) => {
    await makeTempSaved(page, {
      written: "기기에만 남은 새 글",
      existing: MY_Q0,
    });
    await alreadyLink(page).click();
    await expectTempRow(page, "기기에만 남은 새 글");
    await settledAll(page);
    const r = await tempRegion(page).boundingBox();
    if (!r) throw new Error("임시 저장 줄이 없다");
    // 줄의 왼쪽 위 빈 곳(제목 앞 안쪽 여백)
    await page.mouse.click(r.x + 4, r.y + 4);
    await twoFrames(page);
    await expectStillRead(page, "임시 저장 줄의 빈 곳");
    await expect(tempRegion(page), "임시 저장 줄 그대로").toBeVisible();
  });

  test("tab_into_the_text_box_enters_unchanged_edit_with_the_caret_at_the_end", async ({
    page,
  }) => {
    // 2: Tab으로 오면 커서는 글 끝
    await openRead(page);
    for (let i = 0; i < 8 && !(await textareaFocused(page)); i += 1)
      await page.keyboard.press("Tab");
    await expect(paper(page), "Tab으로 글 칸에 닿는다").toBeFocused();
    await expectEditMode(page, MY_Q0);
    expect(await caretAtEnd(page), "커서는 글 끝").toBe(true);
  });

  test("pressing_the_text_box_while_the_menu_is_open_only_closes_the_menu", async ({
    page,
  }) => {
    await openRead(page);
    await moreIn(page).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await settledAll(page);
    const c = await centerOf(textBox(page));
    await page.mouse.click(c.x, c.y);
    await expect(menu, "메뉴만 닫힌다").toHaveCount(0);
    await twoFrames(page);
    await expectStillRead(page, "메뉴가 열린 채 누름");
  });

  test("the_editable_text_box_has_the_accessible_description", async ({
    page,
  }) => {
    // 8: 접근 설명 "눌러서 고칠 수 있어요"(문구 27, aria-describedby). 첫 방문 한 줄 안내는 두지 않는다(Q3-691b A, 시험하지 않음: README 모호한 점)
    await openRead(page);
    expect(await accessibleDescriptionOf(textBox(page))).toContain(EDIT_HINT);
  });
});

test.describe("boundaries (03 #691 경계)", () => {
  test("pressing_the_text_box_while_offline_still_enters_edit", async ({
    page,
    context,
  }) => {
    // 끊긴 채 글 칸을 누름: 고치기가 된다(기기 안의 일)
    await openRead(page);
    await context.setOffline(true);
    await tapToEdit(page);
    await expectEditMode(page, MY_Q0);
    await context.setOffline(false);
  });
});

test.describe("pencil only in read mode (03 #691 8)", () => {
  test("pencil_is_shown_in_read_mode_and_hidden_from_assistive_technology", async ({
    page,
  }) => {
    await openRead(page);
    expect(await pencilBox(page), "내 답 읽기: 연필 있음").not.toBeNull();
  });

  test("pencil_is_gone_in_unchanged_edit_and_in_changed_edit_and_comes_back_in_read_mode", async ({
    page,
  }) => {
    await openRead(page);
    await tapToEdit(page);
    // 연필이 흐려지며 사라지면 그 사이에는 아직 보인다. 사라질 때까지 기다린다
    await expect
      .poll(() => pencilBox(page), {
        message: "고치기(바뀐 글 없음): 연필 없음",
      })
      .toBeNull();
    await paper(page).press("End");
    await paper(page).pressSequentially(" 더");
    await expect(saveIn(page)).toBeVisible();
    await settled(writer(page));
    expect(await pencilBox(page), "고치기(바뀐 글 있음): 연필 없음").toBeNull();
    for (let i = 0; i < 2; i += 1) await paper(page).press("Backspace");
    await expect(paper(page)).toHaveValue(MY_Q0);
    await paper(page).evaluate((el) => (el as HTMLElement).blur());
    await expect(moreIn(page)).toBeVisible();
    await expect
      .poll(async () => (await pencilBox(page)) !== null, {
        message: "포커스가 나가 내 답 읽기: 연필이 다시 보인다",
      })
      .toBe(true);
  });
});

test.describe("leaving and the head (03 #691 3 나가기, 4 ⋯와 알약)", () => {
  test("focus_leaving_an_unchanged_edit_returns_to_read_mode_without_asking", async ({
    page,
  }) => {
    const api = await openRead(page);
    await tapToEdit(page);
    await paper(page).evaluate((el) => (el as HTMLElement).blur());
    await twoFrames(page);
    await expectStillRead(page, "키보드 내림");
    await expect(writer(page), "글쓰기는 열린 채").toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(nonGetCalls(api)).toHaveLength(0);
  });

  test("more_in_unchanged_edit_leaves_the_text_box_and_opens_the_menu_with_only_delete", async ({
    page,
  }) => {
    await openRead(page);
    await tapToEdit(page);
    await moreIn(page).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    expect(await editableFocused(page), "입력칸 포커스가 빠진다").toBe(false);
    await expect(menu.getByRole("menuitem")).toHaveCount(1);
    await expect(
      menu.getByRole("menuitem", { name: "지우기", exact: true }),
    ).toBeVisible();
  });

  test("focus_leaving_a_changed_edit_keeps_the_save_pill_and_pressing_the_text_box_again_focuses_it", async ({
    page,
  }) => {
    await openRead(page);
    await tapToEdit(page);
    await paper(page).press("End");
    await paper(page).pressSequentially(" 더");
    await expectChanged(page, `${MY_Q0} 더`);
    await paper(page).evaluate((el) => (el as HTMLElement).blur());
    await twoFrames(page);
    await expectChanged(page, `${MY_Q0} 더`, { focused: false });
    await textBox(page).click();
    await expect(paper(page), "다시 누르면 포커스").toBeFocused();
    await expect(paper(page)).toHaveValue(`${MY_Q0} 더`);
  });

  test("the_bottom_line_and_head_change_with_the_text_and_come_back_when_restored", async ({
    page,
  }) => {
    // 화면 표: 바뀐 글 없음 = 읽기 아래 줄, 있음 = 고치기 아래 줄. 머리와 같은 때 바뀐다
    await openRead(page);
    const readLine = writer(page).getByText(readByline("털실"), {
      exact: true,
    });
    await tapToEdit(page);
    await expect(
      readLine,
      "키보드만 올린 것은 아직 고친 것이 아니다",
    ).toBeVisible();
    await expect(writer(page).getByText(EDIT_LINE)).toHaveCount(0);
    await paper(page).press("End");
    await paper(page).pressSequentially("!");
    await expect(saveIn(page)).toBeVisible();
    await expect(writer(page).getByText(EDIT_LINE).first()).toBeVisible();
    await expect(readLine).toHaveCount(0);
    await paper(page).press("Backspace");
    await expect(moreIn(page), "되돌리면 바로 ⋯").toBeVisible();
    await expect(saveIn(page)).toHaveCount(0);
    await expect(readLine).toBeVisible();
    await expect(writer(page).getByText(EDIT_LINE)).toHaveCount(0);
  });

  test("the_save_pill_appearing_keeps_focus_in_the_text_box_and_is_not_announced", async ({
    page,
  }) => {
    await openRead(page);
    await tapToEdit(page);
    await paper(page).press("End");
    await paper(page).pressSequentially("!");
    await expect(saveIn(page)).toBeVisible();
    await expect(paper(page), "포커스는 입력칸 그대로").toBeFocused();
    const announced = await saveIn(page).evaluate(
      (el) =>
        el.closest(
          '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"]',
        ) !== null,
    );
    expect(announced, "알약이 생긴 것을 소리로 알리지 않는다").toBe(false);
  });

  test("property_the_more_button_and_the_save_pill_are_never_shown_together", async ({
    page,
  }) => {
    // 절대 3: 바뀐 글 없음 ⇔ ⋯, 바뀐 글 있음 ⇔ "저장". 어떤 글을 쓰고 지워도 둘 중 하나만 보인다
    await openRead(page);
    await tapToEdit(page);
    const op = fc.constantFrom("a", "눈", " ", "Backspace");
    await fc.assert(
      fc.asyncProperty(
        fc.array(op, { minLength: 1, maxLength: 6 }),
        async (ops) => {
          await paper(page).focus();
          await paper(page).evaluate((el) => {
            const t = el as HTMLTextAreaElement;
            t.setSelectionRange(t.value.length, t.value.length);
          });
          for (const o of ops) {
            if (o === "Backspace") await page.keyboard.press("Backspace");
            else await page.keyboard.type(o);
            const value = await paper(page).inputValue();
            const changed = value !== MY_Q0;
            await expect(saveIn(page)).toHaveCount(changed ? 1 : 0);
            await expect(moreIn(page)).toHaveCount(changed ? 0 : 1);
            await expect(leaveIn(page)).toHaveCount(0);
          }
          // 기준 글로 되돌린다
          await paper(page).fill(MY_Q0);
          await expect(moreIn(page)).toBeVisible();
          await expect(saveIn(page)).toHaveCount(0);
        },
      ),
      { numRuns: 4 },
    );
  });

  test("close_names_follow_the_text_change", async ({ page }) => {
    // 문구 7a·7b: 바뀐 글 없음 "닫기", 있음 "고치지 않고 내 답으로 돌아가기"
    await openRead(page);
    await tapToEdit(page);
    await expect(closeRead(page)).toBeVisible();
    await expect(closeEdit(page)).toHaveCount(0);
    await paper(page).press("End");
    await paper(page).pressSequentially("!");
    await expect(closeEdit(page)).toBeVisible();
    await expect(closeRead(page)).toHaveCount(0);
  });
});

test.describe("reload (03 #691 새로고침 표)", () => {
  test("reload_in_unchanged_edit_reopens_read_mode_with_the_server_body", async ({
    page,
  }) => {
    await openRead(page);
    await tapToEdit(page);
    await expectEditMode(page, MY_Q0);
    await page.reload();
    await expectReadMode(page, MY_Q0);
  });

  test("restoring_the_base_text_removes_the_edit_copy_and_reload_reopens_read_mode", async ({
    page,
  }) => {
    // 새로고침 표 아래: 고치기 저장분은 바뀐 글 있음일 때만 둔다. 기준 글로 되돌리면 그 저장분을 지운다
    const TAIL = " 되돌릴 꼬리글";
    const api = await openRead(page);
    await tapToEdit(page);
    await paper(page).press("End");
    await paper(page).pressSequentially(TAIL);
    await expectChanged(page, `${MY_Q0}${TAIL}`);
    await expect
      .poll(() => deviceHas(page, TAIL.trim()), {
        message: "바뀐 글 있음: 고치던 글이 기기에 저장된다",
      })
      .toBe(true);
    await paper(page).fill(MY_Q0);
    await expectEditMode(page, MY_Q0);
    await expect
      .poll(() => deviceHas(page, TAIL.trim()), {
        message: "기준 글로 되돌리면 고치기 저장분을 지운다",
      })
      .toBe(false);
    await page.reload();
    await expectReadMode(page, MY_Q0);
    expect(nonGetCalls(api)).toHaveLength(0);
  });
});

test.describe("private answer links (03 #691 9)", () => {
  test("leave_again_from_an_unchanged_edit_sends_is_private_false_without_a_body", async ({
    page,
  }) => {
    // 고치기(바뀐 글 없음)에서 링크를 누르면 포커스가 먼저 빠져 내 답 읽기다. 그래서 본문 없이 보낸다
    const api = await openRead(page, PRIVATE_Q0);
    await tapToEdit(page);
    await expectEditMode(page, MY_Q0);
    await leaveAgainIn(page).click();
    await expect(toastExactly(page, "다시 남겼어요")).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body, "본문 없이").toEqual({ is_private: false });
  });

  test("leave_again_from_a_changed_edit_sends_the_edited_body_with_is_private_false", async ({
    page,
  }) => {
    // 반례: 바뀐 글 있음이면 고친 글로 보낸다({body, is_private: false})
    const api = await openRead(page, PRIVATE_Q0);
    await tapToEdit(page);
    await paper(page).press("End");
    await paper(page).pressSequentially(" 더");
    await expectChanged(page, `${MY_Q0} 더`);
    await leaveAgainIn(page).click();
    await expect(toastExactly(page, "다시 남겼어요")).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ body: `${MY_Q0} 더`, is_private: false });
  });
});

test.describe("loaded edit (03 #691 10)", () => {
  test("loaded_edit_of_a_text_equal_to_the_server_body_still_shows_save_without_more_and_asks_on_close", async ({
    page,
  }) => {
    // 임시 저장된 글이 기준 글과 한 글자도 다르지 않아도 불러온 고치기다(불러옴 표시가 기준)
    const SAME = "기기에도 서버에도 같은 글";
    const api = await makeTempSaved(page, { written: SAME, existing: SAME });
    await alreadyLink(page).click();
    // expectTempRow는 읽기 글 칸에 임시 저장된 글이 없음을 보는데, 여기서는 두 글이 같아 쓸 수 없다
    await expectReadMode(page, SAME);
    await expect(tempRegion(page), "임시 저장 줄").toBeVisible();
    const before = nonGetCalls(api).length;
    await tempLoad(page).click();
    await expectChanged(page, SAME);
    await closeEdit(page).click();
    await expect(discardSheet(page), "나가면 늘 나가기 확인 시트").toBeVisible();
    expect(nonGetCalls(api).length, "서버에 아무것도 보내지 않는다").toBe(
      before,
    );
  });
});

test.describe("read only in a closed season (03 #691 7)", () => {
  test("pressing_the_read_only_text_box_does_not_focus_change_or_show_a_pencil", async ({
    page,
  }) => {
    const api = await installBefore(page, { closed: true, mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0, { editable: false });
    expect(await pencilBox(page), "읽기 전용: 연필 없음").toBeNull();
    await expect(
      writer(page).getByText(CLOSED_LINE, { exact: true }),
      "아래 줄",
    ).toBeVisible();
    await settledAll(page);
    const c = await centerOf(textBox(page));
    await page.mouse.click(c.x, c.y);
    await twoFrames(page);
    expect(await editableFocused(page), "포커스·키보드 없음").toBe(false);
    await expect(
      writer(page).getByRole("button", { name: ACTIONS, exact: true }),
      "머리 ⋯ 그대로",
    ).toBeVisible();
    await expect(saveIn(page)).toHaveCount(0);
    await page.keyboard.type("더");
    expect(await textOf(page), "글이 바뀌지 않는다").toBe(MY_Q0);
    expect(nonGetCalls(api)).toHaveLength(0);
  });

  test("a_season_reopened_while_the_writer_is_open_stays_read_only_until_it_is_opened_again", async ({
    page,
  }) => {
    // 7: 글쓰기는 연 동안 시즌 상태를 다시 받지 않는다. 다음에 "내 답"을 열면 고칠 수 있다
    const api = await installBefore(page, { closed: true, mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0, { editable: false });
    setSeasonClosed(api, false);
    await settledAll(page);
    const c = await centerOf(textBox(page));
    await page.mouse.click(c.x, c.y);
    await twoFrames(page);
    expect(await editableFocused(page), "연 때 그대로 읽기 전용").toBe(false);
    await page.keyboard.type("더");
    expect(await textOf(page)).toBe(MY_Q0);
    // 다음에 열 때: 질문 시트가 시즌 상태를 언제 다시 받는지는 명세가 정하지 않았다(README 모호한 점 11). 새로고침으로 다시 연다
    await page.reload();
    await expectReadMode(page, MY_Q0);
    await tapToEdit(page);
    await expectEditMode(page, MY_Q0);
  });

  test("the_read_only_text_box_can_still_be_selected_for_copying", async ({
    page,
  }) => {
    await installBefore(page, { closed: true, mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0, { editable: false });
    await mouseSelectFirstLine(page);
    expect(await selectedText(page), "고르기(복사)는 된다").not.toBe("");
    expect(await editableFocused(page)).toBe(false);
  });
});
