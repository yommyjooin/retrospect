// 이 탭에서 로그인한 뒤의 마당(#754 "일어난 일" 1–4, 문장 1–4와 규칙 1).
// 문장 5(읽기 시트 버튼 로그인 → 연출 한 번, 토스트 없음)는 ../history-entries/link-login-reveal-back.e2e.ts가 본다.
import { expect, test } from "@playwright/test";
import { LEAVE_FAILED_LINE } from "../my-answer/helpers";
import { draftKeys, localStorageText } from "../auth-check-failure/helpers";
import { letFramesPass } from "../invite-card/card-device";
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
  SUMMARY,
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
  ANSWERS,
  Q,
  yardSheet,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "로그인하기 전에 적은 한 줄";
const SECOND = "이어서 다음 질문에 적은 한 줄";
/** 1-A "마당을 본 뒤 네트워크 끊김" 토스트의 문장 */
const CUT_LINE = "와이파이나 데이터를 확인하고";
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

// --- 남긴 뒤의 요약을 기다리는 사이 "남기기"를 다시 누른다(PM 2026-12-25). 처음 남긴 사람, 공개 후 연출 안 봄 ---

for (const summary of ["200", "503"] as const) {
  test(`leaving_twice_while_the_summary_after_the_201_is_late_sends_one_answer__summary_${summary}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      revealed: true,
      answers: [friend],
    });
    const left = await watchStatusText(t.a, "__left754twice", LEFT);
    let failing = summary === "503";
    t.world.special.set(SUMMARY, () =>
      failing && t.world.sent(LEAVE) > 0 ? unavailable : undefined,
    );
    const late = t.world.hold(SUMMARY, () => t.world.sent(LEAVE) > 0);
    await openYard(t);
    await write(t.a, 1, BODY);
    await expect.poll(() => localStorageText(t.a)).toContain(BODY);
    // 보내는 중에는 버튼 이름이 바뀌거나 눌리지 않을 수 있다. 그래서 같은 자리를 누른다
    const box = await leaveButton(t.a).boundingBox();
    if (!box) throw new Error("남기기 버튼이 없다");
    const press = () =>
      t.a.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const post = t.world.hold(LEAVE);
    await press();
    await expect.poll(post.count).toBe(1);
    await press();
    post.release();
    await expect
      .poll(late.count, "남긴 뒤의 요약이 붙잡혀 있다")
      .toBeGreaterThan(0);
    // 201 뒤 글쓰기를 바로 닫든 요약까지 열어 두든 된다. 열려 있으면 다시 누른다. 닫혔으면 그 자리에는 다른 것이 있다
    await letFramesPass(t.a);
    if ((await paper(t.a).count()) > 0) {
      await press();
      await press();
    }
    await expect.poll(() => draftKeys(t.a)).toEqual([]);
    await t.a.clock.runFor(1000);
    expect(await draftKeys(t.a)).toEqual([]);
    expect(await localStorageText(t.a)).not.toContain(BODY);
    expect(t.world.sent(LEAVE)).toBe(1);
    const cut = await watch(t.a, { "끊김 토스트": CUT_LINE });
    late.release();
    if (summary === "200") {
      await expect(skipButton(t.a)).toBeVisible();
      await expect.poll(() => t.world.sent(SEEN)).toBe(1);
    } else {
      await expect.poll(left).toBe(1);
      await settle(t.a, t.tracker);
      await expectNoReveal(t.a);
      expect(left()).toBe(1);
      expect(cut(), "남겼어요와 겹치는 끊김 토스트").toEqual([]);
      expect(t.world.sent(SEEN)).toBe(0);
      failing = false;
      await t.a.reload();
      await expect(skipButton(t.a)).toBeVisible();
      await expect.poll(() => t.world.sent(SEEN)).toBe(1);
    }
    expect(await draftKeys(t.a)).toEqual([]);
    expect(t.world.sent(LEAVE)).toBe(1);
  });
}

// --- 공개 뒤 처음 남긴 사람이 요약이 오기 전에 다른 질문을 쓴다(QA D16, PM 2026-12-25) ---

for (const first of [
  "second_answer",
  "summary",
  "closing_the_writer",
] as const) {
  test(`writing_another_question_before_the_summary_of_the_first_answer_is_not_interrupted__${first}_first`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      revealed: true,
      answers: [friend],
    });
    const left = await watchStatusText(t.a, "__left754another", LEFT);
    await openYard(t);
    await write(t.a, 1, BODY);
    const late = t.world.hold(SUMMARY, () => t.world.sent(LEAVE) === 1);
    await leaveButton(t.a).click();
    await expect
      .poll(late.count, "첫 답 뒤의 요약이 붙잡혀 있다")
      .toBeGreaterThan(0);
    await expect(paper(t.a)).toHaveCount(0);
    const seen = await watch(t.a, { 연출: "건너뛰기" });
    await write(t.a, 2, SECOND);
    if (first === "second_answer") {
      await leaveButton(t.a).click();
      await expect.poll(() => t.world.sent(LEAVE)).toBe(2);
      late.release();
      // 새 답 남기기가 성공한 직후에 연다("공개일 연출" 표)
      await expect(skipButton(t.a)).toBeVisible();
    } else {
      if (first === "closing_the_writer") await closeAll(t.a);
      late.release();
      await expect.poll(left).toBe(1);
      await settle(t.a, t.tracker);
      await letFramesPass(t.a);
      if (first === "summary") {
        await expect(paper(t.a)).toHaveValue(SECOND);
        await expect(leaveButton(t.a)).toBeEnabled();
      } else await expect(t.a.getByRole("dialog")).toHaveCount(0);
      expect(seen()).toEqual([]);
      expect(left()).toBe(1);
      expect(t.world.sent(SEEN)).toBe(0);
      expect(t.world.sent(LEAVE)).toBe(1);
      await t.a.reload();
      await expect(skipButton(t.a)).toBeVisible();
    }
    await expect.poll(() => t.world.sent(SEEN)).toBe(1);
    expect(t.world.rows.filter((r) => r.by.id === A.id)).toHaveLength(
      first === "second_answer" ? 2 : 1,
    );
  });
}

// --- 이어서 두 질문에 답한다. 첫 답 뒤의 요약과 답 목록이 늦어도 다음 답을 막지 않는다(QA 2026-12-25) ---

for (const revealed of [false, true]) {
  test(`the_next_answer_is_sent_while_the_summary_and_answers_after_the_first_are_late__${revealed ? "after_reveal_seen" : "before_reveal"}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      revealed,
      answers: [friend, { ...friend, by: A }],
      seen: [A],
    });
    await openYard(t);
    await write(t.a, 1, BODY);
    const late = [SUMMARY, ANSWERS].map((key) =>
      t.world.hold(key, () => t.world.sent(LEAVE) > 0),
    );
    await leaveButton(t.a).click();
    await expect.poll(() => t.world.sent(LEAVE)).toBe(1);
    await expect(paper(t.a)).toHaveCount(0);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await expect(toast(t.a, LEFT)).toHaveCount(0);
    expect(
      late.reduce((n, h) => n + h.count(), 0),
      "첫 답 뒤의 요청이 붙잡혀 있다",
    ).toBeGreaterThan(0);
    await write(t.a, 2, SECOND);
    await leaveButton(t.a).click();
    await expect.poll(() => t.world.sent(LEAVE)).toBe(2);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await expect(paper(t.a)).toHaveCount(0);
    for (const h of late) h.release();
    await settle(t.a, t.tracker);
    await closeAll(t.a);
    const sheet = await openSheet(t.a);
    for (const q of [Q[1], Q[2]])
      await expect(
        sheet.getByRole("button", {
          name: `${q}, ${revealed ? "내 답 있음" : "내 답 보기"}`,
          exact: true,
        }),
      ).toBeVisible();
    expect(t.world.sent(LEAVE)).toBe(2);
    expect(await draftKeys(t.a)).toEqual([]);
  });
}

// --- 33: 읽기 시트 버튼으로 로그인한 뒤 요약을 기다리는 사이("요약을 기다리는 사이" 표) ---

for (const meanwhile of [
  "opens_the_sheet",
  "opens_and_closes_the_sheet",
  "another_account_logs_in_elsewhere",
] as const) {
  test(`s33_the_late_summary_after_the_read_sheet_login_opens_no_reveal__${meanwhile}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      owner: HOST,
      revealed: true,
      answers: [
        friend,
        { ...friend, by: A, body: "앞 계정이 남긴 답" },
        { ...friend, by: B, body: "다른 계정이 남긴 답" },
      ],
    });
    await openYard(t);
    await openSheet(t.a);
    await loginButton(t.a).click();
    await expect(phoneLogin(t.a)).toBeVisible();
    const late = t.world.hold(SUMMARY, () => t.world.account?.id === A.id);
    const seen = await watch(t.a, {
      연출: "건너뛰기",
      로그인했어요: only(LOGGED_IN),
      남겼어요: only(LEFT),
    });
    await loginHere(t, A);
    await expect
      .poll(late.count, "로그인한 뒤의 요약이 붙잡혀 있다")
      .toBeGreaterThan(0);
    await expect(backArrow(t.a)).toHaveCount(1);
    await expect(t.a.getByRole("dialog")).toHaveCount(0);
    if (meanwhile === "another_account_logs_in_elsewhere") {
      await logoutElsewhere(t);
      await expect(backArrow(t.a)).toHaveCount(0);
      await loginElsewhere(t, B);
      await expect(backArrow(t.a)).toHaveCount(1);
      await expect
        .poll(() => t.tracker.inFlight())
        .toBeLessThanOrEqual(late.count());
    } else {
      await openSheet(t.a);
      if (meanwhile === "opens_and_closes_the_sheet") await closeAll(t.a);
    }
    late.release();
    await settle(t.a, t.tracker);
    await letFramesPass(t.a);
    await t.a.clock.runFor(1000);
    if (meanwhile === "opens_the_sheet")
      await expect(yardSheet(t.a)).toBeVisible();
    else await expect(t.a.getByRole("dialog")).toHaveCount(0);
    expect(seen()).toEqual([]);
    expect(t.world.sent(SEEN)).toBe(0);
    await t.a.reload();
    await expect(skipButton(t.a)).toBeVisible();
    await expect.poll(() => t.world.sent(SEEN)).toBe(1);
  });
}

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
    // 연 시트는 새로고침하면 다시 열린다. 닫고 새로 연다
    await closeAll(t.a);
    await t.a.reload();
    if (revealed) await expect(skipButton(t.a)).toBeVisible();
    else expect(await look(t.a)).toEqual(now);
  });
}
