// #675 시즌 만들기 다듬기 인수 테스트의 손잡이. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API와 단계 손잡이는 흐름 04 것을 쓴다(../flow-04/fake-api.ts, helpers.ts).
import { expect, type Locator, type Page } from "@playwright/test";
import { SEASON_OPTIONS, type FakeApi } from "../flow-04/fake-api";
import { escapeRe } from "../flow-04/helpers";

// --- 질문 다듬기의 편집 모드(flows 10 "질문 다듬기의 편집 모드") ---

/** "편집" 단추(평소 모드). 이름이 바뀌는 글자 버튼이다(aria-pressed 없음) */
export const editButton = (p: Page) =>
  p.getByRole("button", { name: "편집", exact: true });
/** "완료" 단추(편집 모드) */
export const doneButton = (p: Page) =>
  p.getByRole("button", { name: "완료", exact: true });

/** 질문 하나의 −: 이름이 "{질문 글} 빼기" 또는(관리 × 답이 달린 질문) "{질문 글} 보관하기" */
export const minus = (p: Page | Locator, text: string) =>
  p.getByRole("button", {
    name: new RegExp(`^\\s*${escapeRe(text)}\\s*(빼기|보관하기)\\s*$`),
  });
/** 화면의 − 모두(시트가 닫혀 있을 때만 센다. 시트의 "이 질문 빼기"는 질문 글로 시작하지 않지만 이 정규식에 걸린다) */
export const allMinus = (p: Page) =>
  p.getByRole("button", { name: /(빼기|보관하기)\s*$/ });

/** 질문 하나의 ≡(#674 이름 꼴: 질문 글 + "옮기기", 들렸을 때 "들었어요") */
export const handle = (p: Page | Locator, text: string) =>
  p.getByRole("button", {
    name: new RegExp(
      `${escapeRe(text)}[\\s\\S]*(옮기기|들었어요)|(옮기기|들었어요)[\\s\\S]*${escapeRe(text)}`,
    ),
  });
export const allHandles = (p: Page) =>
  p.getByRole("button", { name: /옮기기|들었어요/ });
export const liftedHandles = (p: Page) =>
  allHandles(p).and(p.locator('[aria-pressed="true"]'));

/** 평소 모드의 질문 글 버튼(이름이 질문 글로 시작, −·≡ 이름은 빼고) */
export const textButton = (p: Page | Locator, text: string) =>
  p.getByRole("button", {
    name: new RegExp(
      `^\\s*${escapeRe(text)}(?![\\s\\S]*(옮기기|들었어요|빼기|보관하기))`,
    ),
  });
/** 질문 줄의 글(역할을 가정하지 않는다) */
export const rowText = (p: Page, text: string) =>
  p.getByText(text, { exact: true }).first();

/** 되돌리기 단추(토스트) */
export const undoButton = (p: Page) =>
  p.getByRole("button", { name: "되돌리기", exact: true });
/** 글이 든 role=status */
export const statusWith = (p: Page, text: string | RegExp) =>
  p.getByRole("status").filter({ hasText: text });
/** 글이 든 role=alert 또는 role=status(한 줄 알림) */
export const lineWith = (p: Page, text: string | RegExp) =>
  p.getByRole("alert").or(p.getByRole("status")).filter({ hasText: text });

// --- 정한 문구(flows 10, 5. "지금 문장"은 그대로 본다) ---
export const REMOVED_TOAST = "질문을 뺐어요";
export const ARCHIVED_TOAST = "질문을 보관했어요";
export const DELETE_CONFIRM_TITLE = "이 질문을 지울까요?";
export const LAST_QUESTION_GUIDE = "마지막 질문은 뺄 수 없어요";
export const THIRTY_UNDO_MANAGE =
  "질문이 30개라, 하나를 빼야 다시 보이게 할 수 있어요.";
export const STALE_LINE = "지금은 바꿀 수 없어요. 화면을 다시 열어 주세요.";
export const ONLY_ANSWER_LINE = "이 질문에만 답을 남긴 사람이 있어요.";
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

/** 연말 회고 세트의 공개 전 질문을 바꾼다(GET /season-options) */
export function setYearEndQuestions(
  api: FakeApi,
  questions: { text: string; zone: "past" | "present" | "future" }[],
) {
  api.on("GET /season-options", () => ({
    status: 200,
    body: {
      ...SEASON_OPTIONS,
      question_sets: SEASON_OPTIONS.question_sets.map((x) =>
        x.key === "year_end" ? { ...x, questions } : x,
      ),
    },
  }));
}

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
