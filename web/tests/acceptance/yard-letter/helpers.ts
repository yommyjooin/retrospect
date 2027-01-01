// 마당 아래 "공개일 질문" 우체통(#871 첫 조각)의 손잡이.
// 명세: docs/design/flows/reading-together-871.md 10-3(마당의 우체통), 10-9, 10-10. 이름 약속은 README "구현이 맞춰야 할 공개 이름".
// 가짜 API는 ../past-season-yard-293(흐름 03 가짜 + 로그인 + 닫힘·지난 시즌)과 ../login-change(계정 여럿)의 것을 고치지 않고 쓴다.
// 순서는 요청을 붙잡았다 푸는 것으로 만든다. 화면의 타이머는 page.clock으로 돌린다.
import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import { settle, trackApi } from "../auth-late-check/helpers";
import {
  ME,
  QUESTIONS,
  REVEAL_QUESTION,
  standardSeeds,
  type FakeApi,
  type Reply,
  type Seed,
} from "../flow-03/fake-api";
import { YARD_PATH, anyTree } from "../flow-03/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  closeNew,
  closeRead,
  paper,
  settled,
  writer,
} from "../my-answer/helpers";
import { installYard, type YardOptions } from "../past-season-yard-293/helpers";
import { whenStill } from "../when-still";

export const NAME = "공개일 질문";
export const LETTER = REVEAL_QUESTION.text;
export const SECOND = "다시 만나고 싶은 문장은 무엇인가요?";
export const THIRD = "읽고 나서 누구에게 말을 걸고 싶나요?";
/** 내가 공개일 질문에 남긴 답 */
export const MINE = "조금 떨리고 많이 따뜻해요";
export const DRAFT = "천천히 읽고 나서 적어 보는 글";
export const LEFT = "남겼어요";
export const LIST = "GET /invites/{code}/answers";
export const LEAVE = "POST /invites/{code}/answers";

// ----- 우체통 -----

export const SAID = "새 질문이 있어요";
export type MailboxLook = "empty" | "flag" | "letter";
/** 접근 이름(10-9 "우체통의 모습 넷") */
export const MAILBOX_NAMES: Record<MailboxLook, string> = {
  empty: "공개일 질문",
  flag: "새 질문이 있어요. 공개일 질문 열어보기",
  letter: "공개일 질문. 내 답 보기",
};

/** 우체통 단추. look을 주면 그 모습일 때만 찾는다 */
export const mailbox = (p: Page, look?: MailboxLook): Locator =>
  p.locator(
    `[data-yard-letter]${look === undefined ? "" : `[data-mailbox="${look}"]`}`,
  );
export const anyMailbox = (p: Page): Locator => p.locator("[data-yard-letter]");
/** 우체통의 말(보이는 글) */
export const said = (p: Page): Locator =>
  mailbox(p).getByText(SAID, { exact: true });

/** 우체통이 하나이고 이 모습이다. hushed면 안내가 떠 있어 말만 숨은 때다 */
export async function expectMailbox(
  page: Page,
  look: MailboxLook,
  o: { hushed?: boolean } = {},
): Promise<void> {
  await expect(anyMailbox(page), "우체통은 하나다").toHaveCount(1);
  await expect(mailbox(page)).toHaveAttribute("data-mailbox", look);
  await expect(mailbox(page)).toBeVisible();
  await expect(mailbox(page)).toHaveRole("button");
  await expect(mailbox(page)).toHaveAccessibleName(MAILBOX_NAMES[look]);
  if (look === "flag" && o.hushed !== true)
    await expect(said(page), "말이 보인다").toBeVisible();
  else
    await expect(
      page.getByText(SAID).filter({ visible: true }),
      "말이 보이지 않는다",
    ).toHaveCount(0);
}

/** 마당에 우체통도, 그 말도, 질문 글도 없다. 마당이 다 그려진 뒤에 부른다 */
export async function expectNoMailbox(
  page: Page,
  questions: readonly string[] = [LETTER],
): Promise<void> {
  await expect(anyMailbox(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: new RegExp(NAME), includeHidden: true }),
  ).toHaveCount(0);
  for (const text of [SAID, NAME, ...questions])
    await expect(page.getByText(text)).toHaveCount(0);
}

/**
 * 지금부터 우체통이 거친 모습을 차례로 적는다(없으면 "none"). 잠깐 깜박인 것도 남는다.
 * 문서를 새로 열면 다시 부른다
 */
export async function watchLooks(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __looks871: string[] }).__looks871 = seen;
    const look = () => {
      const now =
        document
          .querySelector("[data-yard-letter]")
          ?.getAttribute("data-mailbox") ?? "none";
      if (seen.at(-1) !== now) seen.push(now);
    };
    look();
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-mailbox"],
    });
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { __looks871: string[] }).__looks871,
    );
}

/** 우체통 단추의 자리 */
export const boxOf = (page: Page): Promise<Box> =>
  whenStill(mailbox(page), (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 두 때의 자리가 같다. 0.5px까지 같다고 본다 */
export function expectSameBox(now: Box, before: Box): void {
  for (const k of ["x", "y", "w", "h"] as const)
    expect(Math.abs(now[k] - before[k]), `우체통의 ${k}`).toBeLessThanOrEqual(
      0.5,
    );
}

// ----- 사람과 시즌 -----

/** 내가 공개일 질문에 답했다 */
export const withMine = (isPrivate = false): Seed[] => [
  ...standardSeeds(),
  {
    by: ME,
    q: "reveal",
    body: MINE,
    at: "2026-12-25T11:00:00Z",
    private: isPrivate,
  },
];

/** 내 답의 세 경우: 없음, 보이는 답, 나만 보는 답 */
export const MY_ANSWERS = [
  { id: "no_answer", seeds: standardSeeds, mine: false },
  { id: "my_answer", seeds: () => withMine(), mine: true },
  { id: "my_private_answer", seeds: () => withMine(true), mine: true },
] as const;

/** 이 시즌의 공개일 질문을 이 글들로 바꾼다. 첫 질문의 id는 그대로라 q: "reveal" 답이 첫 질문의 답이다 */
export function setLetters(api: FakeApi, texts: readonly string[]): void {
  const before = QUESTIONS.filter((x) => x.answer_phase === "before_reveal");
  api.questions.splice(
    0,
    api.questions.length,
    ...before,
    ...texts.map((text, i) => ({
      ...REVEAL_QUESTION,
      id: i === 0 ? REVEAL_QUESTION.id : randomUUID(),
      position: before.length + 1 + i,
      text,
    })),
  );
}

export interface Yard {
  api: FakeApi;
  tracker: ReturnType<typeof trackApi>;
}

/** 공개 후 시즌을 깐다. 페이지는 아직 열지 않는다. 기본은 공개일 질문에 답하지 않은 함께한 사람 */
export async function install(page: Page, o: YardOptions = {}): Promise<Yard> {
  const tracker = trackApi(page);
  const api = await installYard(page, { stage: "revealed", ...o });
  return { api, tracker };
}

/** 마당을 열고 요청이 모두 끝날 때까지 */
export async function enter(page: Page, y: Yard): Promise<void> {
  await page.goto(YARD_PATH);
  await expect(anyTree(page)).toBeVisible();
  await settle(page, y.tracker);
}

export async function openYard(page: Page, o: YardOptions = {}): Promise<Yard> {
  const y = await install(page, o);
  await enter(page, y);
  return y;
}

/** 첫 진입 안내처럼 저절로 사라지는 것이 다 지나가게 화면의 시계를 돌린다 */
export async function letNoticesPass(page: Page, y: Yard): Promise<void> {
  await page.clock.runFor(8_000);
  await settle(page, y.tracker);
}

// ----- 답 목록 -----

export type ListFailure = "unavailable" | "cut";
export const LIST_FAILURES: readonly ListFailure[] = ["unavailable", "cut"];
const failure = (f: ListFailure): Reply =>
  f === "cut"
    ? { status: 0, abort: true }
    : { status: 503, body: { error: "unavailable" } };

export interface ListGate {
  /** 지금까지 받은 답 목록 요청 수 */
  count: () => number;
  /** 지금부터 도착하는 요청을 붙잡는다 */
  hold: () => void;
  /** 붙잡은 요청을 모두 보내고 더 붙잡지 않는다 */
  release: () => void;
  /** null이면 평소 응답, 아니면 실패. 응답은 보내는 때의 값으로 정한다 */
  fail: (f: ListFailure | null) => void;
}

/** 답 목록 요청을 붙잡고 실패하게 한다. 마당을 열기 전에 부른다 */
export function gateList(api: FakeApi): ListGate {
  let n = 0;
  let failing: ListFailure | null = null;
  let holding = false;
  let waiting: (() => void)[] = [];
  const usual = api.overrides.get(LIST);
  api.on(LIST, async (call, a) => {
    n += 1;
    if (holding) await new Promise<void>((go) => waiting.push(go));
    return failing === null ? usual?.(call, a) : failure(failing);
  });
  return {
    count: () => n,
    hold: () => {
      holding = true;
    },
    release: () => {
      holding = false;
      const go = waiting;
      waiting = [];
      for (const f of go) f();
    },
    fail: (f) => {
      failing = f;
    },
  };
}

/** 답 목록을 받는 중인 마당에서 우체통을 눌러 기다리게 한다 */
export async function pressAndWait(
  page: Page,
  gate: ListGate,
  l: Locator = mailbox(page),
): Promise<void> {
  await expect(l).toBeVisible();
  await expect(l, "모르는 동안은 빈 우체통").toHaveAttribute(
    "data-mailbox",
    "empty",
  );
  await l.click();
  await expect(l, "기다리는 것을 화면 읽기에 알린다").toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect.poll(gate.count).toBeGreaterThan(0);
  await letFramesPass(page);
  await expectNoWriter(page);
}

// ----- 글쓰기, 시트, 토스트 -----

/** 화면 읽기에서 가린 것까지, 읽기 시트가 문서에 없다 */
export const expectNoSheet = (p: Page) =>
  expect(
    p.locator('[role="tab"]').filter({ hasText: "함께한 사람" }),
    "읽기 시트가 없다",
  ).toHaveCount(0);
export async function expectNoWriter(page: Page): Promise<void> {
  await expect(page.locator("textarea")).toHaveCount(0);
  await expect(writer(page)).toHaveCount(0);
}

/** 새 답 쓰기: 이 질문, 이 글. 키보드가 열린다. 읽기 시트가 뒤에 없다 */
export async function expectNewWriter(
  page: Page,
  o: { question?: string; text?: string; focused?: boolean } = {},
): Promise<void> {
  await expect(writer(page)).toHaveCount(1);
  await expect(
    writer(page).getByText(o.question ?? LETTER, { exact: true }).first(),
  ).toBeVisible();
  await expect(paper(page)).toHaveValue(o.text ?? "");
  await expect(paper(page)).toBeEditable();
  if (o.focused !== false)
    await expect(paper(page), "키보드가 열린다").toBeFocused();
  await expect(closeNew(page)).toBeVisible();
  await expectNoSheet(page);
}

/** 마당만 있다: 글쓰기, 시트, 창이 없고 주소가 마당이다 */
export async function expectYardOnly(page: Page): Promise<void> {
  await expect(anyTree(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectNoWriter(page);
  await expectNoSheet(page);
  expect(new URL(page.url()).pathname).toBe(YARD_PATH);
}

/** 마당이고 초점이 우체통에 있다 */
export async function expectBackOnMailbox(
  page: Page,
  l: Locator = mailbox(page),
): Promise<void> {
  await expectYardOnly(page);
  await expect(l).toHaveCount(1);
  await expect(l, "초점이 우체통에 있다").toBeFocused();
}

/** 글이 있는 상태 알림(말풍선, 토스트) */
export const notices = (p: Page) =>
  p
    .locator('[role="status"], [role="alert"]')
    .filter({ hasText: /\S/, visible: true });

/** 창 밖의 "다시 시도" 단추(토스트). 읽기 시트 안의 "다시 시도하기"는 세지 않는다 */
export const retryToast = (p: Page) =>
  p
    .getByRole("button", { name: /^다시 시도/ })
    .and(p.locator(':not([role="dialog"] *)'));

/**
 * 지금부터 창 밖에 "다시 시도" 단추가 한 번이라도 그려졌는지 적는다.
 * 토스트는 저절로 사라지므로 나중에 화면만 보면 놓친다. 문서를 새로 열면 다시 부른다
 */
export async function watchRetryToast(
  page: Page,
): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const w = window as unknown as { __retry871: number };
    w.__retry871 = 0;
    const look = () => {
      const there = Array.from(document.querySelectorAll("button")).some(
        (b) =>
          b.textContent.trim().startsWith("다시 시도") &&
          b.closest('[role="dialog"]') === null,
      );
      if (there) w.__retry871 += 1;
    };
    look();
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { __retry871: number }).__retry871,
    );
}

/** 닫는 길 셋 */
export const CLOSES = ["back", "close_button", "esc"] as const;
export type Close = (typeof CLOSES)[number];
/** 글쓰기를 닫는다. 보이는 모양(새 답 쓰기, 내 답 읽기)의 ×를 쓴다 */
export async function closeBy(page: Page, how: Close): Promise<void> {
  await settled(writer(page));
  if (how === "back") await page.evaluate(() => history.back());
  else if (how === "esc") await page.keyboard.press("Escape");
  else await closeNew(page).or(closeRead(page)).click();
}

// ----- 방문 기록 -----

/**
 * 앞으로 가기. 기록이 옮겨진 것까지 Playwright가 기다린다(앞 기록이 없으면 그대로다).
 * 그 뒤 요청이 비고 화면을 몇 번 그릴 때까지 둔다
 */
export async function goForward(
  page: Page,
  tracker: Yard["tracker"],
): Promise<void> {
  await page.goForward();
  await settle(page, tracker);
  await letFramesPass(page);
}
export async function goBack(
  page: Page,
  tracker: Yard["tracker"],
): Promise<void> {
  await page.goBack();
  await settle(page, tracker);
  await letFramesPass(page);
}

/**
 * 지금부터 입력칸이 한 번이라도 생기면 적는다. 잠깐 떴다 닫힌 글쓰기도 잡는다.
 * 문서를 새로 열어도 이어진다. 한 페이지에서 한 번만 부른다
 */
export async function watchWriter(page: Page): Promise<() => number> {
  let n = 0;
  await page.exposeFunction("__sawWriter871", () => {
    n += 1;
  });
  const look = () => {
    const w = window as unknown as { __sawWriter871: () => Promise<void> };
    let there = false;
    const check = () => {
      const now = document.querySelector("textarea") !== null;
      if (now && !there) void w.__sawWriter871();
      there = now;
    };
    check();
    new MutationObserver(check).observe(document, {
      subtree: true,
      childList: true,
    });
  };
  await page.addInitScript(look);
  await page.evaluate(look);
  return () => n;
}
