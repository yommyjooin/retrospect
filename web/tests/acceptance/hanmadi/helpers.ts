// 한마디 화면 손잡이. 셀렉터는 역할·접근 가능한 이름·명세 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 넘겨보기 화면·입구는 ../flow-03-flip/helpers.ts, 마당·읽기 시트는 ../flow-03/helpers.ts의 것을 그대로 쓴다.
import { expect, type Locator, type Page } from "@playwright/test";
import { installApi, type FakeApi, type FakeApiOptions } from "../flow-03/fake-api";
import { escapeRe, exactly, flipScreen, nextAnswer } from "../flow-03-flip/helpers";
import { installComments, type CommentSeed, type FakeComments } from "./fake-comments";

export { escapeRe, exactly };

// ----- 문구(명세에 따옴표로 정해진 것) -----

/** 입력 줄 자리표시(flows 7 "쓰는 곳", Q7-17) */
export const placeholderFor = (nickname: string) => `${nickname}님에게 한마디`;
/** 쓰기 토스트(flows 7 "쓰는 곳") */
export const WROTE_TOAST = "한마디를 썼어요";
/** 내 답 카드 입력 줄 자리표시(flows 7 "쓰는 곳", 12-17 planner 추천. content-writer 확인 #485에서 바뀔 수 있다: 이 상수 하나만 고친다) */
export const MY_PLACEHOLDER = "내 답에 한마디";
/** 12-16 판 내 답 카드 빈 상태 문장. 12-17에 뺐다(없어야 한다) */
export const OLD_MY_EMPTY_LINE = "내 답에 남은 한마디는 여기 모여요";
/**
 * 요청 수 거절(429) 오류 줄의 추천 문구(flows 7 "쓰기 거절 × 요청 수", "류". 글자는 content-writer #485).
 * 테스트는 이 글을 단정하지 않는다(자리·숫자 없음·"쓰기"가 막히지 않음만 본다). 문구가 정해지면 이 상수 하나로 고정한다
 */
export const RATE_LIMITED_HINT = "잠시 뒤에 다시 써 주세요";
/** 숨긴 한마디 열기(flows 7 "숨긴 한마디 되돌리기") */
export const SHOW_HIDDEN = "숨긴 한마디 보기";
/** 불러오기 실패의 다시 시도(flows 7 Q7-19, 읽기 시트와 같은 이름) */
export const RETRY = "다시 시도하기";
/**
 * 읽을 수 없게 된 답 한 줄(flows 7 "한마디 요청 결과", 12-17 #485 확정, Q7-485a A: 같은 상태에는 같은 문장).
 * GET 403·404의 한마디 자리 한 줄과 POST 403·404의 입력 줄 위 오류 줄이 이 문장이다. 이 문구만 본다(다른 문구는 보지 않는다)
 */
export const GONE_LINE = "이 답의 한마디를 이제 볼 수도 쓸 수도 없어요.";

// ----- 넘겨보기 카드의 한마디 -----

/** 입력 줄(어느 카드든): 자리표시가 "…님에게 한마디"(남의 카드) 또는 MY_PLACEHOLDER(내 카드)인 입력칸 */
export const anyCommentInput = (p: Page) =>
  p.getByPlaceholder(new RegExp(`(님에게 한마디|^${escapeRe(MY_PLACEHOLDER)})$`));
/** 이 사람 카드의 입력 줄(남의 답 카드) */
export const commentInput = (p: Page, nickname: string) =>
  flipScreen(p).getByPlaceholder(placeholderFor(nickname), { exact: true });
/** 내 답 카드의 입력 줄 */
export const myCommentInput = (p: Page) => flipScreen(p).getByPlaceholder(MY_PLACEHOLDER, { exact: true });
/** 입력 줄의 "쓰기" */
export const sendButton = (p: Page) => flipScreen(p).getByRole("button", { name: "쓰기", exact: true });

/** 지금 카드의 한마디 목록: role=list, 접근 가능한 이름이 정확히 "한마디" */
export const commentList = (p: Page) => flipScreen(p).getByRole("list", { name: "한마디", exact: true });
/** 어디서든 한마디 목록(없음 검사용) */
export const anyCommentList = (p: Page) => p.getByRole("list", { name: "한마디", exact: true });
export const commentItems = (p: Page) => commentList(p).getByRole("listitem");
/** 숨긴 한마디 보기를 펼친 뒤 "다시 보이기"가 있는 줄(위에서 아래로) */
export const hiddenItems = (p: Page) =>
  flipScreen(p)
    .getByRole("listitem")
    .filter({ has: p.getByRole("button", { name: /다시 보이기/ }) });
/** 목록에서 이 글이 든 한마디 */
export const commentItem = (p: Page, body: string) => commentItems(p).filter({ hasText: body });
/** 넘겨보기 화면 어디서든 이 글이 든 한마디 줄(숨긴 한마디 보기 안 포함) */
export const anyItem = (p: Page, body: string) => flipScreen(p).getByRole("listitem").filter({ hasText: body });

/** 한마디 줄 안 버튼. 이름에 동작 말이 들어 있으면 된다(예: "지우기", "한마디 지우기") */
export const deleteIn = (item: Locator) => item.getByRole("button", { name: /지우기/ });
export const hideIn = (item: Locator) => item.getByRole("button", { name: /숨기기/ });
export const unhideIn = (item: Locator) => item.getByRole("button", { name: /다시 보이기/ });
/** 내 답 카드 맨 아래 "숨긴 한마디 보기" */
export const showHiddenButton = (p: Page) => flipScreen(p).getByRole("button", { name: SHOW_HIDDEN, exact: true });

/** 내가 쓴 한마디의 이름 줄: "털실(나)"(공백 하나는 있어도 없어도 된다) */
export const meMark = (nickname: string) => new RegExp(`${escapeRe(nickname)}\\s*\\(나\\)`);

/**
 * 한마디 지우기 확인 시트: role=dialog, 이름이 정확히 "지우기"인 버튼이 있다.
 * 넘겨보기 화면("다음 답"이 있음)·읽기 시트("함께한 사람" 칸이 있음)는 뺀다. 제목·설명 문구는 content-writer 미정이라 보지 않는다.
 */
export const deleteSheet = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({ has: p.getByRole("button", { name: "지우기", exact: true }) })
    .filter({ hasNot: nextAnswer(p) })
    .filter({ hasNot: p.getByRole("tab", { name: "함께한 사람", exact: true }) });
export const confirmDelete = (p: Page) => deleteSheet(p).getByRole("button", { name: "지우기", exact: true });
/** 넘겨보기 화면·읽기 시트가 아닌 dialog(숨기기에 확인이 없음을 볼 때) */
export const extraDialogs = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({ hasNot: nextAnswer(p) })
    .filter({ hasNot: p.getByRole("tab", { name: "함께한 사람", exact: true }) });

// ----- 알림 -----

/** 지금 보이는 상태 알림(role=status·alert)의 글. 넘겨보기의 aria-live 문장은 뺀다 */
export async function noticeTexts(page: Page): Promise<string[]> {
  const all = [
    ...(await page.getByRole("status").allInnerTexts()),
    ...(await page.getByRole("alert").allInnerTexts()),
  ];
  return all.map((t) => t.trim()).filter((t) => t !== "" && !/님의 답\. /.test(t));
}

/** 쓰기 토스트가 아닌 알림 글이 하나 이상 뜰 때까지 기다리고 그 글들을 돌려준다 */
export async function waitForNotice(page: Page, timeout = 5_000): Promise<string[]> {
  let seen: string[] = [];
  await expect
    .poll(
      async () => {
        seen = (await noticeTexts(page)).filter((t) => t !== WROTE_TOAST);
        return seen.length;
      },
      { timeout, message: "알림 글이 뜨지 않았다" },
    )
    .toBeGreaterThan(0);
  return seen;
}

/** 이 요소 안 글 + aria-label·title·자리표시(개수·"한마디" 표시 검사용) */
export async function textAndLabelsOf(scope: Locator): Promise<string> {
  return scope.evaluate((root) => {
    const attrs: string[] = [];
    for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
      for (const a of ["aria-label", "aria-description", "title", "alt", "placeholder"]) {
        const v = el.getAttribute(a);
        if (v) attrs.push(v);
      }
    }
    return `${(root as HTMLElement).innerText}\n${attrs.join("\n")}`;
  });
}

// ----- 준비 -----

/** 흐름 03 가짜 API + 한마디 가짜를 깐다. 페이지를 열기 전에 부른다 */
export async function installHanmadi(
  page: Page,
  seeds: readonly CommentSeed[] = [],
  options: FakeApiOptions = {},
): Promise<{ api: FakeApi; comments: FakeComments }> {
  const api = await installApi(page, options);
  const comments = await installComments(page, api, seeds);
  return { api, comments };
}

/** 한마디 목록 줄의 글(위에서 아래로) */
export async function itemTexts(page: Page): Promise<string[]> {
  return (await commentItems(page).allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
}
