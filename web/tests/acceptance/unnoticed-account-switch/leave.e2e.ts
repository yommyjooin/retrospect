// A가 쓴 새 답을, 쿠키가 B의 것으로 바뀐 것을 모르는 탭에서 "남기기"로 보낸다(#755, login-change-754.md Q1-754c 기준 ①).
import { expect, test } from "@playwright/test";
import { localStorageText } from "../auth-check-failure/helpers";
import { settle } from "../auth-late-check/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  A,
  B,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  backArrow,
  leaveButton,
  loginElsewhere,
  logoutElsewhere,
  openMore,
  openTabs,
  openYard,
  paper,
  skipKeepsake,
  toast,
  write,
  type Tabs,
  type WorldOptions,
} from "../login-change/helpers";
import { switchUnnoticed } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "앞 계정이 쓴 글이다";
const season: WorldOptions = {
  loggedIn: A,
  owner: HOST,
  answers: [
    { q: 0, by: FRIEND, body: "친구가 남긴 답" },
    { q: 0, by: A, body: "앞 계정이 남긴 답" },
    { q: 2, by: B, body: "다른 계정이 남긴 답" },
  ],
};
const authorsOf = (t: Tabs, body: string) =>
  t.world.rows.filter((r) => r.body === body).map((r) => r.by.id);

for (const order of [
  "notice_lost",
  "notice_not_sent_yet",
  "recheck_running",
] as const) {
  test(`text_of_the_previous_account_is_not_left_as_the_answer_of_another_account__${order}`, async ({
    context,
  }) => {
    const t = await openTabs(context, season);
    await openYard(t);
    await skipKeepsake(t.a);
    await write(t.a, 1, BODY);
    await expect.poll(() => localStorageText(t.a)).toContain(BODY);
    const finish = await switchUnnoticed(t, B, order);
    await leaveButton(t.a).click();
    await letFramesPass(t.a);
    await finish();
    expect(authorsOf(t, BODY)).toEqual([]);
  });
}

for (const order of ["notice_not_sent_yet", "recheck_running"] as const) {
  test(`text_is_left_once_when_the_same_account_logged_in_again_elsewhere__${order}`, async ({
    context,
  }) => {
    const t = await openTabs(context, season);
    await openYard(t);
    await skipKeepsake(t.a);
    await write(t.a, 1, BODY);
    await expect.poll(() => localStorageText(t.a)).toContain(BODY);
    const finish = await switchUnnoticed(t, A, order);
    await leaveButton(t.a).click();
    await letFramesPass(t.a);
    await finish();
    await expect.poll(() => authorsOf(t, BODY)).toEqual([A.id]);
  });
}

test("text_of_the_previous_account_is_not_left_when_both_notices_arrived", async ({
  context,
}) => {
  const t = await openTabs(context, season);
  await openMore(t);
  await t.a.bringToFront();
  await openYard(t);
  await write(t.a, 1, BODY);
  await expect.poll(() => localStorageText(t.a)).toContain(BODY);
  await logoutElsewhere(t);
  await loginElsewhere(t, B);
  await expect(backArrow(t.a)).toHaveCount(1);
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toHaveCount(0);
  expect(await localStorageText(t.a)).not.toContain(BODY);
  expect(t.world.sent(LEAVE)).toBe(0);
});

test("text_written_before_any_login_is_left_once_by_the_account_that_logged_in_elsewhere", async ({
  context,
}) => {
  const t = await openTabs(context, { ...season, loggedIn: null });
  await openYard(t);
  await write(t.a, 1, BODY);
  await expect.poll(() => localStorageText(t.a)).toContain(BODY);
  await loginElsewhere(t, B);
  await expect(backArrow(t.a)).toHaveCount(1);
  await settle(t.a, t.tracker);
  await skipKeepsake(t.a);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, BODY)).toEqual([B.id]);
  expect(t.world.sent(LEAVE)).toBe(1);
});
