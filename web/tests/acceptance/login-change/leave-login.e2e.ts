// 이 탭에서 로그인한 뒤의 마당(#754 "일어난 일" 1–4, 문장 1–4와 규칙 1).
// 문장 5(읽기 시트 버튼 로그인 → 연출 한 번, 토스트 없음)는 ../history-entries/link-login-reveal-back.e2e.ts가 본다.
import { expect, test } from "@playwright/test";
import { LEAVE_FAILED_LINE } from "../my-answer/helpers";
import { draftKeys } from "../auth-check-failure/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { watchStatusText } from "../history-entries/helpers";
import { loginButton } from "../read-sheet-login/helpers";
import { phoneLogin, settle } from "../auth-late-check/helpers";
import {
  A,
  B,
  FRIEND,
  LEAVE,
  HOST,
  LEFT,
  LOGGED_IN,
  SEEN,
  SEND,
  backArrow,
  closeAll,
  endSessionOnServer,
  entries,
  expectNoReveal,
  expectSameAsFreshOpen,
  leaveButton,
  loginElsewhere,
  loginHere,
  logoutElsewhere,
  look,
  manage,
  only,
  openMore,
  openSheet,
  openTabs,
  openYard,
  paper,
  toast,
  tree,
  watch,
  write,
  writeAndAskLogin,
  type Tabs,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "로그인하기 전에 적은 한 줄";
const friend = { q: 0, by: FRIEND, body: "눈사람을 만든 날" };
const unavailable = { status: 503, body: { error: "unavailable" } };

for (const revealed of [false, true]) {
  const when = revealed ? "after_reveal_seen" : "before_reveal";
  test(`s01_owner_who_logs_in_to_leave_has_manage_without_reload__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      revealed,
      answers: [friend],
      seen: [A],
    });
    await openYard(t);
    await expect(manage(t.a)).toHaveCount(0);
    await writeAndAskLogin(t.a, 0, BODY);
    await loginHere(t, A);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await expect(manage(t.a)).toHaveCount(1);
    await closeAll(t.a);
    await expect(manage(t.a)).toBeVisible();
  });
}

for (const revealed of [false, true]) {
  const when = revealed ? "after_reveal_unseen" : "before_reveal";
  test(`s02_leave_503_after_login_shows_manage_and_keeps_the_writer_text_and_band_without_reveal__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, { revealed, answers: [friend] });
    t.world.special.set(LEAVE, () => unavailable);
    await openYard(t);
    const seen = await watch(t.a, { 연출: "건너뛰기" });
    await writeAndAskLogin(t.a, 0, BODY);
    await loginHere(t, A);
    await expect(
      t.a.getByText(LEAVE_FAILED_LINE, { exact: true }),
    ).toBeVisible();
    await expect(manage(t.a)).toHaveCount(1);
    await settle(t.a, t.tracker);
    await expect(paper(t.a)).toHaveValue(BODY);
    await expect(
      t.a.getByText(LEAVE_FAILED_LINE, { exact: true }),
    ).toBeVisible();
    await expect(manage(t.a)).toHaveCount(1);
    expect(seen()).toEqual([]);
    expect(t.world.sent(SEEN)).toBe(0);
  });
}

test("s03_leaving_again_after_the_503_opens_the_reveal_once_and_back_shows_one_left_toast", async ({
  context,
}) => {
  const t = await openTabs(context, { revealed: true, answers: [friend] });
  const left = await watchStatusText(t.a, "__left754", LEFT);
  let failing = true;
  t.world.special.set(LEAVE, () => (failing ? unavailable : undefined));
  await openYard(t);
  await writeAndAskLogin(t.a, 0, BODY);
  await loginHere(t, A);
  await expect(t.a.getByText(LEAVE_FAILED_LINE, { exact: true })).toBeVisible();
  failing = false;
  await leaveButton(t.a).click();
  await expect(skipButton(t.a)).toBeVisible();
  await expect.poll(() => t.world.sent(SEEN)).toBe(1);
  expect(left(), '연출 중 "남겼어요"').toBe(0);
  await t.a.goBack();
  await expectNoReveal(t.a);
  await expect(tree(t.a)).toBeVisible();
  await expect(toast(t.a, LEFT)).toBeVisible();
  await expect(toast(t.a, LEFT)).toHaveCount(0);
  await settle(t.a, t.tracker);
  expect(left()).toBe(1);
  expect(t.world.sent(SEEN)).toBe(1);
  await expectNoReveal(t.a);
});

test("s04_reload_after_the_503_opens_the_reveal_of_the_entry", async ({
  context,
}) => {
  const t = await openTabs(context, { revealed: true, answers: [friend] });
  t.world.special.set(LEAVE, () => unavailable);
  await openYard(t);
  await writeAndAskLogin(t.a, 0, BODY);
  await loginHere(t, A);
  await expect(t.a.getByText(LEAVE_FAILED_LINE, { exact: true })).toBeVisible();
  await expectNoReveal(t.a);
  await t.a.reload();
  await expect(skipButton(t.a)).toBeVisible();
  await expect.poll(() => t.world.sent(SEEN)).toBe(1);
});

// --- 규칙 1: 로그인이 바뀐 마당은 새로고침해서 연 모습과 같다. 로그인하는 길마다(번호). ---
// 카카오는 페이지를 떠났다가 새로 열어 메모리에 남는 값이 없다

interface Way {
  id: string;
  revealed: boolean;
  login: (t: Tabs) => Promise<void>;
}
const leave = async (t: Tabs) => {
  await writeAndAskLogin(t.a, 1, BODY);
  await loginHere(t, A);
  await expect.poll(() => t.world.sent(LEAVE)).toBe(1);
};
const WAYS: Way[] = [false, true].flatMap((revealed) => {
  const when = revealed ? "after_reveal" : "before_reveal";
  return [
    { id: `leave__${when}`, revealed, login: leave },
    {
      id: `leave_503__${when}`,
      revealed,
      login: (t: Tabs) => {
        t.world.special.set(LEAVE, () => unavailable);
        return leave(t);
      },
    },
    {
      id: `leave_409__${when}`,
      revealed,
      login: (t: Tabs) => {
        t.world.special.set(LEAVE, () => ({
          status: 409,
          body: { error: "already_answered" },
        }));
        return leave(t);
      },
    },
    {
      id: `other_tab__${when}`,
      revealed,
      login: (t: Tabs) => loginElsewhere(t, A),
    },
  ];
});
WAYS.push({
  id: "read_sheet_button__after_reveal",
  revealed: true,
  login: async (t) => {
    await openSheet(t.a);
    await loginButton(t.a).click();
    await expect(phoneLogin(t.a)).toBeVisible();
    await loginHere(t, A);
  },
});

for (const who of ["owner", "participant"] as const) {
  for (const way of WAYS) {
    test(`rule1_${who}_yard_after_login_looks_like_a_fresh_open__${way.id}`, async ({
      context,
    }) => {
      const t = await openTabs(context, {
        owner: who === "owner" ? A : B,
        revealed: way.revealed,
        answers: [friend, { q: 0, by: A, body: "예전에 남긴 답" }],
        seen: [A],
      });
      await openYard(t);
      await way.login(t);
      await settle(t.a, t.tracker);
      await closeAll(t.a);
      await settle(t.a, t.tracker);
      const fresh = await expectSameAsFreshOpen(t);
      // 기준이 맞는지: 새로 연 모습에 나와 초대 입구가 있다
      expect(fresh.people).toMatch(new RegExp(`${A.nickname}\\s*\\(나\\)`));
      expect(fresh.head.includes("관리")).toBe(who === "owner");
      expect(await entries(t.a).count()).toBeGreaterThan(0);
    });
  }
}

// QA 권고(12-25): 링크 시즌 주인은 어느 길로 다시 로그인해도 머리에 초대 입구가 있고 시트가 열린다.
// ../invite-card/session.e2e.ts는 머리 입구를 한 길에서만 본다
for (const way of WAYS) {
  test(`link_owner_who_logs_in_again_has_the_head_invite_entry_and_it_opens_the_sheet__${way.id}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      revealed: way.revealed,
      answers: [friend],
      seen: [A],
    });
    await openMore(t);
    await t.a.bringToFront();
    await openYard(t);
    await logoutElsewhere(t);
    await expect(backArrow(t.a)).toHaveCount(0);
    await expect(entries(t.a)).toHaveCount(0);
    await way.login(t);
    await settle(t.a, t.tracker);
    await closeAll(t.a);
    const head = t.a
      .getByRole("banner")
      .getByRole("button", { name: SEND, exact: true });
    await expect(head).toBeVisible();
    await head.click();
    await expect(t.a.getByRole("dialog", { name: SEND })).toBeVisible();
  });
}

// "일어난 일" 12 × 링크 시즌: 남기기의 401 뒤 다른 계정으로 로그인한다(PM 2026-12-25)
for (const revealed of [false, true]) {
  const when = revealed ? "after_reveal_unseen" : "before_reveal";
  test(`row12_leave_401_then_another_account_closes_everything_sends_nothing_and_delays_the_reveal__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      revealed,
      answers: [
        friend,
        { q: 0, by: A, body: "앞 계정이 남긴 답" },
        { q: 2, by: B, body: "다른 계정이 남긴 답" },
      ],
      seen: [A],
    });
    await openYard(t);
    await write(t.a, 1, BODY);
    await expect.poll(() => draftKeys(t.a)).toHaveLength(1);
    endSessionOnServer(t);
    await leaveButton(t.a).click();
    await expect(phoneLogin(t.a)).toBeVisible();
    const seen = await watch(t.a, { 연출: "건너뛰기", 남겼어요: only(LEFT) });
    await loginHere(t, B);
    await expect(toast(t.a, LOGGED_IN)).toBeVisible();
    await settle(t.a, t.tracker);
    await expect(paper(t.a)).toHaveCount(0);
    await expect(t.a.getByRole("dialog")).toHaveCount(0);
    expect(await draftKeys(t.a)).toEqual([]);
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(t.world.rows.some((r) => r.body === BODY)).toBe(false);
    expect(t.world.sent(SEEN)).toBe(0);
    expect(seen()).toEqual([]);
    const now = await look(t.a);
    expect(now.people).toMatch(new RegExp(`${B.nickname}\\s*\\(나\\)`));
    expect(now.people).not.toMatch(new RegExp(`${A.nickname}\\s*\\(나\\)`));
    await t.a.reload();
    if (revealed) await expect(skipButton(t.a)).toBeVisible();
    else expect(await look(t.a)).toEqual(now);
  });
}
