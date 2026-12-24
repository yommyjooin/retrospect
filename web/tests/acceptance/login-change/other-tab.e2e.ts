// 다른 탭에서 로그인·로그아웃할 때의 시트, 쓰던 글, 연출(#754 "일어난 일" 6·7, 문장 6–8·19. Q1-754b A).
import { expect, test } from "@playwright/test";
import { skipButton } from "../flow-03-reveal/helpers";
import { loginButton } from "../read-sheet-login/helpers";
import { phoneLogin, settle } from "../auth-late-check/helpers";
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
