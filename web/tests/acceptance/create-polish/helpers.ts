// #675 시즌 만들기 다듬기 인수 테스트의 손잡이. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API와 단계 손잡이는 흐름 04 것을 쓴다(../flow-04/fake-api.ts, helpers.ts).
import { expect, type Locator, type Page } from "@playwright/test";

export const EMPTY_NAME_ERROR = "시즌 이름을 적어 주세요.";
export const NAME_CLEAR = "시즌 이름 지우기";

// --- 시즌 이름 칸 ---
export const nameClear = (p: Page) =>
  p.getByRole("button", { name: NAME_CLEAR, exact: true });
/** "{n}/40" 수 표시 */
export const counterText = (p: Page, n: number) =>
  p.getByText(`${n}/40`, { exact: true });
export const anyCounter = (p: Page) => p.getByText(/^\s*\d+\s*\/\s*40\s*$/);
/** 시즌 만들기 그만두기 ×(flows 10 헤더) */
export const quitButton = (p: Page) =>
  p
    .getByRole("button", { name: /그만두기/ })
    .or(p.getByRole("link", { name: /그만두기/ }));
/** 2–4단계 머리 ←(시안 flow-04, reveal-questions.e2e.ts와 같은 이름) */
export const backButton = (p: Page) =>
  p.getByRole("button", { name: "앞 단계로", exact: true });

/** 코드 포인트 수(서버·화면의 글자 수, [계약 seasons] "글자 수") */
export const codePoints = (s: string) => [...s].length;

// --- 30개 세트(가짜 GET /season-options의 연말 회고를 30개로) ---

export const THIRTY: { text: string; zone: "past" | "present" | "future" }[] =
  Array.from({ length: 30 }, (_v, i) => ({
    text: `서른 개 중 ${i + 1}번 질문은?`,
    zone: i < 10 ? "past" : i < 20 ? "present" : "future",
  }));

export { setYearEndQuestions } from "../flow-04/helpers";

// --- 모양 재기 ---

export type Box = { x: number; y: number; width: number; height: number };

export async function boxOf(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  if (!b) throw new Error("상자가 없다");
  return b;
}

/** a가 문서 순서에서 b보다 앞이다(읽기 프로그램 순서) */
export async function isBefore(a: Locator, b: Locator): Promise<boolean> {
  const h = await b.elementHandle();
  return a.evaluate(
    (x, y) =>
      !!y &&
      (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    h,
  );
}

/** 지금 포커스가 l 안(또는 l)에 있다 */
export async function focusInside(l: Locator): Promise<boolean> {
  return l.evaluate(
    (el) =>
      el === document.activeElement || el.contains(document.activeElement),
  );
}

/** 지금 포커스를 받은 요소를 푼다(포커스 없는 상태에서 재기) */
export async function blurAll(page: Page): Promise<void> {
  await page.evaluate(() => {
    const a = document.activeElement;
    if (a instanceof HTMLElement) a.blur();
  });
}

export async function expectNoDialog(page: Page): Promise<void> {
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
