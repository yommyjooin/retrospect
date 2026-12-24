// 혼자 시즌 마당을 열어 둔 채·여는 중에 로그인이 바뀔 때(#754 "일어난 일" 8·10–13, 문장 14–18. Q1-754a A).
import { expect, test } from "@playwright/test";
import { skipButton } from "../flow-03-reveal/helpers";
import { phoneLogin, settle } from "../auth-late-check/helpers";
import { draftKeys } from "../auth-check-failure/helpers";
import {
  A,
  B,
  LEAVE,
  LEFT,
  LOGGED_IN,
  SEASONS,
  SEEN,
  SEND,
  SUMMARY,
  TITLE_OR_QUESTION,
  YARD,
  closeAll,
  closeWriter,
  endSessionOnServer,
  expectLinkError,
  expectSameAsFreshOpen,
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
  toast,
  tree,
  watch,
  write,
  type Tabs,
  type WorldOptions,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEW = "혼자 시즌에 쓴 글";
const mine = { q: 0, by: A, body: "혼자 남긴 답" };
const ENTRY = { "초대 입구": SEND };

async function openSolo(t: Tabs): Promise<void> {
  await openMore(t);
  await t.a.bringToFront();
  await openYard(t);
  await expect(manage(t.a)).toBeVisible();
}
const solo = (o: WorldOptions = {}): WorldOptions => ({
  loggedIn: A,
  visibility: "private",
  answers: [mine],
  seen: [A],
  ...o,
});

for (const revealed of [false, true]) {
  const when = revealed ? "after_reveal" : "before_reveal";

  test(`s14_only_me_yard_becomes_the_link_error_on_the_same_address_after_logout_elsewhere__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, solo({ revealed }));
    const seen = await watch(t.a, ENTRY, { fromStart: true });
    await openSolo(t);
    await openSheet(t.a);
    await logoutElsewhere(t);
    await expectLinkError(t);
    expect(seen()).toEqual([]);
  });

  test(`s15_only_me_yard_after_logout_and_login_elsewhere_looks_like_a_fresh_open__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, solo({ revealed }));
    const seen = await watch(t.a, ENTRY, { fromStart: true });
    await openSolo(t);
    await logoutElsewhere(t);
    await expect(linkError(t.a)).toBeVisible();
    await loginElsewhere(t, A);
    await expect(tree(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    const fresh = await expectSameAsFreshOpen(t);
    expect(fresh.head).toContain("관리");
    expect(fresh.people).toContain("혼자 쓰는 시즌이에요.");
    expect(seen()).toEqual([]);
  });

  test(`s16_only_me_yard_stays_the_link_error_when_another_account_logs_in_elsewhere__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, solo({ revealed }));
    await openSolo(t);
    await logoutElsewhere(t);
    await expect(linkError(t.a)).toBeVisible();
    const seen = await watch(t.a, {
      "시즌 이름·질문": TITLE_OR_QUESTION,
      ...ENTRY,
    });
    await loginElsewhere(t, B);
    await settle(t.a, t.tracker);
    await expectLinkError(t);
    expect(seen()).toEqual([]);
  });
}

test("s15_login_elsewhere_from_the_link_error_is_an_entry_and_opens_the_unseen_reveal", async ({
  context,
}) => {
  // 13줄: 링크 오류 화면에서 마당으로 바뀐 것은 진입이다. 공개 전에 연 마당이라 연출을 아직 안 봤다
  const t = await openTabs(context, solo({ revealed: true, seen: [] }));
  // 들어올 때의 연출이 "봄"으로 남지 않게 본 기록이 실패한다
  t.world.special.set(SEEN, () => ({
    status: 503,
    body: { error: "unavailable" },
  }));
  await openMore(t);
  await t.a.bringToFront();
  await t.a.goto(YARD);
  await expect(skipButton(t.a)).toBeVisible();
  await logoutElsewhere(t);
  await expect(linkError(t.a)).toBeVisible();
  await loginElsewhere(t, A);
  await expect(skipButton(t.a)).toBeVisible();
});

for (const [name, key] of [
  ["my_seasons", SEASONS],
  ["summary", SUMMARY],
] as const) {
  test(`s17_only_me_season_being_opened_never_shows_its_name_or_questions_to_another_account__${name}_late`, async ({
    context,
  }) => {
    const t = await openTabs(context, solo());
    const seen = await watch(
      t.a,
      { "시즌 이름·질문": TITLE_OR_QUESTION, ...ENTRY },
      { fromStart: true },
    );
    await openMore(t);
    await t.a.bringToFront();
    // 다른 탭(더보기)은 이 두 요청을 보내지 않는다
    let opening = true;
    const held = t.world.hold(
      key,
      () => opening && t.world.account?.id === A.id,
    );
    await t.a.goto(YARD);
    await expect.poll(held.count).toBeGreaterThan(0);
    opening = false;
    await logoutElsewhere(t);
    await loginElsewhere(t, B);
    held.release();
    await expectLinkError(t);
    expect(seen()).toEqual([]);
  });
}

// 규칙 2: 앞 계정의 응답을 기다리지 않고 바로 지금 계정으로 다시 부른다(PM 2026-12-25)
for (const [name, key] of [
  ["my_seasons", SEASONS],
  ["summary", SUMMARY],
] as const) {
  test(`opening_only_me_season_turns_into_the_link_error_without_waiting_for_the_previous_account__${name}_held`, async ({
    context,
  }) => {
    const t = await openTabs(context, solo());
    await openMore(t);
    await t.a.bringToFront();
    let opening = true;
    const held = t.world.hold(
      key,
      () => opening && t.world.account?.id === A.id,
    );
    await t.a.goto(YARD);
    await expect.poll(held.count).toBeGreaterThan(0);
    opening = false;
    await logoutElsewhere(t);
    await loginElsewhere(t, B);
    // 앞 계정의 응답은 아직 붙잡혀 있다
    await expect(linkError(t.a)).toBeVisible();
    const seen = await watch(t.a, { "시즌 이름·질문": TITLE_OR_QUESTION });
    held.release();
    await expectLinkError(t);
    expect(seen()).toEqual([]);
  });
}

/** 혼자 시즌에서 쓰는 사이 서버의 세션이 끝났다. "남기기"의 401로 로그인 시트가 열린다 */
async function leave401(t: Tabs): Promise<void> {
  await openSolo(t);
  await write(t.a, 1, NEW);
  await expect.poll(() => draftKeys(t.a)).toHaveLength(1);
  endSessionOnServer(t);
  await leaveButton(t.a).click();
  await expect(phoneLogin(t.a)).toBeVisible();
  expect(t.world.sent(LEAVE)).toBe(1);
}

for (const revealed of [false, true]) {
  const when = revealed ? "after_reveal" : "before_reveal";
  test(`s18_only_me_leave_401_then_the_same_account_leaves_without_invite_entry__${when}`, async ({
    context,
  }) => {
    const t = await openTabs(context, solo({ revealed }));
    const seen = await watch(t.a, ENTRY, { fromStart: true });
    await leave401(t);
    await expect(paper(t.a)).toHaveValue(NEW);
    await loginHere(t, A);
    await expect(toast(t.a, LEFT)).toBeVisible();
    expect(t.world.sent(LEAVE)).toBe(2);
    expect(
      t.world.rows.filter((r) => r.body === NEW).map((r) => r.by.id),
    ).toEqual([A.id]);
    await settle(t.a, t.tracker);
    await closeAll(t.a);
    const fresh = await expectSameAsFreshOpen(t);
    expect(fresh.head).toContain("관리");
    expect(seen()).toEqual([]);
  });
}

test("s18_only_me_leave_401_then_another_account_sends_nothing_and_gets_the_link_error", async ({
  context,
}) => {
  const t = await openTabs(context, solo());
  const seen = await watch(t.a, ENTRY, { fromStart: true });
  await leave401(t);
  await loginHere(t, B);
  await expect(toast(t.a, LOGGED_IN)).toBeVisible();
  await expectLinkError(t);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(await draftKeys(t.a)).toEqual([]);
  expect(seen()).toEqual([]);
});

test("row15_only_me_leave_401_then_another_account_logs_in_elsewhere_erases_the_text_and_shows_the_link_error", async ({
  context,
}) => {
  const t = await openTabs(context, solo());
  await leave401(t);
  const seen = await watch(t.a, { ...ENTRY, 토스트: only(LOGGED_IN) });
  await loginElsewhere(t, B);
  await expectLinkError(t);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(await draftKeys(t.a)).toEqual([]);
  expect(seen()).toEqual([]);
});

test("row10_only_me_leave_401_then_closing_the_writer_without_login_shows_the_link_error", async ({
  context,
}) => {
  const t = await openTabs(context, solo());
  await leave401(t);
  await t.a
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "닫기", exact: true })
    .click();
  await expect(phoneLogin(t.a)).toHaveCount(0);
  await expect(paper(t.a)).toHaveValue(NEW);
  await closeWriter(t.a).click();
  await expectLinkError(t);
  expect(t.world.sent(LEAVE)).toBe(1);
});
