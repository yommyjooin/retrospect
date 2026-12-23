// #714 1b R4: 목록 캐시와 계정 바뀜. "로그아웃 뒤 다른 계정으로 로그인하면 이전 계정의 목록이 한 프레임도 보이지 않는다."
// 근거: PM 규칙 R4(12-22), docs/architecture/web-client-auth.md 2-3 "로그아웃 | … 메모리 상태를 끈다", 2-2 "다른 탭의 logout은 상태를 끈다",
// AGENTS.md "공개 뒤에도 답 본문은 그 시즌 참여자와 시즌 주인에게만". 캐시는 메모리 상태다: 계정이 바뀌면 앞 계정의 캐시는 없다.
// 세 경우(test-designer 기본): 같은 탭 로그아웃 → B 로그인, 다른 탭 로그아웃 → 이 탭에서 B 로그인,
// 앞 계정(A)이 다시 부른 응답이 로그아웃·B 로그인 뒤에 늦게 옴.
// "한 프레임도"는 페이지보다 먼저 심은 MutationObserver(../diary/accounts.ts textWatch)가 본다. B의 요청은 붙잡아 두고 본다
// (캐시를 쓰면 B의 응답이 오기 전에 A의 목록이 나온다).
import { expect, test, type Page } from "@playwright/test";
import { cover } from "../diary/helpers";
import {
  B_TITLE,
  OTP,
  clearSeen,
  logInAsB,
  logOutFromMore,
  seenTexts,
  textWatch,
} from "../diary/accounts";
import { phoneLogin } from "../flow-01c/helpers";
import { otpField } from "../flow-04/helpers";
import { accountDeleteLink } from "../nickname-change/helpers";
import { logoutRow, logoutSheet, sheetConfirm } from "../more-logout/helpers";
import { itemOf } from "../azit-tab/helpers";
import {
  A_MARKS,
  KEEPSAKE_B,
  SCREENS,
  SEASON_B,
  expectHeld,
  goMore,
  goTab,
  installWorld,
  openFirst,
  reseedShelf,
  seasonCard,
  twoFrames,
  visitAll,
  type Screen,
  type World,
} from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 계정 삭제 미리 보기의 "인증번호 받기"(../account-delete/delete.e2e.ts와 같은 찾기) */
const getCode = (p: Page) => p.getByRole("button", { name: /^인증번호 받기/ });

/**
 * 계정 삭제(contracts/accounts-delete.md): 미리 보기 200, 인증번호 202, 6자리 맞으면 204 + 쿠키 지움.
 * 지우면 A 세션이 끝난다(acc.who = null). 다음 로그인은 B다(../diary/accounts.ts).
 */
function addAccountDeletion(w: World): void {
  w.api.on("GET /me/delete/preview", () => ({
    status: 200,
    body: { answer_count: 3, seasons_to_delete: [], seasons_to_keep: [] },
  }));
  w.api.on("POST /me/delete/otp", () => ({
    status: 202,
    body: { expires_in: 180, resend_after: 60 },
  }));
  w.api.on("POST /me/delete", (call) => {
    const code = (call.body as Record<string, unknown> | null)?.["code"];
    if (code !== OTP) return { status: 400, body: { error: "invalid_code" } };
    w.acc.who = null;
    w.api.loggedIn = false;
    return {
      status: 204,
      headers: {
        "set-cookie":
          "__Host-session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
      },
    };
  });
}

/** 더보기 → "계정 삭제" → "인증번호 받기" → 6자리 → 끝(웹 첫 주소, 로그인 버튼). flows 12 "계정 삭제 흐름" 화면 순서 1–3 */
async function deleteAccountFromMore(page: Page, w: World): Promise<void> {
  await goMore(page);
  await accountDeleteLink(page).click();
  await expect(getCode(page)).toBeVisible();
  await getCode(page).click();
  await expect(otpField(page)).toBeVisible();
  await otpField(page).pressSequentially(OTP);
  await expect.poll(() => w.acc.who, { message: "계정을 지움" }).toBeNull();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
  await expect(phoneLogin(page)).toBeVisible();
}

/** B의 목록 항목 */
const itemB = (p: Page, s: Screen) =>
  s.id === "season_tab"
    ? seasonCard(p, SEASON_B.title)
    : s.id === "diary"
      ? cover(p, B_TITLE)
      : itemOf(p, KEEPSAKE_B);

/**
 * B로 로그인한 탭에서 세 탭을 차례로 연다. 각 탭의 B 요청을 붙잡은 채 두 프레임을 그린 뒤 A의 글이 나온 적이 없는지 보고, 놓아서 B 목록을 본다.
 * 시작: 로그인 끝(시즌 탭). 시즌 탭의 B 요청 붙잡기 seasonsHold는 로그인 전에 걸어 둔다.
 */
async function walkAsB(
  page: Page,
  w: World,
  seasonsHold: ReturnType<World["hold"]>,
): Promise<void> {
  const season = SCREENS[0] as Screen;
  await expectHeld(seasonsHold, "B의 GET /seasons");
  await twoFrames(page);
  expect(
    await seenTexts(page),
    "B의 시즌 탭: 받기 전에 A의 목록이 나온 적 없음",
  ).toEqual([]);
  seasonsHold.open();
  await expect(itemB(page, season)).toBeVisible();
  for (const s of SCREENS.slice(1)) {
    const h = w.hold(s.key);
    await goTab(page, s.tab, s.path);
    await expectHeld(h, `B의 ${s.key}`);
    await twoFrames(page);
    expect(
      await seenTexts(page),
      `B의 ${s.id}: 받기 전에 A의 목록이 나온 적 없음`,
    ).toEqual([]);
    h.open();
    await expect(itemB(page, s)).toBeVisible();
  }
  expect(await seenTexts(page), "A의 목록이 한 번도 보이지 않았다").toEqual([]);
}

test.describe("after logging out and in as another account no list of the account before shows (R4)", () => {
  test("logging_out_in_the_same_tab_then_in_as_another_account_shows_no_list_of_the_first_account_on_any_tab", async ({
    page,
  }) => {
    await page.addInitScript(textWatch(A_MARKS));
    const w = await installWorld(page);
    await visitAll(page, SCREENS[0] as Screen);
    await logOutFromMore(page);
    await clearSeen(page);
    const seasonsHold = w.hold("GET /seasons");
    await logInAsB(page, w.acc);
    await walkAsB(page, w, seasonsHold);
  });

  test("logging_out_in_another_tab_then_in_here_as_another_account_shows_no_list_of_the_first_account_on_any_tab", async ({
    page,
  }) => {
    await page.addInitScript(textWatch(A_MARKS));
    const w = await installWorld(page);
    await visitAll(page, SCREENS[0] as Screen);
    await goTab(page, "시즌", "/seasons");
    await expect((SCREENS[0] as Screen).itemA(page)).toBeVisible();

    // 다른 탭(같은 서버)에서 로그아웃
    const other = await page.context().newPage();
    await installWorld(other, w);
    await other.goto("/more");
    await expect(logoutRow(other)).toBeVisible();
    await logoutRow(other).click();
    await expect(logoutSheet(other)).toBeVisible();
    await sheetConfirm(other).click();
    await expect(phoneLogin(other)).toBeVisible();

    // 이 탭은 로그인 전 상태가 된다(web-client-rules "탭 여러 개")
    await page.bringToFront();
    await expect(phoneLogin(page)).toBeVisible();
    await clearSeen(page);
    const seasonsHold = w.hold("GET /seasons");
    await logInAsB(page, w.acc);
    await walkAsB(page, w, seasonsHold);
  });

  // 00 "목록 다시 보기" 줄 "로그아웃, 계정 삭제 끝 | 비운다. 다음 사람이 앞 사람 목록을 보지 않는다"(계정 삭제는 planner 판단)
  test("finishing_account_deletion_then_logging_in_as_another_account_shows_no_list_of_the_deleted_account_on_any_tab", async ({
    page,
  }) => {
    await page.addInitScript(textWatch(A_MARKS));
    const w = await installWorld(page);
    addAccountDeletion(w);
    await visitAll(page, SCREENS[0] as Screen);
    await deleteAccountFromMore(page, w);
    await clearSeen(page);
    const seasonsHold = w.hold("GET /seasons");
    await logInAsB(page, w.acc);
    await reseedShelf(page);
    await walkAsB(page, w, seasonsHold);
  });

  for (const s of SCREENS) {
    test(`a_late_${s.id}_answer_asked_before_account_deletion_never_shows_after_another_account_logs_in`, async ({
      page,
    }) => {
      // 지우기 전에 A가 다시 부른 응답을 붙잡아 두고, 지운 뒤 B가 로그인한 다음에 보낸다(B의 응답보다 늦게)
      await page.addInitScript(textWatch(A_MARKS));
      const w = await installWorld(page);
      addAccountDeletion(w);
      await openFirst(page, s);
      await goMore(page);
      const each = w.holdEach(s.key);
      await goTab(page, s.tab, s.path);
      await expect.poll(() => each.held(), { message: `A의 ${s.key}` }).toBe(1);
      await expect(s.itemA(page)).toBeVisible();
      await deleteAccountFromMore(page, w);
      await clearSeen(page);
      await logInAsB(page, w.acc);
      await reseedShelf(page);
      if (s.id !== "season_tab") await goTab(page, s.tab, s.path);
      await expect
        .poll(() => each.held(), { message: `B의 ${s.key}` })
        .toBeGreaterThanOrEqual(2);
      each.stop();
      for (let i = 1; i < each.held(); i += 1) each.release(i);
      await expect(itemB(page, s), "B의 목록").toBeVisible();
      each.release(0);
      await expect
        .poll(() => each.sent(0), { message: "A의 늦은 응답을 보냄" })
        .toBe(true);
      await twoFrames(page);
      await twoFrames(page);
      await expect(itemB(page, s)).toBeVisible();
      await expect(s.itemA(page)).toHaveCount(0);
      expect(
        await seenTexts(page),
        "지운 계정의 늦은 응답이 화면에 나온 적 없음",
      ).toEqual([]);
    });
  }

  for (const s of SCREENS) {
    test(`a_late_${s.id}_answer_asked_by_the_first_account_never_shows_after_another_account_logs_in`, async ({
      page,
    }) => {
      await page.addInitScript(textWatch(A_MARKS));
      const w = await installWorld(page);
      await openFirst(page, s);
      await goMore(page);
      // A가 돌아와 뒤에서 다시 부른다. 그 응답(A의 목록)은 지금 만들고 늦게 보낸다
      const late = w.hold(s.key);
      await goTab(page, s.tab, s.path);
      await expectHeld(late, `A의 ${s.key}`);
      await expect(s.itemA(page)).toBeVisible();
      await logOutFromMore(page);
      await clearSeen(page);
      await logInAsB(page, w.acc);
      if (s.id !== "season_tab") await goTab(page, s.tab, s.path);
      // 문을 연다: A의 늦은 응답이 먼저, 그 뒤 B의 응답(같은 문에 붙잡혔다)이 간다
      await expect
        .poll(() => late.held(), { message: "B의 요청도 붙잡혔다" })
        .toBeGreaterThan(1);
      late.open();
      await expect(itemB(page, s), "B의 목록").toBeVisible();
      await twoFrames(page);
      await expect(s.itemA(page)).toHaveCount(0);
      expect(
        await seenTexts(page),
        "A의 늦은 응답이 화면에 나온 적 없음",
      ).toEqual([]);
    });
  }

  for (const s of SCREENS) {
    test(`a_late_${s.id}_answer_of_the_first_account_arriving_after_the_second_accounts_answer_never_shows_even_going_round_the_tabs`, async ({
      page,
    }) => {
      // 0-17 "로그아웃 … 비운다. 다음 사람이 앞 사람 목록을 보지 않는다": B의 응답이 먼저 오고 A의 늦은 응답이 그 뒤에 온다
      await page.addInitScript(textWatch(A_MARKS));
      const w = await installWorld(page);
      await openFirst(page, s);
      await goMore(page);
      const each = w.holdEach(s.key);
      await goTab(page, s.tab, s.path);
      await expect.poll(() => each.held(), { message: `A의 ${s.key}` }).toBe(1);
      await expect(s.itemA(page)).toBeVisible();
      await logOutFromMore(page);
      await clearSeen(page);
      await logInAsB(page, w.acc);
      await reseedShelf(page);
      if (s.id !== "season_tab") await goTab(page, s.tab, s.path);
      await expect
        .poll(() => each.held(), { message: `B의 ${s.key}` })
        .toBeGreaterThanOrEqual(2);
      // B 먼저
      for (let i = 1; i < each.held(); i += 1) each.release(i);
      await expect(itemB(page, s), "B의 목록").toBeVisible();
      // 그 뒤 A의 늦은 응답
      each.stop();
      for (let i = 1; i < each.held(); i += 1) each.release(i);
      each.release(0);
      await expect
        .poll(() => each.sent(0), { message: "A의 늦은 응답을 보냄" })
        .toBe(true);
      await twoFrames(page);
      await twoFrames(page);
      await expect(itemB(page, s)).toBeVisible();
      // 탭을 한 바퀴 돈다
      for (const x of [...SCREENS.filter((y) => y.id !== s.id), s]) {
        await goTab(page, x.tab, x.path);
        await expect(itemB(page, x)).toBeVisible();
        await twoFrames(page);
      }
      for (const x of SCREENS) await expect(x.itemA(page)).toHaveCount(0);
      expect(
        await seenTexts(page),
        "B 응답 뒤에 온 A의 늦은 응답이 화면에 나온 적 없음",
      ).toEqual([]);
    });
  }
});
