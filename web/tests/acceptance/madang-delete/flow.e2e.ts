// 마당 내 답 지우기(#525): 순서, 지운 뒤, 어느 모양에 두나, 그대로 두기·Esc·뒤로, 보내는 중 두 번 누름, 창이 열린 채 새로고침.
// 명세: docs/design/flows/03-answer.md "내 답 읽기의 [지우기]"("어느 모양에 두나", "순서", "확인 창", "지운 뒤", "실패와 경계",
// "절대 일어나지 않는다" 1·6·7·8·9), 문구 my-answer-read-edit-copy.md "#525". 자리는 PM 결정 Q3-525a P2(⋯ → 메뉴 "지우기").
import { expect, test } from "@playwright/test";
import { q } from "../flow-02/fake-api";
import { meButton, questionSheet } from "../flow-02/helpers";
import { q as qAfter, standardSeeds, ME } from "../flow-03/fake-api";
import { readSheet } from "../flow-03/helpers";
import { cover, diaryAnswer, diaryHeading, DIARY_PATH } from "../diary/helpers";
import {
  alreadyLink,
  deviceHas,
  expectTempRow,
  makeTempSaved,
  mineRow,
  newRow,
  paper,
  saveIn,
  tapToEdit,
  tempLoad,
  textOf,
  writer,
} from "../my-answer/helpers";
import {
  actionMenu,
  bodyIn,
  DELETED,
  deleteWindow,
  installLinkAfter,
  installLinkBefore,
  linkBeforeWithLogin,
  markDocument,
  menuDelete,
  moreButton,
  openDeleteWindow,
  openMineAfter,
  openMineBefore,
  sameDocument,
  toast,
  windowConfirm,
  windowKeep,
  writeChipIn,
  writeRowIn,
} from "./fixtures";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";
/** 보이는 답 둘(질문 0의 답이 마지막 보이는 답이 아니다) */
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];

test.describe("delete from my answer read mode (03 순서, 지운 뒤)", () => {
  test("more_menu_delete_confirm_sends_one_delete_shows_the_toast_and_returns_to_the_sheet_where_the_row_is_write", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    const id = api.mineFor(q(0))?.id ?? "";
    await openMineBefore(page, q(0));
    await markDocument(page);
    await openDeleteWindow(page);
    expect(d.deletes(), "확인 창이 열리기만 해서는 보내지 않는다").toEqual([]);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED), '토스트 "답을 지웠어요"').toBeVisible();
    expect(d.deletes().map((c) => c.path)).toEqual([`/answers/${id}`]);
    await expect(deleteWindow(page)).toHaveCount(0);
    await expect(writer(page), "글쓰기가 닫힌다").toHaveCount(0);
    await expect(
      questionSheet(page),
      "연 시트(질문 시트)로 돌아간다",
    ).toBeVisible();
    await expect(writeRowIn(page, q(0)), '질문 줄이 "쓰기"').toBeVisible();
    await expect(mineRow(page, q(0)), '"내 답" 줄이 없다').toHaveCount(0);
    await expect(
      bodyIn(questionSheet(page), MY_Q0),
      "내 답 미리보기가 없다",
    ).toHaveCount(0);
    await expect(
      mineRow(page, q(1)),
      "다른 질문의 내 답은 그대로",
    ).toBeVisible();
    expect(await sameDocument(page), "새로고침 없이 바뀐다").toBe(true);
    expect(d.windowShownAtDelete).toEqual([true]);
  });

  test("after_delete_the_server_no_longer_has_the_answer_and_the_other_answer_stays", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(api.mineFor(q(0))).toBeUndefined();
    expect(api.mineFor(q(1))?.body).toBe(MY_Q1);
    expect(d.deletes()).toHaveLength(1);
  });

  test("link_season_my_person_stays_after_deleting_one_of_two_visible_answers", async ({
    page,
  }) => {
    // 03 지운 뒤 "마당": 링크 시즌은 보이는 답이 하나 남아 함께한 사람에서 빠지지 않는다. 내 사람은 받은 값대로
    await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(meButton(page, "털실"), "내 사람(털실 (나))").toBeVisible();
  });

  test("after_reveal_delete_returns_to_the_read_sheet_where_the_chip_is_write", async ({
    page,
  }) => {
    const { api, d } = await installLinkAfter(page, { seeds: standardSeeds() });
    const id = api.answers.find(
      (a) => a.by === ME && a.question_id === qAfter(1).id,
    )?.id;
    await openMineAfter(page, qAfter(1));
    await markDocument(page);
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.deletes().map((c) => c.path)).toEqual([`/answers/${id}`]);
    await expect(writer(page)).toHaveCount(0);
    await expect(
      readSheet(page),
      "연 시트(읽기 시트)로 돌아간다",
    ).toBeVisible();
    await expect(writeChipIn(page, qAfter(1)), '칩이 "쓰기"').toBeVisible();
    await expect(
      readSheet(page).getByRole("button", {
        name: `${qAfter(1).text}, 내 답 보기`,
        exact: true,
      }),
    ).toHaveCount(0);
    expect(await sameDocument(page)).toBe(true);
  });

  test("opening_the_diary_after_deleting_in_the_yard_does_not_show_the_deleted_answer", async ({
    page,
  }) => {
    const { api } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    await page.goto(DIARY_PATH);
    await expect(diaryHeading(page)).toBeVisible();
    await cover(page, api.title).click();
    await expect(diaryAnswer(page, q(1).text)).toBeVisible();
    await expect(
      diaryAnswer(page, q(0).text),
      "지운 답은 다이어리에 없다",
    ).toHaveCount(0);
    await expect(page.getByText(MY_Q0)).toHaveCount(0);
  });

  test("confirm_pressed_twice_while_sending_sends_one_delete", async ({
    page,
  }) => {
    const { d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    // 보내는 중을 길게: 응답을 1.5초 늦춘다
    d.deleteDelayMs = 1_500;
    await windowConfirm(page).click();
    await windowConfirm(page)
      .click({ timeout: 1_000, force: true })
      .catch(() => undefined);
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.deletes(), "한 번만 보낸다").toHaveLength(1);
  });
});

test.describe("keep, Esc and back send nothing (03 확인 창 '그대로 두기·가림막·Esc·뒤로')", () => {
  for (const how of ["keep", "escape", "back"] as const) {
    test(`closing_the_window_by_${how}_keeps_read_mode_closes_the_menu_and_sends_nothing`, async ({
      page,
    }) => {
      const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
      await openMineBefore(page, q(0));
      await openDeleteWindow(page);
      if (how === "keep") await windowKeep(page).click();
      else if (how === "escape") await page.keyboard.press("Escape");
      else await page.evaluate(() => history.back());
      await expect(deleteWindow(page), "창이 닫힌다").toHaveCount(0);
      await expect(writer(page), "내 답 읽기에 머문다").toBeVisible();
      await expect.poll(() => textOf(page)).toBe(MY_Q0);
      await expect(actionMenu(page), "메뉴도 닫혀 있다").toHaveCount(0);
      await page.waitForTimeout(500);
      expect(d.writes(), "아무것도 보내지 않는다").toEqual([]);
      expect(api.mineFor(q(0))?.body).toBe(MY_Q0);
    });
  }
});

test.describe("where the more button is (03 어느 모양에 두나, 절대 6)", () => {
  test("new_answer_writer_has_no_more_button", async ({ page }) => {
    await installLinkBefore(page, { mine: [{ question: 1, body: MY_Q1 }] });
    await openMineBefore(page, q(1));
    await page.keyboard.press("Escape");
    await expect(writer(page)).toHaveCount(0);
    await newRow(page, q(0)).click();
    await expect(paper(page)).toBeVisible();
    await expect(moreButton(page)).toHaveCount(0);
    await expect(menuDelete(page)).toHaveCount(0);
  });

  test("edit_mode_has_the_more_button_only_while_the_text_is_unchanged", async ({
    page,
  }) => {
    // #691 acceptance-change: 앞 판 edit_mode_has_no_more_button.
    // 03 "글 칸을 눌러 고치기" 2: 머리 오른쪽은 바뀐 글이 없으면 ⋯, 바뀐 글이 있으면 알약 "저장"
    await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await expect(moreButton(page), "읽기에는 있다").toBeVisible();
    await tapToEdit(page);
    await expect(paper(page)).toBeEditable();
    await expect(
      moreButton(page),
      "바뀐 글 없는 고치기에도 있다",
    ).toBeVisible();
    await paper(page).press("End");
    await paper(page).pressSequentially(" 더");
    await expect(saveIn(page)).toBeVisible();
    await expect(moreButton(page), "바뀐 글이 있으면 없다").toHaveCount(0);
    await paper(page).press("Backspace");
    await paper(page).press("Backspace");
    await expect(paper(page)).toHaveValue(MY_Q0);
    await expect(moreButton(page), "되돌리면 다시 있다").toBeVisible();
    await expect(saveIn(page)).toHaveCount(0);
  });

  test("loaded_edit_has_no_more_button", async ({ page }) => {
    const h = linkBeforeWithLogin();
    await makeTempSaved(page, {
      written: "기기에만 남은 새 글",
      existing: MY_Q0,
      install: h.install,
    });
    await alreadyLink(page).click();
    await expect(moreButton(page), "읽기에는 있다").toBeVisible();
    await tempLoad(page).click();
    await expect(paper(page)).toBeEditable();
    await expect(moreButton(page), "불러온 고치기에는 없다").toHaveCount(0);
  });

  test("question_sheet_preview_rows_have_no_more_button_or_delete", async ({
    page,
  }) => {
    await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await page.keyboard.press("Escape");
    await expect(writer(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    await expect(
      questionSheet(page).getByRole("button", {
        name: /이 답에 할 수 있는 것|지우기/,
      }),
    ).toHaveCount(0);
  });

  test("others_answers_in_the_read_sheet_have_no_more_button", async ({
    page,
  }) => {
    await installLinkAfter(page, { seeds: standardSeeds() });
    await openMineAfter(page, qAfter(0));
    await page.keyboard.press("Escape");
    await expect(writer(page)).toHaveCount(0);
    await expect(readSheet(page)).toBeVisible();
    await expect(
      readSheet(page).getByRole("button", {
        name: "이 답에 할 수 있는 것",
        exact: true,
      }),
    ).toHaveCount(0);
  });

  test("last_visible_answer_also_has_an_enabled_delete_row", async ({
    page,
  }) => {
    // 03: 흐린 버튼을 두지 않는다(12-06 고를 것 2 B)
    await installLinkBefore(page, { mine: [{ question: 0, body: MY_Q0 }] });
    await openMineBefore(page, q(0));
    await moreButton(page).click();
    await expect(menuDelete(page)).toBeEnabled();
    await expect(menuDelete(page)).not.toHaveAttribute("aria-disabled", "true");
  });
});

test.describe("closed season and private answers also have delete (03 [지우기]가 있는 내 답 읽기)", () => {
  test("closed_season_read_mode_has_the_more_button_and_deletes", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, {
      mine: TWO_VISIBLE,
      closed: true,
    });
    await openMineBefore(page, q(0));
    await expect(
      writer(page).locator("textarea:not([readonly]):not([disabled])"),
      "닫힌 시즌 읽기는 고칠 수 없다(입력칸이 없거나 읽기 전용)",
    ).toHaveCount(0);
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.deletes()).toHaveLength(1);
    expect(api.mineFor(q(0))).toBeUndefined();
  });

  test("after_reveal_closed_season_read_mode_has_the_more_button_and_deletes", async ({
    page,
  }) => {
    const { d } = await installLinkAfter(page, {
      seeds: standardSeeds(),
      closed: true,
    });
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.deletes()).toHaveLength(1);
  });

  test("private_answer_read_mode_has_the_more_button_and_deletes_with_the_window", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, {
      mine: [
        { question: 0, body: MY_Q0 },
        { question: 1, body: MY_Q1, is_private: true },
      ],
    });
    await openMineBefore(page, q(1), { private: true });
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.deletes()).toHaveLength(1);
    expect(api.mineFor(q(1))).toBeUndefined();
    expect(api.mineFor(q(0))?.body).toBe(MY_Q0);
  });
});

test.describe("temp-saved text survives (03 지운 뒤 '임시 저장된 글', 절대 8·9)", () => {
  test("deleting_the_answer_keeps_the_temp_saved_text_which_fills_the_new_answer_writer", async ({
    page,
  }) => {
    const WRITTEN = "기기에 임시 저장된 다른 글";
    const h = linkBeforeWithLogin();
    await makeTempSaved(page, {
      written: WRITTEN,
      existing: MY_Q0,
      install: h.install,
    });
    const d = h.layer();
    await alreadyLink(page).click();
    await expectTempRow(page, WRITTEN);
    await openDeleteWindow(page);
    await expect(
      deleteWindow(page).getByText(/임시 저장/),
      "확인 창에 임시 저장된 글 이야기를 더하지 않는다",
    ).toHaveCount(0);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.deletes()).toHaveLength(1);
    expect(
      await deviceHas(page, WRITTEN),
      "임시 저장된 글은 기기에 남는다",
    ).toBe(true);
    await writeRowIn(page, q(0)).click();
    await expect(paper(page), '"쓰기" → 새 답 쓰기에 채워진다').toHaveValue(
      WRITTEN,
    );
  });
});

test.describe("reload while the window is open (03 실패와 경계 '창이 열린 채 새로고침')", () => {
  test("reload_with_the_window_open_sends_nothing_and_does_not_reopen_the_window", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    await page.reload();
    await expect(writer(page), "내 답 읽기로 다시 연다").toBeVisible();
    await expect.poll(() => textOf(page), "서버 본문").toBe(MY_Q0);
    await page.waitForTimeout(800);
    await expect(deleteWindow(page), "창은 닫힌 채").toHaveCount(0);
    expect(d.deletes()).toEqual([]);
    expect(api.mineFor(q(0))?.body).toBe(MY_Q0);
  });
});
