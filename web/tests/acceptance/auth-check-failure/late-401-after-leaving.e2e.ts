// 떠난 화면의 늦은 401은 그 화면 몫의 이동을 하지 않는다(#612, 계약 web-client-auth.md 2-2 15, 2-3 "401" 줄).
// 15: 화면이 보낸 요청(세션 확인이 아닌 요청도)의 401이 그 화면을 떠난 뒤에 오면, 상태는 로그아웃이 되지만 떠난 화면이 하려던 이동
//     (주소 바꾸기, 시트 열기·닫기)은 하지 않는다. 지금 화면은 자기 규칙대로: 로그인이 필요한 화면이면 웹 첫 주소로 replace,
//     웹 첫 주소면 열린 로그인 시트를 닫지 않는다, 초대 마당이면 13(같은 주소, 로그인 전 모습).
// 순서: 탭 A가 로그인이 필요한 화면을 연다. 세션 확인은 끝나고(200), 그 화면의 불러오기 요청을 서버에 닿기 전에 붙잡는다.
// 탭 B가 로그아웃한다 → A는 계약 11로 "/"에 온다 → A에서 사람이 다음 일을 한다 → 붙잡은 요청을 놓는다(서버는 이미 로그아웃이라 401).
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  backInYard,
  delayRequests,
  endSession,
  logoutRow,
  installSharedApi,
  logoutFromMore,
  meInYard,
  pathname,
  phoneField,
  phoneLogin,
  settle,
  tab,
  trackApi,
  tree,
  type Delayed,
} from "./helpers";
import { clientNavigate, loginByPhone } from "../auth-late-check/helpers";
import {
  nicknameButton,
  nicknameField,
  sheetConfirm,
  waitProfileReady,
} from "../face-change/helpers";
import {
  codeEntryLink,
  codeField,
  enterButton,
} from "../client-reports/helpers";
import { OWNER_NICKNAME, type FakeApi } from "../flow-04/fake-api";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS = [
  { id: "seasons", where: "/seasons" },
  { id: "season_manage", where: "/i/{code}/manage" },
];

/** 탭 B(더보기, 로그인)와, 불러오기 요청을 붙잡은 채 `where`를 연 탭 A. B가 로그아웃하고 A가 "/"에 닿을 때까지 */
async function followedWithHeldRequest(context: BrowserContext, where: string) {
  const api = await installSharedApi(context, {
    loggedIn: true,
    seasons: [{}],
  });
  const b = await context.newPage();
  await b.goto("/more");
  await expect(tab(b, "시즌")).toBeVisible();
  const a = await context.newPage();
  const tracker = trackApi(a);
  const delayed = await delayRequests(a);
  await a.goto(where.replace("{code}", api.season.invite_code));
  await delayed.arrived;
  delayed.stop();
  await logoutFromMore(b);
  await a.bringToFront();
  await expect.poll(() => pathname(a)).toBe("/");
  await expect(phoneLogin(a)).toBeVisible();
  return { api, a, tracker, delayed };
}

/** 붙잡은 요청을 놓고 그 401이 탭에 닿아 이어진 일이 끝날 때까지 */
async function releaseLate401(
  a: Page,
  delayed: Delayed,
  tracker: ReturnType<typeof trackApi>,
) {
  const paths = delayed.paths();
  expect(paths.length).toBeGreaterThan(0);
  const first = paths[0];
  const response = a.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === first && r.request().method() === "GET",
  );
  await delayed.release();
  expect((await response).status()).toBe(401);
  await settle(a, tracker);
}

test.describe("late 401 of a left screen does not move the current screen (contract 15)", () => {
  for (const s of SCREENS) {
    test(`late_401_from_${s.id}_keeps_the_login_sheet_open_on_first_address_with_its_input`, async ({
      context,
    }) => {
      const { a, tracker, delayed } = await followedWithHeldRequest(
        context,
        s.where,
      );
      await phoneLogin(a).click();
      await phoneField(a).pressSequentially("0101234");
      const typed = await phoneField(a).inputValue();
      expect(typed).not.toBe("");
      const mark = tracker.navigations.length;
      await releaseLate401(a, delayed, tracker);
      expect(pathname(a)).toBe("/");
      expect(tracker.navigations.slice(mark).filter((p) => p !== "/")).toEqual(
        [],
      );
      await expect(a.getByRole("dialog")).toHaveCount(1);
      await expect(phoneField(a)).toHaveValue(typed);
    });

    test(`late_401_from_${s.id}_keeps_the_invite_yard_entered_from_first_address`, async ({
      context,
    }) => {
      const { api, a, tracker, delayed } = await followedWithHeldRequest(
        context,
        s.where,
      );
      const yard = `/i/${api.season.invite_code}`;
      await codeEntryLink(a).click();
      await codeField(a).fill(api.season.invite_code);
      await enterButton(a).click();
      await expect(tree(a)).toBeVisible();
      expect(pathname(a)).toBe(yard);
      const mark = tracker.navigations.length;
      await releaseLate401(a, delayed, tracker);
      expect(pathname(a)).toBe(yard);
      expect(tracker.navigations.slice(mark).filter((p) => p !== yard)).toEqual(
        [],
      );
      await expect(tree(a)).toBeVisible();
    });
  }

  /** 탭 A 하나: 불러오기 요청을 붙잡은 채 `where`를 열고, 같은 문서 안에서 `next`로 간다.
   * 간 화면이 로그인한 모습(`loggedInMark`)을 그리고 그 화면의 요청이 모두 끝난 뒤 서버 세션이 끝난다(알림 없음).
   * 주소만 보고 끝내면 간 화면이 스스로 보낸 요청이 401을 받아, 떠난 화면의 늦은 401 전에 로그인 전 모습이 된다(#729, #734).
   */
  async function leftWithHeldRequest(
    page: Page,
    where: string,
    next: (api: FakeApi) => string,
    loggedInMark: (p: Page) => Locator,
  ) {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    const tracker = trackApi(page);
    const delayed = await delayRequests(page);
    await page.goto(where.replace("{code}", api.season.invite_code));
    await delayed.arrived;
    delayed.stop();
    const to = next(api);
    // 같은 문서 안에서 옮겨 간다(앱 안 링크)
    await page.evaluate((href) => {
      const el = document.createElement("a");
      el.href = href;
      el.id = "go-612";
      el.textContent = "go-612";
      (document.querySelector("main") ?? document.body).appendChild(el);
    }, to);
    await page.locator("#go-612").click();
    await expect.poll(() => pathname(page)).toBe(to);
    await expect(loggedInMark(page)).toBeVisible();
    // 붙잡은 요청이 남아 있어 settle(요청이 빌 때까지)은 쓰지 않는다. 남은 요청이 붙잡은 것뿐일 때까지 기다린다
    await expect.poll(() => tracker.inFlight()).toBe(delayed.paths().length);
    endSession(api);
    return { api, tracker, delayed, to };
  }

  test("late_401_from_seasons_after_moving_to_the_invite_yard_keeps_the_yard_address_with_logged_out_look", async ({
    page,
  }) => {
    const { tracker, delayed, to } = await leftWithHeldRequest(
      page,
      "/seasons",
      (api) => `/i/${api.season.invite_code}`,
      meInYard,
    );
    await expect(tree(page)).toBeVisible();
    await expect(meInYard(page)).toBeVisible();
    await releaseLate401(page, delayed, tracker);
    expect(pathname(page)).toBe(to);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(tree(page)).toBeVisible();
    await expect(meInYard(page)).toHaveCount(0);
    await expect(backInYard(page)).toHaveCount(0);
    await expect(phoneLogin(page)).toHaveCount(0);
  });

  test("late_401_from_seasons_after_moving_to_more_replaces_with_web_first_address", async ({
    page,
  }) => {
    const { tracker, delayed } = await leftWithHeldRequest(
      page,
      "/seasons",
      () => "/more",
      logoutRow,
    );
    await expect(logoutRow(page)).toBeVisible();
    await releaseLate401(page, delayed, tracker);
    await expect.poll(() => pathname(page)).toBe("/");
    await expect(phoneLogin(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // replace: 뒤로 가도 더보기 기록이 남아 있지 않다(바꿔 넣음). 앞 기록은 /seasons
    await page.goBack();
    await settle(page, tracker);
    expect(pathname(page)).not.toBe("/more");
  });
});

// 15 × 쓰기(#755): 저장을 누르고 떠난 화면의 401도 로그아웃이다
test.describe("late 401 of a save whose screen was left logs out without moving (contract 15)", () => {
  /** 프로필 수정에서 닉네임 저장을 서버에 닿기 전에 붙잡고, 같은 문서 안에서 `to`로 간다. 그 화면이 로그인한 모습으로 다 그려질 때까지 */
  async function leftWhileSaving(
    page: Page,
    to: (api: FakeApi) => string,
    loggedInMark: (p: Page) => Locator,
  ) {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    const tracker = trackApi(page);
    await page.goto("/more/profile");
    await waitProfileReady(page);
    await settle(page, tracker);
    const save = await delayRequests(
      page,
      (method, path) => method === "PUT" && path === "/me/nickname",
    );
    await nicknameField(page).fill("새이름");
    await nicknameButton(page).click();
    await sheetConfirm(page).click();
    await save.arrived;
    const where = to(api);
    await clientNavigate(page, where, {
      inFlight: () => tracker.inFlight() - 1,
      navigations: tracker.navigations,
    });
    await expect(loggedInMark(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    return { api, tracker, save, where };
  }

  /** 붙잡은 저장이 401을 받고 이어진 일이 끝날 때까지. 돌려주는 값은 그 뒤에 옮겨 간 주소들 */
  async function saveMeets401(
    page: Page,
    { tracker, save }: Awaited<ReturnType<typeof leftWhileSaving>>,
  ): Promise<string[]> {
    const mark = tracker.navigations.length;
    const refused = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/me/nickname" &&
        r.request().method() === "PUT",
    );
    // 옛 세션의 쿠키로 나간 요청이라 서버가 거절한다. 지금 세션이 있어도 같다
    await save.answerAll(401);
    await (await refused).finished();
    await settle(page, tracker);
    return tracker.navigations.slice(mark);
  }

  test("late_401_of_a_nickname_save_after_moving_to_the_invite_yard_logs_out_and_keeps_the_yard", async ({
    page,
  }) => {
    const left = await leftWhileSaving(
      page,
      (api) => `/i/${api.season.invite_code}`,
      meInYard,
    );
    endSession(left.api);
    const moves = await saveMeets401(page, left);
    await expect(meInYard(page)).toHaveCount(0);
    await expect(backInYard(page)).toHaveCount(0);
    await expect(tree(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(phoneLogin(page)).toHaveCount(0);
    expect(pathname(page)).toBe(left.where);
    expect(moves.filter((p) => p !== left.where)).toEqual([]);
  });

  test("late_401_of_a_nickname_save_after_moving_to_more_goes_to_the_web_first_address", async ({
    page,
  }) => {
    const left = await leftWhileSaving(page, () => "/more", logoutRow);
    endSession(left.api);
    const moves = await saveMeets401(page, left);
    await expect.poll(() => pathname(page)).toBe("/");
    await expect(phoneLogin(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(moves.filter((p) => p !== "/")).toEqual([]);
  });

  test("late_401_of_a_nickname_save_sent_before_a_logout_and_a_new_login_does_not_end_the_new_login", async ({
    page,
  }) => {
    const left = await leftWhileSaving(page, () => "/more", logoutRow);
    await logoutFromMore(page);
    await loginByPhone(page);
    await expect(page.locator('main[aria-busy="true"]')).toHaveCount(0);
    const others = {
      inFlight: () => left.tracker.inFlight() - 1,
      navigations: left.tracker.navigations,
    };
    await settle(page, others);
    expect(left.save.paths(), "저장은 아직 답을 기다린다").toHaveLength(1);
    const checks = () =>
      left.api.calls.filter((c) => c.path === "/auth/me").length;
    const before = checks();
    expect(await saveMeets401(page, left)).toEqual([]);
    expect(pathname(page)).toBe("/seasons");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(phoneLogin(page)).toHaveCount(0);
    // 새로고침 없이 간 더보기도 로그인한 모습이다. 세션 확인이 다시 살린 것이 아니다
    await clientNavigate(page, "/more", left.tracker);
    expect(pathname(page)).toBe("/more");
    await expect(logoutRow(page)).toBeVisible();
    await expect(
      page.getByText(OWNER_NICKNAME, { exact: true }).first(),
    ).toBeVisible();
    expect(checks()).toBe(before);
  });
});
