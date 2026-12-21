// 시즌 안 화면 공통(#568) 손잡이. 셀렉터는 역할·접근 가능한 이름·명세 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통: 목록 카드 · 한 장 화면 [12/25] (12-19 #568)".
import { expect, type Locator, type Page } from "@playwright/test";
import {
  GONE_LINE,
  MY_PLACEHOLDER,
  RETRY,
  WROTE_TOAST,
  escapeRe,
  meMark,
} from "../hanmadi/helpers";
import {
  openScreen,
  type CommentSeed,
  type OpenOptions,
  type Opened,
  type ScreenId,
} from "./fake";

export { GONE_LINE, MY_PLACEHOLDER, RETRY, WROTE_TOAST, escapeRe, meMark };

// ----- 문구(명세에 따옴표로 정해진 것) -----

/** 미리보기 실패 줄·한 장 한마디 자리 실패 줄의 글(flows 11 이름 표 "미리보기 실패 줄", 07 Q7-19 문장) */
export const PREVIEW_FAIL = "한마디를 불러오지 못했어요.";
/**
 * 앞 판(12-19 #568) 카드 아래 띠의 미리보기 없는 모양 "열기" + ›. 12-21 대표 #644 3번("카드열기는 안b가 좋은데, 댓글 없을 때 화살표도
 * 가운데가 아니라 아래쪽 우측에 위치.")으로 이 글자는 카드에 없다. 없는지 볼 때만 쓴다.
 */
export const OPEN_WORD = "열기";
/** 다이어리 ⋯ 의 읽는 이름(flows 11 "목록 카드" 접근성) */
export const ACTIONS_NAME = "이 답에 할 수 있는 것";
/** 목록 카드에 없는 이름(flows 11 "글자 링크·이름 있는 단추") */
export const BANNED_NAMES = [
  "더 읽기",
  "접기",
  "크게 보기",
  "한마디 보기",
  "펼치기",
] as const;
/** 한 장 화면 머리의 ←. 몸이 넘겨보기 사람별 모양(AnswerFlip)과 같다(flows 11 "한 장 화면" 몸)라 넘겨보기 이름 그대로 */
export const BACK_NAME = "뒤로";
/** 둥근 앞·뒤 단추. 넘겨보기와 같은 이름(위와 같은 이유) */
export const PREV_NAME = "이전 답";
export const NEXT_NAME = "다음 답";

// ----- 질문·본문(글에 숫자가 없다: 개수 검사에서 날짜만 빼면 숫자가 남지 않게) -----

export const QS = [
  "어릴 적 겨울에 가장 좋아한 것은?",
  "요즘 아침마다 하는 작은 일은?",
  "다가올 해에 배워 보고 싶은 것은?",
  "올해 가장 오래 걸은 길은?",
  "요즘 자주 듣는 노래는?",
  "올해 새로 사귄 친구는?",
  "가장 따뜻했던 저녁은?",
  "요즘 기다려지는 작은 낙은?",
  "올해 처음 해 본 일은?",
  "자주 가는 동네 가게는?",
  "올해 가장 크게 웃은 날은?",
  "내년 봄에 가 보고 싶은 곳은?",
  "요즘 읽는 책은?",
  "올해 고마웠던 사람은?",
] as const;

export const SHORT_BODIES = [
  "눈 오는 날 골목에서 썰매 타기",
  "창문을 열고 숨을 크게 쉬기",
  "바느질로 앞치마 만들기",
  "강가 산책길 끝까지",
  "겨울 플레이리스트",
  "뜨개 모임에서 만난 이웃",
  "할머니 댁 부엌에서 떡국",
  "퇴근길 붕어빵",
  "혼자 기차 타고 바다 보기",
  "모퉁이 빵집",
  "눈사람이 쓰러진 날",
  "남쪽 섬 바닷가",
  "두꺼운 소설 한 권",
  "늘 먼저 연락해 준 친구",
] as const;

/** 4줄을 훨씬 넘는 답(좁은 화면·넓은 화면 모두). 끝 글은 목록에서 가려지고 한 장에서 보인다 */
export const LONG_TAIL = "LONG-TAIL-END 마지막 문장은 한 장에서만 보인다.";
export const LONG_BODY =
  "올해는 뜨개를 처음 배웠다. 처음에는 코를 잡는 것도 어려워서 몇 번이나 풀고 다시 떴다. ".repeat(
    8,
  ) + LONG_TAIL;

/** 답 n개(질문 QS 차례, 본문 SHORT_BODIES 차례). long에 든 번호는 긴 본문 */
export function answers(
  n: number,
  long: readonly number[] = [],
): { q: string; body: string }[] {
  return Array.from({ length: n }, (_, i) => ({
    q: QS[i] ?? `질문 ${"가".repeat(i)}`,
    body: long.includes(i) ? LONG_BODY : (SHORT_BODIES[i] ?? "짧은 답"),
  }));
}

/** 그 화면 세계에서 한마디를 쓴 때(아지트: 공개 뒤 12-26, 다이어리: 공개 뒤 12-05). k가 클수록 나중 */
export function commentAt(screen: ScreenId, k: number): string {
  const base =
    screen === "azit"
      ? Date.parse("2026-12-26T00:30:00+09:00")
      : Date.parse("2026-12-05T09:00:00+09:00");
  return new Date(base + k * 60 * 60 * 1000).toISOString();
}

/** 한마디 쓴 날의 화면 글("12월 26일"/"12월 5일"). 미리보기에는 날짜가 없다(flows 11 "카드 아래 띠") */
export const commentDay = (screen: ScreenId) =>
  screen === "azit" ? "12월 26일" : "12월 5일";

export const C_OLD = "하늘이 남긴 첫 한마디";
export const C_NEW = "눈오리가 남긴 새 한마디";
export const C_MINE = "내가 남긴 한마디";
export const C_HIDDEN = "답 주인이 숨긴 한마디";

/** n번째 답에 하늘(먼저)·눈오리(나중) 한마디 둘. 최신순 미리보기는 눈오리 것 */
export function twoOn(screen: ScreenId, n: number): CommentSeed[] {
  return [
    { on: n, by: "하늘", body: C_OLD, at: commentAt(screen, 0) },
    { on: n, by: "눈오리", body: C_NEW, at: commentAt(screen, 1) },
  ];
}

// ----- 화면 요소 -----

/** 목록 카드 모두: article, 이름이 "{날짜}에 남긴 답"(flows 11 "목록 카드" 접근성) */
export const cards = (p: Page) =>
  p.getByRole("article", { name: /에 남긴 답$/ });
/** 이 질문의 목록 카드: 질문 글이 이름인 단추를 품은 카드 */
export const card = (p: Page, q: string) =>
  cards(p).filter({ has: p.getByRole("button", { name: q, exact: true }) });
/** 카드의 질문 단추(누르는 영역이 카드 전체) */
export const cardButton = (p: Page, q: string) =>
  card(p, q).getByRole("button", { name: q, exact: true });

/** 한 장 화면: role=dialog, 머리에 ←("뒤로")가 있다(flows 11 "한 장 화면" 역할·몸) */
export const onePage = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({ has: p.getByRole("button", { name: BACK_NAME, exact: true }) });
export const pageBack = (p: Page) =>
  onePage(p).getByRole("button", { name: BACK_NAME, exact: true });
export const prevButton = (p: Page) =>
  onePage(p).getByRole("button", { name: PREV_NAME, exact: true });
export const nextButton = (p: Page) =>
  onePage(p).getByRole("button", { name: NEXT_NAME, exact: true });
/** 한 장의 한마디 목록(07 "한마디 목록" 이름 그대로) */
export const pageList = (p: Page) =>
  onePage(p).getByRole("list", { name: "한마디", exact: true });
export const pageItems = (p: Page) => pageList(p).getByRole("listitem");

/** 화면에 보이는 한마디 입력 줄(아지트 "…님에게 한마디", 다이어리 "내 답에 한마디") */
export const visibleInputs = (p: Page) =>
  p
    .getByPlaceholder(
      new RegExp(`(님에게 한마디|^${escapeRe(MY_PLACEHOLDER)})$`),
    )
    .filter({ visible: true });
/** 화면에 보이는 "쓰기" 단추 */
export const visibleSends = (p: Page) =>
  p
    .getByRole("button", { name: "쓰기", exact: true })
    .filter({ visible: true });
/** 화면에 보이는 "다시 시도하기" */
export const visibleRetries = (p: Page) =>
  p.getByRole("button", { name: RETRY, exact: true }).filter({ visible: true });
/** 미리보기 실패 줄(목록): role=status, 글에 실패 문장 */
export const previewFailLine = (p: Page) =>
  p.getByRole("status").filter({ hasText: PREVIEW_FAIL });
/** 실패 문장이 화면 어디든(목록 줄·카드 안·한 장) 몇 번 보이는가 */
export const visibleFailTexts = (p: Page) =>
  p.getByText(PREVIEW_FAIL).filter({ visible: true });

export const toast = (p: Page, text: string) =>
  p
    .getByRole("status")
    .filter({ hasText: new RegExp(`^\\s*${escapeRe(text)}\\s*$`) });

// ----- 준비 -----

/** 가짜를 깔고 시즌 안 화면을 열어 첫 카드가 보일 때까지 */
export async function openList(
  page: Page,
  screen: ScreenId,
  o: OpenOptions,
): Promise<Opened> {
  const opened = await openScreen(page, screen, o);
  if (!o.noGoto && opened.questions[0])
    await expect(card(page, opened.questions[0])).toBeVisible();
  return opened;
}

/** 카드의 질문 단추를 눌러 한 장을 연다 */
export async function openCard(page: Page, q: string): Promise<void> {
  await cardButton(page, q).scrollIntoViewIfNeeded();
  await cardButton(page, q).click();
  await expect(onePage(page)).toBeVisible();
}

/** 한 장에서 지금 보이는 장의 질문(아는 질문 중 뷰포트 안 한 장 화면에 보이는 것). 없으면 null */
export async function shownQuestion(
  page: Page,
  questions: readonly string[],
): Promise<string | null> {
  const dialog = onePage(page);
  if ((await dialog.count()) === 0) return null;
  const found = await dialog.first().evaluate((root, qs) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const hits = new Set<string>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? "").trim();
      if (!qs.includes(t)) continue;
      const el = n.parentElement;
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.left < vw &&
        r.bottom > 0 &&
        r.top < vh
      )
        hits.add(t);
    }
    return [...hits];
  }, questions as string[]);
  if (found.length > 1)
    throw new Error(`한 장에 질문이 둘 이상 보인다: ${found.join(" / ")}`);
  return found[0] ?? null;
}

export async function expectShown(
  page: Page,
  questions: readonly string[],
  q: string,
): Promise<void> {
  await expect
    .poll(() => shownQuestion(page, questions), { timeout: 5_000 })
    .toBe(q);
}

/** 이 요소 안 글 + aria-label·title·alt·자리표시 */
export async function textAndLabelsOf(scope: Locator): Promise<string> {
  return scope.evaluate((root) => {
    const attrs: string[] = [];
    for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
      for (const a of [
        "aria-label",
        "aria-description",
        "title",
        "alt",
        "placeholder",
      ]) {
        const v = el.getAttribute(a);
        if (v) attrs.push(v);
      }
    }
    return `${root.textContent ?? ""}\n${attrs.join("\n")}`;
  });
}

/** 날짜 글("12월 1일", "2025년 12월 1일")을 뺀 글 */
export const withoutDates = (t: string) =>
  t.replace(/(\d{4}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일/gu, "");

/** 요소의 뷰포트 기준 위쪽 자리 */
export async function viewportTop(l: Locator): Promise<number> {
  return l.evaluate((el) => el.getBoundingClientRect().top);
}

/** 이 질문들의 카드가 지금 뷰포트 기준 어디에 있는가(위쪽 자리) */
export async function cardTops(
  page: Page,
  questions: readonly string[],
): Promise<number[]> {
  const out: number[] = [];
  for (const q of questions) out.push(await viewportTop(card(page, q)));
  return out;
}

/** 지금 초점 요소가 한 장 화면 안의 제목(heading)인가 */
export async function focusIsPageHeading(page: Page): Promise<boolean> {
  return onePage(page).evaluate((root) => {
    const a = document.activeElement;
    if (!a || !root.contains(a)) return false;
    const isHeading = (el: Element) =>
      /^H[1-6]$/.test(el.tagName) || el.getAttribute("role") === "heading";
    return (
      isHeading(a) || a.closest("h1,h2,h3,h4,h5,h6,[role=heading]") !== null
    );
  });
}

/**
 * 카드 본문이 4줄 뒤에서 잘려 있는가: 본문 끝 글을 잘라 내는 조상의 보이는 높이를 본문 줄 높이로 나눈 값(줄 수).
 * 잘리지 않았으면 null.
 */
export async function clippedLines(tail: Locator): Promise<number | null> {
  return tail.evaluate((el) => {
    const lh =
      parseFloat(getComputedStyle(el).lineHeight) ||
      parseFloat(getComputedStyle(el).fontSize) * 1.5;
    for (
      let n: HTMLElement | null = el as HTMLElement;
      n;
      n = n.parentElement
    ) {
      const cs = getComputedStyle(n);
      if (
        n.scrollHeight > n.clientHeight + 1 &&
        cs.overflow !== "visible" &&
        cs.overflowY !== "visible"
      ) {
        return n.clientHeight / lh;
      }
      if (n.tagName === "ARTICLE" || n.getAttribute("role") === "article")
        return null;
    }
    return null;
  });
}

/** 카드 안에 흐림(그라디언트 배경 또는 mask)이 있는가. ::before·::after 포함 */
export async function hasFade(scope: Locator): Promise<boolean> {
  return scope.evaluate((root) => {
    const all = [root, ...Array.from(root.querySelectorAll("*"))];
    for (const el of all) {
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        const mask =
          cs.getPropertyValue("mask-image") ||
          cs.getPropertyValue("-webkit-mask-image");
        if (/gradient/.test(cs.backgroundImage) || /gradient/.test(mask))
          return true;
      }
    }
    return false;
  });
}

/** 아지트 쪽 남의 화면이면 자리표시, 다이어리면 "내 답에 한마디" */
export const pageInput = (p: Page, o: Opened) =>
  onePage(p).getByPlaceholder(o.placeholder, { exact: true });
export const pageSend = (p: Page) =>
  onePage(p).getByRole("button", { name: "쓰기", exact: true });

/** 실제 시간으로 잠깐 기다린다(요청이 더 나가지 않는지 볼 때) */
export const settle = (page: Page, ms = 1_200) => page.waitForTimeout(ms);

// ----- 카드 아래 띠와 꺾쇠(12-21 대표 #644 3번) -----
// 한마디가 있으면(미리보기할 한마디를 받음) 카드 아래 띠 = 최근 한마디 + ›(띠 안 ›는 원 없음).
// 그 밖 모든 상태(한마디 0, 부르지 않음, 불러오는 중, 불러오기 실패, 읽을 수 없게 된 답, 모두 숨김)는 "열기" 띠가 없고 카드 오른쪽 아래 › 하나(장식).
// 높이: 띠가 없던 카드에 한마디가 오면 띠가 생겨 카드가 커진다(12-21 대표 "밀림 받아들이기").

/** 이 폴더 시험이 쓰는 한마디 글(미리보기가 없음을 볼 때 이 글이 카드에 없어야 한다) */
export const KNOWN_COMMENTS = [
  C_OLD,
  C_NEW,
  C_MINE,
  C_HIDDEN,
  "다온의 한마디",
] as const;

/** 카드 상자 기준 꺾쇠 하나의 자리와 성질 */
export interface Chevron {
  /** 카드 위 끝에서 꺾쇠 가운데까지 ÷ 카드 높이 */
  cy: number;
  /** 카드 왼쪽 끝에서 꺾쇠 가운데까지 ÷ 카드 폭 */
  cx: number;
  /** 카드 아래 끝 − 꺾쇠 아래 끝(px) */
  bottomGap: number;
  /** 카드 오른쪽 끝 − 꺾쇠 오른쪽 끝(px) */
  rightGap: number;
  /** 자신이나 조상이 aria-hidden="true"(장식) */
  hidden: boolean;
  /** 꺾쇠를 감싼 48px 이하 상자에 둥근 테두리나 바탕이 있다(원) */
  ring: boolean;
}

export interface CardCorner {
  text: string;
  /** 카드 오른쪽 30% 안의 꺾쇠 후보(글이 "›"뿐인 요소, 32px 이하 svg). 다이어리 ⋯ 단추 안은 뺀다 */
  chevrons: Chevron[];
}

/** 카드의 글과 오른쪽 꺾쇠 후보를 잰다. 클래스 이름에 기대지 않는다 */
export async function cardCorner(c: Locator): Promise<CardCorner> {
  return c.evaluate((card, actionsName) => {
    const cr = card.getBoundingClientRect();
    const out: {
      cy: number;
      cx: number;
      bottomGap: number;
      rightGap: number;
      hidden: boolean;
      ring: boolean;
    }[] = [];
    const shown = (el: Element) => {
      for (let n: Element | null = el; n && n !== card; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          parseFloat(cs.opacity) === 0
        )
          return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const transparent = (v: string) =>
      v === "transparent" || /rgba\([^)]*,\s*0\)$/.test(v);
    for (const el of Array.from(card.querySelectorAll("*"))) {
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
      const tag = el.tagName.toLowerCase();
      const isSvg = tag === "svg" && !el.parentElement?.closest("svg");
      if (own !== "›" && !isSvg) continue;
      const b = el.closest("button");
      if (
        b &&
        (b.getAttribute("aria-label") === actionsName ||
          (b.textContent ?? "").includes(actionsName))
      )
        continue;
      if (!shown(el)) continue;
      const r = el.getBoundingClientRect();
      if (isSvg && (r.width > 32 || r.height > 32)) continue;
      const cx = (r.left + r.width / 2 - cr.left) / cr.width;
      if (cx < 0.7) continue;
      let ring = false;
      for (let n: Element | null = el; n && n !== card; n = n.parentElement) {
        const nr = n.getBoundingClientRect();
        if (nr.width > 48 || nr.height > 48) break;
        const cs = getComputedStyle(n);
        const rounded = parseFloat(cs.borderTopLeftRadius) > 0;
        const edge =
          parseFloat(cs.borderTopWidth) > 0 &&
          cs.borderTopStyle !== "none" &&
          !transparent(cs.borderTopColor);
        const fill = !transparent(cs.backgroundColor);
        if (rounded && (edge || fill)) ring = true;
      }
      out.push({
        cy: (r.top + r.height / 2 - cr.top) / cr.height,
        cx,
        bottomGap: cr.bottom - r.bottom,
        rightGap: cr.right - r.right,
        hidden: el.closest('[aria-hidden="true"]') !== null,
        ring,
      });
    }
    return { text: card.textContent ?? "", chevrons: out };
  }, ACTIONS_NAME);
}

/** 꺾쇠가 카드 오른쪽 아래 구석에 하나, 장식인가. 문제 목록(없으면 빈 배열) */
function cornerProblems(s: CardCorner, ring: "no-ring" | "any"): string[] {
  const p: string[] = [];
  if (s.chevrons.length !== 1) {
    p.push(`카드 오른쪽의 꺾쇠 수 ${s.chevrons.length}(하나여야 한다)`);
    return p;
  }
  const v = s.chevrons[0] as Chevron;
  if (v.cy < 0.75 || v.bottomGap > 32)
    p.push(
      `꺾쇠가 아래가 아니다(세로 가운데 ${v.cy.toFixed(2)}, 아래 틈 ${v.bottomGap.toFixed(0)}px)`,
    );
  if (v.rightGap > 32)
    p.push(`꺾쇠가 오른쪽 끝이 아니다(오른쪽 틈 ${v.rightGap.toFixed(0)}px)`);
  if (!v.hidden) p.push("꺾쇠가 aria-hidden 장식이 아니다");
  if (ring === "no-ring" && v.ring) p.push("띠 안 꺾쇠에 원이 있다");
  return p;
}

/** 띠 없는 카드의 문제 목록 */
async function noBandProblems(c: Locator): Promise<string[]> {
  const s = await cardCorner(c);
  const p: string[] = [];
  if (s.text.includes(OPEN_WORD)) p.push(`"${OPEN_WORD}" 글자가 있다`);
  for (const t of KNOWN_COMMENTS)
    if (s.text.includes(t)) p.push(`미리보기 글 "${t}"이 있다`);
  if (/\(나\)/.test(s.text)) p.push("미리보기의 (나)가 있다");
  return [...p, ...cornerProblems(s, "any")];
}

/**
 * 한마디 미리보기가 없는 카드(12-21 #644 3번): "열기" 띠가 없고 미리보기 글이 없고, 카드 오른쪽 아래에 장식 › 하나.
 * 상태가 바뀌는 중이면 맞을 때까지 기다린다.
 */
export async function expectNoBand(c: Locator, what = ""): Promise<void> {
  await expect
    .poll(() => noBandProblems(c), {
      message: `${what} 띠 없는 카드(열기 없음, 오른쪽 아래 › 하나)`,
      timeout: 5_000,
    })
    .toEqual([]);
}

/** 한마디 미리보기 띠가 있는 카드: 미리보기 글, "열기" 없음, 띠 오른쪽(카드 오른쪽 아래) › 하나, 원 없음 */
export async function expectBand(
  c: Locator,
  preview: string,
  what = "",
): Promise<void> {
  await expect(c, `${what} 미리보기`).toContainText(preview);
  await expect(c).not.toContainText(OPEN_WORD);
  await expect
    .poll(async () => cornerProblems(await cardCorner(c), "no-ring"), {
      message: `${what} 띠의 › (오른쪽 아래, 장식, 원 없음)`,
      timeout: 5_000,
    })
    .toEqual([]);
}
