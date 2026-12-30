// 카카오 계정 삭제: 카카오로 떠나기 전 계정 삭제 화면을 연 계정을 싣는다(login-change-754.md Q1-755b A, 대표 승인 12-26).
// authorize_url은 같은 출처의 돌아온 주소다(../../e2e/kakao-delete.e2e.ts와 같은 방법).
import type { Page } from "@playwright/test";
import {
  pathname,
  phoneLogin,
  settle,
  trackApi,
} from "../auth-late-check/helpers";
import { installApi, OWNER_ICON, type FakeApi } from "../flow-04/fake-api";
import { B } from "../login-change/helpers";
import {
  changedToast,
  deviceText,
  expect,
  expectNothingOfThePrevious,
  test,
} from "./helpers";
import { OTHER_ID } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DELETE = "POST /me/delete/kakao";
const PHONE = "+8210****5678";
const confirm = (p: Page) =>
  p.getByRole("button", { name: "카카오로 확인하기", exact: true });
const kakaoReturn = (p: Page) =>
  p.evaluate(() => sessionStorage.getItem("kakaoReturn"));

/** 돌아온 문서가 시작될 때, 앱이 읽고 지우기 전의 kakaoReturn */
async function keepReturns(page: Page): Promise<string[]> {
  const kept: string[] = [];
  await page.exposeBinding("__return755", (_s, value: string) => {
    kept.push(value);
  });
  await page.addInitScript(() => {
    if (location.pathname !== "/auth/kakao") return;
    (window as unknown as { __return755: (v: string) => void }).__return755(
      sessionStorage.getItem("kakaoReturn") ?? "",
    );
  });
  return kept;
}

async function install(
  page: Page,
  o: { loggedIn: boolean; back?: Record<string, string>; onStart?: () => void },
): Promise<FakeApi> {
  const api = await installApi(
    page,
    {
      loggedIn: o.loggedIn,
      deletePreview: {
        answer_count: 3,
        seasons_to_delete: [],
        seasons_to_keep: [],
      },
    },
    { clock: false },
  );
  api.on("GET /auth/me", (_c, a) =>
    a.loggedIn
      ? {
          status: 200,
          body: { user: { id: a.userId, phone: null, login_method: "kakao" } },
        }
      : undefined,
  );
  api.on("POST /auth/kakao/start", (call) => {
    const u = new URL("/auth/kakao", call.headers["origin"]);
    const back = o.back ?? { code: "c-755", state: "state-755" };
    for (const [k, v] of Object.entries(back)) u.searchParams.set(k, v);
    o.onStart?.();
    return { status: 200, body: { authorize_url: u.toString() } };
  });
  return api;
}

test("kakao_delete_carries_the_account_that_opened_the_screen_and_keeps_only_its_id_until_it_is_sent", async ({
  page,
  seen,
}) => {
  const kept = await keepReturns(page);
  const api = await install(page, { loggedIn: true });
  const atSend: string[] = [];
  api.on(DELETE, async (_c, a) => {
    atSend.push(await deviceText(page));
    a.loggedIn = false;
    return { status: 204 };
  });
  const id = api.userId;
  await page.goto("/more/delete");
  await confirm(page).click();
  await expect.poll(() => pathname(page)).toBe("/");
  expect(seen.writes).toEqual([{ key: DELETE, account: id }]);
  expect(kept).toHaveLength(1);
  expect(kept[0]).toContain(id);
  for (const secret of [PHONE, "5678", api.nickname ?? "솔방울"])
    expect(kept[0]).not.toContain(secret);
  expect(atSend).toHaveLength(1);
  expect(atSend[0]).not.toContain(id);
  expect(await kakaoReturn(page)).toBeNull();
});

test("kakao_delete_deletes_no_account_when_the_account_changed_while_away", async ({
  page,
  seen,
}) => {
  const tracker = trackApi(page);
  let deleted = 0;
  const api = await install(page, {
    loggedIn: true,
    onStart: () => {
      Object.defineProperty(api, "userId", { value: OTHER_ID });
      api.nickname = B.nickname;
    },
  });
  api.on(DELETE, () => {
    deleted += 1;
    api.loggedIn = false;
    return { status: 204 };
  });
  const id = api.userId;
  await page.goto("/more/delete");
  await confirm(page).click();
  await expect.poll(() => pathname(page)).toBe("/seasons");
  await expect(changedToast(page)).toBeVisible();
  await settle(page, tracker);
  await expectNothingOfThePrevious(page, seen, { toast: 1, gone: [id] });
  // 돌아온 탭이 먼저 새 계정을 알면 보내지 않고, 모르면 떠난 계정으로 보내 거절된다
  expect(seen.writes.length).toBeLessThanOrEqual(1);
  expect(
    seen.writes.filter((w) => w.key !== DELETE || w.account !== id),
  ).toEqual([]);
  expect(deleted).toBe(0);
  expect(api.loggedIn).toBe(true);
  expect(await kakaoReturn(page)).toBeNull();
});

test("refused_kakao_delete_goes_to_the_web_first_address_without_the_deleted_message_when_the_session_ended", async ({
  page,
  seen,
}) => {
  const tracker = trackApi(page);
  const api = await install(page, { loggedIn: true });
  api.on(DELETE, () => {
    api.loggedIn = false;
    return { status: 409, body: { error: "account_changed" } };
  });
  const id = api.userId;
  await page.goto("/more/delete");
  await confirm(page).click();
  await expect.poll(() => pathname(page)).toBe("/");
  await expect(phoneLogin(page)).toBeVisible();
  await settle(page, tracker);
  await expectNothingOfThePrevious(page, seen, {
    toast: 0,
    gone: [id, "계정을 지웠어요"],
  });
  expect(await kakaoReturn(page)).toBeNull();
});

// 계정 id를 두지 않던 앞 판에서 떠났다가 새 판으로 돌아온 탭(배포하는 동안)
test("kakao_delete_without_a_kept_account_id_sends_nothing_and_opens_the_preview", async ({
  page,
  seen,
}) => {
  await page.addInitScript(() => {
    const raw = sessionStorage.getItem("kakaoReturn");
    if (location.pathname !== "/auth/kakao" || raw === null) return;
    const value = JSON.parse(raw) as Record<string, unknown>;
    delete value["account"];
    sessionStorage.setItem("kakaoReturn", JSON.stringify(value));
  });
  const tracker = trackApi(page);
  const api = await install(page, { loggedIn: true });
  await page.goto("/more/delete");
  await confirm(page).click();
  await expect.poll(() => pathname(page)).toBe("/more/delete");
  await expect(confirm(page)).toBeVisible();
  await settle(page, tracker);
  expect(api.callsTo(DELETE)).toHaveLength(0);
  expect(seen.writes).toEqual([]);
  expect(api.loggedIn).toBe(true);
  expect(await kakaoReturn(page)).toBeNull();
});

test("canceled_kakao_delete_leaves_no_account_id_in_the_tab", async ({
  page,
  seen,
}) => {
  const tracker = trackApi(page);
  const api = await install(page, {
    loggedIn: true,
    back: { error: "access_denied", state: "state-755" },
  });
  await page.goto("/more/delete");
  await confirm(page).click();
  await expect.poll(() => pathname(page)).toBe("/more/delete");
  await expect(confirm(page)).toBeVisible();
  await settle(page, tracker);
  expect(await kakaoReturn(page)).toBeNull();
  expect(seen.writes).toEqual([]);
  expect(api.loggedIn).toBe(true);
});

// 답을 남기다 카카오로 로그인할 때는 ../leave-other-account의 kakao_trip_keeps_only_the_place_to_return…이 본다
test("kakao_login_for_a_new_season_keeps_no_account_id_in_the_tab", async ({
  page,
}) => {
  const kept = await keepReturns(page);
  const api = await install(page, { loggedIn: false });
  api.on("POST /auth/kakao/login", (_c, a) => {
    a.loggedIn = true;
    a.nickname = "솔방울";
    a.icon = OWNER_ICON;
    return {
      status: 200,
      body: {
        expires_at: "2027-01-08T00:00:00Z",
        user: { id: a.userId, phone: null, login_method: "kakao" },
        is_new_user: false,
      },
    };
  });
  await page.goto("/seasons/new");
  await page
    .getByRole("button", { name: "카카오 로그인", exact: true })
    .click();
  await expect.poll(() => kept.length).toBe(1);
  await expect.poll(() => api.loggedIn).toBe(true);
  expect(kept[0]).toContain('"action"');
  expect(kept[0]).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
});
