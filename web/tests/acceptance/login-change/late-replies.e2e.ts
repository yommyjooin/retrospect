// 로그인이 바뀐 뒤 늦게 온 응답(#754 "응답 규칙", 문장 9–13). 순서는 붙잡기와 풀기로 만든다.
import { expect, test, type Page } from "@playwright/test";
import { chooseDelete, windowConfirm } from "../madang-delete/fixtures";
import { LEAVE_FAILED_LINE } from "../my-answer/helpers";
import { loginButton } from "../read-sheet-login/helpers";
import { phoneLogin, settle } from "../auth-late-check/helpers";
import {
  A,
  B,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  Q,
  REMOVE_SECOND,
  SEEN,
  SUMMARY,
  TRACES_OF_A,
  YARD,
  backArrow,
  closeAll,
  leaveButton,
  linkError,
  loginElsewhere,
  loginHere,
  logoutElsewhere,
  manage,
  only,
  openMore,
  openSheet,
  openTabs,
  openYard,
  people,
  tree,
  watch,
  write,
  writeAndAskLogin,
  type Tabs,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const friend = { q: 0, by: FRIEND, body: "눈사람을 만든 날" };
const mine = { q: 0, by: A, body: "앞 계정이 남긴 답" };
const NEW = "앞 계정이 방금 남긴 글";

/** 시트 두 칸을 모두 본다 */
async function visitSheet(a: Page): Promise<void> {
  const sheet = await openSheet(a);
  await people(sheet);
  await sheet.getByRole("tab", { name: "질문", exact: true }).click();
}

// --- 9 ---

for (const from of ["first_open", "login_again"] as const) {
  for (const to of ["logout", "other_account", "other_account_503"] as const) {
    test(`s09_a_late_summary_of_the_previous_account_never_shows_its_things__${from}__${to}`, async ({
      context,
    }) => {
      const t = await openTabs(context, {
        revealed: true,
        answers: [friend, mine],
        seen: [A],
        loggedIn: A,
      });
      if (to === "other_account_503")
        t.world.special.set(SUMMARY, (v) =>
          v?.id === B.id
            ? { status: 503, body: { error: "unavailable" } }
            : undefined,
        );
      await openMore(t);
      let armed = from === "first_open";
      const old = t.world.hold(
        SUMMARY,
        () => armed && t.world.account?.id === A.id,
      );
      if (from === "first_open") {
        await t.a.bringToFront();
        await t.a.goto(YARD);
      } else {
        await t.a.bringToFront();
        await openYard(t);
        await logoutElsewhere(t);
        await expect(backArrow(t.a)).toHaveCount(0);
        await openSheet(t.a);
        await loginButton(t.a).click();
        await expect(phoneLogin(t.a)).toBeVisible();
        armed = true;
        await loginHere(t, A);
      }
      await expect
        .poll(old.count, "앞 계정의 요약이 붙잡혀 있다")
        .toBeGreaterThan(0);
      await logoutElsewhere(t);
      await expect(backArrow(t.a)).toHaveCount(0);
      await expect(manage(t.a)).toHaveCount(0);
      // 여기부터 앞 계정의 것이 한 번도 보이지 않는다(앞 계정의 응답은 아직 오지 않았다)
      const seen = await watch(t.a, TRACES_OF_A(mine.body));
      if (to !== "logout") {
        await loginElsewhere(t, B);
        // 처음 여는 중이면 아직 불러오는 화면일 수 있다
        if (from === "login_again") await expect(backArrow(t.a)).toHaveCount(1);
      }
      await expect.poll(() => t.tracker.inFlight()).toBe(old.count());
      old.release();
      await settle(t.a, t.tracker);
      await closeAll(t.a);
      await expect(tree(t.a)).toBeVisible();
      await visitSheet(t.a);
      await settle(t.a, t.tracker);
      expect(seen()).toEqual([]);
      await expect(manage(t.a)).toHaveCount(0);
      await expect(backArrow(t.a)).toHaveCount(to === "logout" ? 0 : 1);
    });
  }
}

// --- 10·11: 남기기 201이 늦게 온다. 서버도 늦게 저장한다 ---

/** A가 로그인한 채 쓰고 남기기를 눌렀다. 그 요청이 붙잡혀 있다 */
async function leaveHeld(t: Tabs) {
  await openMore(t);
  await t.a.bringToFront();
  await openYard(t);
  const post = t.world.hold(LEAVE, () => true, true);
  await write(t.a, 1, NEW);
  await leaveButton(t.a).click();
  await expect.poll(post.count).toBe(1);
  return post;
}

for (const revealed of [false, true]) {
  const when = revealed ? "after_reveal" : "before_reveal";
  // 공개 후에는 아직 함께하지 않은 사람이다: 처음 남기면 연출이 열리는 사람이라 연출이 열리지 않음을 볼 수 있다
  const start = () => ({
    loggedIn: A,
    owner: HOST,
    revealed,
    answers: revealed ? [friend] : [friend, mine],
  });
  const TOLD = { 토스트: only(LEFT), 띠: LEAVE_FAILED_LINE, 연출: "건너뛰기" };

  test(`s10_a_late_leave_success_after_another_account_logs_in_shows_nothing_and_is_not_sent_again__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, start());
    const post = await leaveHeld(t);
    const seen = await watch(t.a, TOLD);
    await logoutElsewhere(t);
    await expect(backArrow(t.a)).toHaveCount(0);
    await loginElsewhere(t, B);
    await expect(backArrow(t.a)).toHaveCount(1);
    const traces = await watch(t.a, TRACES_OF_A(NEW));
    await expect.poll(() => t.tracker.inFlight()).toBe(1);
    post.release();
    await settle(t.a, t.tracker);
    await closeAll(t.a);
    await visitSheet(t.a);
    await settle(t.a, t.tracker);
    expect(seen()).toEqual([]);
    expect(traces()).toEqual([]);
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(t.world.sent(SEEN)).toBe(0);
    expect(
      t.world.rows.filter((r) => r.body === NEW).map((r) => r.by.id),
    ).toEqual([A.id]);
  });

  test(`s11_a_late_leave_success_after_the_same_account_logs_in_again_refetches_once_and_shows_the_answer__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, start());
    const post = await leaveHeld(t);
    const seen = await watch(t.a, TOLD);
    await logoutElsewhere(t);
    await expect(backArrow(t.a)).toHaveCount(0);
    await loginElsewhere(t, A);
    await expect(backArrow(t.a)).toHaveCount(1);
    await expect.poll(() => t.tracker.inFlight()).toBe(1);
    const before = t.world.sent(SUMMARY);
    post.release();
    await expect.poll(() => t.world.sent(SUMMARY)).toBe(before + 1);
    await settle(t.a, t.tracker);
    expect(seen()).toEqual([]);
    await closeAll(t.a);
    const sheet = await openSheet(t.a);
    await expect(
      sheet.getByRole("button", {
        name: `${Q[1]}, ${revealed ? "내 답 있음" : "내 답 보기"}`,
        exact: true,
      }),
    ).toBeVisible();
    await settle(t.a, t.tracker);
    expect(seen()).toEqual([]);
    expect(t.world.sent(SUMMARY)).toBe(before + 1);
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(t.world.sent(SEEN)).toBe(0);
  });
}

// --- 12 ---

for (const status of [204, 401] as const) {
  test(`s12_a_late_delete_${status}_after_another_account_logs_in_changes_nothing`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, mine, { q: 1, by: A, body: "하나 더" }],
    });
    if (status === 401)
      t.world.special.set(REMOVE_SECOND, () => ({
        status: 401,
        body: { error: "unauthorized" },
      }));
    await openMore(t);
    await t.a.bringToFront();
    await openYard(t);
    const held = t.world.hold(REMOVE_SECOND);
    const sheet = await openSheet(t.a);
    await sheet
      .getByRole("button", { name: `${Q[0]}, 내 답 보기`, exact: true })
      .click();
    await chooseDelete(t.a);
    await windowConfirm(t.a).click();
    await expect.poll(held.count).toBe(1);
    await logoutElsewhere(t);
    await expect(backArrow(t.a)).toHaveCount(0);
    await loginElsewhere(t, B);
    await expect(backArrow(t.a)).toHaveCount(1);
    await expect.poll(() => t.tracker.inFlight()).toBe(1);
    await closeAll(t.a);
    const seen = await watch(t.a, {
      ...TRACES_OF_A(mine.body),
      "지우기 토스트": "지웠어요|지우지 못했어요",
      "로그인 시트": "휴대폰 번호로 로그인",
    });
    const names = () =>
      t.a
        .getByRole("button")
        .evaluateAll((all) =>
          all.map(
            (el) => el.getAttribute("aria-label") ?? el.textContent.trim(),
          ),
        );
    const calm = await names();
    held.release();
    await settle(t.a, t.tracker);
    expect(await names()).toEqual(calm);
    await expect(backArrow(t.a)).toBeVisible();
    await expect(phoneLogin(t.a)).toHaveCount(0);
    await expect(linkError(t.a)).toHaveCount(0);
    await visitSheet(t.a);
    await settle(t.a, t.tracker);
    expect(seen()).toEqual([]);
    // B로 계속 쓸 수 있다: 다시 불러와도 로그인되어 있다
    await t.a.reload();
    await expect(backArrow(t.a)).toHaveCount(1);
  });
}

// --- 13 ---
// 함께한 적 없던 사람이 로그인하며 남긴다. 남기기 전 요약에는 나도 내 답도 함께한 사람 목록도 없어서,
// 그 요약이 화면을 덮으면 [함께한 사람]이 안내 한 줄로 돌아간다

for (const revealed of [false, true]) {
  test(`s13_a_summary_sent_before_leaving_that_arrives_last_does_not_undo_the_answer__${revealed ? "after_reveal" : "before_reveal"}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      owner: HOST,
      revealed,
      answers: [friend],
      seen: [A],
    });
    await openYard(t);
    await writeAndAskLogin(t.a, 1, NEW);
    const old = t.world.hold(
      SUMMARY,
      () => t.world.account !== null && t.world.sent(LEAVE) === 0,
    );
    await loginHere(t, A);
    await expect.poll(() => t.world.sent(LEAVE)).toBe(1);
    expect(old.count(), "남기기 전에 보낸 요약이 붙잡혀 있다").toBeGreaterThan(
      0,
    );
    // 남긴 뒤의 요청이 모두 먼저 끝난다
    await expect.poll(() => t.world.sent(SUMMARY)).toBeGreaterThan(old.count());
    await expect.poll(() => t.tracker.inFlight()).toBe(old.count());
    await closeAll(t.a);
    await expect(manage(t.a)).toHaveCount(0);
    old.release();
    await settle(t.a, t.tracker);
    const sheet = await openSheet(t.a);
    await expect
      .soft(
        sheet.getByRole("button", {
          name: `${Q[1]}, ${revealed ? "내 답 있음" : "내 답 보기"}`,
          exact: true,
        }),
      )
      .toBeVisible();
    const panel = await people(sheet);
    await expect.soft(panel).toContainText(FRIEND.nickname);
    expect(await panel.innerText()).toMatch(
      new RegExp(`${A.nickname}\\s*\\(나\\)`),
    );
  });
}
