// 계정 A·B 바꾸기 손잡이(QA 반려 R1·R3): 가짜 API에 로그아웃·번호 로그인·B의 다이어리를 붙이고, 더보기 로그아웃과 웹 첫 주소 로그인을 따라간다.
// account-switch.e2e.ts와 late-response.e2e.ts가 같이 쓴다. 근거 문장은 그 두 파일 머리말.
import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { FakeApi, type Call, type Reply } from "./fake-api";
import { tabItem } from "./helpers";
import { logoutRow, sheetConfirm, logoutSheet } from "../more-logout/helpers";
import {
  PHONE_DIGITS,
  otpField,
  phoneField,
  phoneLogin,
  requestCode,
} from "../flow-01c/helpers";

export const OTP = "123456";
export const B_TITLE = "솔방울 겨울 모임";
export const B_QUESTION = "솔방울이 고른 이번 겨울 장면은?";
export const B_BODY = "솔방울의 답: 눈 쌓인 버스 정류장";

export type Who = "A" | "B" | null;
export interface Accounts {
  who: Who;
  /** B로 로그인한 뒤 GET /me/diary를 부른 수 */
  bDiaryCalls: number;
}

export const B_ID = randomUUID();

/** B의 다이어리: A와 다른 시즌 하나 */
export const bDiary = new FakeApi({
  seasons: [
    {
      title: B_TITLE,
      revealAt: "2026-12-24T19:00:00+09:00",
      answers: [{ question: B_QUESTION, body: B_BODY }],
    },
  ],
});

/** 이 탭의 가짜 API에 계정 A·B 바꾸기를 붙인다. 두 탭이 같은 acc를 나눈다(같은 서버) */
export function addAccounts(api: FakeApi, acc: Accounts): void {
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

/** 더보기 → 로그아웃 확인 → 로그아웃 */
export async function logOutFromMore(page: Page): Promise<void> {
  await tabItem(page, "더보기").click();
  await expect(logoutRow(page)).toBeVisible();
  await logoutRow(page).click();
  await expect(logoutSheet(page)).toBeVisible();
  await sheetConfirm(page).click();
  await expect(phoneLogin(page)).toBeVisible();
}

/** 웹 첫 주소에서 번호로 B 로그인 */
export async function logInAsB(page: Page, acc: Accounts): Promise<void> {
  await phoneLogin(page).click();
  await phoneField(page).pressSequentially(PHONE_DIGITS);
  await requestCode(page).click();
  await otpField(page).pressSequentially(OTP);
  await expect.poll(() => acc.who).toBe("B");
  await expect(phoneLogin(page)).toHaveCount(0);
}

/** 페이지보다 먼저 심는 감시: 이 글들 중 하나가 보이는 글(innerText)에 한 번이라도 나오면 window.__seen에 적는다 */
export const textWatch = (texts: string[]): string => `(() => {
  const texts = ${JSON.stringify(texts)};
  const seen = [];
  Object.defineProperty(window, '__seen', { value: seen });
  const scan = () => {
    const t = document.body ? document.body.innerText : '';
    for (const x of texts) if (t.includes(x)) seen.push(location.pathname + ' ' + x);
  };
  new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
  document.addEventListener('DOMContentLoaded', scan);
})();`;

export const seenTexts = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __seen: string[] }).__seen.slice(),
  );
export const clearSeen = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __seen: string[] }).__seen.length = 0;
  });

/** 기록을 거슬러 A의 시즌 안 화면 주소에 닿을 때까지 뒤로 간다(그 주소를 지나간 것도 닿은 것으로 본다) */
export async function backTo(page: Page, path: string): Promise<void> {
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
