// 고치기 중 세션이 끝남(401)과 그 뒤 번호 로그인(같은 계정·다른 계정)의 시험 장치(#506).
// 명세: docs/design/flows/03-answer.md "planner 판단: 고치기 중 `401`과 계정 (12-17 #506)".
// 계약: contracts/auth.md 로그인 응답 `user.id`, `GET /auth/me`(키 셋 id·phone·login_method). 새 계약 없음.
//
// 장치가 하는 일(공개 전 가짜 API ../flow-02/fake-api.ts 위에 덮어쓰기 api.on으로만 더한다):
// - cut(): 다음 요청부터 세션이 없다(30일 만료와 같다). 서버는 모든 로그인 필요 요청에 401을 준다.
// - 번호 로그인(`POST /auth/otp/verify`)이 nextLogin에 따라 같은 계정 또는 다른 계정의 세션을 준다.
//   다른 계정이면 서버의 "내 답"이 그 계정의 것으로 바뀐다. 앞 계정의 답은 서버에 그대로 있다(previousMine).
//   그래서 새 세션으로 앞 계정의 답 id에 PATCH를 보내면 서버는 404를 준다(answers 계약 PATCH ②).
import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { SAVED_ICON } from "../flow-01/fake-api";
import {
  q as qBefore,
  type AnswerItem,
  type Call,
  type FakeApi as BeforeApi,
  type Reply,
} from "../flow-02/fake-api";
import { browserBack, OTP, PHONE_DIGITS } from "./helpers";

/** 다른 계정의 닉네임과 그 계정이 이 시즌에 남긴 답(질문 1) */
export const OTHER_NICKNAME = "솔방울";
export const OTHER_BODY = "솔방울 계정이 남긴 겨울 산책 이야기";
/** 다른 계정으로 로그인한 뒤의 토스트(04-login.md Q4-3, 01-entry.md 1-C 문구 12-10 #211) */
export const LOGGED_IN_TOAST = "로그인했어요";
/** 03 경계 "지움" 줄의 문장(문구 5) */
export const ANSWER_GONE = "이 답은 이제 없어요";
/** 흐름 02 실패 띠의 앞부분(지금 규칙) */
export const FAILED_BAND = "남기지 못했어요";

export interface Accounts {
  /** 다음 번호 로그인이 될 계정. 기본 "same" */
  nextLogin: "same" | "other";
  /** 처음 계정(앞 계정)의 user.id */
  readonly firstUserId: string;
  /** 다른 계정의 user.id */
  readonly otherUserId: string;
  /** 지금 세션의 계정 */
  currentUserId(): string;
  /** 다른 계정으로 바뀐 뒤 서버에 남아 있는 앞 계정의 답 */
  readonly previousMine: AnswerItem[];
  /** 세션을 끊는다: 다음 요청부터 401 */
  cut(): void;
  /** 번호 로그인 응답(`POST /auth/otp/verify` 200)을 받은 수 */
  logins(): number;
}

/**
 * 공개 전 가짜 API에 계정 둘과 세션 끊기를 더한다. 이미 로그인한 사람(api.loggedIn)의 계정이 앞 계정이다.
 * `GET /auth/me`, `POST /auth/otp/request`, `POST /auth/otp/verify`를 덮어쓴다(다른 덮어쓰기는 건드리지 않는다).
 */
export function addAccounts(api: BeforeApi): Accounts {
  const firstUserId = api.userId;
  const otherUserId = randomUUID();
  let current = firstUserId;
  let verified = 0;
  const previousMine: AnswerItem[] = [];
  const state: Accounts = {
    nextLogin: "same",
    firstUserId,
    otherUserId,
    currentUserId: () => current,
    previousMine,
    cut: () => {
      api.loggedIn = false;
    },
    logins: () => verified,
  };
  const user = () => ({
    id: current,
    phone: "+8210****5678",
    login_method: "phone",
  });
  const unauthorized: Reply = {
    status: 401,
    body: { error: "unauthorized" },
    headers: { "www-authenticate": "Bearer" },
  };
  api.on("GET /auth/me", (_c, a) =>
    a.loggedIn ? { status: 200, body: { user: user() } } : unauthorized,
  );
  api.on("POST /auth/otp/request", () => ({
    status: 202,
    body: { expires_in: 180, resend_after: 60 },
  }));
  api.on("POST /auth/otp/verify", (c: Call, a) => {
    const b = (c.body ?? {}) as { code?: unknown };
    if (b.code !== OTP) return { status: 400, body: { error: "invalid_code" } };
    if (state.nextLogin === "other" && current === firstUserId) {
      // 다른 계정: 서버의 "내 답"은 그 계정의 것이다. 앞 계정의 답은 서버에 그대로 남는다.
      previousMine.push(...a.mine.splice(0, a.mine.length));
      a.nickname = OTHER_NICKNAME;
      a.mine.push({
        id: randomUUID(),
        question_id: qBefore(1).id,
        author_nickname: OTHER_NICKNAME,
        author_icon: a.icon ?? SAVED_ICON,
        created_at: new Date(Date.now() - 3_600_000).toISOString(),
        body: OTHER_BODY,
        is_mine: true,
        is_private: false,
      });
      current = otherUserId;
      (a as { userId: string }).userId = otherUserId;
    }
    a.loggedIn = true;
    verified += 1;
    return {
      status: 200,
      body: {
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        user: user(),
        is_new_user: false,
      },
      headers: {
        "set-cookie": `__Host-session=TOKEN-${randomUUID().replaceAll("-", "")}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`,
      },
    };
  });
  return state;
}

// ----- 로그인 시트(04-login.md 화면 순서 1–3). 한 줄 문장에 기대지 않는다(README 모호한 점) -----

const PHONE_LOGIN = "휴대폰 번호로 로그인";
const phoneField = (p: Page) => p.getByLabel("휴대폰 번호", { exact: true });
const otpField = (p: Page) => p.locator('input[autocomplete="one-time-code"]');

/** 열린 로그인 시트(어느 단계든): 번호 로그인 버튼, 번호 칸, 인증번호 칸 가운데 하나가 든 dialog */
export const loginDialog = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({
      has: p
        .getByRole("button", { name: PHONE_LOGIN, exact: true })
        .or(phoneField(p))
        .or(otpField(p)),
    })
    .last();

/** 로그인 시트가 열렸다 */
export async function expectLoginSheet(page: Page): Promise<void> {
  await expect(loginDialog(page), "로그인 시트").toBeVisible({
    timeout: 10_000,
  });
}

/** 열린 로그인 시트에서 번호 로그인을 끝까지 한다(번호 단계에서 시작해도 된다) */
export async function phoneLoginInSheet(page: Page): Promise<void> {
  await expectLoginSheet(page);
  if (!(await phoneField(page).isVisible())) {
    await page.getByRole("button", { name: PHONE_LOGIN, exact: true }).click();
  }
  await expect(phoneField(page)).toBeVisible();
  await phoneField(page).fill("");
  await phoneField(page).pressSequentially(PHONE_DIGITS);
  await page.getByRole("button", { name: /^인증번호 받기/ }).click();
  await expect(otpField(page)).toBeVisible();
  await otpField(page).pressSequentially(OTP);
}

/** 로그인 시트를 여는 단계에서 번호 입력 단계로 간다 */
export async function goToPhoneStep(page: Page): Promise<void> {
  await expectLoginSheet(page);
  await page.getByRole("button", { name: PHONE_LOGIN, exact: true }).click();
  await expect(phoneField(page)).toBeVisible();
}

/** 로그인 시트를 닫는 방법 셋(03 #506 표 "로그인 시트를 닫음(×·뒤로·Esc)", 04 분기표 "로그인 중 시트를 닫음") */
export type CloseLogin = "close_button" | "esc" | "back";
export async function closeLoginSheet(
  page: Page,
  how: CloseLogin,
): Promise<void> {
  await expectLoginSheet(page);
  if (how === "close_button")
    await loginDialog(page)
      .getByRole("button", { name: "닫기", exact: true })
      .first()
      .click();
  else if (how === "esc") await page.keyboard.press("Escape");
  else await browserBack(page);
  await expect(loginDialog(page), "로그인 시트가 닫힌다").toHaveCount(0);
}

// ----- 화면 감시 -----

export interface TextWatch {
  /** text가 화면(보이는 글)에 나타난 횟수. since(ms, Date.now())를 주면 그 뒤만 센다 */
  count(text: string, since?: number): number;
}

/**
 * 페이지보다 먼저 심는 감시: 보이는 글(document.body.innerText)에 texts가 나타날 때마다 센다(사라졌다 다시 나타나면 또 센다).
 * 잠깐 떴다 사라지는 토스트·띠·시트도 잡는다. 새로고침을 지나도 센 수가 남는다. 페이지마다 한 번만 부른다.
 */
export async function watchTexts(
  page: Page,
  texts: string[],
): Promise<TextWatch> {
  const log: { text: string; at: number }[] = [];
  await page.exposeBinding("__myAnswerTextSeen", (_src, text: string) => {
    log.push({ text, at: Date.now() });
  });
  await page.addInitScript((ts: string[]) => {
    const present = new Set<string>();
    const w = window as unknown as {
      __myAnswerTextSeen: (t: string) => Promise<void>;
    };
    let queued = false;
    const scan = () => {
      queued = false;
      const body = document.body;
      if (!body) return;
      const shown = body.innerText;
      for (const x of ts) {
        if (shown.includes(x)) {
          if (!present.has(x)) {
            present.add(x);
            void w.__myAnswerTextSeen(x);
          }
        } else present.delete(x);
      }
    };
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(scan);
    };
    new MutationObserver(schedule).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
  }, texts);
  return {
    count: (text, since = 0) =>
      log.filter((e) => e.text === text && e.at >= since).length,
  };
}

/** 화면의 보이는 글과 모든 입력칸 값 */
export async function screenText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const fields = [...document.querySelectorAll("textarea, input")].map(
      (el) => (el as HTMLTextAreaElement | HTMLInputElement).value,
    );
    return [document.body.innerText, ...fields].join("\n");
  });
}
