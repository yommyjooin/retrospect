// #479: 내 답 읽기의 [고치기] → 내 답 고치기, 고치기에서 나가기(확인 시트), 고치던 글의 기기 저장.
// 명세: docs/design/flows/03-answer.md "글쓰기 모양 셋"(내 답 고치기), "고치기에서 나가기"(나가는 길 표, "바뀐 글"의 뜻, 확인 시트 표,
// "절대 일어나지 않는다"), "글쓰기 모양별 저장"(고치기 × 바뀐 글 없이 나감·그만 고치기·새로고침·탭 닫기·나만 보기 성공), 분기표
// "고치던 중 '나만 보기로 바꾸기' → '나만 보기'"(Q3-12 B, 17-conflicts.md C-479d), "× 내 답 고치기(공개 후)",
// 요구사항 my-answer-read-edit.md "내 답 고치기". 문구 docs/content/my-answer-read-edit-copy.md 1·2·7a·8a와 PM 판단(보조 줄).
// 모양 design/current/my-answer-479.md 2절(확인 시트 포커스 "계속 고치기", 닫기 ×·가림막·Esc·뒤로 = "계속 고치기").
// 테스트하지 않는 것: 확인 시트 가림막 누름(README "모호한 점"), 글쓰기 끌어내림, 404·409·401 경계(지금 규칙, 다른 폴더).
import { expect, test, type Page } from "@playwright/test";
import fc from "fast-check";
import {
  installApi as installBeforeApi,
  q,
  type FakeApi as BeforeApi,
  type MineSeed,
} from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  privateSheet,
  questionSheet,
  tree,
} from "../flow-02/helpers";
import {
  installApi as installAfterApi,
  BODY,
  ME,
  SEEN_AT,
  q as qAfter,
  standardSeeds,
} from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openRevealedYard,
} from "../flow-03/helpers";
import {
  DISCARD_CONFIRM,
  DISCARD_KEEP,
  DISCARD_SUB,
  DISCARD_TITLE,
  OLD_DISCARD_SUB,
  answerWrites,
  appendText,
  browserBack,
  caretAtEnd,
  closeEdit,
  closeRead,
  closeTabAndOpenNew,
  countAsks,
  deviceHas,
  discardConfirm,
  discardKeep,
  discardSheet,
  editButton,
  escInWriter,
  expectEditMode,
  expectReadMode,
  leaveIn,
  mineChip,
  mineRow,
  paper,
  patches,
  privateMineRow,
  saveIn,
  toPrivateIn,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OLD = "뜨개질로 만든 목도리를 선물한 날";
const KEEP = "창문 열고 환기하기";
const TWO_VISIBLE = [
  { question: 0, body: OLD },
  { question: 1, body: KEEP },
];
const EDITED_TAIL = " 그리고 털모자까지";
const EDITED = `${OLD}${EDITED_TAIL}`;

/** 공개 전 마당 → 질문 시트 → 질문 0 "내 답" → 읽기 → [고치기] */
async function openEdit(
  page: Page,
  mine: MineSeed[] = TWO_VISIBLE,
): Promise<BeforeApi> {
  const api = await installBeforeApi(page, { mine });
  await openYard(page);
  await openSheet(page);
  await mineRow(page, q(0)).click();
  await expectReadMode(page, OLD);
  await editButton(page).click();
  await expectEditMode(page, OLD);
  return api;
}

const serverBody = (api: BeforeApi) =>
  api.mine.find((a) => a.question_id === q(0).id)?.body;

type Exit = "close" | "esc" | "back";
async function exitEdit(page: Page, how: Exit): Promise<void> {
  if (how === "close") await closeEdit(page).click();
  else if (how === "esc") await escInWriter(page);
  else await browserBack(page);
}

test.describe('edit mode (03 글쓰기 모양 셋 "내 답 고치기")', () => {
  test("edit_button_opens_edit_mode_with_the_server_body_focus_at_the_end_and_the_leave_button", async ({
    page,
  }) => {
    const api = await openEdit(page);
    expect(await caretAtEnd(page), "입력칸(글 끝)").toBe(true);
    await expect(
      toPrivateIn(page),
      '고치기의 아래 링크 "나만 보기로 바꾸기"(지금 그대로)',
    ).toBeVisible();
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("private_answer_edit_mode_has_the_save_button", async ({ page }) => {
    await installBeforeApi(page, {
      mine: [
        { question: 0, body: OLD, is_private: true },
        { question: 1, body: KEEP },
      ],
    });
    await openYard(page);
    await openSheet(page);
    await privateMineRow(page, q(0)).click();
    await expectReadMode(page, OLD);
    await editButton(page).click();
    await expectEditMode(page, OLD, { privateAnswer: true });
    await expect(leaveIn(page)).toHaveCount(0);
  });

  test("edited_leave_sends_the_body_returns_to_the_yard_with_the_edited_toast_and_clears_the_device_text", async ({
    page,
  }) => {
    const api = await openEdit(page);
    await appendText(page, EDITED_TAIL);
    await leaveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(tree(page)).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect((sent[0]?.body as { body?: unknown }).body).toBe(EDITED);
    expect(serverBody(api)).toBe(EDITED);
    expect(
      await deviceHas(page, EDITED_TAIL.trim()),
      "성공 뒤 고치던 글의 저장분을 지운다",
    ).toBe(false);
  });
});

test.describe('leaving edit mode without changes (03 고치기에서 나가기 "바뀐 글 없음")', () => {
  for (const how of ["close", "esc", "back"] as const) {
    test(`${how}_without_changes_returns_to_read_mode_without_asking_or_sending`, async ({
      page,
    }) => {
      const api = await openEdit(page);
      const asks = countAsks(page);
      await exitEdit(page, how);
      await expectReadMode(page, OLD);
      expect(await asks(), "묻지 않는다").toBe(0);
      expect(answerWrites(api)).toHaveLength(0);
    });
  }

  test("changing_and_restoring_the_same_text_is_no_change_and_does_not_ask", async ({
    page,
  }) => {
    // "바뀐 글": [고치기]를 누른 때의 글과 한 글자라도 다르다. 고쳤다가 처음 글로 되돌렸으면 바뀐 글이 없다
    const api = await openEdit(page);
    const asks = countAsks(page);
    await appendText(page, "눈");
    await page.keyboard.press("Backspace");
    await expect(paper(page)).toHaveValue(OLD);
    await closeEdit(page).click();
    await expectReadMode(page, OLD);
    expect(await asks()).toBe(0);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("a_second_close_after_returning_to_read_mode_closes_to_the_question_sheet", async ({
    page,
  }) => {
    // ❓Q3-479a A: 고치기에서 나가면 내 답 읽기로. 한 번 더 닫으면 연 곳
    await openEdit(page);
    await closeEdit(page).click();
    await expectReadMode(page, OLD);
    await closeRead(page).click();
    await expect(writer(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
  });

  test("property_any_typed_text_that_is_deleted_again_is_no_change", async ({
    page,
  }) => {
    // 성질: 어떤 글을 덧붙였다가 같은 수만큼 지우면 바뀐 글이 없다(묻지 않음). 덧붙인 채면 바뀐 글이다(확인 시트)
    const api = await openEdit(page);
    const asks = countAsks(page);
    const unit = fc.constantFrom("a", "Z", "눈", "귤", " ", ".", "!", "~");
    await fc.assert(
      fc.asyncProperty(
        fc.array(unit, { minLength: 1, maxLength: 4 }),
        async (chars) => {
          await appendText(page, chars.join(""));
          await closeEdit(page).click();
          await expect(
            discardSheet(page),
            "덧붙인 채면 확인 시트",
          ).toBeVisible();
          await discardKeep(page).click();
          await expect(discardSheet(page)).toHaveCount(0);
          for (let i = 0; i < chars.length; i += 1)
            await page.keyboard.press("Backspace");
          await expect(paper(page)).toHaveValue(OLD);
          const before = await asks();
          await closeEdit(page).click();
          await expectReadMode(page, OLD);
          expect(await asks(), "되돌린 글은 묻지 않는다").toBe(before);
          await editButton(page).click();
          await expectEditMode(page, OLD);
        },
      ),
      { numRuns: 4 },
    );
    expect(answerWrites(api)).toHaveLength(0);
  });
});

test.describe('leaving edit mode with changes opens the confirm sheet (03 고치기에서 나가기 "바뀐 글 있음")', () => {
  for (const how of ["close", "esc", "back"] as const) {
    test(`${how}_with_changes_opens_the_confirm_sheet_with_focus_on_keep_editing`, async ({
      page,
    }) => {
      const api = await openEdit(page);
      await appendText(page, EDITED_TAIL);
      await exitEdit(page, how);
      const sheet = discardSheet(page);
      await expect(sheet).toBeVisible();
      await expect(
        sheet.getByText(DISCARD_TITLE, { exact: true }),
      ).toBeVisible();
      await expect(
        sheet.getByText(DISCARD_SUB, { exact: false }),
        "보조 줄(12-17 대표)",
      ).toBeVisible();
      await expect(discardConfirm(page)).toBeVisible();
      await expect(
        discardKeep(page),
        '포커스는 주 버튼 "계속 고치기"',
      ).toBeFocused();
      await expect(paper(page), "고치기에 머문다, 글 그대로").toHaveValue(
        EDITED,
      );
      expect(answerWrites(api)).toHaveLength(0);
    });
  }

  test("one_changed_character_is_a_change_and_opens_the_confirm_sheet", async ({
    page,
  }) => {
    await openEdit(page);
    await appendText(page, ".");
    await closeEdit(page).click();
    await expect(discardSheet(page)).toBeVisible();
  });

  test("deleting_one_character_is_a_change_and_opens_the_confirm_sheet", async ({
    page,
  }) => {
    await openEdit(page);
    await paper(page).focus();
    await page.keyboard.press("Backspace");
    await expect(paper(page)).toHaveValue(OLD.slice(0, -1));
    await closeEdit(page).click();
    await expect(discardSheet(page)).toBeVisible();
  });

  test("stop_editing_returns_to_read_mode_with_the_server_body_sends_nothing_and_leaves_nothing_on_the_device", async ({
    page,
  }) => {
    const api = await openEdit(page);
    await appendText(page, EDITED_TAIL);
    await page.waitForTimeout(900);
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expect(discardSheet(page)).toHaveCount(0);
    await expectReadMode(page, OLD);
    expect(answerWrites(api), "서버에 요청을 보내지 않는다").toHaveLength(0);
    await expect
      .poll(() => deviceHas(page, EDITED_TAIL.trim()), {
        message: "고치던 글의 저장분을 지운다",
      })
      .toBe(false);
    expect(serverBody(api)).toBe(OLD);
  });

  test("after_stop_editing_reload_and_reopen_never_show_the_stopped_text", async ({
    page,
  }) => {
    const api = await openEdit(page);
    await appendText(page, EDITED_TAIL);
    await page.waitForTimeout(900);
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expectReadMode(page, OLD);
    await page.reload();
    if (await writer(page).isVisible()) {
      await expectReadMode(page, OLD);
      await closeRead(page).click();
    }
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, OLD);
    await editButton(page).click();
    await expectEditMode(page, OLD);
    expect(await deviceHas(page, EDITED_TAIL.trim())).toBe(false);
    expect(answerWrites(api)).toHaveLength(0);
  });

  for (const how of ["keep_button", "esc", "sheet_close", "back"] as const) {
    test(`confirm_sheet_${how}_stays_in_edit_mode_with_the_text_and_focus_in_the_field`, async ({
      page,
    }) => {
      const api = await openEdit(page);
      await appendText(page, EDITED_TAIL);
      await closeEdit(page).click();
      await expect(discardSheet(page)).toBeVisible();
      if (how === "keep_button") await discardKeep(page).click();
      else if (how === "esc") await page.keyboard.press("Escape");
      else if (how === "sheet_close")
        await discardSheet(page)
          .getByRole("button", { name: "닫기", exact: true })
          .click();
      else await browserBack(page);
      await expect(discardSheet(page)).toHaveCount(0);
      await page.waitForTimeout(400);
      await expect(writer(page), "글쓰기는 열린 채").toBeVisible();
      await expect(paper(page)).toHaveValue(EDITED);
      await expect(paper(page)).toBeEditable();
      await expect(paper(page), "입력칸에 포커스").toBeFocused();
      await expect(closeEdit(page)).toBeVisible();
      expect(answerWrites(api)).toHaveLength(0);
    });
  }

  test("confirm_sheet_names_are_not_the_draft_words", async ({ page }) => {
    // 문구 1·2가 최종이다. 앞 판 임시 글자("버리기", "고친 글을 버릴까요?")는 쓰지 않는다
    await openEdit(page);
    await appendText(page, EDITED_TAIL);
    await closeEdit(page).click();
    await expect(discardSheet(page)).toBeVisible();
    expect(await discardSheet(page).innerText()).not.toMatch(/버리기|버릴까요/);
    // 보조 줄은 12-17 대표 문장이다. 앞 판 "남긴 답은 그대로예요"는 쓰지 않는다
    expect(await discardSheet(page).innerText()).not.toContain(OLD_DISCARD_SUB);
    await expect(
      discardSheet(page).getByRole("button", {
        name: DISCARD_CONFIRM,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      discardSheet(page).getByRole("button", {
        name: DISCARD_KEEP,
        exact: true,
      }),
    ).toBeVisible();
  });
});

test.describe('reload and tab close while editing (03 나가는 길 "새로고침"·"탭 닫기", ❓Q3-479c A)', () => {
  test("reload_while_editing_reopens_edit_mode_with_the_edited_text_without_asking", async ({
    page,
  }) => {
    const api = await openEdit(page);
    const asks = countAsks(page);
    await appendText(page, EDITED_TAIL);
    await page.waitForTimeout(1_200);
    await page.reload();
    await expect(writer(page)).toBeVisible();
    await expect(paper(page), "고치던 글").toHaveValue(EDITED);
    await expect(paper(page)).toBeEditable();
    await expect(closeEdit(page), "고치기 모양").toBeVisible();
    await expect(leaveIn(page)).toBeVisible();
    await expect(editButton(page)).toHaveCount(0);
    expect(await asks(), "묻지 않는다").toBe(0);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("reload_while_editing_then_close_still_asks_because_the_text_differs_from_the_server_body", async ({
    page,
  }) => {
    await openEdit(page);
    await appendText(page, EDITED_TAIL);
    await page.waitForTimeout(1_200);
    await page.reload();
    await expect(paper(page)).toHaveValue(EDITED);
    await closeEdit(page).click();
    await expect(discardSheet(page)).toBeVisible();
    await discardConfirm(page).click();
    await expectReadMode(page, OLD);
  });

  test("closing_the_tab_while_editing_then_my_answer_opens_read_mode_with_the_server_body", async ({
    page,
  }) => {
    const api = await openEdit(page);
    await appendText(page, EDITED_TAIL);
    const next = await closeTabAndOpenNew(page, api);
    await openYard(next);
    await openSheet(next);
    await mineRow(next, q(0)).click();
    await expectReadMode(next, OLD);
    await editButton(next).click();
    await expectEditMode(next, OLD);
    await expect
      .poll(() => deviceHas(next, EDITED_TAIL.trim()), {
        message: "남은 고치던 글은 그때 지운다",
      })
      .toBe(false);
    expect(answerWrites(api)).toHaveLength(0);
    expect(serverBody(api)).toBe(OLD);
  });
});

test.describe("make private while editing (03 Q3-12 B, C-479d)", () => {
  test("make_private_with_changed_text_sends_the_body_and_is_private_true_in_one_request", async ({
    page,
  }) => {
    const api = await openEdit(page);
    await appendText(page, EDITED_TAIL);
    await toPrivateIn(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toastExactly(page, "이제 나만 봐요")).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ body: EDITED, is_private: true });
    const mine = api.mine.find((a) => a.question_id === q(0).id);
    expect(mine?.body).toBe(EDITED);
    expect(mine?.is_private).toBe(true);
    expect(
      await deviceHas(page, EDITED_TAIL.trim()),
      "성공 뒤 고치던 글의 저장분을 지운다",
    ).toBe(false);
  });

  test("make_private_without_changes_in_edit_mode_sends_is_private_true_and_keeps_the_body", async ({
    page,
  }) => {
    const api = await openEdit(page);
    await toPrivateIn(page).click();
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toastExactly(page, "이제 나만 봐요")).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    const b = sent[0]?.body as Record<string, unknown>;
    expect(b["is_private"]).toBe(true);
    if ("body" in b) expect(b["body"]).toBe(OLD);
    expect(
      Object.keys(b).every((k) => k === "body" || k === "is_private"),
    ).toBe(true);
    expect(serverBody(api)).toBe(OLD);
  });

  test("private_answer_save_with_changed_text_sends_the_body", async ({
    page,
  }) => {
    const api = await installBeforeApi(page, {
      mine: [
        { question: 0, body: OLD, is_private: true },
        { question: 1, body: KEEP },
      ],
    });
    await openYard(page);
    await openSheet(page);
    await privateMineRow(page, q(0)).click();
    await editButton(page).click();
    await expectEditMode(page, OLD, { privateAnswer: true });
    await appendText(page, EDITED_TAIL);
    await saveIn(page).click();
    await expect(writer(page)).toHaveCount(0);
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect((sent[0]?.body as { body?: unknown }).body).toBe(EDITED);
    expect(api.mine.find((a) => a.question_id === q(0).id)?.is_private).toBe(
      true,
    );
  });
});

test.describe('edit mode after reveal (03 분기표 "× 내 답 고치기(공개 후)", 07)', () => {
  test("after_reveal_edit_and_leave_sends_the_body_with_the_edited_toast", async ({
    page,
  }) => {
    const api = await installAfterApi(page, {
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    await openRevealedYard(page);
    await openReadSheet(page);
    await mineChip(page, qAfter(0)).click();
    await expectReadMode(page, BODY.meQ0);
    await editButton(page).click();
    await expectEditMode(page, BODY.meQ0);
    await appendText(page, EDITED_TAIL);
    await leaveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    const sent = api.callsTo("PATCH /answers/{answer_id}");
    expect(sent).toHaveLength(1);
    expect((sent[0]?.body as { body?: unknown }).body).toBe(
      `${BODY.meQ0}${EDITED_TAIL}`,
    );
    expect(
      api.answers
        .filter((a) => a.by === ME && a.question_id === qAfter(0).id)
        .map((a) => a.body),
    ).toEqual([`${BODY.meQ0}${EDITED_TAIL}`]);
  });

  test("after_reveal_close_with_changes_asks_and_stop_editing_returns_to_read_mode", async ({
    page,
  }) => {
    const api = await installAfterApi(page, {
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    await openRevealedYard(page);
    await openReadSheet(page);
    await mineChip(page, qAfter(0)).click();
    await editButton(page).click();
    await expectEditMode(page, BODY.meQ0);
    await appendText(page, EDITED_TAIL);
    await closeEdit(page).click();
    await expect(discardSheet(page)).toBeVisible();
    await discardConfirm(page).click();
    await expectReadMode(page, BODY.meQ0);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });
});
