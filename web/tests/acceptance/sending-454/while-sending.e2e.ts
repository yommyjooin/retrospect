// 보내는 중에는 닫히지 않고 요청은 하나다(#454). 명세: 03-answer.md "상태마다 보이는 것", 분기표 보내는 중 칸, system.md 5-3.
import { expect, test } from "@playwright/test";
import { actionMenu, moreButton } from "../madang-delete/fixtures";
import {
  browserBack,
  discardSheet,
  settled,
  tempDelete,
  tempLoad,
  textBox,
  toastExactly,
} from "../my-answer/helpers";
import {
  MEMBER_WITH_PRIVATE,
  SHARE_AGAIN,
  installYard,
  openMine,
} from "../past-season-yard-293/helpers";
import { BODY, q as qAfter } from "../flow-03/fake-api";
import {
  AGAIN,
  E500,
  EDIT,
  EDITED,
  IN_SHEET,
  IN_WRITER,
  NEW,
  NEW_BODY,
  SENDS,
  TO_PRIVATE,
  WAYS,
  busyButton,
  deviceHas,
  REPLACE,
  expectAfterFailure,
  expectBusy,
  expectCloseDimmed,
  expectCloseUsual,
  expectIdle,
  expectStillSending,
  idleButton,
  letFramesPass,
  line,
  paper,
  press,
  pressNow,
  pressable,
  questionSheet,
  sending,
  startWithTemp,
  told,
  wireAnswers,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

for (const s of IN_WRITER) {
  test(`${s.id}_shows_the_busy_words_and_a_dimmed_close_in_the_same_place`, async ({
    page,
  }) => {
    await s.arrive(page);
    const wire = await wireAnswers(page);
    wire.hold();
    await settled(writer(page));
    await expectCloseUsual(s.close(page));
    const before = await s.close(page).boundingBox();
    expect(before).toMatchObject({ width: 48, height: 48 });
    await pressNow(page, s, wire);
    await expectBusy(page, s);
    await expectCloseDimmed(s.close(page));
    expect(await s.close(page).boundingBox()).toEqual(before);
    wire.release(E500);
    await expect(line(page, s.failed)).toBeVisible();
    await expectIdle(page, s);
    await expectCloseUsual(s.close(page));
  });

  test(`${s.id}_close_button_and_esc_do_nothing_while_sending_and_work_after_a_failure`, async ({
    page,
  }) => {
    const { wire } = await sending(page, s);
    for (const way of WAYS) {
      await press(page, s.close(page), way);
      await expectStillSending(page, s, wire);
    }
    await expect(s.close(page), "포커스를 잃지 않는다").toBeFocused();
    await page.keyboard.press("Escape");
    await expectStillSending(page, s, wire);
    wire.release(E500);
    await expect(line(page, s.failed)).toBeVisible();
    await expectCloseUsual(s.close(page));
    await s.close(page).click();
    if (s === EDIT) await expect(discardSheet(page)).toBeVisible();
    else await expect(writer(page)).toHaveCount(0);
    expect(wire.sent).toHaveLength(1);
  });
}

for (const s of IN_SHEET) {
  test(`${s.id}_keep_button_scrim_and_esc_do_nothing_while_sending_and_work_after_a_failure`, async ({
    page,
  }) => {
    const { wire } = await sending(page, s);
    const keep = s.keep?.(page);
    if (!keep) throw new Error("머무는 쪽 단추가 없다");
    await expect(keep).toHaveAttribute("aria-disabled", "true");
    expect(
      await keep.evaluate((el) => getComputedStyle(el).opacity),
      "글자를 흐리지 않는다",
    ).toBe("1");
    for (const way of WAYS) {
      await press(page, keep, way);
      await expectStillSending(page, s, wire);
    }
    await page.keyboard.press("Escape");
    await expectStillSending(page, s, wire);
    // 가림막: 화면 왼쪽 위 끝. 시트와 가운데 창은 여기에 닿지 않는다
    await page.mouse.click(4, 4);
    await expectStillSending(page, s, wire);
    await page.touchscreen.tap(4, 4);
    await expectStillSending(page, s, wire);
    const x = s.scope(page).getByRole("button", { name: "닫기", exact: true });
    if ((await x.count()) > 0) {
      await press(page, x, "mouse");
      await expectStillSending(page, s, wire);
    }
    wire.release(E500);
    await expect(told(page, s, s.failed)).toBeVisible();
    await expectAfterFailure(page, s);
    expect(wire.sent).toHaveLength(1);
    if (s === REPLACE) return;
    await expect(keep).not.toHaveAttribute("aria-disabled", "true");
    await keep.click();
    await expect(s.scope(page)).toHaveCount(0);
    await expect(writer(page)).toBeVisible();
    expect(wire.sent).toHaveLength(1);
  });
}

for (const s of SENDS) {
  test(`${s.id}_pressed_again_by_finger_mouse_and_keyboard_sends_one_request`, async ({
    page,
  }) => {
    const { wire } = await sending(page, s);
    for (const way of WAYS) {
      await press(page, busyButton(page, s), way);
      await expectStillSending(page, s, wire);
    }
    await expect(busyButton(page, s), "포커스를 잃지 않는다").toBeFocused();
    wire.release();
    await expect(toastExactly(page, s.done)).toBeVisible();
    await letFramesPass(page);
    expect(wire.sent).toHaveLength(1);
  });

  test(`${s.id}_two_clicks_in_the_same_moment_send_one_request`, async ({
    page,
  }) => {
    await s.arrive(page);
    const wire = await wireAnswers(page);
    wire.hold();
    await idleButton(page, s).evaluate((el) => {
      (el as HTMLElement).click();
      (el as HTMLElement).click();
    });
    await expect.poll(() => wire.sent.length).toBeGreaterThan(0);
    await letFramesPass(page);
    expect(wire.sent).toHaveLength(1);
    wire.release();
    await expect(toastExactly(page, s.done)).toBeVisible();
    await letFramesPass(page);
    expect(wire.sent).toHaveLength(1);
  });
}

for (const s of [NEW, EDIT]) {
  test(`${s.id}_text_box_takes_no_input_keeps_focus_and_takes_input_again_after_a_failure`, async ({
    page,
  }) => {
    const api = await s.arrive(page);
    const wire = await wireAnswers(page);
    wire.hold();
    const text = s === NEW ? NEW_BODY : EDITED;
    await paper(page).focus();
    await idleButton(page, s).dispatchEvent("click");
    await expect.poll(() => wire.sent.length).toBe(1);
    await expect(paper(page)).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.type("abc");
    await page.keyboard.press("Backspace");
    await letFramesPass(page, 4);
    await expect(paper(page)).toHaveValue(text);
    await expect(paper(page)).toBeFocused();
    wire.release(E500);
    await expect(line(page, s.failed)).toBeVisible();
    await expect(paper(page)).toBeEditable();
    await paper(page).fill(`${text} 이어서`);
    await expect(paper(page)).toHaveValue(`${text} 이어서`);
    expect(api.mine.some((a) => a.body === text)).toBe(false);
  });
}

test("more_button_text_box_and_temp_saved_buttons_do_nothing_while_leaving_again", async ({
  page,
}) => {
  await startWithTemp(page, true);
  const wire = await wireAnswers(page);
  wire.hold();
  const first = wire.sent.length;
  await idleButton(page, AGAIN).click();
  await expect.poll(() => wire.sent.length).toBe(first + 1);
  for (const target of [
    moreButton(page),
    textBox(page),
    tempLoad(page),
    tempDelete(page),
  ]) {
    await press(page, target, "mouse");
    await expect(actionMenu(page)).toHaveCount(0);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(
      writer(page).locator("textarea:focus:not([readonly])"),
    ).toHaveCount(0);
    await expect(tempLoad(page)).toBeVisible();
    await expectBusy(page, AGAIN);
  }
  expect(wire.sent).toHaveLength(first + 1);
  wire.release();
  await expect(toastExactly(page, AGAIN.done)).toBeVisible();
});

test("past_season_show_again_says_it_is_being_shown", async ({ page }) => {
  await installYard(page, MEMBER_WITH_PRIVATE);
  await openMine(page, qAfter(1), BODY.meQ1);
  const wire = await wireAnswers(page);
  wire.hold();
  await pressable(writer(page), SHARE_AGAIN).click();
  await expect.poll(() => wire.sent.length).toBe(1);
  const busy = pressable(writer(page), "보이게 하는 중…");
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(busy).toHaveAttribute("aria-disabled", "true");
  await expectCloseDimmed(AGAIN.close(page));
  await press(page, AGAIN.close(page), "finger");
  await page.keyboard.press("Escape");
  await letFramesPass(page, 4);
  await expect(busy).toBeVisible();
  expect(wire.sent).toEqual([
    expect.objectContaining({ method: "PATCH", body: { is_private: false } }),
  ]);
  wire.release();
  await expect(toastExactly(page, "다시 남겼어요")).toBeVisible();
  await expect(busy).toHaveCount(0);
});

test.describe("reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("busy_words_are_the_same_with_reduced_motion", async ({ page }) => {
    await sending(page, NEW);
    await expectBusy(page, NEW);
    await expectCloseDimmed(NEW.close(page));
  });
});

test.describe("width 360", () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test("busy_button_grows_to_the_left_and_the_head_stays_one_line", async ({
    page,
  }) => {
    await NEW.arrive(page);
    const wire = await wireAnswers(page);
    wire.hold();
    await settled(writer(page));
    const right = async (name: string) => {
      const b = await pressable(writer(page), name).boundingBox();
      if (!b) throw new Error(`"${name}" 단추가 없다`);
      return b;
    };
    const idle = await right(NEW.idle);
    await pressNow(page, NEW, wire);
    await expectBusy(page, NEW);
    const busy = await right(NEW.busy);
    const x = await NEW.close(page).boundingBox();
    expect(busy.x + busy.width).toBeCloseTo(idle.x + idle.width, 0);
    expect(busy.height).toBeCloseTo(idle.height, 0);
    expect(busy.y).toBeCloseTo(idle.y, 0);
    expect(busy.x).toBeGreaterThanOrEqual((x?.x ?? 0) + (x?.width ?? 0));
  });
});

test("reload_while_sending_asks_nothing_and_the_text_stays_on_the_device", async ({
  page,
}) => {
  const { wire } = await sending(page, NEW);
  const asked: string[] = [];
  page.on("dialog", (d) => {
    asked.push(d.type());
    void d.accept();
  });
  await page.reload();
  await expect(page.getByRole("button", { name: /^트리: / })).toBeAttached();
  expect(asked).toEqual([]);
  expect(await deviceHas(page, NEW_BODY)).toBe(true);
  expect(wire.sent).toHaveLength(1);
});

// 기록 칸(#744): 막힌 ×·Esc가 칸을 쓰거나 남기지 않는다. 끝난 뒤 뒤로 한 번에 시트가, 또 한 번에 마당이 닫힌다
for (const s of [NEW, EDIT, TO_PRIVATE]) {
  test(`${s.id}_blocked_close_and_esc_leave_no_extra_history_step`, async ({
    page,
  }) => {
    const { wire } = await sending(page, s);
    for (let i = 0; i < 3; i += 1) {
      await press(page, s.keep?.(page) ?? s.close(page), "mouse");
      await page.keyboard.press("Escape");
    }
    await expectStillSending(page, s, wire);
    wire.release();
    await expect(toastExactly(page, s.done)).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    await browserBack(page);
    await expect(questionSheet(page), "뒤로 한 번에 시트").toHaveCount(0);
    await expect(page.getByRole("button", { name: /^트리: / })).toBeVisible();
    const left = page.waitForURL("about:blank");
    await page.goBack();
    await left;
  });
}
