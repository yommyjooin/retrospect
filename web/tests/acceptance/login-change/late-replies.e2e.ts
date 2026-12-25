// 로그인이 바뀐 뒤 늦게 온 응답(#754 "응답 규칙", 문장 9–13). 순서는 붙잡기와 풀기로 만든다.
import { expect, test, type Page } from "@playwright/test";
import { skipButton } from "../flow-03-reveal/helpers";
import { letFramesPass } from "../invite-card/card-device";
import { myAnswerTextBox } from "../flow-01/helpers";
import { privateSheet, saveButton, toPrivateLink } from "../flow-02/helpers";
import { chooseDelete, windowConfirm } from "../madang-delete/fixtures";
import { LEAVE_FAILED_LINE } from "../my-answer/helpers";
import { loginButton } from "../read-sheet-login/helpers";
import { phoneLogin, settle } from "../auth-late-check/helpers";
import {
  A,
  B,
  CHANGE_SECOND,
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
  paper,
  people,
  tree,
  watch,
  write,
  type Tabs,
  INVITE,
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

// 규칙 2: 처음 여는 중에 로그인이 바뀌면 앞 계정의 응답을 기다리지 않고 바로 지금 계정으로 다시 부른다(PM 2026-12-25)
for (const to of ["logout", "other_account", "same_account_again"] as const) {
  test(`opening_yard_shows_the_current_login_without_waiting_for_the_previous_account__${to}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      revealed: true,
      answers: [friend, mine],
      seen: [A],
    });
    await openMore(t);
    let opening = true;
    const old = t.world.hold(SUMMARY, () => opening);
    await t.a.bringToFront();
    await t.a.goto(YARD);
    await expect.poll(old.count).toBeGreaterThan(0);
    opening = false;
    await logoutElsewhere(t);
    if (to === "other_account") await loginElsewhere(t, B);
    if (to === "same_account_again") await loginElsewhere(t, A);
    // 앞 요약은 아직 붙잡혀 있다
    await expect(tree(t.a)).toBeVisible();
    await expect(backArrow(t.a)).toHaveCount(to === "logout" ? 0 : 1);
    await expect(manage(t.a)).toHaveCount(to === "same_account_again" ? 1 : 0);
    const seen =
      to === "same_account_again"
        ? () => []
        : await watch(t.a, TRACES_OF_A(mine.body));
    old.release();
    await settle(t.a, t.tracker);
    await visitSheet(t.a);
    await settle(t.a, t.tracker);
    expect(seen()).toEqual([]);
    await expect(manage(t.a)).toHaveCount(to === "same_account_again" ? 1 : 0);
  });
}

// 문장 21에서 멈춘 것이 초대 조회일 때. 아직 응답이 없는 초대 조회도 다시 부른다
for (const to of ["logout", "other_account"] as const) {
  test(`opening_yard_asks_the_invite_again_when_the_login_changes_while_it_is_stuck__${to}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      revealed: true,
      answers: [friend, mine, { q: 0, by: B, body: "다른 계정이 남긴 답" }],
      seen: [A, B],
    });
    await openMore(t);
    let opening = true;
    const old = t.world.hold(INVITE, () => opening);
    await t.a.bringToFront();
    await t.a.goto(YARD);
    await expect.poll(old.count).toBeGreaterThan(0);
    opening = false;
    await logoutElsewhere(t);
    if (to === "other_account") await loginElsewhere(t, B);
    // 앞 초대 조회는 아직 붙잡혀 있다
    await expect(tree(t.a)).toBeVisible();
    await expect(backArrow(t.a)).toHaveCount(to === "logout" ? 0 : 1);
    const seen = await watch(t.a, {
      "앞 계정의 [관리]": only("관리"),
      '앞 계정이 "(나)"로': `${A.nickname}\\s*\\(나\\)`,
    });
    const check = async () => {
      const panel = await people(await openSheet(t.a));
      if (to === "other_account")
        await expect(panel).toContainText(
          new RegExp(`${B.nickname}\\s*\\(나\\)`),
        );
      await closeAll(t.a);
    };
    await check();
    old.release();
    await settle(t.a, t.tracker);
    await check();
    await expect(manage(t.a)).toHaveCount(0);
    expect(seen()).toEqual([]);
  });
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

// --- 앞 계정이 처음 남긴 뒤의 요약이 로그인이 바뀐 다음에 온다(QA D17). 연출과 "남겼어요"는 그 계정의 것이다 ---

for (const to of ["logout", "other_account"] as const) {
  test(`the_late_summary_after_the_first_answer_of_the_previous_account_opens_no_reveal_and_no_toast__${to}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      revealed: true,
      answers: [friend, { q: 2, by: B, body: "다른 계정이 남긴 답" }],
    });
    await openMore(t);
    await t.a.bringToFront();
    await openYard(t);
    await write(t.a, 1, NEW);
    const late = t.world.hold(
      SUMMARY,
      () => t.world.account?.id === A.id && t.world.sent(LEAVE) > 0,
    );
    await leaveButton(t.a).click();
    await expect
      .poll(late.count, "앞 계정이 남긴 뒤의 요약이 붙잡혀 있다")
      .toBeGreaterThan(0);
    await logoutElsewhere(t);
    await expect(backArrow(t.a)).toHaveCount(0);
    if (to === "other_account") {
      await loginElsewhere(t, B);
      await expect(backArrow(t.a)).toHaveCount(1);
    }
    await expect(tree(t.a)).toBeVisible();
    // B의 요약까지 모두 왔다. 앞 계정의 요약은 앱이 끊었어도 된다
    await expect
      .poll(() => t.tracker.inFlight())
      .toBeLessThanOrEqual(late.count());
    const seen = await watch(t.a, { 토스트: only(LEFT), 연출: "건너뛰기" });
    late.release();
    await settle(t.a, t.tracker);
    await letFramesPass(t.a);
    await t.a.clock.runFor(1000);
    expect(seen()).toEqual([]);
    expect(t.world.sent(SEEN)).toBe(0);
    await expect(tree(t.a)).toBeVisible();
    await t.a.reload();
    if (to === "other_account") {
      await expect(skipButton(t.a)).toBeVisible();
      await expect.poll(() => t.world.sent(SEEN)).toBe(1);
    } else {
      await expect(tree(t.a)).toBeVisible();
      await settle(t.a, t.tracker);
      expect(seen()).toEqual([]);
      expect(t.world.sent(SEEN)).toBe(0);
    }
    expect(t.world.sent(LEAVE)).toBe(1);
  });
}

// --- 13 ---
// 함께한 적 없던 사람이 남긴다. 옛 요약은 다른 탭의 로그인을 따라갈 때 보낸 것이다. 로그인해서 이어 보내는 길에서는 남기기 전 요약을 요구하지 않는다. 남기기 전 요약에는 나도 내 답도 함께한 사람 목록도 없어서,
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
    // 다른 탭의 로그인을 알면 마당은 그 계정의 요약을 받는다("응답 규칙" 시즌 요약 줄). 그 요약을 붙잡는다
    const old = t.world.hold(
      SUMMARY,
      () => t.world.account?.id === A.id && t.world.sent(LEAVE) === 0,
    );
    await loginElsewhere(t, A);
    await expect(backArrow(t.a)).toHaveCount(1);
    await expect
      .poll(old.count, "남기기 전에 보낸 요약이 붙잡혀 있다")
      .toBeGreaterThan(0);
    await write(t.a, 1, NEW);
    await leaveButton(t.a).click();
    await expect(paper(t.a)).toHaveCount(0);
    expect(t.world.sent(LEAVE)).toBe(1);
    // 남긴 뒤에 보낸 요청이 있으면 모두 먼저 끝난다. 옛 요약을 앱이 끊었어도 된다
    await expect
      .poll(() => t.tracker.inFlight())
      .toBeLessThanOrEqual(old.count());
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

// --- 고치기·나만 보기의 200이 늦게 온다("응답 규칙" 표). 서버도 늦게 저장한다 ---

const EDITED = "앞 계정이 고친 글";
const CHANGES = {
  edit: async (a: Page) => {
    await myAnswerTextBox(a).click();
    await expect(paper(a)).toBeEditable();
    await paper(a).fill(EDITED);
    await saveButton(a).click();
  },
  only_me: async (a: Page) => {
    await toPrivateLink(a).click();
    await privateSheet(a)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
  },
};

for (const kind of ["edit", "only_me"] as const) {
  for (const next of ["other_account", "same_account_again"] as const) {
    test(`a_late_${kind}_success_after_a_login_change_tells_nothing__${next}`, async ({
      context,
    }) => {
      const t = await openTabs(context, {
        loggedIn: A,
        owner: HOST,
        answers: [friend, mine, { q: 1, by: A, body: "하나 더" }],
      });
      await openMore(t);
      await t.a.bringToFront();
      await openYard(t);
      const patch = t.world.hold(CHANGE_SECOND, () => true, true);
      const sheet = await openSheet(t.a);
      await sheet
        .getByRole("button", { name: `${Q[0]}, 내 답 보기`, exact: true })
        .click();
      await CHANGES[kind](t.a);
      await expect.poll(patch.count).toBe(1);
      await logoutElsewhere(t);
      await expect(backArrow(t.a)).toHaveCount(0);
      await loginElsewhere(t, next === "other_account" ? B : A);
      await expect(backArrow(t.a)).toHaveCount(1);
      await expect.poll(() => t.tracker.inFlight()).toBe(1);
      await closeAll(t.a);
      const told = await watch(t.a, {
        "토스트·띠": "고쳐 남겼어요|저장했어요|못했어요|이제 나만 봐요",
        연출: "건너뛰기",
        "로그인 시트": "휴대폰 번호로 로그인",
        ...(next === "other_account"
          ? { ...TRACES_OF_A(mine.body), "앞 계정이 고친 글": EDITED }
          : {}),
      });
      const before = t.world.sent(SUMMARY);
      patch.release();
      if (next === "same_account_again")
        await expect.poll(() => t.world.sent(SUMMARY)).toBe(before + 1);
      await settle(t.a, t.tracker);
      expect(t.world.sent(SUMMARY)).toBe(
        before + (next === "same_account_again" ? 1 : 0),
      );
      const again = await openSheet(t.a);
      if (next === "same_account_again") {
        const row = again.getByRole("button", {
          name: `${Q[0]}, ${kind === "edit" ? "내 답 보기" : "나만 보는 내 답 보기"}`,
          exact: true,
        });
        await expect(row).toBeVisible();
        if (kind === "edit") await expect(row).toContainText(EDITED);
      } else {
        await people(again);
      }
      await settle(t.a, t.tracker);
      expect(told()).toEqual([]);
      expect(t.world.sent(CHANGE_SECOND)).toBe(1);
      await expect(backArrow(t.a)).toHaveCount(1);
    });
  }
}
