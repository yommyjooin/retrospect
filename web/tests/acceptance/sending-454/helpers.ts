// 답을 보내는 중의 닫기·뒤로·20초(#454, #744 2·3)의 손잡이. 명세: docs/design/flows/03-answer.md "보내는 중의 닫기 ×와 Esc".
// "보내는 중"은 답 요청(POST·PATCH·DELETE)을 가짜 서버에 닿기 전에 붙잡아 만든다. 고정 시간 기다림은 없다.
import { randomUUID } from "node:crypto";
import {
  expect,
  type Locator,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";
import { trackApi } from "../auth-late-check/helpers";
import { API_ORIGIN } from "../flow-01/fake-api";
import { q, type FakeApi } from "../flow-02/fake-api";
import { openSheet, openYard, questionSheet } from "../flow-02/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  closeEdit,
  closeNew,
  closeRead,
  deviceHas,
  discardSheet,
  leaveAgainIn,
  mineRow,
  newRow,
  paper,
  privateConfirmSheet,
  privateMineRow,
  replaceKeep,
  replaceSheet,
  tapToEdit,
  tempLoad,
  toastExactly,
  toPrivateIn,
  writer,
  alreadyLink,
  answerElsewhere,
} from "../my-answer/helpers";
import {
  deleteWindow,
  installLinkBefore,
  openDeleteWindow,
  windowKeep,
} from "../madang-delete/fixtures";

// ----- 문구(docs/content/answer-sending-copy-454.md, 03-answer.md "문구 자리") -----
const unsure = (what: string) =>
  `${what} 확인하지 못했어요. 한 번 더 눌러도 괜찮아요.`;
export const UNSURE_LEAVE = unsure("남겨졌는지");
export const UNSURE_SAVE = unsure("저장됐는지");
export const UNSURE_PRIVATE = unsure("바뀌었는지");
export const UNSURE_DELETE = unsure("지워졌는지");
export const FAILED_LEAVE = "남기지 못했어요. 다시 남겨 주세요.";
export const FAILED_SAVE = "저장하지 못했어요. 다시 해 주세요.";
export const FAILED_PRIVATE = "나만 보기로 바꾸지 못했어요. 다시 해 주세요.";
export const FAILED_DELETE = "지우지 못했어요. 다시 해 주세요.";
export const GONE = "이 답은 이제 없어요";
export const LIMIT_MS = 20_000;

/** 글 전체가 이것인 보이는 글. 끝 마침표는 있어도 없어도 된다 */
export const line = (scope: Page | Locator, text: string) =>
  scope
    .getByText(
      new RegExp(
        `^\\s*${text.replace(/\.$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.?\\s*$`,
      ),
    )
    .filter({ visible: true });

// ----- 붙잡기 -----

/** processed: 보낸 계정의 일로 이미 처리된 성공이 늦게 온다(가짜 서버의 답은 바꾸지 않는다). server: 놓은 때의 가짜 서버가 응답한다(그사이 계정이 바뀌었으면 `409 account_changed`, #755). cut: 연결이 끊김. 숫자·객체: 서버가 아무 일도 하지 않고 이 응답을 준다 */
export type Outcome =
  "server" | "processed" | "cut" | { status: number; error: string };
export const E500: Outcome = { status: 500, error: "internal" };
export const E404: Outcome = { status: 404, error: "not_found" };
export const E401: Outcome = { status: 401, error: "unauthorized" };

const isAnswerWrite = (method: string, path: string) =>
  (method === "POST" && /^\/invites\/[^/]+\/answers$/.test(path)) ||
  (["PATCH", "DELETE"].includes(method) && /^\/answers\/[^/]+$/.test(path));

export interface Wire {
  /** 화면이 보낸 답 요청(보낸 차례) */
  sent: { method: string; path: string; body: unknown }[];
  /** 화면이 끊었거나 끊긴 답 요청 수 */
  ended: () => number;
  /** 지금부터의 요청을 붙잡는다 */
  hold: () => void;
  /** 붙잡은 요청에 답하고, 그 뒤 요청은 평소대로 둔다 */
  release: (outcome?: Outcome) => void;
  /** 붙잡은 요청은 영영 그대로 두고, 그 뒤 요청은 평소대로 둔다 */
  letNextPass: () => void;
}

/** 붙잡은 요청에 이 결과로 답한다 */
async function answerWith(route: Route, outcome: Outcome): Promise<void> {
  if (outcome === "server") return route.fallback();
  if (outcome === "cut") return route.abort("internetdisconnected");
  const origin = route.request().headers()["origin"];
  const headers = {
    "access-control-allow-origin": origin ?? "*",
    "access-control-allow-credentials": "true",
    "content-type": "application/json",
  };
  if (outcome === "processed") {
    const method = route.request().method();
    if (method === "DELETE") return route.fulfill({ status: 204, headers });
    const raw = route.request().postData();
    const sent = (raw ? JSON.parse(raw) : {}) as {
      question_id?: string;
      body?: string;
      is_private?: boolean;
    };
    // 계약 answers.md AnswerItem
    return route.fulfill({
      status: method === "POST" ? 201 : 200,
      headers,
      body: JSON.stringify({
        answer: {
          id: randomUUID(),
          question_id: sent.question_id ?? randomUUID(),
          author_nickname: "앞사람",
          body: sent.body ?? "앞 계정의 답",
          is_mine: true,
          is_private: sent.is_private ?? false,
          created_at: "2026-12-10T10:00:00+09:00",
        },
      }),
    });
  }
  return route.fulfill({
    status: outcome.status,
    headers,
    body: JSON.stringify({ error: outcome.error }),
  });
}

/** 붙잡은 답 요청 하나 */
export interface HeldAnswer {
  method: string;
  path: string;
  body: unknown;
  release: (outcome?: Outcome) => void;
}

/** 답 요청마다 따로 붙잡는다(보낸 차례). 놓는 차례는 시험이 정한다. 가짜 서버를 깐 뒤에 부른다 */
export async function wireEach(page: Page): Promise<HeldAnswer[]> {
  const held: HeldAnswer[] = [];
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (!isAnswerWrite(req.method(), path)) return route.fallback();
    const raw = req.postData();
    const outcome = await new Promise<Outcome>((done) => {
      held.push({
        method: req.method(),
        path,
        body: raw ? (JSON.parse(raw) as unknown) : null,
        release: (o = "server") => done(o),
      });
    });
    await answerWith(route, outcome);
  });
  return held;
}

/** 이 탭의 답 요청에 건다. 가짜 서버를 깐 뒤에 부른다 */
export async function wireAnswers(page: Page): Promise<Wire> {
  const sent: Wire["sent"] = [];
  let ended = 0;
  let gate: Promise<Outcome> | undefined;
  let open: (o: Outcome) => void = () => undefined;
  page.on("requestfailed", (r) => {
    if (isAnswerWrite(r.method(), new URL(r.url()).pathname)) ended += 1;
  });
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (!isAnswerWrite(req.method(), path)) return route.fallback();
    const raw = req.postData();
    sent.push({
      method: req.method(),
      path,
      body: raw ? (JSON.parse(raw) as unknown) : null,
    });
    await answerWith(route, gate ? await gate : "server");
  });
  return {
    sent,
    ended: () => ended,
    hold: () => {
      gate = new Promise((done) => (open = done));
    },
    release: (outcome = "server") => {
      gate = undefined;
      open(outcome);
    },
    letNextPass: () => {
      gate = undefined;
    },
  };
}

// ----- 보내는 일 -----

export const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
export const MY_Q1 = "창문 열고 환기하기";
export const NEW_BODY = "이 기기에서 방금 쓴 털장갑 이야기";
export const EDITED = "고쳐 쓴 목도리 이야기";
export const ELSEWHERE = "다른 기기에서 먼저 남긴 목도리 이야기";

/** 단추든 링크든 이름이 정확히 이것 */
export const pressable = (scope: Page | Locator, name: string) =>
  scope
    .getByRole("button", { name, exact: true })
    .or(scope.getByRole("link", { name, exact: true }));

export interface Send {
  id: string;
  method: "POST" | "PATCH" | "DELETE";
  /** 누르기 전 이름과 보내는 중 이름 */
  idle: string;
  busy: string;
  /** 단추가 있는 곳: 글쓰기, 또는 그 위의 시트·창 */
  scope: (p: Page) => Locator;
  /** 시트·창이면 머무는 쪽 단추 */
  keep?: (p: Page) => Locator;
  /** 글쓰기의 닫기 × */
  close: (p: Page) => Locator;
  done: string;
  failed: string;
  unsure: string;
  /** 로그인해 누르기 바로 앞까지 간다. wire를 걸기 전이다 */
  arrive: (p: Page) => Promise<FakeApi>;
}

const TWO = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];
const PRIVATE_FIRST = [
  { question: 0, body: MY_Q0, is_private: true },
  { question: 1, body: MY_Q1 },
];

async function sheetWith(
  page: Page,
  mine: { question: number; body: string; is_private?: boolean }[],
): Promise<FakeApi> {
  const { api } = await installLinkBefore(page, { mine });
  await openYard(page);
  await openSheet(page);
  return api;
}

export async function startNew(page: Page): Promise<FakeApi> {
  const api = await sheetWith(page, [{ question: 1, body: MY_Q1 }]);
  await newRow(page, q(0)).click();
  await paper(page).fill(NEW_BODY);
  return api;
}

export async function startRead(page: Page): Promise<FakeApi> {
  const api = await sheetWith(page, TWO);
  await mineRow(page, q(0)).click();
  await expect(closeRead(page)).toBeVisible();
  return api;
}

export async function startPrivateRead(page: Page): Promise<FakeApi> {
  const api = await sheetWith(page, PRIVATE_FIRST);
  await privateMineRow(page, q(0)).click();
  await expect(leaveAgainIn(page)).toBeVisible();
  return api;
}

/** 임시 저장된 글을 만들고 내 답 읽기까지 간다(#458 "생기는 길 (b)") */
export async function startWithTemp(
  page: Page,
  existingPrivate = false,
): Promise<FakeApi> {
  const api = await startNew(page);
  await expect.poll(() => deviceHas(page, NEW_BODY)).toBe(true);
  answerElsewhere(api, q(0), ELSEWHERE, existingPrivate);
  await pressable(writer(page), "남기기").click();
  await alreadyLink(page).click();
  await expect(tempLoad(page)).toBeVisible();
  return api;
}

export const NEW: Send = {
  id: "new_answer",
  method: "POST",
  idle: "남기기",
  busy: "남기는 중…",
  scope: writer,
  close: closeNew,
  done: "남겼어요",
  failed: FAILED_LEAVE,
  unsure: UNSURE_LEAVE,
  arrive: startNew,
};
export const EDIT: Send = {
  id: "save_edit",
  method: "PATCH",
  idle: "저장",
  busy: "저장 중…",
  scope: writer,
  close: closeEdit,
  done: "고쳐 남겼어요",
  failed: FAILED_SAVE,
  unsure: UNSURE_SAVE,
  arrive: async (page) => {
    const api = await startRead(page);
    await tapToEdit(page);
    await paper(page).fill(EDITED);
    await expect(closeEdit(page)).toBeVisible();
    return api;
  },
};
export const AGAIN: Send = {
  id: "leave_again",
  method: "PATCH",
  idle: "다시 남기기",
  busy: "다시 남기는 중…",
  scope: writer,
  close: closeRead,
  done: "다시 남겼어요",
  failed: FAILED_SAVE,
  unsure: UNSURE_SAVE,
  arrive: startPrivateRead,
};
export const TO_PRIVATE: Send = {
  id: "make_private",
  method: "PATCH",
  idle: "나만 보기",
  busy: "바꾸는 중…",
  scope: privateConfirmSheet,
  keep: (p) => pressable(privateConfirmSheet(p), "그대로 두기"),
  close: closeRead,
  done: "이제 나만 봐요",
  failed: FAILED_PRIVATE,
  unsure: UNSURE_PRIVATE,
  arrive: async (page) => {
    const api = await startRead(page);
    await toPrivateIn(page).click();
    await expect(privateConfirmSheet(page)).toBeVisible();
    return api;
  },
};
export const REMOVE: Send = {
  id: "delete",
  method: "DELETE",
  idle: "지우기",
  busy: "지우는 중…",
  scope: deleteWindow,
  keep: windowKeep,
  close: closeRead,
  done: "답을 지웠어요",
  failed: FAILED_DELETE,
  unsure: UNSURE_DELETE,
  arrive: async (page) => {
    const api = await startRead(page);
    await openDeleteWindow(page);
    return api;
  },
};
/** 불러온 고치기의 바꿔 남기기 확인 시트 */
export const REPLACE: Send = {
  id: "replace_sheet",
  method: "PATCH",
  idle: "저장",
  busy: "저장 중…",
  scope: replaceSheet,
  keep: replaceKeep,
  close: closeEdit,
  done: "고쳐 남겼어요",
  failed: FAILED_SAVE,
  unsure: UNSURE_SAVE,
  arrive: async (page) => {
    const api = await startWithTemp(page);
    await tempLoad(page).click();
    await expect(paper(page)).toHaveValue(NEW_BODY);
    await pressable(writer(page), "저장").click();
    await expect(replaceSheet(page)).toBeVisible();
    return api;
  },
};
export const IN_WRITER = [NEW, EDIT, AGAIN];
export const IN_SHEET = [TO_PRIVATE, REMOVE, REPLACE];
export const SENDS = [...IN_WRITER, ...IN_SHEET];

export const idleButton = (p: Page, s: Send) => pressable(s.scope(p), s.idle);
export const busyButton = (p: Page, s: Send) => pressable(s.scope(p), s.busy);

export interface Sending {
  api: FakeApi;
  wire: Wire;
}

/** 눌러서 답 요청이 서버로 가는 길에 있다 */
export async function sending(page: Page, s: Send): Promise<Sending> {
  const api = await s.arrive(page);
  const wire = await wireAnswers(page);
  wire.hold();
  await pressNow(page, s, wire);
  return { api, wire };
}

/** 바꿔 남기기는 실패하면 시트가 닫히고 다음 "저장"이 다시 묻는다(03 #506 표). 그 시트를 다시 연다 */
async function openAgain(page: Page, s: Send): Promise<void> {
  if (s !== REPLACE || (await s.scope(page).count()) > 0) return;
  await pressable(writer(page), s.idle).click();
  await expect(s.scope(page)).toBeVisible();
}

export async function pressNow(page: Page, s: Send, wire: Wire): Promise<void> {
  const before = wire.sent.length;
  await openAgain(page, s);
  await idleButton(page, s).click();
  await expect.poll(() => wire.sent.length).toBe(before + 1);
  expect(wire.sent.at(-1)?.method).toBe(s.method);
}

// ----- 누르는 길 -----

export const WAYS = ["finger", "mouse", "keyboard"] as const;
export type Way = (typeof WAYS)[number];

/** aria-disabled인 단추도 사람처럼 누른다(Playwright의 click은 풀릴 때까지 기다린다) */
export async function press(
  page: Page,
  target: Locator,
  way: Way,
): Promise<void> {
  if (way === "keyboard") {
    await target.focus();
    await expect(target, "포커스를 받는다").toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
  } else {
    const box = await target.boundingBox();
    if (!box) throw new Error("누를 단추가 보이지 않는다");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (way === "finger") await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
  await letFramesPass(page, 4);
}

// ----- 모양 -----

/** ×의 흐림: 단추 자신과 그 안의 요소에서 가장 낮은 opacity */
const dimOf = (close: Locator) =>
  close.evaluate((el) =>
    Math.min(
      ...[el, ...el.querySelectorAll("*")].map((x) =>
        Number(getComputedStyle(x).opacity),
      ),
    ),
  );

export async function expectCloseDimmed(close: Locator): Promise<void> {
  await expect(close, "이름 그대로 보인다").toBeVisible();
  await expect(close).toHaveAttribute("aria-disabled", "true");
  expect(await close.getAttribute("disabled")).toBeNull();
  await expect.poll(() => dimOf(close)).toBeCloseTo(0.4, 2);
}

export async function expectCloseUsual(close: Locator): Promise<void> {
  await expect(close).toBeVisible();
  await expect(close).not.toHaveAttribute("aria-disabled", "true");
  await expect.poll(() => dimOf(close)).toBe(1);
}

/** 누른 단추가 "…중…"이다. 스크린리더 이름은 보이는 글과 같다 */
export async function expectBusy(page: Page, s: Send): Promise<void> {
  const b = busyButton(page, s);
  await expect(b).toBeVisible();
  await expect(b).toHaveAttribute("aria-busy", "true");
  await expect(b).toHaveAttribute("aria-disabled", "true");
  expect(await b.getAttribute("disabled")).toBeNull();
  expect(await b.getAttribute("aria-label")).toBeNull();
  await expect(idleButton(page, s)).toHaveCount(0);
}

export async function expectIdle(page: Page, s: Send): Promise<void> {
  const b = idleButton(page, s);
  await expect(b).toBeVisible();
  await expect(b).not.toHaveAttribute("aria-busy", "true");
  await expect(b).not.toHaveAttribute("aria-disabled", "true");
  await expect(busyButton(page, s)).toHaveCount(0);
}

/** 보내는 화면이 그대로다: 글쓰기, 그 위의 시트·창, 보내는 중 단추. 나가기 확인 시트는 없다 */
export async function expectStillSending(
  page: Page,
  s: Send,
  wire: Wire,
): Promise<void> {
  await letFramesPass(page, 4);
  await expect(discardSheet(page)).toHaveCount(0);
  await expect(s.scope(page)).toBeVisible();
  await expect(writer(page)).toBeAttached();
  await expectBusy(page, s);
  expect(wire.sent, "요청은 하나다").toHaveLength(1);
}

export { deviceHas, letFramesPass, paper, questionSheet, writer };

/** 실패 문장이 나오는 곳: 나만 보기·지우기는 그 시트·창 안, 나머지는 글쓰기 */
export const told = (p: Page, s: Send, text: string) =>
  line(s === TO_PRIVATE || s === REMOVE ? s.scope(p) : p, text);

/** 실패한 뒤 다시 누를 수 있다. 바꿔 남기기는 시트가 닫히고 고치기에 머문다 */
export async function expectAfterFailure(p: Page, s: Send): Promise<void> {
  if (s === REPLACE) {
    await expect(s.scope(p)).toHaveCount(0);
    await expect(pressable(writer(p), s.idle)).toBeVisible();
    await expect(paper(p)).toHaveValue(NEW_BODY);
  } else await expectIdle(p, s);
}

/** 다음 답 요청 하나가 브라우저에서 끝날 때까지(끊김은 실패로 끝난다). 놓기 전에 부르고, 놓은 뒤 기다린다 */
export function answerEnds(page: Page, outcome: Outcome): Promise<unknown> {
  const mine = (r: Request) =>
    isAnswerWrite(r.method(), new URL(r.url()).pathname);
  return outcome === "cut"
    ? page.waitForEvent("requestfailed", mine)
    : page.waitForEvent("requestfinished", mine);
}

export interface Told {
  text: string;
  /** 지금까지 한때에 함께 있었던 알림들. 바뀔 때마다 하나 */
  seen: () => Promise<string[][]>;
}
/** 응답이 오기 전에 부른다. 토스트는 2초라 나중에 보면 놓칠 수 있어 나타난 것을 모두 적는다(같은 문서 안) */
export async function willTell(page: Page, text: string): Promise<Told> {
  await page.evaluate(() => {
    const seen: string[][] = [];
    (window as unknown as { __notices: string[][] }).__notices = seen;
    let last = "[]";
    const look = () => {
      // noticeLines와 같은 것을 센다
      const now = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[role="alert"], [role="status"]',
        ),
        (el) => el.textContent.trim(),
      ).filter((t) => t !== "" && !t.includes("님의 답. "));
      if (JSON.stringify(now) === last) return;
      last = JSON.stringify(now);
      if (now.length > 0) seen.push(now);
    };
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    look();
  });
  return {
    text,
    seen: () =>
      page.evaluate(
        () => (window as unknown as { __notices: string[][] }).__notices,
      ),
  };
}

/** 이 글이 새로 나타난 수를 센다(같은 문서 안) */
export async function countSaid(
  page: Page,
  text: string,
): Promise<() => Promise<number>> {
  await page.evaluate((want) => {
    const w = window as unknown as { __said454: number };
    w.__said454 = 0;
    let on = false;
    const check = () => {
      const now = Array.from(
        document.querySelectorAll('[role="status"], [role="alert"]'),
      ).some((el) => el.textContent.includes(want));
      if (now && !on) w.__said454 += 1;
      on = now;
    };
    new MutationObserver(check).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, text);
  return () =>
    page.evaluate(() => (window as unknown as { __said454: number }).__said454);
}

export const pathname = (page: Page) => new URL(page.url()).pathname;

/** 앱 안 이동(문서를 새로 열지 않음)으로 이 주소를 연다. 그 화면에 닿는 길마다 단추가 달라 링크 하나로 간다 */
export async function goInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((href) => {
    (window as unknown as { __same454: boolean }).__same454 = true;
    const a = document.createElement("a");
    a.href = href;
    document.body.append(a);
    a.click();
    a.remove();
  }, path);
  await expect.poll(() => decodeURI(pathname(page))).toBe(path);
  await letFramesPass(page);
  expect(
    await page.evaluate(
      () => (window as unknown as { __same454?: boolean }).__same454,
    ),
    "같은 문서다",
  ).toBe(true);
}

// ----- 멈춘 시계와 토스트 -----

/** 두 글이 알림 자리에 함께 있었던 적이 있는가 */
export async function countTogether(
  page: Page,
  one: string,
  two: string,
): Promise<() => Promise<boolean>> {
  await page.evaluate(
    ([x, y]) => {
      const w = window as unknown as { __both454: boolean };
      w.__both454 = false;
      const has = (t: string) =>
        Array.from(document.querySelectorAll('[role="status"]')).some((el) =>
          el.textContent.includes(t),
        );
      new MutationObserver(() => {
        if (has(x) && has(y)) w.__both454 = true;
      }).observe(document, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    },
    [one, two] as const,
  );
  return () =>
    page.evaluate(
      () => (window as unknown as { __both454: boolean }).__both454,
    );
}

/** 시계를 멈춘다. 토스트가 저절로 사라지지 않는다 */
export async function stopClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
}

/** 멈춘 시계를 진짜 시간의 1/4 빠르기로 돌리면서 이 일을 한다. 느린 기계에서도 토스트가 그사이 끝나지 않는다 */
export async function slowly(
  page: Page,
  act: () => Promise<void>,
): Promise<void> {
  const state = { done: false };
  const doing = act().finally(() => {
    state.done = true;
  });
  let last = performance.now();
  while (!state.done) {
    const step = Math.floor((performance.now() - last) / 4);
    if (step > 0) last += step * 4;
    await page.clock.runFor(step);
  }
  await doing;
}

/** 이 토스트가 사라질 때까지 시계를 돌린다. 단추가 있는 토스트는 더 오래 보인다(12절 5초) */
export async function untilGone(page: Page, text: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.clock.runFor(250);
        return toastExactly(page, text).count();
      },
      { intervals: [20] },
    )
    .toBe(0);
}

/** 멈춘 시계에서는 rAF도 멈춰 `settle`이 끝나지 않는다. 요청이 끝나기를 기다리고 시계를 조금씩(모두 0.1초) 돌린다 */
export async function landHeld(
  page: Page,
  one: HeldAnswer | undefined,
  outcome: Outcome,
): Promise<void> {
  if (!one) throw new Error("붙잡은 요청이 없다");
  const tracker = trackApi(page);
  const got = answerEnds(page, outcome);
  one.release(outcome);
  await got;
  for (let i = 0; i < 5; i += 1) {
    await page.clock.runFor(20);
    await expect.poll(() => tracker.inFlight()).toBe(0);
  }
}
