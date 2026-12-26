// 다이어리에서 연 글쓰기의 보내는 중(#454). 명세: 03-answer.md "보내는 중의 닫기 ×와 Esc" 범위 줄("다이어리에서 연 글쓰기(11절)").
import { expect, test, type Page } from "@playwright/test";
import { installClock } from "../clock";
import {
  B1,
  B2,
  DIARY_PATH,
  Q1,
  PRIVATE_TAG,
  Q2,
  Q3,
  ROW_DELETE,
  ROW_EDIT,
  ROW_LEAVE_AGAIN,
  ROW_PRIVATE,
  T_YEAR_END,
  KEEP,
  chooseAction,
  cover,
  diaryAnswer,
  openDiary,
  privateSheet,
  seasonPathOf,
  yearEnd,
} from "../diary/helpers";
import { browserBack, discardSheet, toastExactly } from "../my-answer/helpers";
import {
  AGAIN,
  E500,
  EDIT,
  EDITED,
  LIMIT_MS,
  REMOVE,
  TO_PRIVATE,
  WAYS,
  expectBusy,
  expectCloseDimmed,
  expectCloseUsual,
  expectIdle,
  expectStillSending,
  letFramesPass,
  line,
  paper,
  press,
  pressNow,
  pressable,
  wireAnswers,
  writer,
  type Send,
  type Wire,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SECOND = "둘째 답을 고치는 글";

async function savingInDiary(
  page: Page,
  beforePress: () => Promise<void> = () => Promise.resolve(),
) {
  const api = await openDiary(page, { seasons: [yearEnd()] });
  await chooseAction(page, Q1, ROW_EDIT);
  await expect(paper(page)).toHaveValue(B1);
  await paper(page).fill(EDITED);
  const wire = await wireAnswers(page);
  wire.hold();
  await beforePress();
  await pressNow(page, EDIT, wire);
  return { path: seasonPathOf(api, T_YEAR_END), wire };
}

test("diary_edit_close_and_esc_do_nothing_while_saving_and_success_returns_to_the_diary", async ({
  page,
}) => {
  const { path, wire } = await savingInDiary(page);
  await expectCloseDimmed(writer(page).getByRole("button").first());
  for (const way of WAYS) {
    await press(page, writer(page).getByRole("button").first(), way);
    await expectStillSending(page, EDIT, wire);
  }
  await page.keyboard.press("Escape");
  await expectStillSending(page, EDIT, wire);
  wire.release();
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
  await expect(paper(page)).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
  expect(wire.sent).toHaveLength(1);
});

/** 시계를 멈춘다. 그 뒤에는 `runFor`로만 흐른다 */
async function stopClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 2_000);
}

/** 뒤로 나간 뒤의 결과. 성공은 카드가 바뀌고, 나머지는 카드가 그대로다 */
const ENDS = [
  { id: "success", outcome: "server", text: EDIT.done },
  { id: "server_error", outcome: E500, text: EDIT.failed },
  { id: "cut", outcome: "cut", text: EDIT.unsure },
] as const;

/** 글쓰기가 닫히고 시즌 안 화면이 보인다. 요청은 하나이고 끊기지 않았다 */
async function leaveByBack(page: Page, path: string, wire: Wire) {
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  await letFramesPass(page);
  await expect(discardSheet(page)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(path);
  await expect(diaryAnswer(page, Q1)).toBeVisible();
  expect(wire.sent).toHaveLength(1);
  expect(wire.ended(), "요청을 취소하지 않는다").toBe(0);
}

for (const e of ENDS)
  test(`diary_edit_back_while_saving_closes_the_writer_and_${e.id}_is_told_on_the_season_page`, async ({
    page,
  }) => {
    const { path, wire } = await savingInDiary(page);
    await leaveByBack(page, path, wire);
    wire.release(e.outcome);
    await expect(toastExactly(page, e.text)).toBeVisible();
    await expect(paper(page)).toHaveCount(0);
    await expect(diaryAnswer(page, Q1)).toContainText(
      e.id === "success" ? EDITED : B1,
    );
    expect(new URL(page.url()).pathname).toBe(path);
    expect(wire.sent).toHaveLength(1);
    if (e.id === "success") return;
    await chooseAction(page, Q1, ROW_EDIT);
    await expect(paper(page), "고치던 글이 남아 있다").toHaveValue(EDITED);
  });

test("diary_edit_back_while_saving_then_20_seconds_is_told_on_the_season_page", async ({
  page,
}) => {
  await installClock(page);
  const { path, wire } = await savingInDiary(page, () => stopClock(page));
  await browserBack(page);
  await page.clock.runFor(LIMIT_MS - 1);
  await expect(paper(page)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(path);
  expect(wire.ended()).toBe(0);
  await expect(toastExactly(page, EDIT.unsure)).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(toastExactly(page, EDIT.unsure)).toBeVisible();
  expect(wire.sent).toHaveLength(1);
});

for (const e of ENDS)
  test(`diary_late_${e.id}_of_the_first_answer_does_not_touch_the_writer_of_another_answer`, async ({
    page,
  }) => {
    const { path, wire } = await savingInDiary(page);
    await leaveByBack(page, path, wire);
    await chooseAction(page, Q2, ROW_EDIT);
    await expect(paper(page)).toHaveValue(B2);
    await expect(paper(page), "막음은 보내는 그 글쓰기에만").toBeEditable();
    await paper(page).fill(SECOND);
    wire.release(e.outcome);
    await expect(toastExactly(page, e.text)).toBeVisible();
    await letFramesPass(page);
    await expect(paper(page)).toHaveValue(SECOND);
    for (const text of [EDIT.failed, EDIT.unsure])
      await expect(line(writer(page), text), "띠 없음").toHaveCount(0);
    await expectIdle(page, EDIT);
    await expectCloseUsual(writer(page).getByRole("button").first());
    expect(wire.sent).toHaveLength(1);
  });

// ----- 메뉴(⋯)에서 연 확인 창(planner 12-26: 글쓰기에서 연 창과 같다) -----

/** 다이어리의 나만 보기는 시트가 아니라 가운데 창이다(#483) */
const PRIVATE_WINDOW: Send = {
  ...TO_PRIVATE,
  scope: privateSheet,
  keep: (p) => pressable(privateSheet(p), KEEP),
};

for (const { s, row } of [
  { s: PRIVATE_WINDOW, row: ROW_PRIVATE },
  { s: REMOVE, row: ROW_DELETE },
]) {
  const sendFromMenu = async (
    page: Page,
    beforePress: () => Promise<void> = () => Promise.resolve(),
  ) => {
    await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q1, row);
    await expect(s.scope(page)).toBeVisible();
    const wire = await wireAnswers(page);
    wire.hold();
    await beforePress();
    await pressNow(page, s, wire);
    return wire;
  };

  test(`diary_menu_${s.id}_window_does_not_close_while_sending_and_success_is_told`, async ({
    page,
  }) => {
    const wire = await sendFromMenu(page);
    await expectBusy(page, s);
    const keep = s.keep!(page);
    await expect(keep).toHaveAttribute("aria-disabled", "true");
    for (const way of WAYS) await press(page, keep, way);
    await page.keyboard.press("Escape");
    await page.mouse.click(4, 4);
    await letFramesPass(page);
    await expect(s.scope(page)).toBeVisible();
    await expectBusy(page, s);
    expect(wire.sent).toHaveLength(1);
    wire.release();
    await expect(toastExactly(page, s.done)).toBeVisible();
    await expect(s.scope(page)).toHaveCount(0);
  });

  for (const e of [
    { id: "server_error", outcome: E500, text: s.failed },
    { id: "cut", outcome: "cut", text: s.unsure },
  ] as const) {
    test(`diary_menu_${s.id}_${e.id}_stays_in_the_window_and_can_be_closed`, async ({
      page,
    }) => {
      const wire = await sendFromMenu(page);
      wire.release(e.outcome);
      await expect(line(s.scope(page), e.text)).toBeVisible();
      await expectIdle(page, s);
      await s.keep!(page).click();
      await expect(s.scope(page)).toHaveCount(0);
      expect(wire.sent).toHaveLength(1);
    });
  }

  for (const e of [
    { id: "success", outcome: "server", text: s.done },
    { id: "server_error", outcome: E500, text: s.failed },
    { id: "cut", outcome: "cut", text: s.unsure },
  ] as const)
    test(`diary_menu_${s.id}_back_closes_the_window_and_the_season_page_and_${e.id}_is_told_on_the_season_list`, async ({
      page,
    }) => {
      const wire = await sendFromMenu(page);
      await browserBack(page);
      await expect(s.scope(page)).toHaveCount(0);
      await expect(cover(page, T_YEAR_END)).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
      expect(wire.ended(), "요청을 취소하지 않는다").toBe(0);
      wire.release(e.outcome);
      await expect(toastExactly(page, e.text)).toBeVisible();
      await expect(cover(page, T_YEAR_END)).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
      expect(wire.sent).toHaveLength(1);
    });

  test(`diary_menu_${s.id}_window_is_held_until_20_seconds_then_says_it_could_not_check_and_sends_again`, async ({
    page,
  }) => {
    await installClock(page);
    const wire = await sendFromMenu(page, () => stopClock(page));
    await page.clock.runFor(LIMIT_MS - 1);
    await expectBusy(page, s);
    expect(wire.ended()).toBe(0);
    await page.clock.runFor(1);
    await expect(line(s.scope(page), s.unsure)).toBeVisible();
    await expect.poll(wire.ended, "요청을 끊는다").toBe(1);
    await expectIdle(page, s);
    await expect(s.keep!(page)).not.toHaveAttribute("aria-disabled", "true");
    wire.letNextPass();
    await pressNow(page, s, wire);
    await expect(toastExactly(page, s.done)).toBeVisible();
    expect(wire.sent).toHaveLength(2);
  });
}

// ----- 메뉴의 "다시 남기기": 창 없이 바로 보낸다. 시간 제한과 실패 문장만 든다 -----

async function leaveAgainFromMenu(page: Page): Promise<Wire> {
  const wire = await wireAnswers(page);
  wire.hold();
  await chooseAction(page, Q3, ROW_LEAVE_AGAIN);
  await expect.poll(() => wire.sent.length).toBe(1);
  return wire;
}

test("diary_menu_leave_again_cut_is_told_and_the_answer_stays_only_mine", async ({
  page,
}) => {
  await openDiary(page, { seasons: [yearEnd()] });
  const wire = await leaveAgainFromMenu(page);
  wire.release("cut");
  await expect(toastExactly(page, AGAIN.unsure)).toBeVisible();
  await expect(diaryAnswer(page, Q3)).toContainText(PRIVATE_TAG);
  expect(wire.sent).toHaveLength(1);
});

test("diary_menu_leave_again_20_seconds_is_told_and_the_answer_stays_only_mine", async ({
  page,
}) => {
  await installClock(page);
  await openDiary(page, { seasons: [yearEnd()] });
  await stopClock(page);
  const wire = await leaveAgainFromMenu(page);
  await page.clock.runFor(LIMIT_MS - 1);
  expect(wire.ended()).toBe(0);
  await expect(toastExactly(page, AGAIN.unsure)).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(toastExactly(page, AGAIN.unsure)).toBeVisible();
  await expect.poll(wire.ended).toBe(1);
  await expect(diaryAnswer(page, Q3)).toContainText(PRIVATE_TAG);
  expect(wire.sent).toHaveLength(1);
});
