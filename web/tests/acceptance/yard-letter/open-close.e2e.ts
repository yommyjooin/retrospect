// 줄을 눌러 여는 것과 닫고 돌아오는 곳(#871 10-3 "누르면"·"돌아가는 곳"의 마당 칸, 10-10 문장 4, 5, 12, 14, 19).
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { realReload } from "../clock";
import { YARD_PATH } from "../flow-03/helpers";
import { historyLength } from "../feedback-737/helpers";
import {
  appendText,
  closeEdit,
  deviceHas,
  discardConfirm,
  discardSheet,
  expectChanged,
  expectReadMode,
  leaveIn,
  paper,
  tapToEdit,
  toastExactly,
  writer,
} from "../my-answer/helpers";
import {
  CLOSES,
  DRAFT,
  LEFT,
  MINE,
  MY_ANSWERS,
  closeBy,
  expectBackOnLine,
  expectNewWriter,
  expectNoSheet,
  expectNoWriter,
  expectYardOnly,
  letNoticesPass,
  line,
  notices,
  openYard,
  withMine,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const saved = (page: Page, text: string) =>
  expect.poll(() => deviceHas(page, text), { message: "글이 기기에" }).toBe(true);
const forward = (page: Page) => page.evaluate(() => history.forward());

for (const c of MY_ANSWERS) {
  for (const how of CLOSES) {
    const names = c.mine ? "s04_s19" : "s04_s05";
    test(`${names}_press_opens_the_right_writer_and_${how}_returns_to_the_line__${c.id}`, async ({
      page,
    }) => {
      const y = await openYard(page, { seeds: c.seeds() });
      await letNoticesPass(page, y);
      await line(page).click();
      if (c.mine) {
        await expectReadMode(page, MINE);
        await expectNoSheet(page);
      } else await expectNewWriter(page);
      await closeBy(page, how);
      await expectBackOnLine(page);
      await settle(page, y.tracker);
      await expectBackOnLine(page);
      await expect(notices(page), "말풍선과 토스트가 없다").toHaveCount(0);
    });
  }
}

test("s04_text_kept_on_this_device_is_filled_in", async ({ page }) => {
  await openYard(page);
  await line(page).click();
  await paper(page).fill(DRAFT);
  await saved(page, DRAFT);
  await closeBy(page, "back");
  await expectBackOnLine(page);
  await line(page).click();
  await expectNewWriter(page, { text: DRAFT });
  await closeBy(page, "close_button");
  // 마당을 새로 열어도 채워진다
  await page.goto(YARD_PATH);
  await line(page).click();
  await expectNewWriter(page, { text: DRAFT });
});

test("s04_line_works_by_keyboard", async ({ page }) => {
  await openYard(page);
  await line(page).focus();
  await page.keyboard.press("Enter");
  await expectNewWriter(page);
  await page.keyboard.press("Escape");
  await expectBackOnLine(page);
});

test("s05_after_leaving_the_yard_is_back_with_one_toast", async ({ page }) => {
  const y = await openYard(page);
  await letNoticesPass(page, y);
  await line(page).click();
  await paper(page).fill(DRAFT);
  await leaveIn(page).click();
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await expect(notices(page), "토스트 하나").toHaveCount(1);
  await expectBackOnLine(page);
  await settle(page, y.tracker);
  await expectBackOnLine(page);
  expect(y.api.answers.filter((a) => a.body === DRAFT)).toHaveLength(1);
  await line(page).click();
  await expectReadMode(page, DRAFT);
});

test.describe("two quick presses", () => {
  for (const c of MY_ANSWERS) {
    for (const way of ["double_click", "two_clicks_in_one_task"] as const) {
      test(`s12_open_one_writer_with_one_history_entry__${c.id}__${way}`, async ({
        page,
      }) => {
        const y = await openYard(page, { seeds: c.seeds() });
        const before = await historyLength(page);
        if (way === "double_click") await line(page).dblclick();
        else
          await line(page).evaluate((el) => {
            (el as HTMLElement).click();
            (el as HTMLElement).click();
          });
        await expect(writer(page)).toHaveCount(1);
        await settle(page, y.tracker);
        await expect(writer(page)).toHaveCount(1);
        expect(await historyLength(page)).toBe(before + 1);
        await closeBy(page, "back");
        await expectYardOnly(page);
        await settle(page, y.tracker);
        await expectYardOnly(page);
        await expect(line(page)).toBeVisible();
      });
    }
  }
});

test.describe("reload and forward", () => {
  for (const how of CLOSES) {
    test(`s14_reload_while_writing_opens_the_same_text_and_${how}_goes_to_the_yard`, async ({
      page,
    }) => {
      const y = await openYard(page);
      await line(page).click();
      await paper(page).fill(DRAFT);
      await saved(page, DRAFT);
      await realReload(page);
      await expectNewWriter(page, { text: DRAFT, focused: false });
      await settle(page, y.tracker);
      await expectNewWriter(page, { text: DRAFT, focused: false });
      if (how === "esc") await paper(page).focus();
      await closeBy(page, how);
      await expectYardOnly(page);
      await settle(page, y.tracker);
      await expectYardOnly(page);
      await expect(line(page)).toBeVisible();
    });
  }

  for (const isPrivate of [false, true]) {
    test(`s14_reload_while_reading_my_answer_opens_it_the_same_way__${isPrivate ? "private" : "visible"}`, async ({
      page,
    }) => {
      const y = await openYard(page, { seeds: withMine(isPrivate) });
      await line(page).click();
      await expectReadMode(page, MINE);
      await realReload(page);
      await expectReadMode(page, MINE);
      await settle(page, y.tracker);
      await expectReadMode(page, MINE);
      await expectNoSheet(page);
      await closeBy(page, "close_button");
      await expectYardOnly(page);
      await expect(line(page)).toBeVisible();
    });
  }

  test("s14_reload_while_editing_my_answer_keeps_the_edited_text", async ({
    page,
  }) => {
    const y = await openYard(page, { seeds: withMine() });
    await line(page).click();
    await tapToEdit(page);
    await appendText(page, " 그리고 더");
    const edited = `${MINE} 그리고 더`;
    await saved(page, edited);
    await realReload(page);
    await expectChanged(page, edited, { focused: false });
    await settle(page, y.tracker);
    await expectChanged(page, edited, { focused: false });
    await expectNoSheet(page);
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expect(discardSheet(page)).toHaveCount(0);
    await expectReadMode(page, MINE);
    await closeBy(page, "close_button");
    await expectYardOnly(page);
    await expect(line(page)).toBeVisible();
  });

  test("forward_after_back_opens_the_writer_again", async ({ page }) => {
    await openYard(page);
    await line(page).click();
    await paper(page).fill(DRAFT);
    await saved(page, DRAFT);
    await closeBy(page, "back");
    await expectBackOnLine(page);
    await forward(page);
    await expect(writer(page)).toHaveCount(1);
    await expect(paper(page)).toBeEditable();
    await expectNoSheet(page);
    await closeBy(page, "back");
    await expectYardOnly(page);
  });

  test("forward_after_back_shows_the_text_kept_on_this_device", async ({
    page,
  }) => {
    await openYard(page);
    await line(page).click();
    await paper(page).fill(DRAFT);
    await saved(page, DRAFT);
    await closeBy(page, "back");
    await expectBackOnLine(page);
    await forward(page);
    await expectNewWriter(page, { text: DRAFT, focused: false });
  });

  test("forward_after_leaving_does_not_open_a_writer", async ({ page }) => {
    const y = await openYard(page);
    await line(page).click();
    await paper(page).fill(DRAFT);
    await leaveIn(page).click();
    await expect(toastExactly(page, LEFT)).toBeVisible();
    await expectNoWriter(page);
    await forward(page);
    await settle(page, y.tracker);
    await expectYardOnly(page);
  });
});
