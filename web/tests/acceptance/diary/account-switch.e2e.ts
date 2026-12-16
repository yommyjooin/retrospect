// 계정이 바뀐 뒤 뒤로 가기로 앞 계정의 시즌 안 화면 주소에 돌아와도 앞 계정의 답 본문이 보이지 않는다(QA 반려 R1, 12-17).
// 계정 A가 다이어리 시즌 안 화면(/diary/{시즌 id})을 보고, 같은 탭(더보기 → 로그아웃) 또는 다른 탭에서 로그아웃한 뒤
// 계정 B로 로그인한다. 뒤로 가기로 A의 /diary/{시즌 id}에 돌아오면: A의 답 본문(나만 보는 답 포함)이 화면에 한 번도 보이지 않고,
// GET /me/diary를 B로 다시 부르고, B의 다이어리에 그 시즌이 없으니 시즌 목록 화면(B의 시즌 줄)으로 간다(토스트는 two-step.e2e.ts가 본다).
// 명세:
// - AGENTS.md 원칙: "공개 뒤에도 답 본문은 그 시즌 참여자와 시즌 주인에게만 내려준다." B는 A 시즌의 참여자가 아니다.
// - docs/architecture/web-client-auth.md 2-3 표 "로그아웃(`POST /auth/logout`) | 세션을 무효로 하고 쿠키를 지운다 | 메모리 상태를 끈다."
//   2-4 "추천: 로그인·로그아웃을 `BroadcastChannel`로 다른 탭에 알린다. 다른 탭은 `GET /auth/me`를 다시 보낸다."
//   2-2 적용 "다른 탭의 `login`은 `GET /auth/me`를 다시, `logout`은 상태를 끄고 쓰던 글을 지운다."
// - docs/architecture/web-client-rules.md "탭 여러 개 | 한 탭에서 로그아웃하면 다른 탭이 로그인 전 상태가 된다(`BroadcastChannel`)."
// - flows 11절 "다이어리 두 단계"의 주소 규칙: 내 다이어리에 없는 시즌 주소는 시즌 목록 화면 + 토스트(two-step.e2e.ts와 같다).
// 계약 auth.md에는 웹의 로그아웃 뒤 로컬 상태 문장이 없다. 위 web-client-auth.md가 웹 쪽 근거다(README 모호한 점 12).
// 다른 탭 경로는 진짜 두 번째 탭(같은 context)에서 더보기 → 로그아웃 → 로그인으로 만든다. BroadcastChannel 메시지 모양을 가정하지 않는다.
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { FakeApi, installApi, type Call, type Reply } from "./fake-api";
import {
  B1,
  B2,
  B3,
  DIARY_PATH,
  T_YEAR_END,
  cover,
  diaryAnswer,
  openDiary,
  seasonPathOf,
  tabItem,
  yearEnd,
  Q1,
} from "./helpers";
import { logoutRow, sheetConfirm, logoutSheet } from "../more-logout/helpers";
import {
  PHONE_DIGITS,
  otpField,
  phoneField,
  phoneLogin,
  requestCode,
} from "../flow-01c/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OTP = "123456";
const B_TITLE = "솔방울 겨울 모임";
const B_QUESTION = "솔방울이 고른 이번 겨울 장면은?";
const B_BODY = "솔방울의 답: 눈 쌓인 버스 정류장";
/** A의 답 본문. B3는 A가 나만 보는 답이다 */
const A_BODIES = [B1, B2, B3];

type Who = "A" | "B" | null;
interface Accounts {
  who: Who;
  /** B로 로그인한 뒤 GET /me/diary를 부른 수 */
  bDiaryCalls: number;
}

const B_ID = randomUUID();

/** B의 다이어리: A와 다른 시즌 하나 */
const bDiary = new FakeApi({
  seasons: [
    {
      title: B_TITLE,
      revealAt: "2026-12-24T19:00:00+09:00",
      answers: [{ question: B_QUESTION, body: B_BODY }],
    },
  ],
});

/** 이 탭의 가짜 API에 계정 A·B 바꾸기를 붙인다. 두 탭이 같은 acc를 나눈다(같은 서버) */
function addAccounts(api: FakeApi, acc: Accounts): void {
  const sync = () => {
    api.loggedIn = acc.who !== null;
  };
  api.on("GET /auth/me", (): Reply | undefined => {
    sync();
    if (acc.who === "B")
      return {
        status: 200,
        body: { user: { id: B_ID, phone: "+8210****9999" } },
      };
    return undefined;
  });
  api.on("GET /me/profile", (): Reply | undefined => {
    sync();
    if (acc.who === "B")
      return {
        status: 200,
        body: {
          nickname: "솔방울",
          icon: {
            skin: 2,
            hair_style: 1,
            hair_color: 1,
            headwear: 0,
            headwear_color: 1,
            accessory: 0,
            accessory_color: 1,
            outfit_color: 1,
            scarf_color: 1,
          },
        },
      };
    return undefined;
  });
  api.on("GET /me/diary", (call: Call): Reply | undefined => {
    sync();
    if (acc.who === "B") {
      acc.bDiaryCalls += 1;
      return bDiary.defaultReply(call);
    }
    return undefined;
  });
  api.on("GET /seasons", (): Reply | undefined => {
    sync();
    return undefined;
  });
  api.on("POST /auth/logout", (): Reply => {
    acc.who = null;
    sync();
    return {
      status: 204,
      headers: {
        "set-cookie":
          "__Host-session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
      },
    };
  });
  api.on("POST /auth/otp/request", (): Reply => ({
    status: 202,
    body: { expires_in: 180, resend_after: 60 },
  }));
  api.on("POST /auth/otp/verify", (call: Call): Reply => {
    const code = (call.body as Record<string, unknown> | null)?.["code"];
    if (code !== OTP) return { status: 400, body: { error: "invalid_code" } };
    acc.who = "B";
    sync();
    return {
      status: 200,
      body: {
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        user: { id: B_ID, phone: "+8210****9999" },
        is_new_user: false,
      },
    };
  });
}

/** 페이지보다 먼저 심는 감시: A의 답 본문이 보이는 글(innerText)에 한 번이라도 나오면 적는다 */
const A_WATCH = `(() => {
  const bodies = ${JSON.stringify(A_BODIES)};
  const seen = [];
  Object.defineProperty(window, '__aSeen', { value: seen });
  const scan = () => {
    const t = document.body ? document.body.innerText : '';
    for (const b of bodies) if (t.includes(b)) seen.push(location.pathname + ' ' + b);
  };
  new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
  document.addEventListener('DOMContentLoaded', scan);
})();`;

const aSeen = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __aSeen: string[] }).__aSeen.slice(),
  );
const clearASeen = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __aSeen: string[] }).__aSeen.length = 0;
  });

/** 더보기 → 로그아웃 확인 → 로그아웃 */
async function logOutFromMore(page: Page): Promise<void> {
  await tabItem(page, "더보기").click();
  await expect(logoutRow(page)).toBeVisible();
  await logoutRow(page).click();
  await expect(logoutSheet(page)).toBeVisible();
  await sheetConfirm(page).click();
  await expect(phoneLogin(page)).toBeVisible();
}

/** 웹 첫 주소에서 번호로 B 로그인 */
async function logInAsB(page: Page, acc: Accounts): Promise<void> {
  await phoneLogin(page).click();
  await phoneField(page).pressSequentially(PHONE_DIGITS);
  await requestCode(page).click();
  await otpField(page).pressSequentially(OTP);
  await expect.poll(() => acc.who).toBe("B");
  await expect(phoneLogin(page)).toHaveCount(0);
}

/** 기록을 거슬러 A의 시즌 안 화면 주소에 닿을 때까지 뒤로 간다(그 주소를 지나간 것도 닿은 것으로 본다) */
async function backTo(page: Page, path: string): Promise<void> {
  const visited: string[] = [];
  const onNav = () => visited.push(new URL(page.url()).pathname);
  page.on("framenavigated", onNav);
  for (let i = 0; i < 5 && !visited.includes(path); i += 1) {
    await page.goBack();
    await page.waitForTimeout(400);
  }
  page.off("framenavigated", onNav);
  expect(visited, `뒤로 가기로 ${path}에 닿지 못했다`).toContain(path);
}

/** 돌아온 뒤: B로 다이어리를 다시 받고, B의 시즌 목록 화면에 머물며, A의 본문은 한 번도 보이지 않았다 */
async function expectBsDiaryWithoutA(
  page: Page,
  acc: Accounts,
  before: number,
): Promise<void> {
  await expect
    .poll(() => acc.bDiaryCalls, { message: "B로 GET /me/diary" })
    .toBeGreaterThan(before);
  await expect
    .poll(() => new URL(page.url()).pathname, { timeout: 10_000 })
    .toBe(DIARY_PATH);
  await expect(cover(page, B_TITLE)).toBeVisible();
  await expect(cover(page, T_YEAR_END)).toHaveCount(0);
  await page.waitForTimeout(500);
  for (const b of A_BODIES)
    await expect(page.getByText(b, { exact: false })).toHaveCount(0);
  expect(await aSeen(page), "A의 본문이 보인 적").toEqual([]);
}

test.describe("after an account switch, back to the season page shows no answers of the account before", () => {
  test("logging_out_in_the_same_tab_then_in_as_another_account_and_going_back_shows_no_answer_of_the_first_account", async ({
    page,
  }) => {
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    await page.addInitScript(A_WATCH);
    const api = await openDiary(page, { seasons: [yearEnd()] });
    addAccounts(api, acc);
    const aPath = seasonPathOf(api, T_YEAR_END);
    // A는 자기 답을 본다(나만 보는 답 포함)
    await expect(diaryAnswer(page, Q1)).toContainText(B1);
    await expect(page.getByText(B3)).toBeVisible();

    await logOutFromMore(page);
    await logInAsB(page, acc);
    const before = acc.bDiaryCalls;
    await clearASeen(page);
    await backTo(page, aPath);
    await expectBsDiaryWithoutA(page, acc, before);
  });

  test("logging_out_in_another_tab_then_in_as_another_account_and_going_back_shows_no_answer_of_the_first_account", async ({
    page,
  }) => {
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    await page.addInitScript(A_WATCH);
    const api = await openDiary(page, { seasons: [yearEnd()] });
    addAccounts(api, acc);
    const aPath = seasonPathOf(api, T_YEAR_END);
    await expect(page.getByText(B3)).toBeVisible();
    // 이 탭은 시즌 탭으로 옮겨 둔다(기록: … → /diary/{A 시즌} → /seasons)
    await tabItem(page, "시즌").click();
    await expect.poll(() => new URL(page.url()).pathname).not.toBe(aPath);

    // 다른 탭에서 로그아웃하고 B로 로그인한다
    const other = await page.context().newPage();
    const otherApi = await installApi(other, { seasons: [] });
    addAccounts(otherApi, acc);
    await other.goto("/more");
    await expect(logoutRow(other)).toBeVisible();
    await logoutRow(other).click();
    await expect(logoutSheet(other)).toBeVisible();
    await sheetConfirm(other).click();
    await expect(phoneLogin(other)).toBeVisible();
    await logInAsB(other, acc);
    await other.waitForTimeout(500);

    // 처음 탭: 다시 불러오지 않고 뒤로 가기만
    await page.bringToFront();
    const before = acc.bDiaryCalls;
    await clearASeen(page);
    await backTo(page, aPath);
    await expectBsDiaryWithoutA(page, acc, before);
  });
});
