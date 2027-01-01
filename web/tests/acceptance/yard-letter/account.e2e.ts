// 우체통과 계정(#871 10-10 문장 17, "기다리는 사이 로그인이 풀림·다른 계정이 됨", #755 X-Account, web-client-auth.md 세션 세대).
import { holdNext, settle, wholeText } from "../auth-late-check/helpers";
import { realReload } from "../clock";
import { letFramesPass } from "../invite-card/card-device";
import {
  A,
  ANSWERS,
  B,
  FRIEND,
  HOST,
  YARD,
  endSessionOnServer,
  leaveButton,
  loginElsewhere,
  loginHere,
  logoutElsewhere,
  openTabs,
  openYard,
  paper,
  skipKeepsake,
  tree,
  watch,
  type Tabs,
  type WorldOptions,
} from "../login-change/helpers";
import { expectReadMode, writer } from "../my-answer/helpers";
import {
  ORDERS,
  changedToast,
  deviceText,
  expect,
  expectNothingOfThePrevious,
  switchUnnoticed,
  test,
  type Seen,
} from "../unnoticed-account-switch/helpers";
import {
  DRAFT,
  anyMailbox,
  expectMailbox,
  expectNoMailbox,
  expectNoSheet,
  expectNoWriter,
  goForward,
  mailbox,
  watchLooks,
  watchWriter,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OF_A = "앞 계정이 공개일 질문에 남긴 답";
const OF_B = "다른 계정이 공개일 질문에 남긴 답";
/** 질문 3은 공개일 질문이다(공개 전 질문 셋 다음) */
const season = (letters: WorldOptions["answers"] = []): WorldOptions => ({
  loggedIn: A,
  owner: HOST,
  revealed: true,
  seen: [A, B],
  answers: [
    { q: 0, by: FRIEND, body: "친구가 남긴 답" },
    { q: 0, by: A, body: "앞 계정이 남긴 답" },
    { q: 2, by: B, body: "다른 계정이 남긴 답" },
    ...letters,
  ],
});
const leaves = (seen: Seen) =>
  seen.writes.filter((w) => w.key.endsWith("/answers")).map((w) => w.account);

for (const order of ORDERS) {
  test(`s17_answer_written_by_a_is_refused_after_b_took_over_unnoticed__${order}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, season());
    await openYard(t);
    await skipKeepsake(t.a);
    await mailbox(t.a).click();
    await paper(t.a).fill(DRAFT);
    await expect.poll(() => deviceText(t.a)).toContain(DRAFT);
    const finish = await switchUnnoticed(t, B, order);
    await leaveButton(t.a).click();
    await letFramesPass(t.a);
    await finish();
    await expect(changedToast(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    await expect(tree(t.a)).toBeVisible();
    await expectNoWriter(t.a);
    await expectNoSheet(t.a);
    expect(new URL(t.a.url()).pathname).toBe(YARD);
    await expectNothingOfThePrevious(t.a, seen, { toast: 1, gone: [DRAFT] });
    expect(leaves(seen)).toEqual([A.id]);
    expect(t.world.rows.filter((r) => r.body === DRAFT)).toEqual([]);
    expect(t.world.rows).toHaveLength(3);
    await expectMailbox(t.a, "flag");
    // B의 마당이다. B도 함께한 사람이라 우체통이 있고, 누르면 빈 새 답이다
    await mailbox(t.a).click();
    await expect(paper(t.a)).toHaveValue("");
  });
}

/** 로그인 전 마당에서 다른 탭이 A로 로그인했다. A의 답 목록을 붙잡은 채 우체통을 눌러 기다린다 */
async function waitAsA(t: Tabs) {
  await openYard(t);
  await skipKeepsake(t.a);
  const old = t.world.hold(ANSWERS, () => t.world.account?.id === A.id);
  await loginElsewhere(t, A);
  await expect(mailbox(t.a)).toBeVisible();
  await mailbox(t.a).click();
  await expect(mailbox(t.a)).toHaveAttribute("aria-busy", "true");
  await expect.poll(old.count).toBeGreaterThan(0);
  await expectNoWriter(t.a);
  return old;
}

test("logout_in_another_tab_while_waiting_opens_nothing_and_removes_the_mailbox", async ({
  context,
}) => {
  const t = await openTabs(context, {
    ...season([{ q: 3, by: A, body: OF_A }]),
    loggedIn: null,
  });
  const old = await waitAsA(t);
  const shown = await watch(t.a, { "앞 계정의 답": OF_A });
  await logoutElsewhere(t);
  await expect(anyMailbox(t.a)).toHaveCount(0);
  old.release();
  await settle(t.a, t.tracker);
  await letFramesPass(t.a);
  await expect(tree(t.a)).toBeVisible();
  await expectNoWriter(t.a);
  await expectNoMailbox(t.a);
  expect(shown()).toEqual([]);
});

for (const way of ["after_logout", "after_the_session_ended"] as const) {
  test(`another_account_while_waiting_opens_nothing_and_the_mailbox_is_of_the_new_account__${way}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      ...season([
        { q: 3, by: A, body: OF_A },
        { q: 3, by: B, body: OF_B },
      ]),
      loggedIn: null,
    });
    const old = await waitAsA(t);
    // B는 함께한 사람이라 A가 공개일에 남긴 답을 볼 수 있지만, 마당에는 어느 답도 없다
    const shown = await watch(t.a, {
      "앞 계정의 답": OF_A,
      "지금 계정의 답": OF_B,
    });
    if (way === "after_logout") await logoutElsewhere(t);
    else endSessionOnServer(t);
    await loginElsewhere(t, B);
    await expect(mailbox(t.a)).toBeVisible();
    old.release();
    await settle(t.a, t.tracker);
    await letFramesPass(t.a);
    await expectNoWriter(t.a);
    expect(shown()).toEqual([]);
    await expectMailbox(t.a, "letter");
    await expect(mailbox(t.a)).not.toHaveAttribute("aria-busy", "true");
    await mailbox(t.a).click();
    await expectReadMode(t.a, OF_B);
    await expect(writer(t.a).getByText(OF_A)).toHaveCount(0);
  });
}

test("another_account_that_did_not_join_has_no_mailbox", async ({ context }) => {
  const o = season([{ q: 3, by: A, body: OF_A }]);
  const t = await openTabs(context, {
    ...o,
    loggedIn: null,
    answers: (o.answers ?? []).filter((x) => x.by.id !== B.id),
  });
  const old = await waitAsA(t);
  await logoutElsewhere(t);
  await loginElsewhere(t, B);
  await expect(anyMailbox(t.a)).toHaveCount(0);
  old.release();
  await settle(t.a, t.tracker);
  await expect(tree(t.a)).toBeVisible();
  await expectNoWriter(t.a);
  await expectNoMailbox(t.a);
});

for (const reload of [false, true]) {
  test(`forward_after_the_account_changed_never_opens_the_letter_of_the_previous_account__${reload ? "after_a_reload" : "same_document"}`, async ({
    context,
  }) => {
    const t = await openTabs(context, season());
    await openYard(t);
    await skipKeepsake(t.a);
    await mailbox(t.a).click();
    await paper(t.a).fill(DRAFT);
    await expect.poll(() => deviceText(t.a)).toContain(DRAFT);
    await t.a.goBack();
    await expectNoWriter(t.a);
    await logoutElsewhere(t);
    await expect(anyMailbox(t.a)).toHaveCount(0);
    await loginElsewhere(t, B);
    await t.a.bringToFront();
    await expect(mailbox(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    const seen = await watchWriter(t.a);
    // 새로고침 앞에서 세 번, 뒤에서 세 번. 앞의 것을 건너뛰는 경우도 본다
    for (const fresh of reload ? [true] : [false, true]) {
      if (fresh) {
        await realReload(t.a);
        await settle(t.a, t.tracker);
        await skipKeepsake(t.a);
      }
      for (let i = 0; i < 3; i += 1) {
        await goForward(t.a, t.tracker);
        await expect(tree(t.a)).toBeVisible();
        await expectNoWriter(t.a);
        await expectNoSheet(t.a);
        expect(new URL(t.a.url()).pathname).toBe(YARD);
        expect(await wholeText(t.a)).not.toContain(DRAFT);
      }
    }
    expect(seen(), "글쓰기가 잠깐도 열리지 않는다").toBe(0);
    // B가 스스로 누르면 B의 빈 새 답이다
    await mailbox(t.a).click();
    await expect(paper(t.a)).toBeEditable();
    await expect(paper(t.a)).toHaveValue("");
  });
}

for (const c of [
  { id: "a_answered_b_not", by: A, before: "letter", after: "flag" },
  { id: "b_answered_a_not", by: B, before: "flag", after: "letter" },
] as const) {
  test(`mailbox_follows_the_account_that_is_logged_in__${c.id}`, async ({
    context,
  }) => {
    const t = await openTabs(
      context,
      season([{ q: 3, by: c.by, body: OF_A }]),
    );
    await openYard(t);
    await skipKeepsake(t.a);
    await expectMailbox(t.a, c.before);
    await logoutElsewhere(t);
    await expect(anyMailbox(t.a)).toHaveCount(0);
    const looks = await watchLooks(t.a);
    await loginElsewhere(t, B);
    await t.a.bringToFront();
    await expectMailbox(t.a, c.after);
    await settle(t.a, t.tracker);
    await expectMailbox(t.a, c.after);
    // 앞 계정의 모습이 잠깐도 보이지 않는다. 빈 우체통은 거칠 수 있다
    expect(await looks()).not.toContain(c.before);
  });
}

/** A가 우체통에서 글을 적고 뒤로 갔다. 글은 기기에 있다 */
async function writeAsAAndGoBack(t: Tabs): Promise<void> {
  await openYard(t);
  await skipKeepsake(t.a);
  await mailbox(t.a).click();
  await paper(t.a).fill(DRAFT);
  await expect.poll(() => deviceText(t.a)).toContain(DRAFT);
  await t.a.goBack();
  await expectNoWriter(t.a);
}

// 로그인 전에도 쓴다(PM 판단 12-30): 지금 계정이 있고 연 계정과 다를 때만 열지 않는다
test("forward_after_logout_in_another_tab_opens_an_empty_new_answer", async ({
  context,
}) => {
  const t = await openTabs(context, season());
  await writeAsAAndGoBack(t);
  await logoutElsewhere(t);
  await expect(anyMailbox(t.a)).toHaveCount(0);
  await t.a.bringToFront();
  await settle(t.a, t.tracker);
  await goForward(t.a, t.tracker);
  await expect(paper(t.a)).toBeEditable();
  await expect(paper(t.a)).toHaveValue("");
  await expectNoSheet(t.a);
  expect(await wholeText(t.a)).not.toContain(DRAFT);
  expect(await deviceText(t.a)).not.toContain(DRAFT);
});

for (const way of ["in_another_tab", "from_the_leave_button"] as const) {
  test(`forward_after_the_session_ended_shows_the_text_and_another_account_gets_none_of_it__${way}`, async ({
    context,
  }) => {
    const t = await openTabs(context, season());
    await writeAsAAndGoBack(t);
    endSessionOnServer(t);
    await realReload(t.a);
    await expect(tree(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    await expectNoWriter(t.a);
    await goForward(t.a, t.tracker);
    await expect(paper(t.a)).toBeEditable();
    await expect(paper(t.a)).toHaveValue(DRAFT);
    await expectNoSheet(t.a);
    if (way === "in_another_tab") {
      await loginElsewhere(t, B);
      await t.a.bringToFront();
    } else {
      await leaveButton(t.a).click();
      await loginHere(t, B);
    }
    await expect(paper(t.a)).toHaveCount(0);
    await expect(mailbox(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    await expectNoWriter(t.a);
    expect(await wholeText(t.a)).not.toContain(DRAFT);
    expect(await deviceText(t.a)).not.toContain(DRAFT);
    expect(t.world.rows.filter((r) => r.body === DRAFT)).toEqual([]);
    await mailbox(t.a).click();
    await expect(paper(t.a)).toHaveValue("");
  });
}

/** 기기에 남은 B의 쓰던 글. 이 탭은 A로 안다 */
const TEXT_OF_B = "다른 계정이 이 질문에 쓰던 글";
for (const way of ["press", "forward"] as const) {
  for (const real of ["another_account", "this_account"] as const) {
    test(`text_of_another_account_on_this_device_is_not_shown_and_the_check_decides__${way}__${real}`, async ({
      context,
      seen,
    }) => {
      const t = await openTabs(context, season());
      await openYard(t);
      await skipKeepsake(t.a);
      if (way === "forward") {
        await mailbox(t.a).click();
        await expect(paper(t.a)).toBeEditable();
        await t.a.evaluate(() => history.back());
        await expectNoWriter(t.a);
      }
      t.world.become(B);
      await t.b.goto(YARD);
      await expect(tree(t.b)).toBeVisible();
      await skipKeepsake(t.b);
      await mailbox(t.b).click();
      await paper(t.b).fill(TEXT_OF_B);
      await expect.poll(() => deviceText(t.b)).toContain(TEXT_OF_B);
      await t.b.goto("about:blank");
      await t.a.bringToFront();
      if (real === "this_account") t.world.become(A);
      const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
      if (way === "press") await mailbox(t.a).click();
      else await t.a.evaluate(() => history.forward());
      await check.arrived;
      await letFramesPass(t.a);
      await expectNoWriter(t.a);
      expect(await deviceText(t.a)).toContain(TEXT_OF_B);
      check.release();
      if (real === "another_account") {
        await settle(t.a, t.tracker);
        await letFramesPass(t.a);
        await expect(tree(t.a)).toBeVisible();
        await expectNoWriter(t.a);
        expect(await deviceText(t.a)).toContain(TEXT_OF_B);
      } else {
        await expect(paper(t.a)).toBeEditable();
        await expect(paper(t.a)).toHaveValue("");
        await expect
          .poll(() => deviceText(t.a))
          .not.toContain(TEXT_OF_B);
      }
      expect(seen.writes).toEqual([]);
    });
  }
}
