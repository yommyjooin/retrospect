// 내 답 읽기·고치기·미리보기(#479)와 이미 답이 있는 질문에 새 답 남기기(#458) 인수 테스트의 손잡이.
// 셀렉터는 역할·접근 가능한 이름·확정 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API는 다른 폴더의 것을 그대로 쓴다(고치지 않는다): 공개 전 ../flow-02/fake-api.ts, 공개 후 ../flow-03/fake-api.ts,
// 공개 후 로그인 ../read-sheet-login/helpers.ts installReadSheetApi, 닫힌 시즌 ../closed-season/helpers.ts.
// 이 파일은 공개 전 가짜 API에 로그인(번호·카카오)을 덮어쓰기(api.on)로 더하고, 같은 가짜 API를 새 탭에도 잇는다.
import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { API_ORIGIN, SAVED_ICON } from "../flow-01/fake-api";
import { dumpDeviceStorage, escapeRe, paper } from "../flow-01/helpers";
import {
  installApi as installBeforeApi,
  q as qBefore,
  routeKey,
  type AnswerItem,
  type Call,
  type FakeApi as BeforeApi,
  type FakeApiOptions as BeforeOptions,
  type Question,
  type Reply,
} from "../flow-02/fake-api";
import { openSheet, openYard, questionSheet } from "../flow-02/helpers";
import { readSheet } from "../flow-03/helpers";
import { refuseOtherAccount } from "../x-account";

export { dumpDeviceStorage, escapeRe, paper };

// ----- 확정 문구(docs/content/my-answer-read-edit-copy.md "최종 문장"과 "PM 판단") -----

/** 1: 고치기에서 나갈 때 확인 시트 제목. 12-22 #691 PM 판단(대표 "둘 다 저장으로 바꿈"): 앞 판 "고친 글을 남기지 않고 나갈까요?" */
export const DISCARD_TITLE = "고친 글을 저장하지 않고 나갈까요?";
/** 확인 시트 보조 줄(12-17 대표 결정, 문구 덧붙임. 12-16 "남긴 답은 그대로예요"를 바꿈) */
export const DISCARD_SUB =
  "지금 고친 내용은 사라져요. 전에 남긴 답은 바뀌지 않아요.";
/** 앞 판 보조 줄(12-16). 이제 쓰지 않는다 */
export const OLD_DISCARD_SUB = "남긴 답은 그대로예요";
/** 2: 확인 시트 버튼 */
/** 12-24 #737 F5(PM 판단, content-writer 안 1): 앞 판 "그만 고치기"·"계속 고치기" */
export const DISCARD_CONFIRM = "나가기";
export const DISCARD_KEEP = "이어서 하기";
/** 3: 내 답 읽기 아래 줄({닉네임} 이름으로 남긴 답이에요) */
export const readByline = (nickname: string) =>
  `${nickname} 이름으로 남긴 답이에요`;
/** 9(4를 덮음, 12-17 대표): #458 띠(role=status) */
export const ALREADY_BAND =
  "이 질문에 남긴 답이 이미 있어요. 방금 쓴 글은 이 기기에 임시 저장했어요.";
/** 앞 판 띠 문장(문구 4, 12-16). 이제 쓰지 않는다 */
export const OLD_ALREADY_BAND = "쓴 글은 이 기기에 그대로 둘게요";
/** 4a: 띠 링크 */
export const ALREADY_LINK = "남긴 답 보기";
/** 6: 질문 줄 "내 답" 칩의 이름({질문}, 내 답 보기). PM 판단: 나만 보는 답은 "{질문}, 나만 보는 내 답 보기" */
export const MINE_SUFFIX = "내 답 보기";
export const PRIVATE_SUFFIX = "나만 보는 내 답 보기";
/** 7a: 고치기 모양의 × */
export const CLOSE_EDIT = "고치지 않고 내 답으로 돌아가기";
/** 7b: 읽기 모양의 × */
export const CLOSE_READ = "닫기";
/** 8a: 앞 판 머리 오른쪽 버튼. 12-22 #691 "답화면 A1"로 없앴다. 없음을 보는 데만 쓴다 */
export const EDIT = "고치기";
/** 26(12-22 #691): 머리 ⋯의 이름(#525 W1, 다이어리 ⋯와 같다) */
export const ACTIONS = "이 답에 할 수 있는 것";
/** 27(12-22 #691): 고칠 수 있는 글 칸의 접근 설명(aria-describedby). 보이는 글자가 아니다 */
export const EDIT_HINT = "눌러서 고칠 수 있어요";
/** 20(12-22 #691): 보내는 중 알약. 12-26 #454(W-454b)에서 말줄임표를 붙였다. 앞 판 "저장 중" */
export const SAVING = "저장 중…";
/** 21(12-22 #691): 고칠 때 빈 글로 "저장"(보이는 답·나만 보는 답 모두) */
export const EMPTY_SAVE = "한 줄만 적어도 저장할 수 있어요";
/** 새 답 쓰기의 빈 글 토스트(지금 그대로, 새 답 쓰기만) */
export const EMPTY_LEAVE = "한 줄만 적어도 남길 수 있어요";
/** 22(12-22 #691): 고칠 때 저장 실패 띠 */
export const SAVE_FAILED = "저장하지 못했어요. 다시 해 주세요.";
/** 새 답 쓰기의 실패 띠(지금 그대로, 새 답 쓰기만) */
export const LEAVE_FAILED_LINE = "남기지 못했어요. 다시 남겨 주세요.";
/** 닫힌 시즌 내 답 읽기의 아래 줄(#426). 12-24 #737 flows 10 "화면 이름" 25: 앞 판 "닫힌 시즌이라 고칠 수 없어요" */
export const CLOSED_LINE = "답 받기를 멈춘 시즌이라 고칠 수 없어요";
/** 8b: 미리보기 앞 표시(02 ❓Q2-479d B) */
export const PRIVATE_MARK = "나만 보는 답";
/** 새 답 쓰기의 × (흐름 01, 지금 그대로) */
export const CLOSE_NEW = "쓰지 않고 닫기";
/** 나만 보는 답 읽기의 아래 줄(03 "내 답 읽기의 아래 줄과 링크", 지금 그대로) */
export const PRIVATE_LINE = /나만 보는 답이에요\s*·\s*다시 남기기/;
/** 남기기에서 연 로그인 시트의 한 줄(04-login.md 화면 순서 1) */
export const LEAVE_LINE = "쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.";
export const PHONE_DIGITS = "01012345678";
export const OTP = "123456";
export const KAKAO_STATE = "state-from-server-cookie";

// ----- 화면 -----

/**
 * 종이 글쓰기: 글 칸이 든 dialog. 글 칸은 입력칸(textarea, 새 답 쓰기·고치기·닫힌 시즌 읽기 전용)이거나
 * 내 답 읽기의 읽기 글 칸(role=article, 이름 "내 답", design/current/my-answer-479.md 1절)이다.
 */
export const writer = (p: Page) =>
  p.getByRole("dialog").filter({
    has: p
      .locator("textarea")
      .or(p.getByRole("article", { name: "내 답", exact: true })),
  });
/** 글쓰기의 글 칸(입력칸이든 읽기 글 칸이든) */
export const textBox = (p: Page) =>
  writer(p)
    .locator("textarea")
    .or(writer(p).getByRole("article", { name: "내 답", exact: true }))
    .first();
/** 앞 판 머리 [고치기]. 12-22 #691 뒤에는 어디에도 없어야 한다 */
export const editButton = (p: Page) =>
  writer(p).getByRole("button", { name: EDIT, exact: true });
/** 머리 오른쪽 ⋯(바뀐 글 없음일 때, 12-22 #691 문구 26) */
export const moreIn = (p: Page) =>
  writer(p).getByRole("button", { name: ACTIONS, exact: true });
export const closeRead = (p: Page) =>
  writer(p).getByRole("button", { name: CLOSE_READ, exact: true });
export const closeEdit = (p: Page) =>
  writer(p).getByRole("button", { name: CLOSE_EDIT, exact: true });
export const closeNew = (p: Page) =>
  writer(p).getByRole("button", { name: CLOSE_NEW, exact: true });
export const leaveIn = (p: Page) =>
  writer(p).getByRole("button", { name: "남기기", exact: true });
export const saveIn = (p: Page) =>
  writer(p).getByRole("button", { name: "저장", exact: true });
const buttonOrLink = (scope: Page | Locator, name: string) =>
  scope
    .getByRole("button", { name, exact: true })
    .or(scope.getByRole("link", { name, exact: true }));
export const toPrivateIn = (p: Page) =>
  buttonOrLink(writer(p), "나만 보기로 바꾸기");
export const leaveAgainIn = (p: Page) => buttonOrLink(writer(p), "다시 남기기");
/** #458 띠 */
export const alreadyBand = (p: Page) =>
  p.getByRole("status").filter({ hasText: ALREADY_BAND });
export const alreadyLink = (p: Page) => buttonOrLink(p, ALREADY_LINK);

/** 고치기에서 나갈 때 확인 시트(dialog 또는 alertdialog) */
export const discardSheet = (p: Page) =>
  p
    .getByRole("alertdialog", { name: DISCARD_TITLE })
    .or(p.getByRole("dialog", { name: DISCARD_TITLE }));
export const discardConfirm = (p: Page) =>
  discardSheet(p).getByRole("button", { name: DISCARD_CONFIRM, exact: true });
export const discardKeep = (p: Page) =>
  discardSheet(p).getByRole("button", { name: DISCARD_KEEP, exact: true });

/** 질문 시트(공개 전)의 줄 */
export const mineRow = (p: Page, x: Question) =>
  questionSheet(p).getByRole("button", {
    name: `${x.text}, ${MINE_SUFFIX}`,
    exact: true,
  });
export const privateMineRow = (p: Page, x: Question) =>
  questionSheet(p).getByRole("button", {
    name: `${x.text}, ${PRIVATE_SUFFIX}`,
    exact: true,
  });
export const newRow = (p: Page, x: Question) =>
  questionSheet(p).getByRole("button", {
    name: `${x.text}, 쓰기`,
    exact: true,
  });
/** 읽기 시트(공개 후)의 칩 */
export const mineChip = (p: Page, x: Question) =>
  readSheet(p).getByRole("button", {
    name: `${x.text}, ${MINE_SUFFIX}`,
    exact: true,
  });
export const privateMineChip = (p: Page, x: Question) =>
  readSheet(p).getByRole("button", {
    name: `${x.text}, ${PRIVATE_SUFFIX}`,
    exact: true,
  });

/** 성공 토스트(글이 정확히 이것인 role=status) */
export const toastExactly = (p: Page, text: string) =>
  p
    .getByRole("status")
    .filter({ hasText: new RegExp(`^\\s*${escapeRe(text)}\\s*$`) });

/** 브라우저 확인 창(confirm·beforeunload)과 role=alertdialog·확인 시트를 센다. 돌려준 함수가 지금까지의 수를 준다 */
export function countAsks(page: Page): () => Promise<number> {
  let browserDialogs = 0;
  page.on("dialog", (d) => {
    browserDialogs += 1;
    void d.dismiss();
  });
  return async () =>
    browserDialogs +
    (await page.getByRole("alertdialog").count()) +
    (await discardSheet(page).count());
}

/** 답을 바꾸는 요청(새 답·고쳐 남기기·나만 보기·지우기) */
export const answerWrites = (api: { calls: Call[] }) =>
  api.calls.filter(
    (c) =>
      ["POST", "PATCH", "DELETE"].includes(c.method) &&
      /\/answers(\/|$)/.test(c.path),
  );
export const patches = (api: { calls: Call[] }) =>
  api.calls.filter(
    (c) => c.method === "PATCH" && /^\/answers\/[^/]+$/.test(c.path),
  );
export const answerPosts = (api: { calls: Call[] }) =>
  api.calls.filter(
    (c) => c.method === "POST" && /^\/invites\/[^/]+\/answers$/.test(c.path),
  );

/** 이 기기 저장소 전체(localStorage·sessionStorage·쿠키·IndexedDB·Cache)에 text가 있는가 */
export async function deviceHas(page: Page, text: string): Promise<boolean> {
  return (await dumpDeviceStorage(page)).includes(text);
}

/** 지금 포커스가 글쓰기 입력칸에 있는가 */
export async function textareaFocused(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.activeElement instanceof HTMLTextAreaElement,
  );
}

/** 글 칸의 글: 입력칸이면 값, 읽기 글 칸이면 보이는 글 */
export async function textOf(page: Page): Promise<string> {
  const box = textBox(page);
  return box.evaluate((el) =>
    (el instanceof HTMLTextAreaElement
      ? el.value
      : (el as HTMLElement).innerText
    ).trim(),
  );
}

/** 지금 포커스가 글을 바꿀 수 있는 곳(입력칸·contenteditable)에 있는가 */
export async function editableFocused(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const a = document.activeElement;
    if (!a) return false;
    if (a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement)
      return !a.readOnly && !a.disabled;
    return (a as HTMLElement).isContentEditable;
  });
}

/** 글쓰기 안에 글을 바꿀 수 있는 칸(readonly·disabled가 아닌 입력칸, contenteditable)이 있는가 */
export async function writerHasEditableField(page: Page): Promise<boolean> {
  return writer(page).evaluate((d) =>
    [
      ...d.querySelectorAll(
        'textarea, input:not([type="hidden"]), [contenteditable]',
      ),
    ].some((el) => {
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)
        return !el.readOnly && !el.disabled;
      return (el as HTMLElement).isContentEditable;
    }),
  );
}

/**
 * 움직임이 멈출 때까지 기다린다(시간으로 기다리지 않는다): scope 안·위(조상)에서 도는 끝이 있는 움직임
 * (CSS transition·animation, Web Animations)이 모두 끝나고, 그 뒤 두 프레임. 끝이 없는 움직임(트리 반짝 등)은 세지 않는다.
 * 상자 위치·크기·계산된 색을 재기 전에 부른다(여는 움직임 중에 재면 시점에 따라 값이 흔들린다).
 */
export async function settled(scope: Locator): Promise<void> {
  await scope.evaluate(async (el) => {
    for (let round = 0; round < 5; round += 1) {
      const running = document.getAnimations().filter((a) => {
        const t = (a.effect as KeyframeEffect | null)?.target;
        if (!(t instanceof Element)) return false;
        if (!(el.contains(t) || t.contains(el))) return false;
        const end = a.effect?.getComputedTiming().endTime;
        return a.playState === "running" && end !== Infinity;
      });
      if (running.length === 0) break;
      await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
    }
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => r())),
    );
  });
}

/**
 * 내 답 읽기 모양(03 "글쓰기 모양 셋", 12-22 #691 "글 칸을 눌러 고치기" 화면 표): 서버 본문, 입력칸에 포커스 없음
 * (닫기 ×에 포커스, 키보드 닫힘), 머리 오른쪽 ⋯, 머리에 [고치기]·"남기기"·"저장" 없음.
 * o.editable(기본 true) = 고칠 수 있는 내 답: 글 칸에 접근 설명 "눌러서 고칠 수 있어요"(문구 27).
 * o.editable false = 읽기 전용(닫힌 시즌): 글을 바꿀 수 있는 칸이 없고 접근 설명이 없다.
 * 글 칸이 textarea든 읽기 글 칸(role=article "내 답")이든 받는다.
 */
export async function expectReadMode(
  page: Page,
  body: string,
  o: { editable?: boolean } = {},
): Promise<void> {
  await expect(writer(page)).toBeVisible();
  await expect(textBox(page)).toBeVisible();
  await expect
    .poll(() => textOf(page), { message: "서버의 내 답 본문" })
    .toBe(body.trim());
  await expect(closeRead(page), "닫기 ×").toBeVisible();
  await expect(closeRead(page), "닫기 ×에 포커스").toBeFocused();
  expect(
    await editableFocused(page),
    "입력칸에 포커스 없음(키보드가 열리지 않는다)",
  ).toBe(false);
  await expect(leaveIn(page), '머리 "남기기" 없음').toHaveCount(0);
  await expect(saveIn(page), '머리 "저장" 없음(바뀐 글 없음)').toHaveCount(0);
  await expect(
    editButton(page),
    "머리에 [고치기]가 없다(12-22 #691 절대 1)",
  ).toHaveCount(0);
  await expect(moreIn(page), "머리 오른쪽 ⋯").toBeVisible();
  if (o.editable === false) {
    expect(
      await writerHasEditableField(page),
      "읽기 전용: 글을 바꿀 수 있는 칸이 없다",
    ).toBe(false);
    expect(
      await accessibleDescriptionOf(textBox(page)),
      "읽기 전용 글 칸에는 고칠 수 있다는 접근 설명이 없다",
    ).not.toContain(EDIT_HINT);
  } else {
    await expect
      .poll(() => accessibleDescriptionOf(textBox(page)), {
        message:
          '고칠 수 있는 글 칸의 접근 설명 "눌러서 고칠 수 있어요"(문구 27)',
      })
      .toContain(EDIT_HINT);
  }
}

/** 요소의 접근 설명(aria-describedby가 가리키는 글. 없으면 aria-description) */
export async function accessibleDescriptionOf(loc: Locator): Promise<string> {
  return loc.evaluate((el) => {
    const ids = (el.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    const fromIds = ids
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    return `${fromIds} ${el.getAttribute("aria-description") ?? ""}`
      .replace(/\s+/g, " ")
      .trim();
  });
}

/**
 * 글 칸을 짧게 한 번 눌러(마우스 클릭 = 짧은 누름, 03 #691 "들어가기" 표 첫 줄) 고치기(바뀐 글 없음)로 간다.
 * 입력칸에 포커스가 올 때까지 기다린다.
 */
export async function tapToEdit(page: Page): Promise<void> {
  await textBox(page).click();
  await expect(paper(page), "글 칸을 누르면 입력칸에 포커스").toBeFocused();
}

/**
 * 고치기(바뀐 글 없음)(03 #691 화면 표): 입력칸 = text, 쓸 수 있음, 포커스, 머리 ⋯, 알약("남기기"·"저장") 없음,
 * [고치기] 없음, 닫기 × 이름 "닫기"(문구 7b, 03 #691 "나가기" 3).
 */
export async function expectEditMode(page: Page, text: string): Promise<void> {
  await expect(writer(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expect(paper(page), "입력칸에 포커스").toBeFocused();
  await expect(moreIn(page), "바뀐 글 없음: 머리 ⋯").toBeVisible();
  await expect(saveIn(page), "바뀐 글 없음: 알약 없음").toHaveCount(0);
  await expect(leaveIn(page)).toHaveCount(0);
  await expect(editButton(page)).toHaveCount(0);
  await expect(closeRead(page), '바뀐 글 없음: × 이름 "닫기"').toBeVisible();
  await expect(closeEdit(page)).toHaveCount(0);
}

/**
 * 고치기(바뀐 글 있음)(03 #691 화면 표, Q3-691a B): 입력칸 = text, 쓸 수 있음, 머리 알약 "저장"(보이는 답·나만 보는 답 모두),
 * ⋯ 없음, "남기기" 없음, 닫기 × 이름 "고치지 않고 내 답으로 돌아가기"(문구 7a). o.focused(기본 true)면 입력칸에 포커스.
 * 불러온 고치기도 이 모양이다(불러옴 표시 = 늘 바뀐 글 있음).
 */
export async function expectChanged(
  page: Page,
  text: string,
  o: { focused?: boolean } = {},
): Promise<void> {
  await expect(writer(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  if (o.focused !== false)
    await expect(paper(page), "입력칸에 포커스").toBeFocused();
  await expect(saveIn(page), '바뀐 글 있음: 머리 알약 "저장"').toBeVisible();
  await expect(leaveIn(page), '고칠 때는 "남기기"가 아니다').toHaveCount(0);
  await expect(moreIn(page), "⋯와 알약은 함께 보이지 않는다").toHaveCount(0);
  await expect(editButton(page)).toHaveCount(0);
  await expect(closeEdit(page), "바뀐 글 있음: × 이름 7a").toBeVisible();
}

/** 내 답 고치기 모양에서 입력칸 커서가 글 끝에 있다 */
export async function caretAtEnd(page: Page): Promise<boolean> {
  return paper(page).evaluate((el) => {
    const t = el as HTMLTextAreaElement;
    return (
      t.selectionStart === t.value.length && t.selectionEnd === t.value.length
    );
  });
}

/** 글쓰기 입력칸에 포커스를 두고 Esc */
export async function escInWriter(page: Page): Promise<void> {
  await paper(page).focus();
  await page.keyboard.press("Escape");
}

/** 브라우저 뒤로(기록 한 칸). 같은 문서 안 이동이라 page.goBack 대신 history.back */
export async function browserBack(page: Page): Promise<void> {
  await page.evaluate(() => history.back());
}

/** 입력칸 끝에 글을 덧붙인다(키보드로) */
export async function appendText(page: Page, text: string): Promise<void> {
  await paper(page).focus();
  await paper(page).evaluate((el) => {
    const t = el as HTMLTextAreaElement;
    t.setSelectionRange(t.value.length, t.value.length);
  });
  await page.keyboard.type(text);
}

// ----- 미리보기 -----

/** 공백·줄바꿈을 빈칸 하나로 */
export const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** scope 안에서 글이 정확히 이것(공백은 빈칸 하나로 비교)인 가장 작은 요소 하나 */
export const textIn = (scope: Locator, text: string) =>
  scope.getByText(
    new RegExp(
      `^\\s*${collapse(text).split(" ").map(escapeRe).join("\\s+")}\\s*$`,
    ),
  );

/** scope 안에서 이 본문을 담은 미리보기(본문 앞부분으로 찾는다: 두 줄로 잘려도 DOM 글은 남는다) */
export const previewOf = (scope: Locator, body: string) => {
  const words = collapse(body)
    .split(" ")
    .slice(0, 3)
    .map(escapeRe)
    .join("\\s+");
  return scope.getByText(new RegExp(words)).filter({ visible: true }).first();
};

/**
 * 요소의 글이 화면에 보이는 줄 수: 글 노드의 줄 상자 가운데 잘라 내는 조상(overflow가 visible이 아님) 안에 든 것만,
 * 줄 윗변으로 센다.
 */
export async function visibleLineCount(loc: Locator): Promise<number> {
  return loc.evaluate((el) => {
    let clip: DOMRect | null = null;
    for (let a: Element | null = el; a; a = a.parentElement) {
      const st = getComputedStyle(a);
      if (st.overflow !== "visible" || st.overflowY !== "visible") {
        clip = a.getBoundingClientRect();
        break;
      }
    }
    const tops = new Set<number>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!(n.textContent ?? "").trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width < 1 || r.height < 1) continue;
        const mid = r.top + r.height / 2;
        if (clip && (mid < clip.top || mid > clip.bottom)) continue;
        tops.add(Math.round(r.top));
      }
    }
    return tops.size;
  });
}

/** 미리보기가 든 질문 줄의 보이는 글: 미리보기에서 위로 올라가 질문 글이 든 가장 가까운 조상의 innerText */
export async function rowTextAround(
  preview: Locator,
  question: string,
): Promise<string> {
  await expect(preview, "미리보기가 보인다").toBeVisible();
  return preview.evaluate((el, qText) => {
    for (
      let a: HTMLElement | null = el as HTMLElement;
      a;
      a = a.parentElement
    ) {
      if ((a.innerText ?? "").includes(qText)) return a.innerText;
    }
    return "";
  }, question);
}

/** 두 요소의 문서 순서: a가 b보다 앞이면 true */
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

// ----- 공개 전 가짜 API: 로그인(번호·카카오) -----

export interface BeforeLoginOptions extends BeforeOptions {
  /** 로그인을 마치면 이 계정의 닉네임. 기본 '털실' */
  accountNickname?: string;
}

/**
 * 흐름 02 가짜 API를 처음 온 사람(loggedIn: false)으로 깔고, 번호·카카오 로그인을 더한다.
 * options.mine은 그 계정에 이미 있는 답이다(다른 기기에서 남김). 로그인 전에는 401이라 보이지 않는다.
 * - `POST /auth/otp/request` → 202, `POST /auth/otp/verify`(OTP) → 200 + 세션 쿠키, is_new_user false.
 * - `POST /auth/kakao/start` → authorize_url은 같은 출처 `/auth/kakao?code&state`, `POST /auth/kakao/login` → 200.
 * - `GET /auth/me`의 user는 계약 키 셋(id, phone, login_method).
 */
export async function installBeforeWithLogin(
  page: Page,
  o: BeforeLoginOptions = {},
): Promise<BeforeApi> {
  const api = await installBeforeApi(page, { loggedIn: false, ...o });
  let method: "phone" | "kakao" = "phone";
  const user = (a: BeforeApi) => ({
    id: a.userId,
    phone: method === "kakao" ? null : "+8210****5678",
    login_method: method,
  });
  const session = (a: BeforeApi): Reply => ({
    status: 200,
    body: {
      expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      user: user(a),
      is_new_user: false,
    },
    headers: {
      "set-cookie": `__Host-session=TOKEN-${randomUUID().replaceAll("-", "")}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`,
    },
  });
  api.on("GET /auth/me", (_c, a) =>
    a.loggedIn
      ? { status: 200, body: { user: user(a) } }
      : {
          status: 401,
          body: { error: "unauthorized" },
          headers: { "www-authenticate": "Bearer" },
        },
  );
  api.on("POST /auth/otp/request", () => ({
    status: 202,
    body: { expires_in: 180, resend_after: 60 },
  }));
  api.on("POST /auth/otp/verify", (c: Call, a) => {
    const b = (c.body ?? {}) as { code?: unknown };
    if (b.code !== OTP) return { status: 400, body: { error: "invalid_code" } };
    method = "phone";
    a.loggedIn = true;
    return session(a);
  });
  api.on("POST /auth/kakao/start", (c: Call) => {
    const u = new URL("/auth/kakao", c.headers["origin"] ?? "http://localhost");
    u.searchParams.set("code", "kakao-code-1");
    u.searchParams.set("state", KAKAO_STATE);
    return { status: 200, body: { authorize_url: u.toString() } };
  });
  api.on("POST /auth/kakao/login", (c: Call, a) => {
    const b = (c.body ?? {}) as { state?: unknown };
    if (b.state !== KAKAO_STATE)
      return { status: 400, body: { error: "invalid_state" } };
    method = "kakao";
    a.loggedIn = true;
    return session(a);
  });
  return api;
}

/** 다른 기기에서 이 계정이 질문 x에 답을 남겼다(흐름 02 가짜 API). 다음 요청부터 보인다 */
export function answerElsewhere(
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
    created_at: new Date(Date.now() - 60_000).toISOString(),
    body,
    is_mine: true,
    is_private: isPrivate,
  };
  api.mine.push(a);
  return a;
}

// ----- 로그인 시트 -----

export const loginSheet = (p: Page) =>
  p.getByRole("dialog").filter({ hasText: LEAVE_LINE });
const KAKAO_NAME = /^\s*카카오(로)? 로그인\s*$/;
export const kakaoLogin = (p: Page | Locator) =>
  p
    .getByRole("button", { name: KAKAO_NAME })
    .or(p.getByRole("link", { name: KAKAO_NAME }));

/** 남기기에서 연 로그인 시트 → 번호 → 인증번호 */
export async function phoneLoginFromLeave(page: Page): Promise<void> {
  await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "휴대폰 번호로 로그인", exact: true })
    .click();
  const phone = page.getByLabel("휴대폰 번호", { exact: true });
  await expect(phone).toBeVisible();
  await phone.pressSequentially(PHONE_DIGITS);
  await page.getByRole("button", { name: /^인증번호 받기/ }).click();
  const otp = page.locator('input[autocomplete="one-time-code"]');
  await expect(otp).toBeVisible();
  await otp.pressSequentially(OTP);
}

/** 남기기에서 연 로그인 시트 → 카카오 → 같은 출처 `/auth/kakao`로 돌아옴 */
export async function kakaoLoginFromLeave(page: Page): Promise<void> {
  await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
  const back = page.waitForEvent("framenavigated", {
    predicate: (f) =>
      f === page.mainFrame() && new URL(f.url()).pathname === "/auth/kakao",
    timeout: 10_000,
  });
  await kakaoLogin(loginSheet(page)).click();
  await back;
}

// ----- 새 탭 -----

function cors(origin: string | undefined): Record<string, string> {
  return {
    "access-control-allow-origin": origin ?? "*",
    ...(origin ? { "access-control-allow-credentials": "true" } : {}),
    "access-control-expose-headers": "Retry-After",
    vary: "Origin",
    "cache-control": "no-store",
  };
}

interface AnyFakeApi {
  readonly loggedIn: boolean;
  readonly userId: string;
  calls: Call[];
  overrides: Map<
    string,
    (call: Call, api: never) => Reply | undefined | Promise<Reply | undefined>
  >;
  defaultReply(call: Call): Reply;
}

/**
 * 같은 가짜 API(같은 서버 상태)를 다른 탭(page)에도 잇는다. 첫 탭은 각 폴더의 installApi가 잇는다.
 * 응답 모양은 그 installApi와 같다(CORS, OPTIONS, 덮어쓰기 먼저, 지연·끊김).
 */
export async function routeSameApi(page: Page, api: AnyFakeApi): Promise<void> {
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const headers = cors(req.headers()["origin"]);
    if (req.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          ...headers,
          "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE",
          "access-control-allow-headers":
            req.headers()["access-control-request-headers"] ?? "*",
          "access-control-max-age": "600",
        },
      });
      return;
    }
    const url = new URL(req.url());
    let body: unknown = null;
    const raw = req.postData();
    if (raw !== null && raw !== "") {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    const call: Call = {
      method: req.method(),
      path: url.pathname,
      url: req.url(),
      body,
      headers: req.headers(),
    };
    api.calls.push(call);
    const override = api.overrides.get(routeKey(call.method, call.path)) as
      | ((
          c: Call,
          a: AnyFakeApi,
        ) => Reply | undefined | Promise<Reply | undefined>)
      | undefined;
    const reply =
      refuseOtherAccount(call, api) ??
      (override ? await override(call, api) : undefined) ??
      api.defaultReply(call);
    if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
    if (reply.abort) {
      await route.abort("internetdisconnected");
      return;
    }
    await route.fulfill({
      status: reply.status,
      headers: {
        ...headers,
        ...(reply.body === undefined
          ? {}
          : { "content-type": "application/json" }),
        ...(reply.headers ?? {}),
      },
      body: reply.body === undefined ? "" : JSON.stringify(reply.body),
    });
  });
}

/**
 * 탭을 닫고 같은 브라우저(같은 기기 저장소)에서 새 탭을 연다. 같은 가짜 API를 잇는다.
 * 닫기 전에 글이 저장될 틈(디바운스 0.5초)을 준다. 닫을 때 브라우저 확인 창을 띄우지 않는다(runBeforeUnload).
 */
export async function closeTabAndOpenNew(
  page: Page,
  api: AnyFakeApi,
): Promise<Page> {
  const context = page.context();
  await page.waitForTimeout(1_200);
  let asked = false;
  page.on("dialog", (d) => {
    asked = true;
    void d.accept();
  });
  const closed = page.waitForEvent("close", { timeout: 10_000 });
  await page.close({ runBeforeUnload: true });
  await closed;
  expect(
    asked,
    '탭을 닫을 때 브라우저 "나가시겠어요?" 창을 띄우지 않는다',
  ).toBe(false);
  const next = await context.newPage();
  await routeSameApi(next, api);
  return next;
}

// ----- 임시 저장된 글(#458 Q3-458b A, 12-17 대표). 문구 docs/content/my-answer-read-edit-copy.md 9–15 -----

/** 임시 저장 줄의 영역 이름(design/current/my-answer-479.md 7절 role=region aria-label) */
export const TEMP_REGION = "임시 저장된 글";
/** 10: 임시 저장 줄 제목 */
export const TEMP_TITLE = "이 기기에 임시 저장된 글이 있어요";
/** 11: 줄의 버튼 둘(보이는 글자). 시안 7절은 스크린리더 이름 앞에 "임시 저장된 글 "을 붙인다. 둘 다 받는다(README 모호한 점) */
export const TEMP_LOAD = "불러와 고치기";
export const TEMP_DELETE = "지우기";
/** 12: 줄의 작은 줄 */
export const TEMP_NOTE =
  "이 글은 이 기기에만 있어요. 쓴 날부터 30일이 지나거나 로그아웃하면 지워져요.";
/** 13: [지우기] 확인 시트 */
export const DELETE_TITLE = "임시 저장된 글을 지울까요?";
export const DELETE_SUB =
  "지운 글은 다시 볼 수 없어요. 전에 남긴 답은 바뀌지 않아요.";
export const DELETE_KEEP = "그대로 두기";
export const DELETE_CONFIRM = "지우기";
/** 14a(12-22 #691): 바꿔 남기기 확인 시트(보이는 답). 머리 단추 "저장"에 맞춰 끝 동사가 "저장할까요?" */
export const REPLACE_TITLE = "전에 남긴 답이 이 글로 바뀌어요. 저장할까요?";
/** 앞 판 14a. 12-22 #691 뒤에는 나만 보는 답의 아래 줄 "다시 남기기" 길에서만 쓴다(03 "어느 누름이 이 시트를 거치나" 다시 남기기 줄) */
export const REPLACE_TITLE_LEAVE_AGAIN =
  "전에 남긴 답이 이 글로 바뀌어요. 남길까요?";
/** 15: 바꿔 남기기 확인 시트(나만 보는 답) */
export const REPLACE_TITLE_PRIVATE =
  "전에 저장한 나만 보는 답이 이 글로 바뀌어요. 저장할까요?";
/** 14b·15b */
export const REPLACE_SUB = "바뀌기 전의 답은 다시 볼 수 없어요.";
/** 14c·15c(12-22 #691): 보이는 답·나만 보는 답 모두 "저장". "남기기"는 "다시 남기기" 길에서만 */
export const REPLACE_LEAVE = "남기기";
export const REPLACE_SAVE = "저장";
/** 12-24 #737 F5: 나가기 확인 시트와 같은 키(discardKeep). 앞 판 "계속 고치기" */
export const REPLACE_KEEP = "이어서 하기";
/** 마지막 보이는 답을 나만 보기로 바꾸려 할 때의 토스트(P13, PM 12-15, flow-02/last-visible.e2e.ts와 같다) */
export const LAST_VISIBLE =
  "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.";

const exactOrPrefixed = (name: string) =>
  new RegExp(`^\\s*(${escapeRe(TEMP_REGION)}\\s+)?${escapeRe(name)}\\s*$`);

/** 임시 저장 줄(화면 어디에 있든) */
export const tempRegion = (p: Page) =>
  p.getByRole("region", { name: TEMP_REGION, exact: true });
export const tempLoad = (p: Page) =>
  tempRegion(p)
    .getByRole("button", { name: exactOrPrefixed(TEMP_LOAD) })
    .or(tempRegion(p).getByRole("link", { name: exactOrPrefixed(TEMP_LOAD) }));
export const tempDelete = (p: Page) =>
  tempRegion(p)
    .getByRole("button", { name: exactOrPrefixed(TEMP_DELETE) })
    .or(
      tempRegion(p).getByRole("link", { name: exactOrPrefixed(TEMP_DELETE) }),
    );

const sheetNamed = (p: Page, name: string) =>
  p.getByRole("alertdialog", { name }).or(p.getByRole("dialog", { name }));
/** [지우기] 확인 시트 */
export const deleteSheet = (p: Page) => sheetNamed(p, DELETE_TITLE);
export const deleteKeep = (p: Page) =>
  deleteSheet(p).getByRole("button", { name: DELETE_KEEP, exact: true });
export const deleteConfirm = (p: Page) =>
  deleteSheet(p).getByRole("button", { name: DELETE_CONFIRM, exact: true });
/** 바꿔 남기기 확인 시트(보이는 답 제목 14a, 나만 보는 답 제목 15a, "다시 남기기" 길의 앞 판 14a) */
export const replaceSheet = (p: Page) =>
  sheetNamed(p, REPLACE_TITLE)
    .or(sheetNamed(p, REPLACE_TITLE_PRIVATE))
    .or(sheetNamed(p, REPLACE_TITLE_LEAVE_AGAIN));
export const replaceSheetLeaveAgain = (p: Page) =>
  sheetNamed(p, REPLACE_TITLE_LEAVE_AGAIN);
export const replaceSheetVisibleAnswer = (p: Page) =>
  sheetNamed(p, REPLACE_TITLE);
export const replaceSheetPrivateAnswer = (p: Page) =>
  sheetNamed(p, REPLACE_TITLE_PRIVATE);
export const replaceKeep = (p: Page) =>
  replaceSheet(p).getByRole("button", { name: REPLACE_KEEP, exact: true });
export const replaceLeave = (p: Page) =>
  replaceSheet(p).getByRole("button", { name: REPLACE_LEAVE, exact: true });
export const replaceSave = (p: Page) =>
  replaceSheet(p).getByRole("button", { name: REPLACE_SAVE, exact: true });
/** 나만 보기 확인 시트(흐름 02, 지금 그대로) */
export const privateConfirmSheet = (p: Page) =>
  p.getByRole("dialog", { name: "이 답을 나만 볼까요?" });

/** 답을 바꾸지 않는 요청을 뺀 모든 요청(GET 밖): 기기 안의 일에서는 0이어야 한다 */
/**
 * GET이 아닌 호출. 화면 보기·Web Vitals 보고(POST /client-reports, contracts/client-reports.md)는 답과 관계없는 보고라 뺀다.
 * 답·시즌·계정 API의 POST·PUT·PATCH·DELETE는 모두 센다.
 */
export const nonGetCalls = (api: { calls: Call[] }) =>
  api.calls.filter(
    (c) => c.method !== "GET" && !c.path.startsWith("/client-reports"),
  );

/**
 * 내 답 읽기 + 임시 저장 줄(03 "임시 저장된 글" 표): 줄은 글쓰기 안, 제목·버튼 둘·작은 줄이 보이고,
 * 임시 저장된 글의 본문은 줄에도 읽기 글 칸에도 없다. 남은 날 수가 없다(숫자는 작은 줄의 30 하나).
 */
export async function expectTempRow(
  page: Page,
  written: string,
): Promise<void> {
  const r = tempRegion(page);
  await expect(r, "임시 저장 줄").toBeVisible();
  await expect(
    writer(page).getByRole("region", { name: TEMP_REGION, exact: true }),
    "줄은 글쓰기 안에 있다",
  ).toBeVisible();
  await expect(
    r.getByText(TEMP_TITLE, { exact: true }),
    "제목(문구 10)",
  ).toBeVisible();
  await expect(tempLoad(page), "[불러와 고치기]").toBeVisible();
  await expect(tempDelete(page), "[지우기]").toBeVisible();
  await expect(
    r.getByText(TEMP_NOTE, { exact: true }),
    "작은 줄(문구 12)",
  ).toBeVisible();
  const text = await r.innerText();
  expect(text, "글 본문은 줄에 보이지 않는다").not.toContain(written);
  expect(
    text.replace(TEMP_NOTE, "").match(/[0-9]/g),
    "남은 날 수·글자 수·날짜가 없다",
  ).toBeNull();
  expect(
    await textOf(page),
    "읽기 글 칸에는 서버 본문만(임시 저장된 글을 채우지 않는다)",
  ).not.toContain(written);
}

/**
 * 임시 저장된 글을 만든다(03 #458 "생기는 길 (b)"): 로그인한 사람이 질문 0의 새 답 쓰기에 written을 쓰는 사이
 * 다른 기기에서 같은 질문에 existing을 남겼다 → "남기기" → 409 already_answered → 띠.
 * 띠가 보이는 채(글쓰기 열림)로 돌려준다. o.otherVisible이면 질문 1에 보이는 답이 하나 더 있다(기본 true).
 */
export async function makeTempSaved(
  page: Page,
  o: {
    written: string;
    existing: string;
    existingPrivate?: boolean;
    otherVisible?: boolean;
    install?: (page: Page, opts: BeforeOptions) => Promise<BeforeApi>;
    revealAt?: string;
  },
): Promise<BeforeApi> {
  const opts: BeforeLoginOptions = {
    loggedIn: true,
    mine:
      o.otherVisible === false
        ? []
        : [{ question: 1, body: "창문 열고 환기하기" }],
    ...(o.revealAt ? { revealAt: o.revealAt } : {}),
  };
  const api = o.install
    ? await o.install(page, opts)
    : await installBeforeWithLogin(page, opts);
  await openYard(page);
  await openSheet(page);
  await newRow(page, qBefore(0)).click();
  await expect(paper(page)).toBeFocused();
  await paper(page).fill(o.written);
  // 쓰던 글이 기기에 저장될 틈(디바운스)
  await page.waitForTimeout(900);
  answerElsewhere(api, qBefore(0), o.existing, o.existingPrivate ?? false);
  await leaveIn(page).click();
  await expect(alreadyBand(page), "#458 띠").toBeVisible({ timeout: 10_000 });
  return api;
}
