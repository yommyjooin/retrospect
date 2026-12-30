// 세션 확인 실패는 로그아웃이 아니다(#609, 계약 web-client-auth.md 2-2 12, 2-3 "세션 확인 실패" 줄).
// 12: 세션 확인(GET /auth/me → GET /me/profile)의 끝은 셋이다. 401 = 로그아웃(out). 확인 실패(응답 없음·5xx·20초) = out이 아님.
//     로그인이 필요한 화면은 웹 첫 주소로 가지 않고 자기 오류 상태(한 줄 + "다시 시도하기")를 보인다. 시즌 만들기도 만들기용 로그인 시트를 열지 않는다.
//     웹 첫 주소("/")는 실패를 받으면 20초를 기다리지 않고 바로 웹 첫 주소 화면을 그린다(flows 01-entry 1-C 분기표 "세션 확인 실패" 줄, 277행).
//     "다시 시도하기"는 세션 확인부터 다시 한다: 로그인함 → 그 화면을 불러온다, 401 → 웹 첫 주소, 다시 실패 → 같은 오류 상태.
//     확인 실패는 쓰던 글을 지우지 않는다.
// 화면별 오류 상태: flows 01-entry 1-C "세션 확인 실패 × 화면" 표(14절 목록 받기 실패, 11절 다이어리 처음 불러오기 실패, 12절 Q12-609a,
// 10절 Q10-609b, 시즌 관리는 1-3 연결 끊김 화면).
import { expect, test, type Page } from "@playwright/test";
import {
  NOW,
  OWNER_NICKNAME,
  YARD_LOAD_FAILED,
  draftKeys,
  expectFirstAddress,
  failNext,
  hang,
  installSharedApi,
  logoutRow,
  pathname,
  phoneLogin,
  retry,
  serveEmptyDiary,
  settle,
  trackApi,
  type FailMode,
} from "./helpers";
import type { FakeApi } from "../flow-04/fake-api";
import { CARD_NAMES, STEP1, setCard, stepHeading } from "../flow-04/helpers";
import { seedLoginMark } from "../login-mark";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OTHER = encodeURIComponent("다른이");

interface Screen {
  id: string;
  where: string;
  /** 불러온 화면의 표지(다시 시도 → 200 뒤) */
  loaded?: (p: Page, api: FakeApi) => Promise<void>;
  /** 오류 상태에서 그리지 않는 것 */
  errorExtra?: (p: Page) => Promise<void>;
}

const SCREENS: Screen[] = [
  {
    id: "seasons",
    where: "/seasons",
    loaded: async (p, api) => {
      await expect(
        p.getByText(api.season.title, { exact: true }).first(),
      ).toBeVisible();
    },
  },
  {
    id: "diary",
    where: "/diary",
    loaded: async (p, api) => {
      await expect
        .poll(() => api.callsTo("GET /me/diary").length)
        .toBeGreaterThan(0);
    },
  },
  {
    id: "more",
    where: "/more",
    loaded: async (p) => {
      await expect(logoutRow(p)).toBeVisible();
      await expect(
        p.getByText(OWNER_NICKNAME, { exact: true }).first(),
      ).toBeVisible();
    },
    // Q12-609a A: 항목(프로필, 연결된 로그인, 로그아웃, 계정 삭제)을 그리지 않는다
    errorExtra: async (p) => {
      await expect(logoutRow(p)).toHaveCount(0);
      await expect(p.getByText(OWNER_NICKNAME, { exact: true })).toHaveCount(0);
    },
  },
  {
    id: "seasons_new",
    where: "/seasons/new",
    // 1단계가 다 그려짐: 단계 제목과 세트 카드 radio(flows 10 1단계). #731(12-21 "테마 칸은 없애고")로 1단계에 글 칸이 없다
    loaded: async (p) => {
      await expect(stepHeading(p, STEP1)).toBeVisible();
      for (const name of CARD_NAMES) await expect(setCard(p, name)).toBeVisible();
    },
  },
  { id: "diary_season", where: "/diary/{seasonId}" },
  { id: "azit", where: "/azit" },
  { id: "other_azit", where: `/azit/${OTHER}` },
  {
    id: "season_manage",
    where: "/i/{code}/manage",
    errorExtra: async (p) => {
      await expect(
        p.getByText(YARD_LOAD_FAILED, { exact: true }).first(),
      ).toBeVisible();
    },
  },
];

const RETRY_SCREENS = SCREENS.filter((s) => s.loaded);

const MODES: FailMode[] = ["cut", "503"];

function at(where: string, api: FakeApi): string {
  return where
    .replace("{seasonId}", api.season.id)
    .replace("{code}", api.season.invite_code);
}

/** 로그인한 브라우저에서 `where`를 연다. 첫 세션 확인의 GET /auth/me는 `mode`로 실패한다 */
async function openWithFailedCheck(
  page: Page,
  where: string,
  mode: FailMode,
  times = 1,
) {
  const api = await installSharedApi(page.context(), {
    loggedIn: true,
    seasons: [{}],
  });
  serveEmptyDiary(api);
  const tracker = trackApi(page);
  const fail = await failNext(page, "/auth/me", mode, times);
  const path = at(where, api);
  await page.goto(path);
  await expect.poll(() => fail.failed()).toBe(1);
  return { api, tracker, path, fail };
}

/** 로그인이 필요한 화면의 세션 확인 실패: 주소 그대로, "다시 시도하기", 웹 첫 주소·로그인 시트 없음 */
async function expectErrorStateHere(
  page: Page,
  path: string,
  tracker: ReturnType<typeof trackApi>,
  s?: Screen,
) {
  await expect(retry(page).first()).toBeVisible();
  await settle(page, tracker);
  expect(pathname(page)).toBe(path);
  expect(tracker.navigations.filter((p) => p === "/")).toEqual([]);
  await expect(phoneLogin(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  if (s?.errorExtra) await s.errorExtra(page);
}

test.describe("check failure is not logout on login-required screens (contract 12)", () => {
  for (const s of SCREENS) {
    for (const mode of MODES) {
      test(`${s.id}_check_${mode === "cut" ? "cut" : "server_error"}_shows_its_error_state_and_stays_on_its_address`, async ({
        page,
      }) => {
        const { tracker, path } = await openWithFailedCheck(
          page,
          s.where,
          mode,
        );
        await expectErrorStateHere(page, path, tracker, s);
      });
    }
  }

  test("seasons_profile_read_server_error_in_check_shows_error_state_and_stays", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    const tracker = trackApi(page);
    const fail = await failNext(page, "/me/profile", "503");
    await page.goto("/seasons");
    await expect.poll(() => fail.failed()).toBe(1);
    await expectErrorStateHere(page, "/seasons", tracker);
    expect(api.loggedIn).toBe(true);
  });

  test("seasons_check_not_ended_in_20s_shows_error_state_at_20s_and_not_before", async ({
    page,
  }) => {
    await installSharedApi(page.context(), { loggedIn: true, seasons: [{}] });
    const tracker = trackApi(page);
    await page.clock.install({ time: NOW });
    const h = await hang(page, "/auth/me");
    await page.goto("/seasons");
    await h.arrived;
    await page.clock.runFor(19_000);
    await expect(retry(page)).toHaveCount(0);
    await expect(phoneLogin(page)).toHaveCount(0);
    expect(pathname(page)).toBe("/seasons");
    await page.clock.runFor(1_000);
    await expect(retry(page).first()).toBeVisible();
    expect(pathname(page)).toBe("/seasons");
    expect(tracker.navigations.filter((p) => p === "/")).toEqual([]);
    await expect(phoneLogin(page)).toHaveCount(0);
    await h.release();
  });

  test("more_check_not_ended_in_20s_shows_error_state_without_logout_row", async ({
    page,
  }) => {
    await installSharedApi(page.context(), { loggedIn: true, seasons: [{}] });
    await page.clock.install({ time: NOW });
    const h = await hang(page, "/auth/me");
    await page.goto("/more");
    await h.arrived;
    await page.clock.runFor(20_000);
    await expect(retry(page).first()).toBeVisible();
    expect(pathname(page)).toBe("/more");
    await expect(phoneLogin(page)).toHaveCount(0);
    await expect(logoutRow(page)).toHaveCount(0);
    await h.release();
  });

  test("check_failure_keeps_drafts_on_the_device", async ({ page }) => {
    const key = "draft:7K3MQ9TD:0b8f3c2e-6a1d-4f5e-9c7b-2d4e6f8a0b1c";
    await page.context().addInitScript((k) => {
      if (sessionStorage.getItem("seeded-609") === null) {
        sessionStorage.setItem("seeded-609", "1");
        localStorage.setItem(
          k,
          JSON.stringify({
            v: 1,
            body: "올해는 뜨개질을 배웠다",
            updatedAt: new Date().toISOString(),
            ownerUserId: null,
            baseAnswerId: null,
          }),
        );
      }
    }, key);
    const { tracker, path } = await openWithFailedCheck(page, "/diary", "cut");
    await expectErrorStateHere(page, path, tracker);
    expect(await draftKeys(page)).toEqual([key]);
  });
});

test.describe('"try again" starts from the session check (contract 12)', () => {
  for (const s of RETRY_SCREENS) {
    test(`${s.id}_try_again_after_check_failure_loads_the_screen_when_logged_in`, async ({
      page,
    }) => {
      const { api, tracker, path } = await openWithFailedCheck(
        page,
        s.where,
        "cut",
      );
      await expectErrorStateHere(page, path, tracker, s);
      const checksBefore = api.callsTo("GET /auth/me").length;
      await retry(page).first().click();
      await expect
        .poll(() => api.callsTo("GET /auth/me").length)
        .toBe(checksBefore + 1);
      await s.loaded?.(page, api);
      await settle(page, tracker);
      await expect(retry(page)).toHaveCount(0);
      expect(pathname(page)).toBe(path);
    });

    test(`${s.id}_try_again_after_check_failure_goes_to_web_first_address_on_401`, async ({
      page,
    }) => {
      const { api, tracker, path } = await openWithFailedCheck(
        page,
        s.where,
        "503",
      );
      await expectErrorStateHere(page, path, tracker, s);
      api.loggedIn = false;
      const checksBefore = api.callsTo("GET /auth/me").length;
      await retry(page).first().click();
      await expect
        .poll(() => api.callsTo("GET /auth/me").length)
        .toBe(checksBefore + 1);
      await expectFirstAddress(page);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  }

  test("seasons_try_again_failing_again_shows_the_same_error_state", async ({
    page,
  }) => {
    const { tracker, path, fail } = await openWithFailedCheck(
      page,
      "/seasons",
      "cut",
      2,
    );
    await expectErrorStateHere(page, path, tracker);
    await retry(page).first().click();
    await expect.poll(() => fail.failed()).toBe(2);
    await expectErrorStateHere(page, path, tracker);
  });
});

test.describe("web first address draws at once on check failure (contract 12, flows 1-C line 277)", () => {
  for (const mode of MODES) {
    test(`first_address_check_${mode === "cut" ? "cut" : "server_error"}_shows_login_buttons_without_waiting_20s`, async ({
      page,
    }) => {
      await installSharedApi(page.context(), { loggedIn: true, seasons: [{}] });
      // 로그인 표시가 있어야 확인을 기다린다(#120 landing-120.md)
      await seedLoginMark(page);
      // 20초를 기다려 그리면 5초 안에 보이지 않는다
      const fail = await failNext(page, "/auth/me", mode);
      await page.goto("/");
      await expect.poll(() => fail.failed()).toBe(1);
      await expect(phoneLogin(page)).toBeVisible({ timeout: 5_000 });
      expect(pathname(page)).toBe("/");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  }

  test("first_address_check_not_ended_in_20s_shows_login_buttons_at_20s", async ({
    page,
  }) => {
    await installSharedApi(page.context(), { loggedIn: true, seasons: [{}] });
    await page.clock.install({ time: NOW });
    // 로그인 표시가 있어야 확인을 기다린다(#120 landing-120.md)
    await seedLoginMark(page);
    const h = await hang(page, "/auth/me");
    await page.goto("/");
    await h.arrived;
    await page.clock.runFor(19_000);
    await expect(phoneLogin(page)).toHaveCount(0);
    await page.clock.runFor(1_000);
    await expect(phoneLogin(page)).toBeVisible();
    expect(pathname(page)).toBe("/");
    await h.release();
  });
});

test.describe("401 is still logout (contract 12, 8)", () => {
  for (const where of ["/seasons", "/diary", "/more", "/azit"]) {
    test(`check_401_on_${where.slice(1)}_goes_to_web_first_address`, async ({
      page,
    }) => {
      const api = await installSharedApi(page.context(), {
        loggedIn: false,
        seasons: [{}],
      });
      await page.goto(where);
      await expectFirstAddress(page);
      await expect(retry(page)).toHaveCount(0);
      expect(api.callsTo("GET /auth/me").length).toBeGreaterThan(0);
    });
  }

  test("check_profile_401_on_seasons_goes_to_web_first_address", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    api.on("GET /me/profile", () => ({
      status: 401,
      body: { error: "unauthorized" },
    }));
    await page.goto("/seasons");
    await expectFirstAddress(page);
    await expect(retry(page)).toHaveCount(0);
  });
});
