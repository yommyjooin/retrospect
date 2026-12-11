// 흐름 03 ③④ 손잡이: 공개일 연출·다시 보기·16명 이상 마당(이슈 #282).
// 셀렉터는 역할·접근 가능한 이름·정한 문구만 쓴다(README "구현이 맞춰야 할 공개 이름"). 자리 문구는 이 파일의 상수 한 곳에만 둔다.
// 시계: 흐름 03 가짜 API(installApi)가 page.clock.install로 브라우저 시계를 NOW에서 흐르게 둔다.
// 연출 단계 시간과 5초는 이 가짜 시계(setTimeout·requestAnimationFrame·performance.now·Date)로 멈추고 민다(README "시계").
import { expect, type Locator, type Page } from "@playwright/test";
import { ME, type Seed } from "../flow-03/fake-api";
import { REPLAY, YARD_PATH, readSheet, readTree } from "../flow-03/helpers";

export { REPLAY, YARD_PATH };

/** 본 기록 요청(answers 계약 POST /invites/{code}/reveal-seen) */
export const SEEN_POST = "POST /invites/{code}/reveal-seen";

// ----- 연출 -----

/** 건너뛰기(정함 11-18, reveal-spec 3절): 1단계부터 끝 장면 직전까지 */
export const skipButton = (p: Page) =>
  p.getByRole("button", { name: "건너뛰기", exact: true });
/** 연출 장면(reveal-spec 8절: role=group, aria-label "공개일 장면. …"). 화면 탭을 받는 곳 */
export const revealScene = (p: Page) =>
  p.getByRole("group", { name: /^공개일 장면/ });
/** 4단계 안내(정함 11-18 "트리에 불을 켜 볼까요?", role=status) */
export const ASK_TITLE = "트리에 불을 켜 볼까요?";
export const askStatus = (p: Page) =>
  p.getByRole("status").filter({ hasText: ASK_TITLE });
/** 4단계 내 사람 둘레 버튼(시안 aria-label "내 불빛을 트리에 걸기") */
export const myLightButton = (p: Page) =>
  p.getByRole("button", { name: "내 불빛을 트리에 걸기", exact: true });
/** 끝 장면 제목(정함, flows 6 끝 장면). 공개일 12-25 서울 */
export const END_TITLE = "12월 25일, 공개됐어요";
export const endTitle = (p: Page) => p.getByText(END_TITLE, { exact: true });
/** 끝 장면 주 버튼·글자 버튼(정함) */
export const mixedEntry = (p: Page) =>
  p.getByRole("button", { name: "한 통씩 넘겨 읽기", exact: true });
export const laterButton = (p: Page) =>
  p.getByRole("button", { name: "나중에 트리에서 골라 읽을게요", exact: true });
/** 읽기 시트 맨 아래 다시 보기(자리 문구는 ① helpers의 REPLAY 한 곳) */
export const replayButton = (p: Page) =>
  readSheet(p).getByRole("button", { name: REPLAY, exact: true });

// ----- 16명 이상 -----

/**
 * 31명 이상 팻말(reveal-spec 6-2): 누르는 버튼. 접근 가능한 이름은 "함께한 사람 {N}명 모두 보기, 닉네임 가나다순"
 * (함께하지 않은 사람에게는 "함께한 사람 보기"). 읽기 시트의 [함께한 사람] 칸(tab)과 가르려고 "보기"로 끝나는 버튼만.
 */
export const crowdSign = (p: Page) =>
  p.getByRole("button", { name: /^함께한 사람.*보기/ });
/**
 * 팻말에 보이는 글 "함께한 {N}명"(대표 결정 12-11, PR #300 PM 댓글). N은 화면 폭과 상관없이 그 시즌 함께한 사람 전체 수
 * (answers 계약 participants: 시즌 주인 포함). 앞 판의 "외 {n−8}명"은 쓰지 않는다(OLD_SIGN).
 */
export const signText = (k: number | string) =>
  new RegExp(`함께한\\s*${k}\\s*명`);
export const SIGN_ANY_NUMBER = signText("\\d+");
/** 앞 판 팻말 글 "외 {k}명"(이제 어디에도 없어야 한다) */
export const OLD_SIGN = /외\s*\d+\s*명/;

/** 시험 인원용 닉네임: 두 글자, ①②의 이름(털실·솔방울·FIFTEEN·LATE_JOINERS·기본 시드)과 겹치지 않는다 */
export const CROWD: readonly string[] = [
  ..."가나다라마바사아자차카타파하",
].flatMap((a) => [..."린빈진민"].map((b) => `${a}${b}`));

/**
 * 공개 전 참여 n명(withMe면 나 포함)인 시즌. 사람마다 공개 전 질문 0에 답 하나(공개 전 시각).
 * 시즌 주인(솔방울)은 답이 없어 얼굴 장식 명단에 들지 않는다.
 */
export function crowdSeeds(n: number, withMe = true): Seed[] {
  if (n - (withMe ? 1 : 0) > CROWD.length) throw new Error("이름이 모자란다");
  const names = [
    ...(withMe ? [ME] : []),
    ...CROWD.slice(0, n - (withMe ? 1 : 0)),
  ];
  return names.map((by, i) => ({
    by,
    q: 0,
    body: `${by}가 공개 전에 남긴 답`,
    at: new Date(Date.parse("2026-12-01T00:00:00Z") + i * 60_000).toISOString(),
  }));
}

/** 이 이름들 가운데 접근 가능한 이름이 정확히 닉네임(또는 "닉네임(나)")인 버튼 수 */
export async function nicknameButtonCount(
  page: Page,
  names: readonly string[],
): Promise<number> {
  const snap = await page.locator("body").ariaSnapshot();
  const want = new Set(names);
  return [...snap.matchAll(/- button "([^"]+)"/g)]
    .map((m) => (m[1] ?? "").replace(/\s*\(나\)$/, ""))
    .filter((n) => want.has(n)).length;
}

// ----- 시계 -----

/** 페이지 시계를 지금 자리에서 멈춘다. 그 뒤로는 advance로만 흐른다 */
export async function freeze(page: Page): Promise<void> {
  // 시계는 흐르고 있어 읽은 시각과 pauseAt 사이에 시간이 지난다. 지난 시각이면 Playwright가
  // "Cannot fast-forward to the past"로 거절하므로, 조금 앞 시각으로 멈추고 거절되면 다시 읽어 시도한다.
  for (let attempt = 0; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(now + 20);
      return;
    } catch (e) {
      if (attempt >= 4 || !String(e).includes("past")) throw e;
    }
  }
}

/** 멈춘 시계를 ms만큼 민다(그동안의 타이머·프레임이 돈다) */
export async function advance(page: Page, ms: number): Promise<void> {
  await page.clock.runFor(ms);
}

/**
 * 멈춘 시계를 stepMs씩 밀며 loc이 보일 때까지. 보이면 그때까지 민 시간(ms), maxMs 안에 안 보이면 null.
 * eachStep은 한 걸음마다(밀기 전) 부른다. 거기서 "늘 있어야 하는 것"을 모은다.
 */
export async function stepUntil(
  page: Page,
  loc: Locator,
  maxMs: number,
  stepMs = 50,
  eachStep?: (elapsedMs: number) => Promise<void>,
): Promise<number | null> {
  for (let t = 0; t <= maxMs; t += stepMs) {
    if (await loc.isVisible()) return t;
    if (eachStep) await eachStep(t);
    await advance(page, stepMs);
  }
  return (await loc.isVisible()) ? maxMs : null;
}

// ----- 따라가기 -----

/** 마당을 열고 연출이 시작될 때까지(건너뛰기가 보임) */
export async function openRevealing(page: Page): Promise<void> {
  await page.goto(YARD_PATH);
  await expect(skipButton(page)).toBeVisible();
}

/** 끝 장면에서 "나중에…"로 마당까지 */
export async function leaveEndToYard(
  page: Page,
  tree: (p: Page) => Locator = readTree,
): Promise<void> {
  await laterButton(page).click();
  await expect(tree(page)).toBeVisible();
}

/** timeoutMs(실제 시간) 안에 loc이 한 번이라도 보이는가 */
export async function appearsWithin(
  loc: Locator,
  timeoutMs: number,
): Promise<boolean> {
  return loc
    .first()
    .waitFor({ state: "visible", timeout: timeoutMs })
    .then(
      () => true,
      () => false,
    );
}
