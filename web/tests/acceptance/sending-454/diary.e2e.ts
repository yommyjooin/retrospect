// 다이어리에서 연 글쓰기의 보내는 중(#454). 명세: 03-answer.md "보내는 중의 닫기 ×와 Esc" 범위 줄("다이어리에서 연 글쓰기(11절)").
import { expect, test, type Page } from "@playwright/test";
import {
  B1,
  Q1,
  ROW_EDIT,
  T_YEAR_END,
  chooseAction,
  openDiary,
  seasonPathOf,
  yearEnd,
} from "../diary/helpers";
import { browserBack, discardSheet, toastExactly } from "../my-answer/helpers";
import {
  E500,
  EDIT,
  EDITED,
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
  wireAnswers,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function savingInDiary(page: Page) {
  const api = await openDiary(page, { seasons: [yearEnd()] });
  await chooseAction(page, Q1, ROW_EDIT);
  await expect(paper(page)).toHaveValue(B1);
  await paper(page).fill(EDITED);
  const wire = await wireAnswers(page);
  wire.hold();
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

for (const e of [
  { id: "server_error", outcome: E500, text: EDIT.failed },
  { id: "cut", outcome: "cut", text: EDIT.unsure },
] as const)
  test(`diary_edit_back_while_saving_stays_without_asking_then_${e.id}_shows_the_band`, async ({
    page,
  }) => {
    const { wire } = await savingInDiary(page);
    await browserBack(page);
    await letFramesPass(page);
    await expect(discardSheet(page)).toHaveCount(0);
    await expect(paper(page)).toHaveValue(EDITED);
    await expectBusy(page, EDIT);
    wire.release(e.outcome);
    await expect(line(page, e.text)).toBeVisible();
    await expectIdle(page, EDIT);
    await expectCloseUsual(writer(page).getByRole("button").first());
    expect(wire.sent).toHaveLength(1);
  });
