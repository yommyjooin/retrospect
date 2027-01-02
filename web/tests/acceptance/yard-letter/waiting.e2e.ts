// 답 목록을 받는 중이거나 받지 못했을 때 줄을 누름(#871 10-10 "우체통이 뜨는 때"·"기다리는 동안" 표, 문장 9, 10, 11, 12).
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { realReload } from "../clock";
import { historyLength } from "../feedback-737/helpers";
import {
  backButton,
  inviteButtons,
  nameTag,
  openReadSheet,
  ornament,
  outsiderTree,
  readSheet,
  closeReadSheet,
} from "../flow-03/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  deviceHas,
  expectReadMode,
  paper,
  writer,
} from "../my-answer/helpers";
import {
  DRAFT,
  LIST_FAILURES,
  MINE,
  MY_ANSWERS,
  boxOf,
  closeBy,
  enter,
  expectBackOnMailbox,
  expectMailbox,
  expectNewWriter,
  expectNoMailbox,
  expectNoSheet,
  expectNoWriter,
  expectSameBox,
  expectYardOnly,
  gateList,
  install,
  letNoticesPass,
  mailbox,
  notices,
  pressAndWait,
  retryToast,
  watchLooks,
  watchRetryToast,
  withMine,
  type ListGate,
  type Yard,
} from "./helpers";
import {
  loginSheet,
  openGuestReadSheet,
  openLoginFromLink,
  phoneLoginInSheet,
} from "../read-sheet-login/helpers";
import type { YardOptions } from "../past-season-yard-293/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

type Held = Yard & { gate: ListGate };

/** 처음 답 목록은 받지 못했고, 다음 요청은 붙잡힌다. 우체통을 누르면 다시 받으며 기다린다 */
async function openWhileListIsHeld(
  page: Page,
  o: YardOptions = {},
): Promise<Held> {
  const y = await openWhileListFails(page, "unavailable", o);
  y.gate.fail(null);
  y.gate.hold();
  return y;
}

/** 마당에서 막 로그인해 요약은 받았고 처음 답 목록은 받는 중이다 */
async function openWhileFirstListIsHeld(
  page: Page,
  o: YardOptions = {},
): Promise<Held & { asked: () => number }> {
  const y = await install(page, { ...o, loggedIn: false });
  const gate = gateList(y.api);
  await openGuestReadSheet(page);
  await settle(page, y.tracker);
  gate.hold();
  const before = gate.count();
  await openLoginFromLink(page);
  await phoneLoginInSheet(page);
  await expect.poll(gate.count).toBeGreaterThan(before);
  await expect(loginSheet(page)).toHaveCount(0);
  // 지금 앱은 로그인이 끝나면 읽기 시트를 닫고 마당을 보인다
  await expect(readSheet(page)).toHaveCount(0);
  await expect(mailbox(page)).toBeVisible();
  await letNoticesPassWhileHeld(page);
  return { ...y, gate, asked: () => gate.count() - before };
}
const HELD = [
  ["asking_again_after_a_failure", openWhileListIsHeld],
  ["first_list_on_its_way", openWhileFirstListIsHeld],
] as const;

/** 답 목록을 받지 못한 마당 */
async function openWhileListFails(
  page: Page,
  f: (typeof LIST_FAILURES)[number],
  o: YardOptions = {},
): Promise<Held> {
  const y = await install(page, o);
  const gate = gateList(y.api);
  gate.fail(f);
  await enter(page, y);
  await expectMailbox(page, "empty");
  await letNoticesPass(page, y);
  return { ...y, gate };
}

const NINE = HELD.flatMap(([id, open]) =>
  MY_ANSWERS.map((c) => [`${id}__${c.id}`, open, c] as const),
);
for (const [id, open, c] of NINE) {
  test(`s09_press_waits_for_the_list_and_then_opens_the_right_writer__${id}`, async ({
    page,
  }) => {
    const y = await open(page, { seeds: c.seeds() });
    await expectMailbox(page, "empty");
    const before = await boxOf(page);
    await pressAndWait(page, y.gate);
    await expectMailbox(page, "empty");
    expectSameBox(await boxOf(page), before);
    y.gate.release();
    if (c.mine) {
      await expectReadMode(page, MINE);
      await expectNoSheet(page);
    } else await expectNewWriter(page);
    await closeBy(page, "back");
    await expectBackOnMailbox(page);
    await expect(mailbox(page)).not.toHaveAttribute("aria-busy", "true");
    await expectMailbox(page, c.mine ? "letter" : "flag");
  });
}

test("s09_text_kept_on_this_device_is_shown_only_after_the_list_comes", async ({
  page,
}) => {
  const y = await install(page);
  const gate = gateList(y.api);
  await enter(page, y);
  await mailbox(page).click();
  await paper(page).fill(DRAFT);
  await expect.poll(() => deviceHas(page, DRAFT)).toBe(true);
  await closeBy(page, "back");
  await expectBackOnMailbox(page);
  gate.fail("unavailable");
  await enter(page, y);
  gate.fail(null);
  gate.hold();
  await pressAndWait(page, gate);
  await expect(page.getByText(DRAFT)).toHaveCount(0);
  gate.release();
  await expectNewWriter(page, { text: DRAFT });
});

for (const c of MY_ANSWERS) {
  test(`s09_empty_mailbox_changes_once_when_the_first_list_comes__${c.id}`, async ({
    page,
  }) => {
    const y = await openWhileFirstListIsHeld(page, { seeds: c.seeds() });
    await expectMailbox(page, "empty");
    const before = await boxOf(page);
    await mailbox(page).focus();
    const looks = await watchLooks(page);
    y.gate.release();
    await settle(page, y.tracker);
    const look = c.mine ? "letter" : "flag";
    await expectMailbox(page, look);
    expect(await looks(), "다른 모습을 거치지 않는다").toEqual(["empty", look]);
    expectSameBox(await boxOf(page), before);
    await expect(mailbox(page), "초점이 그대로다").toBeFocused();
    await expectNoWriter(page);
  });
}

for (const c of MY_ANSWERS) {
  test(`s12_two_presses_while_waiting_make_one_request_and_one_writer__${c.id}`, async ({
    page,
  }) => {
    const y = await openWhileListIsHeld(page, { seeds: c.seeds() });
    await pressAndWait(page, y.gate);
    const asked = y.gate.count();
    const entries = await historyLength(page);
    await mailbox(page).click({ force: true });
    await mailbox(page).click({ force: true });
    await letFramesPass(page);
    expect(y.gate.count(), "요청을 더 보내지 않는다").toBe(asked);
    await expectNoWriter(page);
    y.gate.release();
    await expect(writer(page)).toHaveCount(1);
    await settle(page, y.tracker);
    await expect(writer(page)).toHaveCount(1);
    expect(await historyLength(page)).toBe(entries + 1);
    await closeBy(page, "back");
    await expectBackOnMailbox(page);
    await settle(page, y.tracker);
    await expectYardOnly(page);
  });
}

for (const c of MY_ANSWERS) {
  test(`s12_presses_while_the_first_list_is_on_its_way_make_no_other_request__${c.id}`, async ({
    page,
  }) => {
    const y = await openWhileFirstListIsHeld(page, { seeds: c.seeds() });
    expect(y.asked(), "처음 목록 요청 하나").toBe(1);
    await pressAndWait(page, y.gate);
    for (let i = 0; i < 3; i += 1) await mailbox(page).click({ force: true });
    await letFramesPass(page);
    expect(y.asked(), "눌러도 더 보내지 않는다").toBe(1);
    await expectNoWriter(page);
    y.gate.release();
    if (c.mine) await expectReadMode(page, MINE);
    else await expectNewWriter(page);
    await settle(page, y.tracker);
    await expect(writer(page)).toHaveCount(1);
    expect(y.asked(), "열린 뒤에도 하나다").toBe(1);
  });
}

test.describe("the list failed", () => {
  for (const f of LIST_FAILURES) {
    for (const c of MY_ANSWERS) {
      test(`s10_press_asks_once_more_and_opens_when_it_comes__${f}__${c.id}`, async ({
        page,
      }) => {
        const y = await openWhileListFails(page, f, { seeds: c.seeds() });
        const asked = y.gate.count();
        y.gate.fail(null);
        await mailbox(page).click();
        if (c.mine) await expectReadMode(page, MINE);
        else await expectNewWriter(page);
        await settle(page, y.tracker);
        expect(y.gate.count()).toBe(asked + 1);
        await expect(retryToast(page)).toHaveCount(0);
      });
    }

    test(`s10_failing_again_shows_a_toast_with_retry_and_retry_opens__${f}`, async ({
      page,
    }) => {
      const y = await openWhileListFails(page, f, { seeds: withMine() });
      await expect(retryToast(page), "누르기 전에는 토스트가 없다").toHaveCount(0);
      const asked = y.gate.count();
      y.gate.hold();
      await pressAndWait(page, y.gate);
      await expect.poll(y.gate.count).toBe(asked + 1);
      y.gate.release();
      await expect(retryToast(page)).toHaveCount(1);
      await expect(retryToast(page)).toBeVisible();
      await expect(notices(page).first()).toBeVisible();
      await settle(page, y.tracker);
      expect(y.gate.count(), "한 번만 다시 받는다").toBe(asked + 1);
      await expectNoWriter(page);
      await expectMailbox(page, "empty");
      await expect(mailbox(page)).not.toHaveAttribute("aria-busy", "true");
      // 다시 시도도 실패하면 다시 나온다
      await retryToast(page).click();
      await expect.poll(y.gate.count).toBe(asked + 2);
      await expect(retryToast(page)).toBeVisible();
      await settle(page, y.tracker);
      await expectNoWriter(page);
      y.gate.fail(null);
      await retryToast(page).click();
      await expectReadMode(page, MINE);
      await expect(retryToast(page)).toHaveCount(0);
    });

    test(`s10_failing_while_waiting_shows_the_same_toast_and_the_mailbox_can_be_pressed_again__${f}`, async ({
      page,
    }) => {
      const y = await openWhileFirstListIsHeld(page);
      await pressAndWait(page, y.gate);
      y.gate.fail(f);
      y.gate.release();
      await expect(retryToast(page)).toBeVisible();
      await settle(page, y.tracker);
      await expectNoWriter(page);
      await expect(mailbox(page)).not.toHaveAttribute("aria-busy", "true");
      // 토스트는 떠 있는 동안 우체통을 덮어도 된다(PM 판단 2027-01-02). 없어진 뒤에 누른다.
      // 포인터가 위에 있으면 토스트의 시간이 멈추므로 먼저 치운다
      await page.mouse.move(1, 1);
      await page.clock.runFor(30_000);
      await expect(retryToast(page)).toHaveCount(0);
      await expectMailbox(page, "empty");
      y.gate.fail(null);
      await mailbox(page).click();
      await expectNewWriter(page);
    });
  }
});

/** 답 목록을 붙잡은 채라 요청이 끝나기를 기다리지 않는다 */
const letNoticesPassWhileHeld = (page: Page) => page.clock.runFor(8_000);

interface Away {
  id: string;
  go: (page: Page) => Promise<void>;
  /** 목록이 온 뒤 다시 우체통을 누를 수 있는 마당으로 */
  back: (page: Page, y: Yard) => Promise<void>;
}
const AWAY: readonly Away[] = [
  {
    id: "tree",
    go: async (page) => {
      await openReadSheet(page);
    },
    back: async (page) => {
      await expect(readSheet(page)).toBeVisible();
      await closeReadSheet(page);
    },
  },
  {
    id: "face",
    go: async (page) => {
      await ornament(page, "가람").click();
      await expect(nameTag(page, "가람")).toBeVisible();
    },
    back: async (page) => {
      await expect(nameTag(page, "가람")).toBeVisible();
    },
  },
  {
    id: "invite",
    go: async (page) => {
      await inviteButtons(page).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
    back: async (page) => {
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    },
  },
  {
    id: "season_tab",
    go: async (page) => {
      await backButton(page).click();
      await expect
        .poll(() => new URL(page.url()).pathname)
        .toBe("/seasons");
    },
    back: async (page, y) => {
      expect(new URL(page.url()).pathname).toBe("/seasons");
      await enter(page, y);
    },
  },
];

for (const away of AWAY) {
  for (const result of ["comes", "fails"] as const) {
    test(`s11_doing_something_else_ends_the_wait__${away.id}__list_${result}`, async ({
      page,
    }) => {
      const y = await openWhileListIsHeld(page);
      await pressAndWait(page, y.gate);
      const retries = await watchRetryToast(page);
      await away.go(page);
      if (result === "fails") y.gate.fail("unavailable");
      y.gate.release();
      await settle(page, y.tracker);
      await letFramesPass(page);
      await expectNoWriter(page);
      y.gate.fail(null);
      expect(await retries(), "토스트도 없다").toBe(0);
      await away.back(page, y);
      await letFramesPass(page);
      await expectNoWriter(page);
      await expect(retryToast(page), "토스트도 없다").toHaveCount(0);
      // 다음에 누르면 연다
      await expect(mailbox(page)).not.toHaveAttribute("aria-busy", "true");
      await mailbox(page).click();
      await expectNewWriter(page);
    });
  }
}

test("reload_while_waiting_shows_the_yard_and_opens_nothing", async ({
  page,
}) => {
  const y = await openWhileListIsHeld(page);
  await pressAndWait(page, y.gate);
  await realReload(page);
  const retries = await watchRetryToast(page);
  // 답 목록을 받기 전에 마당이 보이는지는 정하지 않는다
  await letNoticesPassWhileHeld(page);
  y.gate.release();
  await expect(mailbox(page)).toBeVisible();
  await letNoticesPass(page, y);
  await letFramesPass(page);
  await expectYardOnly(page);
  await expect(mailbox(page)).not.toHaveAttribute("aria-busy", "true");
  await expect(notices(page)).toHaveCount(0);
  expect(await retries()).toBe(0);
});

test("session_that_ends_while_waiting_opens_nothing_and_removes_the_mailbox", async ({
  page,
}) => {
  const y = await openWhileListIsHeld(page, { seeds: withMine() });
  await pressAndWait(page, y.gate);
  y.api.loggedIn = false;
  y.gate.release();
  await expect(outsiderTree(page)).toBeVisible();
  await settle(page, y.tracker);
  await expectYardOnly(page);
  await expectNoMailbox(page);
  await expect(page.getByText(MINE)).toHaveCount(0);
});
