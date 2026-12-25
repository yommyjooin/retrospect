// #737 F 묶음(대표 12-24 피드백, 웹만) 인수 테스트의 손잡이. 작성: test-designer. 구현이 이 폴더를 고치지 않는다.
// 셀렉터는 역할·접근 가능한 이름·확정 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API는 있는 것을 고치지 않고 쓴다: 공개 전 ../flow-02/fake-api.ts, 공개 후 ../flow-03/fake-api.ts, 시즌 관리 ../flow-04/fake-api.ts.
import { randomUUID } from "node:crypto";
import { type Locator, type Page } from "@playwright/test";
import { SAVED_ICON } from "../flow-01/fake-api";
import {
  type AnswerItem,
  type FakeApi as BeforeApi,
  type Question,
} from "../flow-02/fake-api";
import { questionSheet } from "../flow-02/helpers";
import {
  OWNER_QUESTIONS,
  REVEAL_DAY_TEXT,
  ZONES,
  ZONE_LABEL,
  type Zone,
} from "./owner-questions";

// ----- 확정 문구 -----

/** 나가기 확인 시트 제목(그대로, flows 03 "고치기에서 나가기") */
export const DISCARD_TITLE = "고친 글을 저장하지 않고 나갈까요?";
/** 머무는 쪽(주) 단추(12-24 #737 F5, docs/content/737f-season-manage-copy.md B 안 1) */
export const KEEP = "이어서 하기";
/** 나가는 쪽(보조) 단추 */
export const LEAVE = "나가기";
/** 앞 판 단추 이름. 이제 어디에도 없다 */
export const OLD_KEEP = "계속 고치기";
export const OLD_LEAVE = "그만 고치기";
/** 바꿔 남기기 확인 시트 제목(보이는 답, 문구 14a 12-22 판) */
export const REPLACE_TITLE = "전에 남긴 답이 이 글로 바뀌어요. 저장할까요?";

export { OWNER_QUESTIONS, REVEAL_DAY_TEXT, ZONES, ZONE_LABEL, type Zone };

/** 계약 seasons InviteSeason.questions[]의 한 줄(구역 포함) */
export interface ZonedQuestion extends Question {
  zone: Zone | null;
}

/** 대표 질문 11개 + 공개일 질문. position은 1부터 */
export function ownerQuestions(): ZonedQuestion[] {
  return [
    ...OWNER_QUESTIONS.map((x, i) => ({
      id: randomUUID(),
      position: i + 1,
      text: x.text,
      answer_phase: "before_reveal" as const,
      zone: x.zone,
    })),
    {
      id: randomUUID(),
      position: OWNER_QUESTIONS.length + 1,
      text: REVEAL_DAY_TEXT,
      answer_phase: "after_reveal" as const,
      zone: null,
    },
  ];
}

/**
 * 흐름 02 가짜 API의 시즌 질문을 바꾼다(가짜 API 파일은 고치지 않는다). 초대·요약·남기기가 모두 이 목록을 본다.
 * 시즌을 열기 전에 부른다.
 */
export function useQuestions(api: BeforeApi, questions: ZonedQuestion[]): void {
  Object.defineProperty(api, "questions", {
    value: questions,
    configurable: true,
  });
}

/** 다른 기기에서 이미 남긴 내 답(흐름 02 가짜 API, 바꾼 질문 목록에도 쓴다) */
export function seedMine(
  api: BeforeApi,
  x: Question,
  body: string,
  isPrivate = false,
): AnswerItem {
  const a: AnswerItem = {
    id: randomUUID(),
    question_id: x.id,
    author_nickname: api.nickname ?? "털실",
    author_icon: api.icon ?? SAVED_ICON,
    created_at: new Date(Date.now() - 3_600_000).toISOString(),
    body,
    is_mine: true,
    is_private: isPrivate,
  };
  api.mine.push(a);
  return a;
}

// ----- 화면 -----

/** 나가기 확인 시트(dialog 또는 alertdialog) */
export const discardSheet = (p: Page) =>
  p
    .getByRole("alertdialog", { name: DISCARD_TITLE })
    .or(p.getByRole("dialog", { name: DISCARD_TITLE }));
export const keepIn = (scope: Locator) =>
  scope.getByRole("button", { name: KEEP, exact: true });
export const leaveIn = (scope: Locator) =>
  scope.getByRole("button", { name: LEAVE, exact: true });

/** 바꿔 남기기 확인 시트 */
export const replaceSheet = (p: Page) =>
  p
    .getByRole("alertdialog", { name: REPLACE_TITLE })
    .or(p.getByRole("dialog", { name: REPLACE_TITLE }));

/** 질문 시트의 구역 머리글(제목 역할, 이름이 정확히 구역 글자) */
export const zoneHeading = (p: Page, z: Zone) =>
  questionSheet(p).getByRole("heading", { name: ZONE_LABEL[z], exact: true });
/** 머리글 안 접기·펴기 단추(02 "접기와 펴기", APG Accordion: heading 안 button, aria-expanded) */
export const zoneButton = (p: Page, z: Zone) =>
  zoneHeading(p, z).getByRole("button", { name: ZONE_LABEL[z], exact: true });

/** 질문 시트의 질문 줄(쓰기 또는 내 답) */
export const questionRow = (p: Page, x: Question) =>
  questionSheet(p).getByRole("button", {
    name: new RegExp(
      `^${escapeRe(x.text)}, (쓰기|내 답 보기|나만 보는 내 답 보기)$`,
    ),
  });

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 지금 포커스가 loc 요소이거나 그 안에 있는가 */
export async function focusIsIn(loc: Locator): Promise<boolean> {
  return loc.evaluate((el) => {
    const a = document.activeElement;
    return !!a && (a === el || el.contains(a));
  });
}

/** a가 b보다 문서에서 앞인가 */
export async function comesBefore(a: Locator, b: Locator): Promise<boolean> {
  const handle = await b.elementHandle();
  return a.evaluate(
    (x, y) =>
      !!y &&
      (x.compareDocumentPosition(y as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
    handle,
  );
}

/**
 * 화면에 text가 든 요소가 새로 붙은 횟수를 센다(잠깐 나타났다 사라져도 센다). 페이지를 연 뒤 부른다.
 * 돌려준 함수가 지금까지의 수를 준다.
 */
export async function watchAppearances(
  page: Page,
  text: string,
): Promise<() => Promise<number>> {
  const key = `__seen_${randomUUID().replaceAll("-", "")}`;
  await page.evaluate(
    ({ key, text }) => {
      const w = window as unknown as Record<string, number>;
      w[key] = 0;
      let present = document.body.innerText.includes(text);
      const check = () => {
        const now = document.body.innerText.includes(text);
        if (now && !present) w[key] = (w[key] ?? 0) + 1;
        present = now;
      };
      new MutationObserver(check).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    },
    { key, text },
  );
  return () =>
    page.evaluate(
      (k) => (window as unknown as Record<string, number>)[k] ?? 0,
      key,
    );
}

/**
 * 요소를 손가락으로 한 번 누른다(터치 입력). dx·dy는 왼쪽 위에서 떨어진 자리(없으면 가운데).
 * locator.tap을 쓴다: 그 자리에 요소가 정말 보여 누름을 받을 때까지 기다린 뒤 누른다. page.touchscreen.tap(좌표)은 기다리지 않아서
 * 글쓰기가 열리는 움직임(아래에서 위로 드러남) 중에 아직 안 보이는 글 칸 자리를 누르고, 누름이 뒤 화면으로 간다(README "F6 멈춤의 원인").
 */
export async function tapOn(
  loc: Locator,
  at?: { dx: number; dy: number },
): Promise<void> {
  if (!at) {
    await loc.tap();
    return;
  }
  const b = await loc.boundingBox();
  if (!b) throw new Error("누를 요소의 상자가 없다");
  await loc.tap({
    position: {
      x: Math.min(at.dx, b.width - 1),
      y: Math.min(at.dy, b.height - 1),
    },
  });
}

export const historyLength = (page: Page) =>
  page.evaluate(() => history.length);

/** 이 기기 저장소(localStorage·sessionStorage·IndexedDB 글)에 text가 있는가: 쓰던 글 0.5초 저장이 끝났는지 보는 데 쓴다 */
export { deviceHas } from "../my-answer/helpers";
