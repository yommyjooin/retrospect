// 우체통을 눌러 여는 것과 닫고 돌아오는 곳(#871 10-3 "누르면"·"돌아가는 곳"의 마당 칸, 10-10 문장 4, 5, 12, 14, 19).
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { realReload } from "../clock";
import { ME } from "../flow-03/fake-api";
import { YARD_PATH } from "../flow-03/helpers";
import { AFTER, expectBubble, gotItButton, tour } from "../yard-tour/helpers";
import { letFramesPass } from "../invite-card/card-device";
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
  saveIn,
  tapToEdit,
  toastExactly,
  writer,
} from "../my-answer/helpers";
import {
  CLOSES,
  DRAFT,
  LEFT,
  LETTER,
  MINE,
  MY_ANSWERS,
  boxOf,
  closeBy,
  expectBackOnMailbox,
  expectMailbox,
  expectNewWriter,
  expectNoSheet,
  expectNoWriter,
  expectSameBox,
  expectYardOnly,
  goBack,
  goForward,
  install,
  letNoticesPass,
  mailbox,
  notices,
  openYard,
  said,
  watchWriter,
  withMine,
  type Yard,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const saved = (page: Page, text: string) =>
  expect.poll(() => deviceHas(page, text), { message: "글이 기기에" }).toBe(true);
const forward = (page: Page) => page.evaluate(() => history.forward());

for (const c of MY_ANSWERS) {
  for (const how of CLOSES) {
    const names = c.mine ? "s04_s19" : "s04_s05";
    test(`${names}_press_opens_the_right_writer_and_${how}_returns_to_the_mailbox__${c.id}`, async ({
      page,
    }) => {
      const y = await openYard(page, { seeds: c.seeds() });
      await letNoticesPass(page, y);
      await mailbox(page).click();
      if (c.mine) {
        await expectReadMode(page, MINE);
        await expectNoSheet(page);
      } else await expectNewWriter(page);
      await closeBy(page, how);
      await expectBackOnMailbox(page);
      await settle(page, y.tracker);
      await expectBackOnMailbox(page);
      await expect(notices(page), "말풍선과 토스트가 없다").toHaveCount(0);
      await expectMailbox(page, c.mine ? "letter" : "flag");
      // 닫은 것을 기억하지 않는다
      await realReload(page);
      await settle(page, y.tracker);
      await expectMailbox(page, c.mine ? "letter" : "flag");
    });
  }
}

test("s04_text_kept_on_this_device_is_filled_in", async ({ page }) => {
  await openYard(page);
  await mailbox(page).click();
  await paper(page).fill(DRAFT);
  await saved(page, DRAFT);
  await closeBy(page, "back");
  await expectBackOnMailbox(page);
  await mailbox(page).click();
  await expectNewWriter(page, { text: DRAFT });
  await closeBy(page, "close_button");
  // 마당을 새로 열어도 채워진다
  await page.goto(YARD_PATH);
  await mailbox(page).click();
  await expectNewWriter(page, { text: DRAFT });
});

test("s04_pressing_the_words_opens_the_same_writer", async ({ page }) => {
  const y = await openYard(page);
  await letNoticesPass(page, y);
  await said(page).click();
  await expectNewWriter(page);
  await closeBy(page, "back");
  await expectBackOnMailbox(page);
  await expectMailbox(page, "flag");
});

test("s04_mailbox_works_by_keyboard", async ({ page }) => {
  await openYard(page);
  await mailbox(page).focus();
  await page.keyboard.press("Enter");
  await expectNewWriter(page);
  await page.keyboard.press("Escape");
  await expectBackOnMailbox(page);
});

test("s05_after_leaving_the_yard_is_back_with_one_toast", async ({ page }) => {
  const y = await openYard(page);
  await letNoticesPass(page, y);
  await mailbox(page).click();
  await paper(page).fill(DRAFT);
  await leaveIn(page).click();
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await expect(notices(page), "토스트 하나").toHaveCount(1);
  await expectBackOnMailbox(page);
  await settle(page, y.tracker);
  await expectBackOnMailbox(page);
  expect(y.api.answers.filter((a) => a.body === DRAFT)).toHaveLength(1);
  await expectMailbox(page, "letter");
  await mailbox(page).click();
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
        if (way === "double_click") await mailbox(page).dblclick();
        else
          await mailbox(page).evaluate((el) => {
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
        await expect(mailbox(page)).toBeVisible();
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
      await mailbox(page).click();
      await paper(page).fill(DRAFT);
      await saved(page, DRAFT);
      await realReload(page);
      await expectNewWriter(page, { text: DRAFT, focused: false });
      await settle(page, y.tracker);
      await expectNewWriter(page, { text: DRAFT, focused: false });
      if (how === "esc") await paper(page).focus();
      await closeBy(page, how);
      await expectBackOnMailbox(page);
      await settle(page, y.tracker);
      await expectBackOnMailbox(page);
    });
  }

  for (const isPrivate of [false, true]) {
    test(`s14_reload_while_reading_my_answer_opens_it_the_same_way__${isPrivate ? "private" : "visible"}`, async ({
      page,
    }) => {
      const y = await openYard(page, { seeds: withMine(isPrivate) });
      await mailbox(page).click();
      await expectReadMode(page, MINE);
      await realReload(page);
      await expectReadMode(page, MINE);
      await settle(page, y.tracker);
      await expectReadMode(page, MINE);
      await expectNoSheet(page);
      await closeBy(page, "close_button");
      await expectBackOnMailbox(page);
    });
  }

  test("s14_reload_while_editing_my_answer_keeps_the_edited_text", async ({
    page,
  }) => {
    const y = await openYard(page, { seeds: withMine() });
    await mailbox(page).click();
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
    await expectBackOnMailbox(page);
  });

  test("forward_after_back_opens_the_writer_again", async ({ page }) => {
    await openYard(page);
    await mailbox(page).click();
    await paper(page).fill(DRAFT);
    await saved(page, DRAFT);
    await closeBy(page, "back");
    await expectBackOnMailbox(page);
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
    await mailbox(page).click();
    await paper(page).fill(DRAFT);
    await saved(page, DRAFT);
    await closeBy(page, "back");
    await expectBackOnMailbox(page);
    await forward(page);
    await expectNewWriter(page, { text: DRAFT, focused: false });
  });

  for (const isPrivate of [false, true]) {
    test(`s14_saving_an_edit_after_a_reload_returns_to_the_mailbox__${isPrivate ? "private" : "visible"}`, async ({
      page,
    }) => {
      const y = await openYard(page, { seeds: withMine(isPrivate) });
      await mailbox(page).click();
      await tapToEdit(page);
      await appendText(page, " 그리고 더");
      const edited = `${MINE} 그리고 더`;
      await saved(page, edited);
      await realReload(page);
      await expectChanged(page, edited, { focused: false });
      await settle(page, y.tracker);
      await saveIn(page).click();
      await expectBackOnMailbox(page);
      await settle(page, y.tracker);
      await expectBackOnMailbox(page);
      expect(y.api.answers.map((x) => x.body)).toContain(edited);
    });
  }

  test("s14_leaving_a_new_answer_after_a_reload_returns_to_the_mailbox", async ({
    page,
  }) => {
    const y = await openYard(page);
    await mailbox(page).click();
    await paper(page).fill(DRAFT);
    await saved(page, DRAFT);
    await realReload(page);
    await expectNewWriter(page, { text: DRAFT, focused: false });
    await settle(page, y.tracker);
    await leaveIn(page).click();
    await expect(toastExactly(page, LEFT)).toBeVisible();
    await expectBackOnMailbox(page);
    await settle(page, y.tracker);
    await expectBackOnMailbox(page);
  });

  // 남기지 않은 사람의 길: 뒤로 갔다 앞으로 가면 몇 번이든 적던 글이 있다
  for (const reload of [false, true]) {
    test(`forward_after_back_opens_the_kept_text_every_time__${reload ? "after_a_reload" : "same_document"}`, async ({
      page,
    }) => {
      const y = await openYard(page);
      await mailbox(page).click();
      await paper(page).fill(DRAFT);
      await saved(page, DRAFT);
      for (let i = 0; i < 2; i += 1) {
        await goBack(page, y.tracker);
        await expectYardOnly(page);
        if (reload) {
          await realReload(page);
          await settle(page, y.tracker);
          await expectYardOnly(page);
        }
        await goForward(page, y.tracker);
        await expectNewWriter(page, { text: DRAFT, focused: false });
      }
      expect(y.api.answers.map((x) => x.body)).not.toContain(DRAFT);
    });
  }

  test("forward_with_only_an_emptied_text_and_an_answer_left_elsewhere_opens_nothing", async ({
    page,
  }) => {
    const y = await openYard(page);
    await mailbox(page).click();
    await paper(page).fill(DRAFT);
    await saved(page, DRAFT);
    await paper(page).fill("");
    await expect.poll(() => deviceHas(page, DRAFT)).toBe(false);
    await goBack(page, y.tracker);
    await expectYardOnly(page);
    // 빈 글이 기기에 남는다. 남지 않으면 이 시험은 아무것도 보지 않는다
    expect(await deviceHas(page, '"body":""')).toBe(true);
    // 다른 기기에서 먼저 남겼다. 새로고침해서 안다
    y.api.answers.push({
      id: "00000000-0000-4000-8000-0000000008c1",
      question_id: y.api.questions.find((x) => x.text === LETTER)?.id ?? "",
      by: ME,
      created_at: "2026-12-26T02:00:00.000Z",
      body: MINE,
      is_private: false,
    });
    await realReload(page);
    await settle(page, y.tracker);
    await expectYardOnly(page);
    const seen = await watchWriter(page);
    for (let i = 0; i < 2; i += 1) {
      await goForward(page, y.tracker);
      await expectYardOnly(page);
    }
    expect(seen(), "글쓰기가 잠깐도 열리지 않는다").toBe(0);
    await mailbox(page).click();
    await expectReadMode(page, MINE);
  });

  /** 글쓰기까지 간 길. 모두 남기기 바로 앞에서 끝난다 */
  const WAYS: readonly [string, (page: Page, y: Yard) => Promise<void>][] = [
    ["pressed", async () => {}],
    [
      "opened_by_forward",
      async (page, y) => {
        await goBack(page, y.tracker);
        await expectYardOnly(page);
        await goForward(page, y.tracker);
        await expectNewWriter(page, { text: DRAFT, focused: false });
      },
    ],
    [
      "reloaded_while_writing",
      async (page, y) => {
        await realReload(page);
        await expectNewWriter(page, { text: DRAFT, focused: false });
        await settle(page, y.tracker);
      },
    ],
  ];
  /** 남긴 뒤 마당에서 하는 일 */
  const THEN: readonly [string, (page: Page, y: Yard) => Promise<void>][] = [
    ["forward_three_times", async () => {}],
    [
      "reload_then_forward",
      async (page, y) => {
        await realReload(page);
        await settle(page, y.tracker);
      },
    ],
    [
      "forward_back_forward",
      async (page, y) => {
        await goForward(page, y.tracker);
        await expectYardOnly(page);
        // 앞 기록이 이 마당이 아닐 수도 있다(구현이 정한다). 여기서는 보지 않는다
        await goBack(page, y.tracker);
      },
    ],
  ];
  for (const [way, write] of WAYS) {
    for (const [id, then] of THEN) {
      test(`forward_after_leaving_never_opens_a_writer__${way}__${id}`, async ({
        page,
      }) => {
        const y = await openYard(page);
        await mailbox(page).click();
        await paper(page).fill(DRAFT);
        await saved(page, DRAFT);
        await write(page, y);
        await leaveIn(page).click();
        await expect(toastExactly(page, LEFT)).toBeVisible();
        await expectYardOnly(page);
        await settle(page, y.tracker);
        const seen = await watchWriter(page);
        await then(page, y);
        for (let i = 0; i < 3; i += 1) {
          await goForward(page, y.tracker);
          await expectYardOnly(page);
        }
        expect(seen(), "글쓰기가 잠깐도 열리지 않는다").toBe(0);
        // 우체통은 그대로 된다: 누르면 남긴 답이고, 닫으면 마당이다
        await mailbox(page).click();
        await expectReadMode(page, DRAFT);
        await closeBy(page, "back");
        await expectBackOnMailbox(page);
      });
    }
  }
});

/**
 * 둘러보기 중의 누름(02-yard-before.md "넘기기와 건너뛰기"): 마지막이 아닌 말풍선에서는 어디를 눌러도 다음 말풍선이 뜨고
 * 아래로 지나가지 않는다. 마지막 말풍선에서는 둘러보기가 끝나고 누름이 아래로 지나간다.
 * 우체통이 화면을 덮은 것 위로 나와 있는지 보려고 요소가 아니라 화면의 좌표를 누른다
 */
async function pressThePlaceOfTheMailbox(page: Page): Promise<void> {
  const m = await boxOf(page);
  await page.mouse.click(m.x + m.w / 2, m.y + m.h / 2);
}
for (const c of MY_ANSWERS.filter((x) => x.id !== "my_private_answer")) {
  const look = c.mine ? "letter" : "flag";
  const opened = (page: Page) =>
    c.mine ? expectReadMode(page, MINE) : expectNewWriter(page);
  const start = async (page: Page) => {
    const y = await install(page, { tourSeen: false, seeds: c.seeds() });
    await page.goto(YARD_PATH);
    await expectBubble(page, AFTER.treeReader);
    await expectMailbox(page, look, { hushed: true });
    await settle(page, y.tracker);
    return watchWriter(page);
  };

  test(`press_on_the_mailbox_during_the_first_tour_bubble_only_shows_the_next_one__${c.id}`, async ({
    page,
  }) => {
    const writers = await start(page);
    await pressThePlaceOfTheMailbox(page);
    await expectBubble(page, AFTER.faceReader);
    await expectNoWriter(page);
    expect(writers(), "잠깐이라도 편지지가 열리지 않는다").toBe(0);
    await gotItButton(page).click();
    await expect(tour(page)).toHaveCount(0);
    await expectYardOnly(page);
    // 둘러보기가 끝나면 한 번에 열린다
    await pressThePlaceOfTheMailbox(page);
    await opened(page);
  });

  test(`press_on_the_mailbox_during_the_last_tour_bubble_ends_the_tour_and_opens__${c.id}`, async ({
    page,
  }) => {
    await start(page);
    await pressThePlaceOfTheMailbox(page);
    await expectBubble(page, AFTER.faceReader);
    await pressThePlaceOfTheMailbox(page);
    await expect(tour(page)).toHaveCount(0);
    await opened(page);
  });
}

for (const c of MY_ANSWERS.filter((x) => x.id !== "my_private_answer")) {
  test(`mailbox_looks_pressed_while_it_is_held_down_and_its_place_stays__${c.id}`, async ({
    page,
  }) => {
    // 튕김이 없어야 그림이 누름으로만 바뀐다
    await page.emulateMedia({ reducedMotion: "reduce" });
    const y = await openYard(page, { seeds: c.seeds() });
    await letNoticesPass(page, y);
    await expectMailbox(page, c.mine ? "letter" : "flag");
    const box = await boxOf(page);
    const picture = async () =>
      (
        await page.screenshot({
          clip: { x: box.x, y: box.y, width: box.w, height: box.h },
        })
      ).toString("base64");
    await page.mouse.move(1, 1);
    await letFramesPass(page);
    const rest = await picture();
    expect(await picture(), "가만히 있으면 그림이 같다(재는 방법 확인)").toBe(
      rest,
    );
    await mailbox(page).hover();
    await letFramesPass(page);
    const hovered = await picture();
    await page.mouse.down();
    await expect
      .poll(async () => (await picture()) !== hovered, {
        message: "누르는 동안 눌린 모양이다",
      })
      .toBe(true);
    expectSameBox(await boxOf(page), box);
    // 밖에서 떼면 열리지 않고 쉬는 모양으로 돌아온다
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await expect
      .poll(async () => (await picture()) === rest, {
        message: "떼면 쉬는 모양이다",
      })
      .toBe(true);
    await expectYardOnly(page);
  });
}
