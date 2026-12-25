// 시즌 관리를 열 때와 쓰는 중의 로그인 갈래(#623).
// 명세: flows 10-season-manage 10-B "관리를 열 때와 쓰는 중의 로그인 갈래 (#623, 12-21)" 표, web-client.md 1-2 4(#623),
// flows 01-entry 1-C "다시 시도" 줄(#609), 04-login 4절 "돌아갈 곳" 그냥 로그인 × 웹 첫 주소(시즌 탭 + 토스트 "로그인했어요").
// - 열 때 세션 확인 401(로그인 안 한 사람·세션이 끝난 사람) → 웹 첫 주소로 replace, 토스트 없음, 마당으로 보내지 않음.
//   로그인하면 시즌 탭 + "로그인했어요", 관리로 돌아오지 않음.
// - 세션 확인 실패 → "다시 시도하기" → 401 → 웹 첫 주소.
// - 관리 중 요청의 401 → 웹 첫 주소, 열린 시트는 닫힘, 토스트 없음.
// - 로그인함 × 이 코드가 내가 주인인 시즌이 아님(남의 시즌, 없는 코드) → 마당 주소 /i/{코드}로 replace(지금 그대로).
// 가짜 서버는 ../auth-late-check/helpers.ts installSharedApi(flow-04 FakeApi를 context에 건 것). 고정 시간 기다림은 없다.
import { expect, test, type Page } from "@playwright/test";
import {
  endSession,
  installSharedApi,
  loginByPhone,
  pathname,
  phoneLogin,
  settle,
  trackApi,
} from "../auth-late-check/helpers";
import {
  YARD_LOAD_FAILED,
  expectFirstAddress,
  failNext,
  retry,
} from "../auth-check-failure/helpers";
import { manageRow } from "../flow-04/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CODE = "7K3M-Q9TD";
const MANAGE = `/i/${CODE}/manage`;
const YARD = `/i/${CODE}`;
const loggedInToast = (p: Page) =>
  p.getByRole("status").filter({ hasText: "로그인했어요" });
const anyToast = (p: Page) => p.getByRole("status").filter({ hasText: /\S/ });

/** 웹 첫 주소에서 앱 안 링크로 관리 주소를 연다. 돌려주는 값: 관리 주소를 더한 뒤의 기록 길이(바꿔 넣기면 그대로다) */
async function openManageFromFirstAddress(
  page: Page,
  tracker: ReturnType<typeof trackApi>,
): Promise<number> {
  await page.goto("/");
  await expect(phoneLogin(page)).toBeVisible();
  await settle(page, tracker);
  const before = await page.evaluate(() => history.length);
  const mark = tracker.navigations.length;
  await page.evaluate((href) => {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = "go-623";
    (document.querySelector("main") ?? document.body).appendChild(a);
    a.click();
    a.remove();
  }, MANAGE);
  await expect
    .poll(() => tracker.navigations.slice(mark), { message: "관리 주소로 감" })
    .toContain(MANAGE);
  return before + 1;
}

test.describe("season manage login branches (flows 10-B #623)", () => {
  test("manage_opened_without_login_replaces_with_web_first_address_without_toast_and_never_the_yard", async ({
    page,
  }) => {
    await installSharedApi(page.context(), {
      loggedIn: false,
      seasons: [{ code: CODE }],
    });
    const tracker = trackApi(page);
    const mark = tracker.navigations.length;
    const length = await openManageFromFirstAddress(page, tracker);
    await expectFirstAddress(page);
    await settle(page, tracker);
    expect(pathname(page)).toBe("/");
    expect(
      tracker.navigations.slice(mark),
      "마당으로 보내지 않는다",
    ).not.toContain(YARD);
    expect(
      await page.evaluate(() => history.length),
      "바꿔 넣기(기록이 늘지 않음)",
    ).toBe(length);
    await expect(anyToast(page)).toHaveCount(0);
  });

  test("manage_opened_by_address_with_an_ended_session_goes_to_web_first_address", async ({
    page,
  }) => {
    await installSharedApi(page.context(), {
      loggedIn: false,
      seasons: [{ code: CODE }],
    });
    const tracker = trackApi(page);
    await page.goto(MANAGE);
    await expectFirstAddress(page);
    await settle(page, tracker);
    expect(tracker.navigations).not.toContain(YARD);
    await expect(anyToast(page)).toHaveCount(0);
  });

  test("manage_try_again_after_check_failure_goes_to_web_first_address_on_401", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{ code: CODE }],
    });
    const tracker = trackApi(page);
    const fail = await failNext(page, "/auth/me", "cut");
    await page.goto(MANAGE);
    await expect.poll(() => fail.failed()).toBe(1);
    await expect(
      page.getByText(YARD_LOAD_FAILED, { exact: true }).first(),
    ).toBeVisible();
    await expect(retry(page).first()).toBeVisible();
    endSession(api);
    const mark = tracker.navigations.length;
    await retry(page).first().click();
    await expectFirstAddress(page);
    await settle(page, tracker);
    expect(tracker.navigations.slice(mark)).not.toContain(YARD);
  });

  test("manage_request_401_while_renaming_goes_to_web_first_address_closes_the_sheet_without_toast", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{ code: CODE }],
    });
    const tracker = trackApi(page);
    await page.goto(MANAGE);
    await expect(manageRow(page, "시즌 이름")).toBeVisible();
    await manageRow(page, "시즌 이름").click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("textbox").fill("올해의 트리");
    endSession(api);
    const mark = tracker.navigations.length;
    await sheet.getByRole("button", { name: "저장", exact: true }).click();
    await expect.poll(() => api.callsTo("PATCH /seasons/{id}").length).toBe(1);
    await expectFirstAddress(page);
    await settle(page, tracker);
    expect(tracker.navigations.slice(mark)).not.toContain(YARD);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(anyToast(page)).toHaveCount(0);
  });

  const NOT_MINE = [
    { id: "someone_elses_season", seasons: [{ code: CODE, foreign: true }] },
    { id: "unknown_code", seasons: [{ code: "H4NP-2WQX" }] },
  ];
  for (const c of NOT_MINE) {
    test(`manage_logged_in_for_${c.id}_replaces_with_the_yard_address`, async ({
      page,
    }) => {
      await installSharedApi(page.context(), {
        loggedIn: true,
        seasons: c.seasons,
      });
      const tracker = trackApi(page);
      await page.goto("/seasons");
      await settle(page, tracker);
      const length = await page.evaluate(() => history.length);
      await page.evaluate((href) => {
        const a = document.createElement("a");
        a.href = href;
        a.textContent = "go-623";
        (document.querySelector("main") ?? document.body).appendChild(a);
        a.click();
        a.remove();
      }, MANAGE);
      await expect.poll(() => pathname(page)).toBe(YARD);
      await settle(page, tracker);
      expect(pathname(page)).toBe(YARD);
      expect(await page.evaluate(() => history.length), "바꿔 넣기").toBe(
        length + 1,
      );
      await expect(
        page.getByRole("heading", { name: "시즌 관리" }),
      ).toHaveCount(0);
    });
  }

  test("after_manage_401_login_goes_to_season_tab_with_logged_in_toast_and_not_back_to_manage", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: false,
      nickname: "솔방울",
      isNewUser: false,
      seasons: [{ code: CODE }],
    });
    const tracker = trackApi(page);
    await page.goto(MANAGE);
    await expectFirstAddress(page);
    await settle(page, tracker);
    const mark = tracker.navigations.length;
    await loginByPhone(page);
    await expect(loggedInToast(page)).toBeVisible();
    await settle(page, tracker);
    expect(pathname(page)).toBe("/seasons");
    expect(tracker.navigations.slice(mark)).not.toContain(MANAGE);
    expect(api.loggedIn).toBe(true);
  });
});
