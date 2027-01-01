// 세션 확인 중에 마당 "남기기"를 누르면 로그인 시트를 바로 열지 않고 도는 확인을 기다린다(#626).
// 명세: flows 01-entry 1-C "세션 확인 중 × 로그인이 필요한 동작 (#626, 12-21)" 표 줄 모두, 03-answer "빈 상태, 로딩, 오류" 표
// "세션 확인 중(0-10)에 '남기기'를 누름" 줄, web-client-auth.md 2-2 12 같은 줄.
// - 누름: 쓰던 글을 기기에 바로 저장, 도는 확인을 기다림(새 GET /auth/me 없음), 로그인 시트·닉네임 짓기 없음, 글 그대로.
// - 다시 누름: 아무 일 없음(확인 하나, 남기기 요청 많아야 하나).
// - 결과: 로그인함 × 닉네임 있음 → 시트 없이 남김, 닉네임 짓기 전 → 닉네임 짓기, 401 → 로그인 시트(글 그대로),
//   확인 실패(끊김·5xx·그 확인의 20초) → 띠 "남기지 못했어요. 다시 남겨 주세요.", 다시 확인을 더 보내지 않음.
// - 띠 뒤 다시 누름 → 시트 전에 다시 확인(12-20 #609).
// - 기다리는 동안 다른 탭 로그아웃 → 남기지 않음, 시트 없음, 글쓰기 닫힘, 쓰던 글 지움. 다른 탭 로그인 → 그 새 확인을 기다림.
// - 기다리는 동안 글쓰기를 닫음 → 결과로 시트·닉네임 짓기·남기기 없음, 글은 기기에 남음.
// - 바꾸지 않는 것: 확인 실패는 로그아웃이 아니다(쓰던 글 그대로, 다른 탭 로그아웃 없음).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  LEAVE_FAILED,
  answerPosts,
  closeWriter,
  draftKeys,
  expectDraftHolds,
  holdChecks,
  installSharedApi,
  leaveButton,
  leaveWithName,
  loginInTab,
  logoutFromMore,
  meInYard,
  OWNER_NICKNAME,
  paper,
  pathname,
  pendingYard,
  phoneLogin,
  serveLeaveAnswer,
  settle,
  trackApi,
  tree,
  writeAnswer,
  type PendingYard,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "확인을 기다리는 동안 쓴 글";

/** "남기기"를 누르고, 쓰던 글이 기기에 저장될 때까지(누름이 처리된 표지) */
async function pressLeave(y: PendingYard): Promise<void> {
  await leaveButton(y.a).click();
  await expectDraftHolds(y.a, BODY);
}

/** 누른 "남기기"의 기다리는 모양(03 #454 W-454a) */
const busyLeave = (p: Page) =>
  p.getByRole("button", { name: "남기는 중…", exact: true });

/** 기다리는 동안의 모습: 시트·닉네임 짓기·남기기 요청 없음, 새 확인 없음, 글 그대로 */
async function expectWaiting(y: PendingYard, checks: number): Promise<void> {
  await expect(phoneLogin(y.a), "로그인 시트 없음").toHaveCount(0);
  await expect(leaveWithName(y.a), "닉네임 짓기 없음").toHaveCount(0);
  await expect(paper(y.a)).toHaveValue(BODY);
  expect(answerPosts(y.api), "남기기 요청 없음").toHaveLength(0);
  expect(y.checks.count(), "도는 확인을 기다린다(새 GET /auth/me 없음)").toBe(
    checks,
  );
  expect(pathname(y.a)).toBe(y.yard);
}

test.describe("leave while the session check is running (flows 1-C #626)", () => {
  test("leave_while_checking_opens_no_login_sheet_keeps_the_text_and_sends_no_new_check", async ({
    context,
  }) => {
    const y = await pendingYard(context);
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    await expectWaiting(y, 2);
    // 12-26 #454 acceptance-change: 기다리는 동안에도 보내는 중과 같은 글이다. 앞 판은 "남기기" 그대로
    await expect(busyLeave(y.a)).toBeVisible();
  });

  test("leave_while_checking_leaves_exactly_once_without_login_sheet_when_the_check_is_logged_in", async ({
    context,
  }) => {
    const y = await pendingYard(context);
    const tracker = trackApi(y.a);
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    await expectWaiting(y, 2);
    await y.checks.answer(1, "server");
    await expect
      .poll(() => answerPosts(y.api).length, { message: "남기기 요청" })
      .toBe(1);
    await settle(y.a, tracker);
    expect(answerPosts(y.api)).toHaveLength(1);
    expect(answerPosts(y.api)[0]?.body).toMatchObject({ body: BODY });
    await expect(phoneLogin(y.a)).toHaveCount(0);
    expect(y.checks.count()).toBe(2);
  });

  test("leave_while_checking_opens_nickname_step_without_login_sheet_when_logged_in_without_nickname", async ({
    context,
  }) => {
    const y = await pendingYard(context, { nickname: null });
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    await expectWaiting(y, 2);
    await y.checks.answer(1, "server");
    await expect(leaveWithName(y.a)).toBeVisible();
    await expect(phoneLogin(y.a)).toHaveCount(0);
    expect(answerPosts(y.api)).toHaveLength(0);
  });

  test("leave_while_checking_opens_login_sheet_with_the_text_kept_when_the_check_is_401", async ({
    context,
  }) => {
    const y = await pendingYard(context);
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    await expectWaiting(y, 2);
    await y.checks.answer(1, 401);
    await expect(phoneLogin(y.a)).toBeVisible();
    await expect(paper(y.a)).toHaveValue(BODY);
    expect(answerPosts(y.api)).toHaveLength(0);
  });

  const FAILS = [
    { id: "cut", how: "cut" as const },
    { id: "server_error", how: 503 as const },
    { id: "not_ended_in_20s", how: undefined },
  ];
  for (const f of FAILS) {
    test(`leave_while_checking_shows_the_leave_failed_band_without_sheet_or_new_check_when_the_check_${f.id}`, async ({
      context,
    }) => {
      const y = await pendingYard(context, { clock: f.how === undefined });
      await writeAnswer(y.a, BODY);
      // 확인이 시작한 뒤 10초가 지나서 누른다. 누를 때 확인은 아직 돈다
      if (f.how === undefined) await y.a.clock.fastForward(10_000);
      await pressLeave(y);
      await expectWaiting(y, 2);
      await expect(y.a.getByText(LEAVE_FAILED)).toHaveCount(0);
      if (f.how === undefined) {
        // 확인이 시작한 때부터 20초다. 누른 때부터 새 20초를 재면 띠가 아직 없다
        await y.a.clock.fastForward(10_000);
      } else await y.checks.answer(1, f.how);
      await expect(y.a.getByText(LEAVE_FAILED).first()).toBeVisible();
      await expect(phoneLogin(y.a)).toHaveCount(0);
      await expect(leaveWithName(y.a)).toHaveCount(0);
      await expect(paper(y.a)).toHaveValue(BODY);
      expect(answerPosts(y.api)).toHaveLength(0);
      expect(y.checks.count(), "다시 확인을 한 번 더 보내지 않는다").toBe(2);
      // 확인 실패는 로그아웃이 아니다: 쓰던 글이 남고, 다른 탭에 로그아웃을 알리지 않는다
      await expectDraftHolds(y.a, BODY);
      await y.b.bringToFront();
      expect(pathname(y.b)).not.toBe("/");
      await expect(phoneLogin(y.b)).toHaveCount(0);
    });
  }

  test("leave_again_after_the_failed_band_rechecks_before_any_sheet_and_leaves_when_logged_in", async ({
    context,
  }) => {
    const y = await pendingYard(context);
    const tracker = trackApi(y.a);
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    await y.checks.answer(1, "cut");
    await expect(y.a.getByText(LEAVE_FAILED).first()).toBeVisible();
    y.checks.stop();
    await leaveButton(y.a).click();
    await expect
      .poll(y.checks.count, { message: "시트 전에 다시 확인" })
      .toBe(3);
    await expect.poll(() => answerPosts(y.api).length).toBe(1);
    await settle(y.a, tracker);
    await expect(phoneLogin(y.a)).toHaveCount(0);
    expect(answerPosts(y.api)).toHaveLength(1);
  });

  test("pressing_leave_many_times_while_checking_sends_no_new_check_and_at_most_one_leave", async ({
    context,
  }) => {
    const y = await pendingYard(context);
    const tracker = trackApi(y.a);
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    for (let i = 0; i < 4; i += 1) await busyLeave(y.a).click({ force: true });
    await expectWaiting(y, 2);
    await y.checks.answer(1, "server");
    await expect.poll(() => answerPosts(y.api).length).toBe(1);
    await settle(y.a, tracker);
    expect(answerPosts(y.api)).toHaveLength(1);
    expect(y.checks.count()).toBe(2);
    await expect(phoneLogin(y.a)).toHaveCount(0);
  });

  test("other_tab_logout_while_waiting_leaves_nothing_opens_no_sheet_closes_the_writer_and_clears_drafts", async ({
    context,
  }) => {
    const y = await pendingYard(context);
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    await expectWaiting(y, 2);
    await logoutFromMore(y.b);
    await y.a.bringToFront();
    await expect(paper(y.a), "글쓰기 닫힘").toHaveCount(0);
    await expect
      .poll(() => draftKeys(y.a), { message: "쓰던 글 지움" })
      .toEqual([]);
    // 늦게 온 확인 결과는 버린다
    const tracker = trackApi(y.a);
    await y.checks.answer(1, "server");
    await settle(y.a, tracker);
    await expect(phoneLogin(y.a)).toHaveCount(0);
    await expect(leaveWithName(y.a)).toHaveCount(0);
    await expect(paper(y.a)).toHaveCount(0);
    expect(answerPosts(y.api)).toHaveLength(0);
    expect(await draftKeys(y.a)).toEqual([]);
  });

  test("other_tab_login_while_waiting_waits_for_that_new_check_and_leaves_without_sheet", async ({
    context,
  }) => {
    // 탭 C: B가 로그인하기 전에 웹 첫 주소에서 인증번호 칸까지 가 둔다. C의 확인은 붙잡아 C가 그 화면에 남게 한다
    let c!: Page;
    const y = await pendingYard(context, {
      before: async () => {
        c = await context.newPage();
        await c.goto("/");
        await expect(phoneLogin(c)).toBeVisible();
        await phoneLogin(c).click();
        await c.getByLabel("휴대폰 번호", { exact: true }).fill("01012345678");
        await c.getByRole("button", { name: /^인증번호 받기/ }).click();
        await expect(
          c.locator('input[autocomplete="one-time-code"]'),
        ).toBeVisible();
        await holdChecks(c);
      },
    });
    const tracker = trackApi(y.a);
    await writeAnswer(y.a, BODY);
    await pressLeave(y);
    await expectWaiting(y, 2);
    // C가 로그인을 마친다 → A는 다른 탭 로그인 알림으로 새 확인을 보낸다(셋째)
    await c.bringToFront();
    await c.locator('input[autocomplete="one-time-code"]').fill("123456");
    await y.a.bringToFront();
    await expect
      .poll(y.checks.count, { message: "다른 탭 로그인이 보낸 새 확인" })
      .toBe(3);
    expect(answerPosts(y.api)).toHaveLength(0);
    await expect(phoneLogin(y.a)).toHaveCount(0);
    await y.checks.answer(1, "server");
    await y.checks.answer(2, "server");
    await expect.poll(() => answerPosts(y.api).length).toBe(1);
    await settle(y.a, tracker);
    expect(answerPosts(y.api)).toHaveLength(1);
    await expect(phoneLogin(y.a)).toHaveCount(0);
  });

  for (const how of ["server", 401] as const) {
    test(`closing_the_writer_while_waiting_opens_nothing_and_leaves_nothing_after_check_${how === 401 ? "401" : "logged_in"}_and_keeps_the_draft`, async ({
      context,
    }) => {
      const y = await pendingYard(context);
      await writeAnswer(y.a, BODY);
      await pressLeave(y);
      await expectWaiting(y, 2);
      await closeWriter(y.a).click();
      await expect(paper(y.a)).toHaveCount(0);
      const tracker = trackApi(y.a);
      await y.checks.answer(1, how);
      await settle(y.a, tracker);
      await expect(phoneLogin(y.a)).toHaveCount(0);
      await expect(leaveWithName(y.a)).toHaveCount(0);
      expect(answerPosts(y.api)).toHaveLength(0);
      await expectDraftHolds(y.a, BODY);
    });
  }
});

test.describe("logged-out look with the other-tab-login recheck running (flows 1-C #626 wide row 1)", () => {
  /** 로그인 전 모습의 마당(확인 401로 끝남)에서 글을 쓴 뒤 B가 로그인한다. A의 다시 확인(0번)이 붙잡혀 있다 */
  async function loggedOutLookWithRecheck(
    context: BrowserContext,
  ): Promise<PendingYard> {
    const api = await installSharedApi(context, {
      loggedIn: false,
      nickname: OWNER_NICKNAME,
      isNewUser: false,
      seasons: [{}],
    });
    serveLeaveAnswer(api);
    const b = await context.newPage();
    await b.goto("/");
    await expect(phoneLogin(b)).toBeVisible();
    const a = await context.newPage();
    const yard = `/i/${api.season.invite_code}`;
    await a.goto(yard);
    await expect(tree(a)).toBeVisible();
    await expect(meInYard(a)).toHaveCount(0);
    await writeAnswer(a, BODY);
    const checks = await holdChecks(a);
    await loginInTab(b, api);
    await a.bringToFront();
    await expect
      .poll(checks.count, { message: "다른 탭 로그인 알림의 다시 확인" })
      .toBe(1);
    return { api, a, b, yard, checks };
  }

  test("logged_out_look_leave_during_other_tab_login_recheck_waits_then_leaves_once_without_sheet", async ({
    context,
  }) => {
    const y = await loggedOutLookWithRecheck(context);
    const tracker = trackApi(y.a);
    await pressLeave(y);
    await expectWaiting(y, 1);
    await y.checks.answer(0, "server");
    await expect.poll(() => answerPosts(y.api).length).toBe(1);
    await settle(y.a, tracker);
    expect(answerPosts(y.api)).toHaveLength(1);
    await expect(phoneLogin(y.a)).toHaveCount(0);
    expect(y.checks.count()).toBe(1);
  });

  test("logged_out_look_leave_during_other_tab_login_recheck_opens_login_sheet_when_it_is_401", async ({
    context,
  }) => {
    const y = await loggedOutLookWithRecheck(context);
    await pressLeave(y);
    await expectWaiting(y, 1);
    await y.checks.answer(0, 401);
    await expect(phoneLogin(y.a)).toBeVisible();
    await expect(paper(y.a)).toHaveValue(BODY);
    expect(answerPosts(y.api)).toHaveLength(0);
  });

  test("logged_out_look_leave_during_other_tab_login_recheck_shows_the_band_when_it_is_cut", async ({
    context,
  }) => {
    const y = await loggedOutLookWithRecheck(context);
    await pressLeave(y);
    await expectWaiting(y, 1);
    await y.checks.answer(0, "cut");
    await expect(y.a.getByText(LEAVE_FAILED).first()).toBeVisible();
    await expect(phoneLogin(y.a)).toHaveCount(0);
    await expect(paper(y.a)).toHaveValue(BODY);
    expect(y.checks.count()).toBe(1);
    expect(answerPosts(y.api)).toHaveLength(0);
  });
});
