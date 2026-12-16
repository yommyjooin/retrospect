// 닫힌 시즌의 질문 시트·읽기 시트·글쓰기(이슈 #410, #401, #426) 인수 테스트의 가짜 API 덧씌우기.
// 흐름 02(공개 전)·흐름 03(공개 후) 가짜 API를 그대로 쓰고, 닫힌 시즌의 계약 효과만 더한다.
// 계약: seasons.md "시즌 관리"(#280) InviteSeason.closed, answers.md "닫힌 시즌·보관한 질문"(#280, #353, #426):
//   - GET /invites/{code}·/summary의 season에 "closed": bool(열린 시즌도 false로 준다).
//   - POST /invites/{code}/answers(새 답): 닫힌 시즌이면 409 season_closed.
//   - PATCH /answers/{id} ⑤b(#426, Q-426a 12-15 대표): 닫힌 시즌이면서 is_private: false(다시 남기기)이거나
//     body 키가 있으면(어느 답이든, is_private 값과 상관없이) 409 season_closed. 받는 것은 {"is_private": true}만이고,
//     그 뒤는 원래 가짜 API 그대로(⑦ 마지막 보이는 답 포함).
//   - 시즌은 테스트 중에 닫거나 다시 열 수 있다(setSeasonClosed). 다른 기기에서 시즌 주인이 닫은 것과 같다.
import { expect, type Locator, type Page } from "@playwright/test";
import {
  installApi as installBeforeApi,
  type Call,
  type FakeApi as BeforeApi,
  type FakeApiOptions as BeforeOptions,
  type Reply,
} from "../flow-02/fake-api";
import {
  installApi as installAfterApi,
  type FakeApi as AfterApi,
  type FakeApiOptions as AfterOptions,
} from "../flow-03/fake-api";
import { questionSheet } from "../flow-02/helpers";
import { readSheet } from "../flow-03/helpers";
import { expectReallyVisible } from "../visible";

export interface SeasonState {
  /** InviteSeason.closed. 열린 시즌(false)도 키를 준다 */
  closed: boolean;
}

/** 응답 본문의 season에 closed를 넣는다(200이고 season이 있을 때만) */
function withClosedFlag(r: Reply, closed: boolean): Reply {
  const body = r.body as { season?: Record<string, unknown> } | undefined;
  if (r.status !== 200 || !body?.season) return r;
  return { ...r, body: { ...body, season: { ...body.season, closed } } };
}

/** PATCH 본문이 ⑤b(#426)에 걸리는가: is_private: false이거나 body 키가 있다 */
function closedPatchProblem(call: Call): boolean {
  const b = call.body;
  if (b === null || typeof b !== "object" || Array.isArray(b)) return false;
  const o = b as Record<string, unknown>;
  if (Object.hasOwn(o, "is_private") && o["is_private"] === false) return true;
  return Object.hasOwn(o, "body");
}

/** 가짜 API마다 지금 시즌이 닫혔는지. 덮는 함수는 요청 때 이 값을 읽는다 */
const seasonStates = new WeakMap<object, SeasonState>();

/** 다른 기기에서 시즌 주인이 시즌을 닫거나(true) 다시 연다(false). 그다음 요청부터 그 상태다 */
export function setSeasonClosed(api: object, closed: boolean): void {
  const st = seasonStates.get(api);
  if (!st)
    throw new Error("installBefore·installAfter로 만든 가짜 API가 아니다");
  st.closed = closed;
}

const SEASON_CLOSED: Reply = { status: 409, body: { error: "season_closed" } };

/** 공개 전(흐름 02 가짜 API) 시즌. closed면 닫힌 시즌의 계약 효과를 더한다 */
export async function installBefore(
  page: Page,
  o: BeforeOptions & SeasonState,
): Promise<BeforeApi> {
  const { closed, ...rest } = o;
  const api = await installBeforeApi(page, rest);
  const st: SeasonState = { closed };
  seasonStates.set(api, st);
  api.on("GET /invites/{code}", (c, a) =>
    withClosedFlag(a.defaultReply(c), st.closed),
  );
  api.on("GET /invites/{code}/summary", (c, a) =>
    withClosedFlag(a.defaultReply(c), st.closed),
  );
  api.on("POST /invites/{code}/answers", (_c, a) =>
    st.closed && a.loggedIn ? SEASON_CLOSED : undefined,
  );
  api.on("PATCH /answers/{answer_id}", (c, a) => {
    if (!st.closed || !a.loggedIn) return undefined;
    const id = c.path.split("/").at(-1) ?? "";
    const mine = a.mine.find((x) => x.id === id);
    if (!mine) return undefined;
    return closedPatchProblem(c) ? SEASON_CLOSED : undefined;
  });
  return api;
}

/** 공개 후(흐름 03 가짜 API, 시계 고정) 시즌. closed면 닫힌 시즌의 계약 효과를 더한다 */
export async function installAfter(
  page: Page,
  o: AfterOptions & SeasonState,
): Promise<AfterApi> {
  const { closed, ...rest } = o;
  const api = await installAfterApi(page, rest);
  const st: SeasonState = { closed };
  seasonStates.set(api, st);
  api.on("GET /invites/{code}", (c, a) =>
    withClosedFlag(a.defaultReply(c), st.closed),
  );
  api.on("GET /invites/{code}/summary", (c, a) =>
    withClosedFlag(a.defaultReply(c), st.closed),
  );
  api.on("POST /invites/{code}/answers", (_c, a) =>
    st.closed && a.loggedIn ? SEASON_CLOSED : undefined,
  );
  api.on("PATCH /answers/{answer_id}", (c, a) => {
    if (!st.closed || !a.loggedIn) return undefined;
    const id = c.path.split("/").at(-1) ?? "";
    const mine = a.answers.find((x) => x.id === id && a.isMine(x));
    if (!mine) return undefined;
    return closedPatchProblem(c) ? SEASON_CLOSED : undefined;
  });
  return api;
}

/** 보낸 PATCH 본문들 */
export function patchBodies(api: {
  callsTo(key: string): Call[];
}): Record<string, unknown>[] {
  return api
    .callsTo("PATCH /answers/{answer_id}")
    .map((c) => c.body as Record<string, unknown>);
}

/**
 * 시트 안의 질문 글이 정말 보인다(#309 visible.ts). "없음" 검사만으로 통과하지 않게 먼저 부른다.
 * 질문 줄이 시트 아래에 있으면 스크롤해서 본다.
 */
export async function expectQuestionTextShown(
  sheet: Locator,
  text: string,
): Promise<void> {
  const t = sheet.getByText(text, { exact: true }).first();
  await expect(t, text).toBeVisible();
  await t.scrollIntoViewIfNeeded();
  await expectReallyVisible(t);
}

/**
 * 글쓰기의 글 칸. #479 뒤 닫힌 시즌 글쓰기는 내 답 읽기 모양이고, 글 칸은 읽기 전용 입력칸(textarea)이거나
 * role="article" 이름 "내 답"이다(design/current/my-answer-479.md 1절, PM 판단 12-16: 둘 다 받는다).
 */
export const readBox = (p: Page) =>
  p
    .locator("textarea")
    .or(p.getByRole("article", { name: "내 답", exact: true }))
    .first();

/** 글 칸의 글(입력칸이면 값, 아니면 보이는 글) */
export async function readBoxText(page: Page): Promise<string> {
  return readBox(page).evaluate((el) =>
    el instanceof HTMLTextAreaElement
      ? el.value
      : (el as HTMLElement).innerText.trim(),
  );
}

/** 글쓰기 글 칸이 정말 보인다. "없음" 검사 전에 부른다 */
export async function expectWriterShown(page: Page): Promise<void> {
  await expect(readBox(page)).toBeVisible();
  await expectReallyVisible(readBox(page));
}

/** 글 칸이 서버 본문을 보이고 글을 바꿀 수 있는 칸이 없다(입력칸이면 읽기 전용, contenteditable 없음) */
export async function expectReadOnlyBody(
  page: Page,
  serverBody: string,
): Promise<void> {
  await expectWriterShown(page);
  await expect
    .poll(() => readBoxText(page), { message: "서버의 내 답 본문" })
    .toBe(serverBody);
  const editable = await page.evaluate(
    () =>
      [...document.querySelectorAll("textarea")].some(
        (t) => !t.readOnly && !t.disabled && t.getClientRects().length > 0,
      ) ||
      [...document.querySelectorAll("[contenteditable]")].some(
        (e) => (e as HTMLElement).isContentEditable,
      ),
  );
  expect(editable, "입력칸 읽기 전용").toBe(false);
}

/**
 * 닫힌 시즌 글쓰기(#426, flows 03 "닫힌 시즌 × 내 답 열기"): 글 칸이 정말 보이고, 서버의 내 답 본문을 보이고,
 * 읽기 전용이다. 글자를 쳐도 글이 바뀌지 않는다. 글 칸은 읽기 전용 입력칸이거나 article "내 답"이다(#479, readBox).
 */
export async function expectReadOnlyWriter(
  page: Page,
  serverBody: string,
): Promise<void> {
  await expectReadOnlyBody(page, serverBody);
  await readBox(page).click();
  await page.keyboard.type("눈");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect
    .poll(() => readBoxText(page), { message: "글자를 쳐도 그대로" })
    .toBe(serverBody);
}

/** 이 기기의 쓰던 글(draft:* 값) 중 text가 든 것이 있다 */
export async function deviceDraftHas(
  page: Page,
  text: string,
): Promise<boolean> {
  return page.evaluate((t) => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (
        k?.startsWith("draft:") &&
        (localStorage.getItem(k) ?? "").includes(t)
      )
        return true;
    }
    return false;
  }, text);
}

/** 글쓰기 아래 줄 "{닉네임}로 남겨요"(flows 03). 닫힌 시즌 글쓰기에는 없다 */
export const leaveLine = (page: Page) => page.getByText(/털실로 남겨요/);

/**
 * 닫힌 시즌의 "내 답" 칩(보이는 답). 읽기만 하므로 접근 이름은 "{질문}, 내 답 보기"(PM 판단 12-15 #426).
 * #479 뒤 열린 시즌도 같은 이름이다(누르면 내 답 읽기, flow-02 myAnswerRow, flow-03 myAnswerChip). 열린 시즌과 닫힌 시즌은
 * 이름이 아니라 내 답 읽기의 [고치기] 유무로 가른다.
 */
export const VIEW_MY_ANSWER = "내 답 보기";
export const closedMyAnswerRow = (p: Page, x: { text: string }) =>
  questionSheet(p).getByRole("button", {
    name: `${x.text}, ${VIEW_MY_ANSWER}`,
    exact: true,
  });
export const closedMyAnswerChip = (p: Page, x: { text: string }) =>
  readSheet(p).getByRole("button", {
    name: `${x.text}, ${VIEW_MY_ANSWER}`,
    exact: true,
  });

/**
 * 지금 포커스가 글쓰기 대화 상자 안에 있다(system.md 6절 "열면 포커스를 안으로", 8절 "저절로 포커스: 종이 글쓰기").
 * 글쓰기 대화 상자 = 글 칸(textarea 또는 article, #479)이 바로 든 가장 가까운 dialog. 뒤 화면(질문 시트·읽기 시트·마당)이나 body에 있으면 false.
 * 어느 요소인지(읽기 전용 입력칸, 닫기 등)는 명세가 정하지 않아 보지 않는다.
 */
export async function focusIsInsideWriter(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const sel = '[role="dialog"], dialog';
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement)
      return false;
    const d = a.closest(sel);
    if (!d) return false;
    return [
      ...d.querySelectorAll('textarea, article, [role="article"]'),
    ].some((t) => t.closest(sel) === d);
  });
}

/** Tab 몇 번·Shift+Tab 몇 번(끝에서 처음으로 도는 것까지 덮게 글쓰기 안 요소 수보다 많이) */
const TAB_PRESSES = 4;
const SHIFT_TAB_PRESSES = 5;

/**
 * 글쓰기를 연 뒤: 포커스가 글쓰기 안에 있고, Tab을 여러 번 눌러도, Shift+Tab을 여러 번 눌러도 누를 때마다 안에 남는다.
 * 글쓰기 안 요소보다 많이 눌러서 마지막 요소에서 Tab, 처음 요소에서 Shift+Tab도 덮는다(QA 2차 m2·m6: Tab 한 번으로는 가두기를 뺀 구현이 통과했다).
 */
export async function expectFocusStaysInsideWriter(page: Page): Promise<void> {
  await expect
    .poll(() => focusIsInsideWriter(page), {
      message: "열면 포커스가 글쓰기 안",
      timeout: 3_000,
    })
    .toBe(true);
  const presses = [
    ...Array.from({ length: TAB_PRESSES }, () => "Tab"),
    ...Array.from({ length: SHIFT_TAB_PRESSES }, () => "Shift+Tab"),
  ];
  for (const [i, key] of presses.entries()) {
    await page.keyboard.press(key);
    await expect
      .poll(() => focusIsInsideWriter(page), {
        message: `${key} 뒤에도 글쓰기 안(${i + 1}번째 누름)`,
        timeout: 3_000,
      })
      .toBe(true);
  }
}

/**
 * 다른 기기에서 내가 내 답 본문을 바꿨다(시즌이 닫히기 전). 가짜 API에 저장된 내 답 본문을 바꾼다.
 * 그다음 GET부터 새 본문을 준다. 이 기기의 글쓰기는 열린 채 처음 본문을 들고 있다.
 */
export function changeMyBodyElsewhere(
  api: BeforeApi | AfterApi,
  questionId: string,
  body: string,
): void {
  if ("mine" in api) {
    const a = api.mine.find((x) => x.question_id === questionId);
    if (!a) throw new Error(`내 답이 없다: ${questionId}`);
    a.body = body;
    return;
  }
  const a = api.answers.find(
    (x) => x.question_id === questionId && api.isMine(x),
  );
  if (!a) throw new Error(`내 답이 없다: ${questionId}`);
  a.body = body;
}
