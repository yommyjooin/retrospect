// 화면을 떠난 뒤에 온 답 요청의 결과(#454 QA 2·3·4·5). 명세: 03-answer.md "보내는 중의 뒤로"와 거절 줄.
// 늦은 결과는 사람을 다른 곳으로 옮기지 않고, 온 때 있는 화면에 한 번만 말하고, 다른 계정에게는 말하지 않는다.
import { expect, test, type Page } from "@playwright/test";
import { CHANGED } from "../unnoticed-account-switch/helpers";
import { installBeacon } from "../analytics/helpers";
import { settle, trackApi } from "../auth-late-check/helpers";
import {
  B_TITLE,
  addAccounts,
  logInAsB,
  logOutFromMore,
  type Accounts,
} from "../diary/accounts";
import type { FakeApi } from "../diary/fake-api";
import {
  B1,
  B2,
  DIARY_PATH,
  LAST_VISIBLE,
  Q1,
  Q2,
  Q3,
  QS1,
  ROW_DELETE,
  ROW_EDIT,
  ROW_LEAVE_AGAIN,
  ROW_PRIVATE,
  T_SOLO,
  T_YEAR_END,
  chooseAction,
  cover,
  diaryAnswer,
  openDiary,
  privateSheet,
  solo,
  tabItem,
  yearEnd,
} from "../diary/helpers";
import { q } from "../flow-02/fake-api";
import { phoneLogin } from "../flow-01c/helpers";
import { watch } from "../login-change/helpers";
import { logoutRow, logoutSheet, sheetConfirm } from "../more-logout/helpers";
import { browserBack, toastExactly } from "../my-answer/helpers";
import {
  AGAIN,
  E401,
  E404,
  E500,
  EDIT,
  EDITED,
  REMOVE,
  TO_PRIVATE,
  answerEnds,
  countSaid,
  deviceHas,
  expectIdle,
  goInApp,
  idleButton,
  letFramesPass,
  line,
  paper,
  pathname,
  pressNow,
  questionSheet,
  sending,
  wireAnswers,
  wireEach,
  writer,
  type HeldAnswer,
  type Outcome,
  type Send,
  type Wire,
} from "./helpers";
import { markTourSeen } from "../tour-seen";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MORE = "/more";
/** 보여 주는 형. 다이어리의 그 시즌을 마당·관리에서도 연다 */
const CODE = "7K3M-Q9TD";
/** 다이어리의 나만 보기는 가운데 창이다(#483) */
const DIARY_PRIVATE: Send = { ...TO_PRIVATE, scope: privateSheet };
const SECOND = "둘째 답에 이어 쓴 귤 이야기";
/** 답 요청의 결과를 말하는 어떤 글이든 */
const TOLD = {
  성공: "남겼어요|지웠어요|나만 봐요",
  실패: "(?<!처리하지 )못했어요",
  거절: "답 받기를 멈췄어요|이미 있어요|이제 없어요|바꿀 수 없어요",
  "로그인 시트": "휴대폰 번호로 로그인",
};

/** 결과를 놓고, 그것이 부른 요청과 그리기가 끝날 때까지 */
async function land(page: Page, wire: Wire, outcome: Outcome): Promise<void> {
  const tracker = trackApi(page);
  const got = answerEnds(page, outcome);
  wire.release(outcome);
  await got;
  await settle(page, tracker);
  await letFramesPass(page);
}

/** 다이어리 첫 답의 고치기를 보내는 중 뒤로 나가 시즌 안 화면에 있다 */
async function leftWhileSaving(
  page: Page,
): Promise<{ api: FakeApi; wire: Wire }> {
  const api = await openDiary(page, { seasons: [yearEnd()] });
  await chooseAction(page, Q1, ROW_EDIT);
  await expect(paper(page)).toHaveValue(B1);
  await paper(page).fill(EDITED);
  const wire = await wireAnswers(page);
  wire.hold();
  await pressNow(page, EDIT, wire);
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  return { api, wire };
}

async function goMore(page: Page): Promise<void> {
  await tabItem(page, "더보기").click();
  await expect.poll(() => pathname(page)).toBe(MORE);
}

// ----- 다이어리: 떠난 화면이 사람을 옮기지 않는다 -----

test("diary_last_answer_deleted_after_back_stays_on_the_season_list", async ({
  page,
}) => {
  await openDiary(
    page,
    { seasons: [solo([{ question: QS1, body: "하나뿐인 답" }]), yearEnd()] },
    T_SOLO,
  );
  await chooseAction(page, QS1, ROW_DELETE);
  const wire = await wireAnswers(page);
  wire.hold();
  await pressNow(page, REMOVE, wire);
  await browserBack(page);
  await expect(cover(page, T_SOLO)).toBeVisible();
  expect(pathname(page)).toBe(DIARY_PATH);
  const said = await countSaid(page, REMOVE.done);
  await land(page, wire, "server");
  await expect(cover(page, T_SOLO)).toHaveCount(0);
  await expect(cover(page, T_YEAR_END)).toBeVisible();
  expect(pathname(page), "앱 밖이나 다른 화면으로 가지 않는다").toBe(
    DIARY_PATH,
  );
  expect(await said()).toBe(1);
});

test("diary_not_found_of_the_first_answer_does_not_close_the_writer_of_another_answer", async ({
  page,
}) => {
  const { api, wire } = await leftWhileSaving(page);
  await chooseAction(page, Q2, ROW_EDIT);
  await expect(paper(page)).toHaveValue(B2);
  await paper(page).fill(SECOND);
  await expect.poll(() => deviceHas(page, SECOND)).toBe(true);
  const at = page.url();
  const s = api.season(T_YEAR_END);
  s.answers.splice(s.answers.indexOf(api.answer(Q1)), 1);
  await land(page, wire, E404);
  await expect(paper(page)).toHaveValue(SECOND);
  await expect(paper(page)).toBeEditable();
  await expectIdle(page, EDIT);
  expect(page.url()).toBe(at);
  expect(await deviceHas(page, SECOND)).toBe(true);
});

for (const e of [
  { id: "not_found", outcome: E404 },
  {
    id: "season_deleted",
    outcome: { status: 409, error: "season_deleted" },
  },
  { id: "unauthorized", outcome: E401 },
] as const)
  test(`diary_${e.id}_on_another_tab_is_not_moved_by_the_left_screen_and_opens_nothing`, async ({
    page,
  }) => {
    const { api, wire } = await leftWhileSaving(page);
    await goMore(page);
    if (e.id === "not_found") {
      const s = api.season(T_YEAR_END);
      s.answers.splice(s.answers.indexOf(api.answer(Q1)), 1);
    } else if (e.id === "season_deleted")
      api.season(T_YEAR_END).is_deleted = true;
    await land(page, wire, e.outcome);
    if (e.id === "unauthorized") {
      // 떠난 화면은 옮기지 않는다. 지금 있는 더보기의 세션 규칙(12절 401: 웹 첫 주소)은 막지 않는다. 문장은 누른 것의 5xx 문장
      expect([MORE, "/"]).toContain(pathname(page));
      await expect(toastExactly(page, EDIT.failed)).toBeVisible();
    } else expect(pathname(page)).toBe(MORE);
    await expect(
      page.getByRole("dialog").or(page.getByRole("alertdialog")),
    ).toHaveCount(0);
    expect(wire.sent).toHaveLength(1);
  });

// ----- 늦은 토스트: 온 때 있는 화면에 바로 한 번. 여럿이면 온 차례로 하나씩 -----

const LATE = [
  { id: "success", outcome: "server", text: EDIT.done },
  { id: "server_error", outcome: E500, text: EDIT.failed },
  { id: "cut", outcome: "cut", text: EDIT.unsure },
] as const;

/** 서버 오류 공용 문장(28) */
const SERVER_LINE = "잠시 뒤에 다시 시도해 주세요.";

/** 두 글이 알림 자리에 함께 있었던 적이 있는가 */
async function countTogether(
  page: Page,
  one: string,
  two: string,
): Promise<() => Promise<boolean>> {
  await page.evaluate(
    ([x, y]) => {
      const w = window as unknown as { __both454: boolean };
      w.__both454 = false;
      const has = (t: string) =>
        Array.from(document.querySelectorAll('[role="status"]')).some((el) =>
          el.textContent.includes(t),
        );
      new MutationObserver(() => {
        if (has(x) && has(y)) w.__both454 = true;
      }).observe(document, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    },
    [one, two] as const,
  );
  return () =>
    page.evaluate(
      () => (window as unknown as { __both454: boolean }).__both454,
    );
}

async function goDiary(page: Page): Promise<void> {
  await tabItem(page, "다이어리").click();
  await expect(cover(page, T_YEAR_END)).toBeVisible();
}

/** 시계를 멈춘다. 토스트가 저절로 사라지지 않는다 */
async function stopClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
}

/** 멈춘 시계를 진짜 시간의 1/4 빠르기로 돌리면서 이 일을 한다. 느린 기계에서도 토스트가 그사이 끝나지 않는다 */
async function slowly(page: Page, act: () => Promise<void>): Promise<void> {
  const state = { done: false };
  const doing = act().finally(() => {
    state.done = true;
  });
  let last = performance.now();
  while (!state.done) {
    const step = Math.floor((performance.now() - last) / 4);
    if (step > 0) last += step * 4;
    await page.clock.runFor(step);
  }
  await doing;
}

/** 이 토스트가 사라질 때까지 시계를 돌린다. 단추가 있는 토스트는 더 오래 보인다(12절 5초) */
async function untilGone(page: Page, text: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.clock.runFor(250);
        return toastExactly(page, text).count();
      },
      { intervals: [20] },
    )
    .toBe(0);
}

// 늦은 토스트가 떠 있을 때 옮기면 다음 화면에서 이어 보인다. 다 보인 뒤에 옮기면 다시 나오지 않는다(PM 12-26)
for (const from of [
  { id: "yard", path: `/i/${CODE}` },
  { id: "season_list_of_the_diary", path: DIARY_PATH },
  { id: "another_season_of_the_diary", path: null },
  { id: "my_azit", path: "/azit" },
  { id: "azit_of_another", path: "/azit/솔방울" },
  { id: "season_in_the_azit_of_another", path: `/azit/솔방울/${CODE}` },
  { id: "season_tab", path: "/seasons" },
  { id: "more", path: MORE },
])
  for (const when of ["halfway", "to_its_end"] as const)
    test(`a_late_result_shown_${when}_on_${from.id}_${when === "halfway" ? "goes_on_on_the_next_screen" : "is_not_told_again_on_the_next_screens"}`, async ({
      page,
    }) => {
      await markTourSeen(page);
      await openDiary(page, {
        seasons: [{ ...yearEnd(), code: CODE, owned: true }, solo()],
      });
      const held = await wireEach(page);
      await leaveForMore(page, held, [[Q1, EDITED]]);
      if (from.path === null) {
        await goInApp(page, DIARY_PATH);
        await cover(page, T_SOLO).click();
        await expect(diaryAnswer(page, QS1)).toBeVisible();
      } else if (from.path !== MORE) await goInApp(page, from.path);
      const toast = toastExactly(page, EDIT.unsure);
      const said = await countSaid(page, EDIT.unsure);
      await stopClock(page);
      await landHeld(page, held[0], "cut");
      await expect(toast).toBeVisible();
      const next = from.path === "/seasons" ? "/more/profile" : "/seasons";
      if (when === "halfway") {
        await slowly(page, () => goInApp(page, next));
        await expect(toast, "옮긴 화면에서 이어 보인다").toBeVisible();
        await untilGone(page, EDIT.unsure);
        await page.clock.resume();
      } else {
        await untilGone(page, EDIT.unsure);
        await page.clock.resume();
        await goInApp(page, next);
        await letFramesPass(page);
        await expect(toast).toHaveCount(0);
      }
      const before = await said();
      if (when === "to_its_end") expect(before, "한 번만 말한다").toBe(1);
      for (const path of ["/azit/솔방울", DIARY_PATH]) {
        await goInApp(page, path);
        await letFramesPass(page);
        await expect(toast).toHaveCount(0);
      }
      expect(await said(), "다시 말하지 않는다").toBe(before);
    });

for (const screen of [
  { id: "season_tab", tab: "시즌", path: "/seasons" },
  { id: "more", tab: "더보기", path: MORE },
])
  for (const e of LATE)
    test(`diary_${e.id}_that_arrives_on_${screen.id}_is_told_there_once_and_not_again_in_the_diary`, async ({
      page,
    }) => {
      const { wire } = await leftWhileSaving(page);
      await tabItem(page, screen.tab).click();
      await expect.poll(() => pathname(page)).toBe(screen.path);
      const said = await countSaid(page, e.text);
      await land(page, wire, e.outcome);
      await expect(toastExactly(page, e.text)).toBeVisible();
      expect(pathname(page)).toBe(screen.path);
      await page.clock.runFor(10_000);
      await expect(toastExactly(page, e.text)).toHaveCount(0);
      await goDiary(page);
      await page.clock.runFor(10_000);
      await letFramesPass(page);
      expect(await said(), "한 번만 말한다").toBe(1);
    });

/** 시즌 안 화면에서 이 답들의 고치기를 보내는 중 더보기로 떠난다 */
async function leaveForMore(
  page: Page,
  held: HeldAnswer[],
  edits: readonly (readonly [question: string, text: string])[],
): Promise<void> {
  for (const [question, text] of edits) {
    const before = held.length;
    await chooseAction(page, question, ROW_EDIT);
    await paper(page).fill(text);
    await idleButton(page, EDIT).click();
    await expect.poll(() => held.length).toBe(before + 1);
    await browserBack(page);
    await expect(paper(page)).toHaveCount(0);
  }
  await goMore(page);
}

async function twoLeftForMore(page: Page): Promise<HeldAnswer[]> {
  await openDiary(page, { seasons: [yearEnd()] });
  const held = await wireEach(page);
  await leaveForMore(page, held, [
    [Q1, EDITED],
    [Q2, SECOND],
  ]);
  return held;
}

/** 멈춘 시계에서는 rAF도 멈춰 `settle`이 끝나지 않는다. 요청이 끝나기를 기다리고 시계를 조금씩(모두 0.1초) 돌린다 */
async function landHeld(
  page: Page,
  one: HeldAnswer | undefined,
  outcome: Outcome,
): Promise<void> {
  if (!one) throw new Error("붙잡은 요청이 없다");
  const tracker = trackApi(page);
  const got = answerEnds(page, outcome);
  one.release(outcome);
  await got;
  for (let i = 0; i < 5; i += 1) {
    await page.clock.runFor(20);
    await expect.poll(() => tracker.inFlight()).toBe(0);
  }
}

test("two_late_results_are_told_one_after_another_in_the_order_they_came", async ({
  page,
}) => {
  const held = await twoLeftForMore(page);
  await stopClock(page);
  // 나중에 보낸 둘째가 먼저 왔다
  await landHeld(page, held[1], "cut");
  await landHeld(page, held[0], "server");
  const next = toastExactly(page, EDIT.done);
  await expect(toastExactly(page, EDIT.unsure)).toBeVisible();
  await expect(next, "앞 글이 끝난 뒤에 보인다").toHaveCount(0);
  await untilGone(page, EDIT.unsure);
  await page.clock.runFor(500);
  await expect(next).toBeVisible();
  await page.clock.runFor(10_000);
  await expect(next).toHaveCount(0);
});

/** 이 토스트가 보인 동안(가짜 시계로 잰 0.25초 걸음 수). 1초 동안 없으면 끝난 것으로 본다 */
async function stepsVisible(page: Page, text: string): Promise<number> {
  await expect(toastExactly(page, text)).toBeVisible();
  let steps = 0;
  let gone = 0;
  while (gone < 4 && steps < 200) {
    await page.clock.runFor(250);
    if ((await toastExactly(page, text).count()) > 0) {
      steps += 1;
      gone = 0;
    } else gone += 1;
  }
  return steps;
}

test("two_late_results_with_the_same_words_are_told_twice", async ({
  page,
}) => {
  await openDiary(page, { seasons: [yearEnd()] });
  const held = await wireEach(page);
  // 견줄 값: 같은 글 하나가 보이는 동안
  await leaveForMore(page, held, [[Q1, EDITED]]);
  await landHeld(page, held[0], "server");
  const one = await stepsVisible(page, EDIT.done);
  await goDiary(page);
  await cover(page, T_YEAR_END).click();
  await leaveForMore(page, held, [
    [Q1, "한 번 더 고친 글"],
    [Q2, SECOND],
  ]);
  await landHeld(page, held[1], "server");
  await landHeld(page, held[2], "server");
  const both = await stepsVisible(page, EDIT.done);
  expect(one).toBeGreaterThan(0);
  expect(both, "하나로 줄이지 않는다").toBeGreaterThan(one * 1.5);
});

test("a_late_result_waits_until_the_toast_of_that_screen_ends", async ({
  page,
}) => {
  await openDiary(page, { seasons: [yearEnd()] });
  const held = await wireEach(page);
  await chooseAction(page, Q1, ROW_EDIT);
  await paper(page).fill(EDITED);
  await idleButton(page, EDIT).click();
  await expect.poll(() => held.length).toBe(1);
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  await chooseAction(page, Q3, ROW_LEAVE_AGAIN);
  await expect.poll(() => held.length).toBe(2);
  await stopClock(page);
  await landHeld(page, held[1], "server");
  await expect(toastExactly(page, AGAIN.done)).toBeVisible();
  await landHeld(page, held[0], "cut");
  await expect(toastExactly(page, AGAIN.done)).toBeVisible();
  await expect(toastExactly(page, EDIT.unsure)).toHaveCount(0);
  await untilGone(page, AGAIN.done);
  await page.clock.runFor(500);
  await expect(toastExactly(page, EDIT.unsure)).toBeVisible();
});

/** 메뉴에서 연 창으로 보내고, 뒤로 나가 시즌 목록에 있다 */
async function sendFromMenuThenBack(
  page: Page,
  held: HeldAnswer[],
  question: string,
  row: string,
  s: Send,
): Promise<void> {
  const before = held.length;
  await chooseAction(page, question, row);
  await idleButton(page, s).click();
  await expect.poll(() => held.length).toBe(before + 1);
  await browserBack(page);
  await expect(cover(page, T_YEAR_END)).toBeVisible();
}

/** 나만 보기와 지우기를 보내고 시즌 목록에 있다 */
async function privateAndDeleteSent(page: Page): Promise<HeldAnswer[]> {
  await openDiary(page, {
    seasons: [{ ...yearEnd(), code: CODE, owned: true }, solo()],
  });
  const held = await wireEach(page);
  await sendFromMenuThenBack(page, held, Q1, ROW_PRIVATE, DIARY_PRIVATE);
  await cover(page, T_YEAR_END).click();
  await sendFromMenuThenBack(page, held, Q2, ROW_DELETE, REMOVE);
  return held;
}

for (const screen of [
  { id: "season_list_of_the_diary", path: DIARY_PATH },
  { id: "another_season_of_the_diary", path: null },
  { id: "season_tab", path: "/seasons" },
  { id: "new_season", path: "/seasons/new" },
  { id: "yard", path: `/i/${CODE}` },
  { id: "season_manage", path: `/i/${CODE}/manage` },
  { id: "more", path: MORE },
  { id: "profile_edit", path: "/more/profile" },
  { id: "account_delete", path: "/more/delete" },
  { id: "my_azit", path: "/azit" },
  { id: "azit_of_another", path: "/azit/솔방울" },
  { id: "season_in_the_azit_of_another", path: `/azit/솔방울/${CODE}` },
])
  test(`failed_make_private_and_failed_delete_are_both_told_once_on_${screen.id}`, async ({
    page,
  }) => {
    const held = await privateAndDeleteSent(page);
    if (screen.path === null) {
      await cover(page, T_SOLO).click();
      await expect(diaryAnswer(page, QS1)).toBeVisible();
    } else if (screen.path !== DIARY_PATH) await goInApp(page, screen.path);
    const at = page.url();
    await stopClock(page);
    await landHeld(page, held[0], E500);
    await landHeld(page, held[1], "cut");
    const [first, next] = [TO_PRIVATE.failed, REMOVE.unsure];
    await expect(toastExactly(page, first)).toBeVisible();
    await expect(toastExactly(page, next)).toHaveCount(0);
    await untilGone(page, first);
    await page.clock.runFor(500);
    await expect(toastExactly(page, next)).toBeVisible();
    await untilGone(page, next);
    expect(page.url(), "이동하지 않는다").toBe(at);
    const seen = await watch(page, { 다시: `${first}|${next}` });
    await page.clock.resume();
    if (screen.path !== DIARY_PATH) await goInApp(page, DIARY_PATH);
    await page.clock.runFor(10_000);
    await letFramesPass(page);
    expect(seen(), "다시 말하지 않는다").toEqual([]);
  });

// 로그인한 사람이 "/"를 열면 다른 화면으로 넘어간다. 문서가 새로 열리든 아니든 기다리던 글이 남는다
for (const analytics of [false, true])
  test(`two_waiting_results_are_both_told_after_opening_the_first_address${analytics ? "_with_analytics_on" : ""}`, async ({
    page,
  }) => {
    if (analytics) await installBeacon(page);
    const held = await privateAndDeleteSent(page);
    await goInApp(page, MORE);
    await stopClock(page);
    await landHeld(page, held[0], E500);
    await landHeld(page, held[1], "cut");
    const [first, next] = [TO_PRIVATE.failed, REMOVE.unsure];
    await expect(toastExactly(page, first)).toBeVisible();
    await slowly(page, async () => {
      await page.evaluate(() => {
        const a = document.createElement("a");
        a.href = "/";
        document.body.append(a);
        a.click();
        a.remove();
      });
      await expect.poll(() => pathname(page)).toBe("/seasons");
      await expect(tabItem(page, "시즌")).toBeVisible();
    });
    await expect(toastExactly(page, first)).toBeVisible();
    await expect(toastExactly(page, next)).toHaveCount(0);
    await untilGone(page, first);
    await page.clock.runFor(500);
    await expect(toastExactly(page, next)).toBeVisible();
  });

test("failed_make_private_then_saved_edit_of_another_answer_are_both_told_on_more", async ({
  page,
}) => {
  await openDiary(page, { seasons: [yearEnd()] });
  const held = await wireEach(page);
  await sendFromMenuThenBack(page, held, Q1, ROW_PRIVATE, DIARY_PRIVATE);
  await cover(page, T_YEAR_END).click();
  await leaveForMore(page, held, [[Q2, SECOND]]);
  await stopClock(page);
  await landHeld(page, held[0], E500);
  await landHeld(page, held[1], "server");
  await expect(toastExactly(page, TO_PRIVATE.failed)).toBeVisible();
  await untilGone(page, TO_PRIVATE.failed);
  await page.clock.runFor(500);
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
});

for (const s of [TO_PRIVATE, REMOVE])
  for (const e of [
    { id: "server_error", outcome: E500, text: s.failed },
    { id: "cut", outcome: "cut", text: s.unsure },
  ] as const)
    test(`yard_${s.id}_${e.id}_after_leaving_the_yard_is_told_on_the_season_tab`, async ({
      page,
    }) => {
      await s.arrive(page);
      const held = await wireEach(page);
      await idleButton(page, s).click();
      await expect.poll(() => held.length).toBe(1);
      await browserBack(page);
      await browserBack(page);
      await expect(writer(page)).toHaveCount(0);
      await goInApp(page, "/seasons");
      const said = await countSaid(page, e.text);
      const got = answerEnds(page, e.outcome);
      held[0]?.release(e.outcome);
      await got;
      await expect(toastExactly(page, e.text)).toBeVisible();
      expect(pathname(page)).toBe("/seasons");
      await letFramesPass(page);
      expect(await said()).toBe(1);
    });

// 웹 첫 주소는 문서를 새로 열 수 있다(방문 분석이 켜진 빌드, docs/ops/analytics.md)
for (const analytics of [false, true])
  test(`unauthorized_while_another_toast_is_up_is_told_on_the_first_screen${analytics ? "_with_analytics_on" : ""}`, async ({
    page,
  }) => {
    if (analytics) await installBeacon(page);
    const api = await openDiary(page, { seasons: [yearEnd()] });
    const held = await wireEach(page);
    await leaveForMore(page, held, [
      [Q1, EDITED],
      [Q2, SECOND],
    ]);
    await stopClock(page);
    await landHeld(page, held[0], "server");
    await expect(toastExactly(page, EDIT.done)).toBeVisible();
    api.loggedIn = false;
    const got = answerEnds(page, E401);
    held[1]?.release(E401);
    await got;
    await slowly(page, () => expect(phoneLogin(page)).toBeVisible());
    await expect(toastExactly(page, EDIT.failed)).toBeVisible();
    await expect(toastExactly(page, EDIT.done), "앞 로그인의 글").toHaveCount(
      0,
    );
  });

// 더보기에는 화면의 토스트(로그아웃 실패)와 늦은 결과의 토스트가 함께 있다. 화면의 것이 끝난 뒤 늦은 것이 보인다
for (const order of ["screen_first", "late_first"] as const)
  test(`toast_of_more_and_a_late_result_are_never_up_together__${order}`, async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    api.on("POST /auth/logout", () => ({
      status: 503,
      body: { error: "unavailable" },
      delayMs: 0,
    }));
    const held = await wireEach(page);
    await leaveForMore(page, held, [[Q1, EDITED]]);
    // 로그아웃을 붙잡아 시트를 뒤로 닫는다: 실패는 더보기의 토스트다(12절 "보내는 중 브라우저 뒤로")
    let failLogout: () => void = () => undefined;
    let asked = false;
    const gate = new Promise<void>((done) => (failLogout = done));
    await page.route("**/auth/logout", async (route) => {
      if (route.request().method() === "POST") {
        asked = true;
        await gate;
      }
      await route.fallback();
    });
    await logoutRow(page).click();
    await sheetConfirm(page).click();
    await expect.poll(() => asked).toBe(true);
    await browserBack(page);
    await expect(logoutSheet(page)).toHaveCount(0);
    // 포인터가 토스트 위에 있으면 보이는 시간이 멈춘다(12절 "되돌리기 토스트" 경계). 확인 단추 자리에서 치운다
    await page.mouse.move(1, 1);
    await stopClock(page);
    const screen = toastExactly(page, SERVER_LINE);
    const late = toastExactly(page, EDIT.unsure);
    const both = await countTogether(page, SERVER_LINE, EDIT.unsure);
    const screenUp = async () => {
      const done = page.waitForResponse(
        (r) =>
          r.url().endsWith("/auth/logout") && r.request().method() === "POST",
      );
      failLogout();
      await done;
      await slowly(page, () => expect(screen).toBeVisible());
    };
    if (order === "screen_first") {
      await screenUp();
      await landHeld(page, held[0], "cut");
      await expect(screen).toBeVisible();
      await expect(late, "화면의 토스트가 끝나길 기다린다").toHaveCount(0);
      await untilGone(page, SERVER_LINE);
      await page.clock.runFor(500);
    } else {
      await landHeld(page, held[0], "cut");
      await expect(late).toBeVisible();
      await screenUp();
      await untilGone(page, SERVER_LINE);
      await page.clock.runFor(500);
    }
    if (order === "screen_first") await expect(late).toBeVisible();
    expect(await both(), "두 토스트가 겹친 적이 없다").toBe(false);
  });

for (const how of ["reload", "logout"] as const)
  test(`a_result_still_waiting_is_thrown_away_after_${how}`, async ({
    page,
  }) => {
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    addAccounts(await openDiary(page, { seasons: [yearEnd()] }), acc);
    const held = await wireEach(page);
    await leaveForMore(page, held, [
      [Q1, EDITED],
      [Q2, SECOND],
    ]);
    if (how === "logout") {
      // 창을 먼저 열어 둔다: 나가는 동안 앞 토스트가 저절로 끝나지 않는다
      await logoutRow(page).click();
      await expect(logoutSheet(page)).toBeVisible();
    }
    await stopClock(page);
    await landHeld(page, held[0], "server");
    await landHeld(page, held[1], "cut");
    await expect(toastExactly(page, EDIT.done)).toBeVisible();
    await expect(toastExactly(page, EDIT.unsure)).toHaveCount(0);
    // 나가기 전부터 본다: 지금 문서와, 새로 열리는 문서
    const waiting = { "기다리던 글": EDIT.unsure };
    const seenHere = await watch(page, waiting);
    const seenNext = await watch(
      page,
      { ...waiting, "기다리던 글(새 문서)": EDIT.unsure },
      { fromStart: true },
    );
    if (how === "reload") {
      await page.reload();
      await expect(tabItem(page, "다이어리")).toBeVisible();
    } else {
      await sheetConfirm(page).click();
      await slowly(page, () => expect(phoneLogin(page)).toBeVisible());
      await expect(
        toastExactly(page, EDIT.done),
        "떠 있던 글도 버린다",
      ).toHaveCount(0);
    }
    await page.clock.resume();
    if (how === "logout") await logInAsB(page, acc);
    await tabItem(page, "다이어리").click();
    await expect(
      cover(page, how === "logout" ? B_TITLE : T_YEAR_END),
    ).toBeVisible();
    await page.clock.runFor(10_000);
    await letFramesPass(page);
    expect([...seenHere(), ...seenNext()]).toEqual([]);
  });

// ----- 다음 계정에게는 말하지 않는다 -----

for (const e of [
  { id: "success", outcome: "processed" },
  // 놓은 때의 서버가 다른 계정의 쓰기를 거절한다(#755): 말은 W-755a 하나다
  { id: "account_changed", outcome: "server" },
  { id: "server_error", outcome: { status: 503, error: "unavailable" } },
  { id: "unauthorized", outcome: E401 },
  { id: "not_found", outcome: E404 },
] as const)
  test(`diary_${e.id}_of_the_account_before_tells_no_result_to_the_next_account`, async ({
    page,
  }) => {
    const { api, wire } = await leftWhileSaving(page);
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    addAccounts(api, acc);
    await logOutFromMore(page);
    await logInAsB(page, acc);
    const at = page.url();
    const seen = await watch(page, TOLD);
    const changed = await countSaid(page, CHANGED);
    await land(page, wire, e.outcome);
    await page.clock.runFor(10_000);
    await letFramesPass(page);
    expect(page.url(), "이동하지 않는다").toBe(at);
    await tabItem(page, "다이어리").click();
    await expect(cover(page, B_TITLE)).toBeVisible();
    await page.clock.runFor(10_000);
    await letFramesPass(page);
    expect(seen()).toEqual([]);
    expect(await changed()).toBe(e.id === "account_changed" ? 1 : 0);
    expect(pathname(page)).toBe(DIARY_PATH);
    expect(wire.sent).toHaveLength(1);
  });

// ----- 마당: 뒤로 나간 뒤 마지막 보이는 답 거절 -----

for (const s of [TO_PRIVATE, REMOVE])
  for (const times of [1, 2] as const)
    test(`${s.id}_back_${times}_then_last_visible_answer_is_told_in_its_own_words`, async ({
      page,
    }) => {
      const { api, wire } = await sending(page, s);
      for (let i = 0; i < times; i += 1) {
        await browserBack(page);
        await expect(i === 0 ? s.scope(page) : writer(page)).toHaveCount(0);
      }
      const other = api.mineFor(q(1));
      if (!other) throw new Error("둘째 질문의 내 답이 없다");
      other.is_private = true;
      const wrong = await watch(page, {
        "다시 하라는 말": "다시 해 주세요|한 번 더 눌러도",
      });
      await land(page, wire, { status: 409, error: "last_visible_answer" });
      await expect(line(page, LAST_VISIBLE)).toBeVisible();
      expect(wrong()).toEqual([]);
      if (times === 1) {
        await expect(writer(page), "글쓰기에 머문다").toBeVisible();
        await expect(s.scope(page)).toHaveCount(0);
      } else {
        await expect(writer(page)).toHaveCount(0);
        await expect(questionSheet(page)).toBeVisible();
      }
      expect(wire.sent).toHaveLength(1);
    });
