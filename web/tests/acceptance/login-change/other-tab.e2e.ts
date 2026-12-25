// 다른 탭에서 로그인·로그아웃할 때의 시트, 쓰던 글, 연출(#754 "일어난 일" 6·7, 문장 6–8·19. Q1-754b A).
import { expect, test, type Page } from "@playwright/test";
import { letFramesPass } from "../invite-card/card-device";
import { localStorageText } from "../auth-check-failure/helpers";
import { LEAVE_FAILED_LINE } from "../my-answer/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { loginButton } from "../read-sheet-login/helpers";
import { holdNext, phoneLogin, settle } from "../auth-late-check/helpers";
import {
  A,
  FRIEND,
  HOST,
  LEAVE,
  LOGGED_IN,
  Q,
  SEEN,
  TRACES_OF_A,
  backArrow,
  closeWriter,
  expectNoReveal,
  loginElsewhere,
  logoutElsewhere,
  manage,
  only,
  openMore,
  openSheet,
  openTabs,
  openYard,
  paper,
  people,
  toast,
  tree,
  watch,
  write,
  writeAndAskLogin,
  yardSheet,
  YARD,
  B,
  SUMMARY,
  endSessionOnServer,
  expectLinkError,
  loginHere,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DRAFT = "다른 탭에서 로그인하기 전에 쓰던 글";
const friend = { q: 0, by: FRIEND, body: "눈사람을 만든 날" };
const mine = { q: 0, by: A, body: "예전에 남긴 답" };

for (const who of ["owner", "participant"] as const) {
  test(`s06_login_in_another_tab_keeps_the_writer_and_text_and_the_sheet_becomes_the_current_account__${who}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      owner: who === "owner" ? A : HOST,
      answers: [friend, mine],
    });
    await openYard(t);
    await write(t.a, 1, DRAFT);
    const seen = await watch(t.a, { 토스트: only(LOGGED_IN) });
    await loginElsewhere(t, A);
    await expect(backArrow(t.a)).toHaveCount(1);
    await settle(t.a, t.tracker);
    await expect(paper(t.a)).toBeVisible();
    await expect(paper(t.a)).toHaveValue(DRAFT);
    expect(t.world.sent(LEAVE)).toBe(0);
    await closeWriter(t.a).click();
    await expect(paper(t.a)).toHaveCount(0);
    const sheet = yardSheet(t.a);
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: `${Q[0]}, 내 답 보기`, exact: true }),
    ).toBeVisible();
    const panel = await people(sheet);
    await expect(panel).toContainText(FRIEND.nickname);
    expect(await panel.innerText()).toMatch(
      new RegExp(`${A.nickname}\\s*\\(나\\)`),
    );
    await expect(manage(t.a)).toHaveCount(who === "owner" ? 1 : 0);
    expect(t.world.sent(LEAVE)).toBe(0);
    expect(seen()).toEqual([]);
  });
}

test("s07_login_in_another_tab_after_reveal_does_not_open_the_reveal_and_the_next_entry_does", async ({
  context,
}) => {
  const t = await openTabs(context, {
    owner: HOST,
    revealed: true,
    answers: [friend, mine],
  });
  await openYard(t);
  await write(t.a, 1, DRAFT);
  const seen = await watch(t.a, { 연출: "건너뛰기" });
  await loginElsewhere(t, A);
  await expect(backArrow(t.a)).toHaveCount(1);
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toHaveValue(DRAFT);
  await closeWriter(t.a).click();
  await expect(paper(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  expect(seen()).toEqual([]);
  expect(t.world.sent(SEEN)).toBe(0);
  await t.a.reload();
  await expect(skipButton(t.a)).toBeVisible();
  await expect.poll(() => t.world.sent(SEEN)).toBe(1);
});

test("s08_login_in_another_tab_closes_only_the_login_sheet_over_the_writer_and_leaves_nothing", async ({
  context,
}) => {
  const t = await openTabs(context, { owner: HOST, answers: [friend, mine] });
  await openYard(t);
  await writeAndAskLogin(t.a, 1, DRAFT);
  await loginElsewhere(t, A);
  await expect(phoneLogin(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toBeVisible();
  await expect(paper(t.a)).toHaveValue(DRAFT);
  expect(t.world.sent(LEAVE)).toBe(0);
  await closeWriter(t.a).click();
  await expect(yardSheet(t.a)).toBeVisible();
  expect(t.world.sent(LEAVE)).toBe(0);
});

test("s08_login_in_another_tab_closes_only_the_login_sheet_over_the_read_sheet", async ({
  context,
}) => {
  const t = await openTabs(context, {
    owner: HOST,
    revealed: true,
    answers: [friend, mine],
  });
  await openYard(t);
  await openSheet(t.a);
  await loginButton(t.a).click();
  await expect(phoneLogin(t.a)).toBeVisible();
  const seen = await watch(t.a, { 연출: "건너뛰기", 토스트: only(LOGGED_IN) });
  await loginElsewhere(t, A);
  await expect(phoneLogin(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  await expect(yardSheet(t.a)).toBeVisible();
  await expect(loginButton(t.a)).toHaveCount(0);
  expect(seen()).toEqual([]);
  expect(t.world.sent(LEAVE)).toBe(0);
});

test("s19_logout_in_another_tab_closes_the_open_reveal_onto_the_logged_out_yard_without_names", async ({
  context,
}) => {
  const t = await openTabs(context, {
    loggedIn: A,
    owner: HOST,
    revealed: true,
    answers: [friend, mine],
  });
  await openMore(t);
  await t.a.bringToFront();
  await t.a.goto(YARD);
  await expect(skipButton(t.a)).toBeVisible();
  await logoutElsewhere(t);
  await expectNoReveal(t.a);
  await expect(tree(t.a)).toBeVisible();
  await settle(t.a, t.tracker);
  await expect(backArrow(t.a)).toHaveCount(0);
  await expect(toast(t.a, "로그아웃했어요")).toHaveCount(0);
  const seen = await watch(t.a, {
    ...TRACES_OF_A(mine.body),
    연출: "건너뛰기",
  });
  await people(await openSheet(t.a));
  expect(seen()).toEqual([]);
});

// --- "일어난 일" 14: 이 탭은 A의 세션이 끝난 것을 모른다. 다른 탭에서 B가 로그인한다 ---

for (const [open, profile] of [
  ["reveal", "profile_first"],
  ["reveal", "summary_first"],
  ["sheet", "profile_first"],
  ["sheet", "summary_first"],
  ["writer", "profile_first"],
] as const) {
  test(`row14_another_account_after_an_unnoticed_session_end_closes_everything_and_opens_no_reveal__${open}_open__${profile}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      revealed: true,
      answers: [friend, mine, { q: 0, by: B, body: "다른 계정이 남긴 답" }],
      seen: open === "reveal" ? [] : [A],
    });
    if (open === "reveal") {
      await t.a.goto(YARD);
      await expect(skipButton(t.a)).toBeVisible();
      await expect.poll(() => t.world.sent(SEEN)).toBe(1);
      await settle(t.a, t.tracker);
    } else {
      await openYard(t);
      if (open === "sheet") await openSheet(t.a);
      else {
        await write(t.a, 1, DRAFT);
        await expect.poll(() => localStorageText(t.a)).toContain(DRAFT);
      }
    }
    const before = t.world.sent(SEEN);
    endSessionOnServer(t);
    if (profile === "summary_first") {
      // 이 탭의 프로필만 늦다. 앱이 프로필보다 먼저 보낸 요약이 있으면 그 응답이 먼저 온다
      const held = holdNext(t.world.api, "GET /me/profile", { page: t.a });
      await loginElsewhere(t, B);
      await held.arrived;
      await expect.poll(() => t.tracker.inFlight()).toBe(1);
      await letFramesPass(t.a);
      held.release();
    } else await loginElsewhere(t, B);
    await expectNoReveal(t.a);
    await expect(paper(t.a)).toHaveCount(0);
    await expect(t.a.getByRole("dialog")).toHaveCount(0);
    await expect(backArrow(t.a)).toHaveCount(1);
    await expect(tree(t.a)).toBeVisible();
    // 닫힌 뒤로는 연출도 토스트도 앞 계정의 글도 다시 나오지 않는다
    const seen = await watch(t.a, {
      연출: "건너뛰기",
      토스트: only(LOGGED_IN),
      "쓰던 글": DRAFT,
    });
    await settle(t.a, t.tracker);
    await t.a.clock.runFor(1000);
    await expect(t.a.getByRole("dialog")).toHaveCount(0);
    const panel = await people(await openSheet(t.a));
    await expect(panel).toContainText(`${B.nickname}`);
    expect(await panel.innerText()).toMatch(
      new RegExp(`${B.nickname}\\s*\\(나\\)`),
    );
    expect(seen()).toEqual([]);
    expect(await localStorageText(t.a)).not.toContain(DRAFT);
    expect(t.world.sent(SEEN)).toBe(before);
    expect(t.world.sent(LEAVE)).toBe(0);
    await t.a.reload();
    await expect(skipButton(t.a)).toBeVisible();
    await expect.poll(() => t.world.sent(SEEN)).toBe(before + 1);
  });
}

// --- "새 모습을 받는 동안" 표: 시즌 요약 실패 ---

const unavailable = { status: 503, body: { error: "unavailable" } };
const retry = (p: Page) => p.getByRole("button", { name: /^다시 시도/ });

// 시즌 주인이 그 사이 링크 시즌을 혼자 시즌으로 바꿨다. B에게는 요약도 초대 조회도 404다
for (const way of ["after_logout", "unnoticed_session_end"] as const) {
  test(`summary_404_after_another_account_logs_in_elsewhere_shows_the_link_error__${way}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, mine],
    });
    await openYard(t);
    await openSheet(t.a);
    if (way === "after_logout") {
      await logoutElsewhere(t);
      await expect(backArrow(t.a)).toHaveCount(0);
      await expect(tree(t.a)).toBeVisible();
    } else endSessionOnServer(t);
    t.world.season.visibility = "private";
    await loginElsewhere(t, B);
    await expectLinkError(t);
  });
}

// "다시 시도하기"를 누르는 순간 토스트가 닫힌다. 다시 실패하면 다시 나온다(PM 2026-12-25)
for (const again of ["succeeds", "fails_once_more"] as const) {
  test(`summary_503_after_login_elsewhere_keeps_the_yard_and_pressing_retry_closes_the_toast__retry_${again}`, async ({
    context,
  }) => {
    const t = await openTabs(context, { answers: [friend, mine] });
    await openYard(t);
    let failing = true;
    t.world.special.set(SUMMARY, () => (failing ? unavailable : undefined));
    await loginElsewhere(t, A);
    await expect(retry(t.a)).toBeVisible();
    await expect(tree(t.a)).toBeVisible();
    await expect(backArrow(t.a)).toHaveCount(1);
    await expect(manage(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    if (again === "fails_once_more") {
      const second = t.world.hold(SUMMARY);
      await retry(t.a).click();
      await expect.poll(second.count).toBe(1);
      // 응답은 아직 오지 않았다
      await expect(retry(t.a)).toHaveCount(0);
      second.release();
      await expect(retry(t.a)).toBeVisible();
      await expect(manage(t.a)).toHaveCount(0);
      await settle(t.a, t.tracker);
    }
    failing = false;
    const last = t.world.hold(SUMMARY);
    await retry(t.a).click();
    await expect.poll(last.count).toBeGreaterThan(0);
    await expect(retry(t.a)).toHaveCount(0);
    last.release();
    await expect(manage(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    await expect(retry(t.a)).toHaveCount(0);
  });
}

test("summary_503_does_not_put_the_retry_toast_over_the_leave_failed_band", async ({
  context,
}) => {
  const t = await openTabs(context, { answers: [friend] });
  await openYard(t);
  await writeAndAskLogin(t.a, 1, DRAFT);
  for (const key of [LEAVE, SUMMARY])
    t.world.special.set(key, () => unavailable);
  await loginHere(t, A);
  const band = t.a.getByText(LEAVE_FAILED_LINE, { exact: true });
  await expect(band).toBeVisible();
  await settle(t.a, t.tracker);
  await expect(band).toBeVisible();
  // 글쓰기 아래 시트의 "다시 시도하기"는 세지 않는다
  const all = await retry(t.a).count();
  expect(
    all - (await retry(t.a).and(yardSheet(t.a).getByRole("button")).count()),
  ).toBe(0);
});
