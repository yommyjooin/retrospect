// 이 탭이 "다른 탭에서 계정이 바뀜"을 모른 채 저장을 누를 때(#755)의 손잡이.
// 가짜 서버의 거절 규칙은 ../x-account.ts에 있다. 여기서는 순서를 만들고, 나간 요청과 뜬 글을 적는다.
import {
  test as base,
  expect,
  type BrowserContext,
  type Page,
  type Request,
} from "@playwright/test";
import { API_ORIGIN } from "../flow-04/fake-api";
import {
  holdNext,
  loginByPhone,
  otpField,
  pathname,
  phoneField,
  phoneLogin,
  requestCode,
  settle,
} from "../auth-late-check/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  endSessionOnServer,
  type Account,
  type Tabs,
} from "../login-change/helpers";
import { statusExactly } from "../history-entries/helpers";
import { isAccountWrite } from "../x-account";

/** W-755a(docs/content/account-changed-copy-755.md) */
export const CHANGED = "로그인한 계정이 바뀌어서 처리하지 못했어요.";
export const changedToast = (p: Page) => statusExactly(p, CHANGED);

/** 나간 쓰기 하나. account는 X-Account의 값이고 머리가 없으면 undefined */
export interface Sent {
  key: string;
  account: string | undefined;
}

export interface Seen {
  /** 로그인이 필요한 쓰기(나간 차례) */
  writes: Sent[];
  /** 이 글이 화면에 새로 나타난 횟수(잠깐 떴다 사라진 것도 센다) */
  times: (text: string) => number;
}

/** 나타나면 세는 글: W-755a와, 거절 뒤 어느 줄에도 없어야 하는 성공·끝 문장 */
export const NEVER = [
  "남겼어요",
  "이 답은 이제 없어요",
  "한마디를 썼어요",
  "질문을 추가했어요",
  "계정을 지웠어요",
  "고쳐 남겼어요",
  "답을 지웠어요",
  "이제 나만 봐요",
  "다시 남겼어요",
] as const;

async function record(context: BrowserContext): Promise<Seen> {
  const writes: Sent[] = [];
  const shown: string[] = [];
  context.on("request", (r: Request) => {
    const url = new URL(r.url());
    if (url.origin !== API_ORIGIN || !isAccountWrite(r.method(), url.pathname))
      return;
    writes.push({
      key: `${r.method()} ${url.pathname}`,
      account: r.headers()["x-account"],
    });
  });
  await context.exposeBinding("__seen755", (_s, text: string) => {
    shown.push(text);
  });
  await context.addInitScript(
    (texts: string[]) => {
      const now = new Set<string>();
      const scan = () => {
        const notices = Array.from(
          document.querySelectorAll('[role="status"], [role="alert"]'),
          (el) => el.textContent.replace(/\s+/g, " ").trim(),
        );
        for (const t of texts) {
          if (!notices.includes(t)) now.delete(t);
          else if (!now.has(t)) {
            now.add(t);
            (window as unknown as { __seen755: (t: string) => void }).__seen755(
              t,
            );
          }
        }
      };
      new MutationObserver(scan).observe(document, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    },
    [CHANGED, ...NEVER],
  );
  return { writes, times: (t) => shown.filter((x) => x === t).length };
}

/**
 * 모든 시험에 붙는 검사: 로그인이 필요한 쓰기가 X-Account 없이 나가지 않는다. 화면별 시험이 다른 것을 보더라도 빠진 요청이 여기서 잡힌다.
 */
export const test = base.extend<{ seen: Seen }>({
  seen: [
    async ({ context }, use) => {
      const seen = await record(context);
      await use(seen);
      expect(
        seen.writes.filter((w) => w.account === undefined).map((w) => w.key),
        "X-Account 없이 나간 쓰기",
      ).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** 이 탭의 localStorage와 sessionStorage */
export const deviceText = (p: Page) =>
  p.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );

/** 거절 뒤 어디에서나 같은 것: W-755a가 toast번, 성공·끝 문장과 앞 계정의 글이 없고, 열린 창이 없다 */
export async function expectNothingOfThePrevious(
  page: Page,
  seen: Seen,
  o: { toast: 0 | 1; gone?: readonly string[] },
): Promise<void> {
  if (o.toast === 1) await expect(changedToast(page)).toHaveCount(1);
  expect(seen.times(CHANGED), "W-755a가 뜬 횟수").toBe(o.toast);
  expect(NEVER.filter((t) => seen.times(t) > 0)).toEqual([]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const all = `${await page.evaluate(() =>
    [
      document.body.innerText,
      ...Array.from(
        document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
          "input, textarea",
        ),
        (el) => el.value,
      ),
    ].join("\n"),
  )}\n${await deviceText(page)}`;
  for (const text of o.gone ?? []) expect(all).not.toContain(text);
}

/**
 * 이 탭이 모르는 까닭.
 * - notice_lost: 쿠키만 바뀌고 알림이 끝내 오지 않는다(흉내. Chromium에서는 만들지 못했다, README "브라우저 측정")
 * - notice_not_sent_yet: 다른 탭이 로그인했지만 자기 프로필을 읽는 중이라 아직 알리지 않았다
 * - recheck_running: 알림은 왔고 이 탭의 GET /auth/me가 아직 답을 받지 못했다
 * 뒤의 둘은 앞 세션이 서버에서 먼저 끝난 때다(30일 만료 등). 이 탭은 로그아웃 알림을 받은 적이 없다.
 */
export type Order = "notice_lost" | "notice_not_sent_yet" | "recheck_running";
export const ORDERS: readonly Order[] = [
  "notice_lost",
  "notice_not_sent_yet",
  "recheck_running",
];

/**
 * 이 브라우저의 쿠키가 who의 것이 된다. 이 탭은 모른다. 돌려준 함수는 멈춘 것을 풀고 그 결과가 이 탭에 닿을 때까지 기다린다.
 * quiet가 참이면 이 탭의 요청이 모두 끝날 때까지 기다린다(붙잡은 요청이 있으면 거짓으로 부른다)
 */
export async function switchUnnoticed(
  t: Tabs,
  who: Account,
  order: Order,
): Promise<(quiet?: boolean) => Promise<void>> {
  const { world, a, b, tracker } = t;
  if (order === "notice_lost") {
    world.become(who);
    return () => settle(a, tracker);
  }
  endSessionOnServer(t);
  world.next = who;
  await b.goto("/");
  await expect(phoneLogin(b)).toBeVisible();
  const held =
    order === "recheck_running"
      ? holdNext(world.api, "GET /auth/me", { page: a })
      : holdNext(world.api, "GET /me/profile", { page: b });
  if (order === "recheck_running") await loginByPhone(b);
  else {
    await b.bringToFront();
    await phoneLogin(b).click();
    await phoneField(b).fill("01012345678");
    await requestCode(b).click();
    await otpField(b).fill("123456");
  }
  await held.arrived;
  expect(world.account?.id).toBe(who.id);
  await a.bringToFront();
  return async (quiet = true) => {
    const answered =
      order === "recheck_running"
        ? a.waitForResponse((r) => new URL(r.url()).pathname === "/auth/me")
        : null;
    held.release();
    if (answered) await (await answered).finished();
    await expect.poll(() => pathname(b)).toBe("/seasons");
    await letFramesPass(a);
    if (quiet) await settle(a, tracker);
  };
}

/** 지금부터 이 탭이 받는 앱 코드(js)를 붙잡는다. 돌려준 함수가 모두 푼다 */
export async function holdScripts(page: Page): Promise<() => void> {
  const waiting: (() => void)[] = [];
  let open = false;
  await page.route(/\/_app\/.*\.js/, async (route) => {
    if (!open) await new Promise<void>((go) => waiting.push(go));
    await route.continue();
  });
  return () => {
    open = true;
    for (const go of waiting) go();
  };
}
