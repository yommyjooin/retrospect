// 넘겨보기(시안 4-1–4-7) 화면을 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름·시안 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 마당·읽기 시트 손잡이는 흐름 03 ①(../flow-03/helpers.ts)의 것을 그대로 쓴다.
import { expect, type Locator, type Page } from "@playwright/test";
import type { Question } from "../flow-03/fake-api";
import {
  answerCard,
  answerCards,
  escapeRe,
  exactly,
  myOrnament,
  nameTag,
  openReadSheet,
  openYard,
  ornament,
  peopleTab,
  personAnswerLines,
  readSheet,
  unfold,
  unfoldPerson,
  YARD_PATH,
} from "../flow-03/helpers";

export { escapeRe, exactly };

// ----- 넘겨보기 화면 -----

/** 왼쪽 위 ←(시안 html `flipback` aria-label "뒤로") */
export const flipBack = (p: Page) => p.getByRole("button", { name: "뒤로", exact: true });
/** 아래 ←/→(시안 html `.fnav` aria-label) */
export const prevAnswer = (p: Page) => p.getByRole("button", { name: "이전 답", exact: true });
export const nextAnswer = (p: Page) => p.getByRole("button", { name: "다음 답", exact: true });

/**
 * 넘겨보기 화면: "뒤로"·"이전 답"·"다음 답"을 모두 품은 가장 안쪽 요소.
 * 시안은 화면 한 장(`.scr`)에 셋을 둔다. 아래에 깔린 읽기 시트·마당은 이 안에 없다.
 */
export const flipScreen = (p: Page) =>
  p
    .locator("*")
    .filter({ has: flipBack(p) })
    .filter({ has: prevAnswer(p) })
    .filter({ has: nextAnswer(p) })
    .last();

/** 넘겨보기 머리 질문(4-1·4-2, 질문별만): 버튼, 이름이 질문 글, aria-expanded */
export const headQuestion = (p: Page, x: Question) =>
  flipScreen(p).getByRole("button", { name: x.text, exact: true });

/** 스크린리더 문장(시안 "접근성": 바뀔 때마다 aria-live "{닉네임}님의 답. {질문}") */
const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="log"]';
export const flipLive = (p: Page) => p.locator(LIVE).filter({ hasText: /님의 답\. / });
export const lineOf = (nickname: string, x: Question) => `${nickname}님의 답. ${x.text}`;

/** 지금 카드가 이 사람의 이 질문 답인가(aria-live 문장으로 본다) */
export async function expectAt(page: Page, nickname: string, x: Question): Promise<void> {
  await expect(flipLive(page)).toHaveText(exactly(lineOf(nickname, x)));
}

// ----- 끝 장(시안 "문구" 끝 장, 자리 문구) -----

export const toListButton = (p: Page) => p.getByRole("button", { name: "목록으로 돌아가기", exact: true });
export const toTreeButton = (p: Page) => p.getByRole("button", { name: "트리로 돌아가기", exact: true });
/** 한 통씩 넘겨 읽기 끝 장의 주 버튼 */
export const goTreeButton = (p: Page) => p.getByRole("button", { name: "트리로 가기", exact: true });
export const nextPersonButton = (p: Page, nickname: string) =>
  p.getByRole("button", { name: `다음 사람, ${nickname}`, exact: true });
export const anyNextPersonButton = (p: Page) => p.getByRole("button", { name: /^다음 사람, / });
const endButtons = (p: Page) =>
  flipScreen(p).getByRole("button", { name: /^(목록으로 돌아가기|트리로 돌아가기|트리로 가기)$/ });

export const PERSON_END = /님 답을 끝까지 넘겼어요|내 답을 끝까지 넘겼어요/;
export const MIXED_END_TITLE = "모두 넘겨 읽었어요";
export const MIXED_END_LINE = "이제 트리를 누르면 질문이나 함께한 사람을 골라 읽을 수 있어요.";
export const EMPTY_MINE_LINE = "질문을 골라 지금 남겨도 바로 함께 읽어요.";
export const WRITE_FROM_EMPTY = "질문 보고 쓰기";
/** 한 통씩 넘겨 읽기 카드의 소인(시안 4-4 "12.25 도착") */
export const STAMP_WORD = "도착";

// ----- 한 통씩 넘겨 읽기의 입구(연출 끝 장면, flows 6) -----

export const mixedEntry = (p: Page) => p.getByRole("button", { name: "한 통씩 넘겨 읽기", exact: true });
export const skipReveal = (p: Page) => p.getByRole("button", { name: "건너뛰기", exact: true });

/**
 * 공개일 연출 끝 장면에서 "한 통씩 넘겨 읽기"를 누른다. 보는 계정은 연출을 아직 보지 않았어야 한다(revealSeenAt: null).
 * 움직임 줄이기면 연출은 끝 장면부터다(시안 1-5). 그래도 연출이 돌면 "건너뛰기"로 끝 장면에 간다.
 */
export async function openMixedFlip(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(YARD_PATH);
  const either = mixedEntry(page).or(skipReveal(page));
  await expect(either.first()).toBeVisible({ timeout: 15_000 });
  if (!(await mixedEntry(page).isVisible())) await skipReveal(page).click();
  await mixedEntry(page).click();
  await expect(flipBack(page)).toBeVisible();
}

// ----- 다른 입구 -----

/**
 * 읽기 시트 → 질문 줄 펼침 → 이 사람의 답 카드 → 질문별 넘겨보기.
 * #714(12-22 밤, 07 "[질문] 칸: 접힌 줄과 펼침" "잃는 것"): 내 답 카드는 넘겨보기를 열지 않고 내 답 읽기를 연다(#870).
 * 넘겨보기는 남의 카드에서 열고 ←로 내 답에 닿는다(내 답이 질문별 순서의 첫 장). 그래서 이름이 "…, 넘겨 읽기"인
 * 이 사람의 카드가 없으면(내 카드) 첫 남의 카드로 열고 "이전 답"을 눌러 이 사람의 장까지 간다.
 */
export async function openQuestionFlip(page: Page, x: Question, nickname: string): Promise<void> {
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, x);
  // 내 카드(글에 "(나)")는 넘겨보기 입구가 아니다
  const others = answerCards(page).filter({ hasNotText: /\(나\)/ });
  const target = answerCard(page, nickname).filter({ hasNotText: /\(나\)/ });
  await expect(others.first()).toBeVisible();
  if ((await target.count()) > 0) {
    await target.click();
    await expect(flipBack(page)).toBeVisible();
    return;
  }
  await others.first().click();
  await expect(flipBack(page)).toBeVisible();
  await flipToAnswerOf(page, x, nickname);
}

/** 열린 넘겨보기에서 이 사람의 답까지 앞으로 넘긴다. 내 카드는 넘겨보기 입구가 아니라서 내 답은 이렇게 간다 */
export async function flipToAnswerOf(page: Page, x: Question, nickname: string): Promise<void> {
  await expect(flipLive(page)).toHaveText(/님의 답\. /);
  for (let i = 0; i < 10; i += 1) {
    const at = (await flipLive(page).innerText().catch(() => "")).trim();
    if (at === lineOf(nickname, x)) return;
    await prevAnswer(page).click();
    await expect(flipLive(page)).not.toHaveText(exactly(at));
  }
  await expectAt(page, nickname, x);
}

/**
 * 읽기 시트 [함께한 사람] → 사람 줄 펼침 → 펼친 목록의 첫 답 줄 → 사람별 넘겨보기(그 답부터).
 * 12-16 #460: 사람 줄은 넘겨보기를 열지 않고 그 아래에 답 목록을 펼친다. 첫 답 줄부터 열면 앞 판(사람 줄 → 첫 답)과 같은 장에서 시작한다.
 * 답이 없는 사람(빈 줄)은 이 길로 넘겨보기에 닿지 않는다(../read-sheet-people/).
 */
export async function openPersonFlipFromSheet(page: Page, nickname: string): Promise<void> {
  await openYard(page);
  await openReadSheet(page);
  await peopleTab(page).click();
  const panel = await unfoldPerson(page, nickname);
  await personAnswerLines(panel).first().click();
  await expect(flipBack(page)).toBeVisible();
}

/** 마당 얼굴 장식 → 이름표 → 사람별 넘겨보기 */
export async function openPersonFlipFromYard(page: Page, nickname: string, mine = false): Promise<void> {
  await openYard(page);
  await (mine ? myOrnament(page, nickname) : ornament(page, nickname)).click();
  await nameTag(page, nickname).click();
  await expect(flipBack(page)).toBeVisible();
}

export { readSheet };

// ----- 넘기기와 차례 모으기 -----

export const END = "(끝 장)";

/** 지금 카드: 끝 장이면 END, 아니면 aria-live 문장 */
export async function flipState(page: Page): Promise<string> {
  const ends = endButtons(page);
  if ((await ends.count()) > 0 && (await ends.first().isVisible())) return END;
  const live = flipLive(page);
  if ((await live.count()) === 0) return "";
  return ((await live.first().textContent()) ?? "").trim();
}

/** 상태가 before에서 바뀔 때까지 기다리고 새 상태를 돌려준다 */
export async function stateAfter(page: Page, before: string): Promise<string> {
  let now = before;
  await expect
    .poll(async () => (now = await flipState(page)), { timeout: 5_000, message: `"${before}"에서 넘어가지 않았다` })
    .not.toBe(before);
  return now;
}

/** 상태가 ms 동안 그대로인가 */
export async function stateStays(page: Page, before: string, ms = 700): Promise<void> {
  await page.waitForTimeout(ms);
  expect(await flipState(page)).toBe(before);
}

/** 지금 카드부터 "다음 답"을 눌러 끝 장까지 간다. 지나간 상태(끝 장 포함)를 차례대로 돌려준다 */
export async function walkToEnd(page: Page, max = 60): Promise<string[]> {
  const seen: string[] = [];
  let cur = "";
  await expect.poll(async () => (cur = await flipState(page)), { timeout: 5_000 }).not.toBe("");
  for (let i = 0; i < max; i += 1) {
    seen.push(cur);
    if (cur === END) return seen;
    await nextAnswer(page).click();
    cur = await stateAfter(page, cur);
  }
  throw new Error(`끝 장에 닿지 않았다: ${seen.join(" / ")}`);
}

/** aria-live 문장을 (닉네임, 질문 글)로 나눈다 */
export function parseLine(line: string): { nickname: string; question: string } | null {
  const m = /^(.+?)님의 답\. (.+)$/.exec(line);
  return m?.[1] && m[2] ? { nickname: m[1], question: m[2] } : null;
}

/** 카드 가운데에서 가로로 끈다(스와이프). dx < 0이면 왼쪽(다음), dx > 0이면 오른쪽(이전) */
export async function swipe(page: Page, target: Locator, dx: number, dy = 0): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error("끌 카드가 보이지 않는다");
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(box.height / 2, 40);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
}

/** 넘겨보기 화면 안에서 trigger 뒤 ms 동안 돌던 움직임(Web Animations·CSS 전환)의 가장 많은 수 */
export async function runningAnimationsAfter(
  page: Page,
  trigger: () => Promise<void>,
  ms = 500,
): Promise<number> {
  const root = flipScreen(page);
  await root.evaluate((el, dur) => {
    const w = window as unknown as { __flipMax?: Promise<number> };
    w.__flipMax = new Promise<number>((resolve) => {
      let max = 0;
      const t0 = performance.now();
      const tick = () => {
        const n = document.getAnimations().filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          const d = Number(a.effect?.getComputedTiming().duration ?? 0);
          return target instanceof Node && el.contains(target) && a.playState === "running" && d > 0;
        }).length;
        max = Math.max(max, n);
        if (performance.now() - t0 < dur) requestAnimationFrame(tick);
        else resolve(max);
      };
      requestAnimationFrame(tick);
    });
  }, ms);
  await trigger();
  return page.evaluate(() => (window as unknown as { __flipMax?: Promise<number> }).__flipMax ?? Promise.resolve(-1));
}
