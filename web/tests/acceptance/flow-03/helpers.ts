// 흐름 03 ① 화면을 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름·시안 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 흐름 01·02와 같은 이름(글쓰기, 토스트, 마당 머리, 나만 보기 확인 시트)은 그 폴더의 helpers.ts에서 가져온다.
import { expect, type Locator, type Page } from "@playwright/test";
import {
  accessibleName,
  escapeRe,
  exactly,
  openMyAnswerEditor as openMyAnswerEditorFrom,
  tree as questionTree,
} from "../flow-01/helpers";
import { CODE, ME, type Question } from "./fake-api";

export {
  closeWriter,
  editButton,
  escapeRe,
  exactly,
  leaveButton,
  openMyAnswerEditor,
  paper,
  phoneLogin,
  placeholderCount,
  sheetClose,
  statusWith,
  visibleText,
  wholeDom,
} from "../flow-01/helpers";
export {
  LEAVE_FAILED,
  UNSURE_LEAVE,
  PRIVATE_DESC_AFTER,
  PRIVATE_DESC_BEFORE,
  allTextAndLabels,
  backButton,
  closeReadMode,
  closeWithoutEditing,
  inviteButtons,
  leaveAgainLink,
  privateSheet,
  replaceText,
  saveButton,
  toPrivateLink,
  toast,
} from "../flow-02/helpers";

export const YARD_PATH = `/i/${CODE}`;

// ----- 마당 -----

/** 함께한 사람·시즌 주인의 트리(시안 html `treeButton` aria-label) */
export const readTree = (p: Page) =>
  p.getByRole("button", { name: "트리: 모두의 답 읽기", exact: true });
/** 함께하지 않은 사람·처음 온 사람의 트리(흐름 01·02와 같은 이름) */
export const outsiderTree = questionTree;
/** 어느 쪽이든 트리 */
export const anyTree = (p: Page) => p.getByRole("button", { name: /^트리: / });
/** 공개 후 마당 칩(12-02 "공개 완료") */
export const revealedChip = (p: Page) =>
  p.getByText("공개 완료", { exact: true });
/** 공개 전 칩(공개 후에는 없다) */
export const beforeChip = (p: Page) => p.getByText(/공개 예정/);

/** 함께한 사람이 보는 남의 얼굴 장식: 이름이 정확히 닉네임 */
export const ornament = (p: Page, nickname: string) =>
  p.getByRole("button", { name: nickname, exact: true });
/** 내 얼굴 장식: "{닉네임}(나)"(공백 하나는 있어도 없어도 된다) */
export const myOrnament = (p: Page, nickname: string) =>
  p.getByRole("button", {
    name: new RegExp(`^${escapeRe(nickname)}\\s*\\(나\\)$`),
  });
/** 함께하지 않은 사람이 보는 무작위 얼굴 장식(시안 "얼굴 장식") */
export const faceOrnaments = (p: Page) =>
  p.getByRole("button", { name: "얼굴 장식", exact: true });
/** 이름표(2-2): 버튼 "{닉네임}님 답 넘겨 읽기" */
export const nameTag = (p: Page, nickname: string) =>
  p.getByRole("button", { name: `${nickname}님 답 넘겨 읽기`, exact: true });
export const anyNameTag = (p: Page) =>
  p.getByRole("button", { name: /님 답 넘겨 읽기$/ });
export const NAME_TAG_LINE = "한 번 더 누르면 답을 넘겨 봐요";
/** 장식 말풍선(2-4, 12-06 6차) */
export const ANON_LINE = "답을 하나 남기면 누구인지 보여요";
export const anonBubble = (p: Page) =>
  p.getByRole("status").filter({ hasText: exactly(ANON_LINE) });
/** 시즌 주인 머리 "관리"(2-6) */
export const manageButton = (p: Page) =>
  p.getByRole("button", { name: "관리", exact: true });

/** 첫 진입 안내(자리 문구, flows 7 Q7-18): 읽을 수 있는 사람 / 답 없는 시즌 주인 */
export const HINT_READ = /트리를 누르면\s*모두의 답을 볼 수 있어요/;
export const HINT_OWNER = /트리를 누르면\s*답을 읽고 남길 수 있어요/;
/** 공개일 질문 말풍선(2-7, 자리 문구) */
export const RQ_BUBBLE =
  /공개일 질문이 열렸어요\s*트리를 누르면 맨 아래에 있어요/;
/** 넘겨보기 빈 장(4-6, 12-05 정함). ①에서는 장식 → 한 번 더의 끝으로만 본다 */
export const NO_SHARED_ANSWER = "아직 남겨 둔 답이 없어요";

// ----- 읽기 시트 -----

/**
 * 읽기 시트: [질문 | 함께한 사람] 칸이 있는 dialog. 공개 전 질문 시트("질문에 답하기")와 이름으로 가르지 않고,
 * 칸 이름으로 찾는다(시안 html은 제목이 칸에 따라 "질문별로 읽기"/"함께한 사람"으로 바뀐다).
 */
export const readSheet = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({ has: p.getByRole("tab", { name: "함께한 사람", exact: true }) });
export const questionsTab = (p: Page) =>
  readSheet(p).getByRole("tab", { name: "질문", exact: true });
export const peopleTab = (p: Page) =>
  readSheet(p).getByRole("tab", { name: "함께한 사람", exact: true });
/** 손잡이(ui README: "크게 보기" / "원래 크기로") */
export const grip = (p: Page) =>
  readSheet(p).getByRole("button", { name: /^(크게 보기|원래 크기로)$/ });
/**
 * 질문 줄의 펼침 버튼(aria-expanded). 이름은 "{질문}", 읽는 사람 시트에서 내 답이 있으면 "{질문}, 내 답 있음"
 * (12-22 밤 #714, 07 "[질문] 칸: 접힌 줄과 펼침" 접근성). 둘 다 받는다. 정확한 이름은 exactFoldRow로 본다.
 */
export const foldRow = (p: Page, x: Question) =>
  readSheet(p).getByRole("button", {
    name: new RegExp(`^${escapeRe(x.text)}(, ${MINE_ROW_SUFFIX})?$`),
  });
/** #714: 읽는 사람 [질문] 접힌 줄 이름의 꼬리(내 답이 있을 때) */
export const MINE_ROW_SUFFIX = "내 답 있음";
/** #714: 접힌 줄을 이름 그대로 찾는다. mine이면 "{질문}, 내 답 있음", 아니면 "{질문}" */
export const exactFoldRow = (p: Page, x: Question, mine: boolean) =>
  readSheet(p).getByRole("button", {
    name: mine ? `${x.text}, ${MINE_ROW_SUFFIX}` : x.text,
    exact: true,
  });
/**
 * #714: 펼친 [질문] 줄의 내 답 카드. 카드 전체가 단추 하나이고 "(나)"가 보인다(07 "펼침" 표 "내 답 있음" 줄).
 * 접근 이름 "내 답, 읽기"(#870)는 ../my-answer/card-opens-read.e2e.ts가 본다. 남의 답 카드에는 "(나)"가 없다.
 * 펼친 줄이 하나일 때 쓴다(펼친 줄마다 내 카드가 있다).
 */
export const myCards = (p: Page) =>
  readSheet(p).getByRole("button").filter({ hasText: /\(나\)/ });
/** #714: 이 본문이 든 내 답 카드 */
export const myCardWith = (p: Page, body: string) =>
  myCards(p).filter({ hasText: body });
/**
 * #714: 내 답이 없는 질문을 펼치면 남의 카드 목록 맨 아래에 "이 질문에 답 쓰기" 줄(07 "펼침" 표, 시안 r5).
 * 펼친 줄이 하나일 때 쓴다(펼친 줄마다 같은 이름이다).
 */
export const WRITE_LINE = "이 질문에 답 쓰기";
export const writeLines = (p: Page) =>
  readSheet(p).getByRole("button", { name: new RegExp(escapeRe(WRITE_LINE)) });
/** 질문 줄 오른쪽 칩(흐름 02와 같은 이름) */
export const writeChip = (p: Page, x: Question) =>
  readSheet(p).getByRole("button", { name: `${x.text}, 쓰기`, exact: true });
export const myAnswerChip = (p: Page, x: Question) =>
  readSheet(p).getByRole("button", {
    name: `${x.text}, 내 답 보기`,
    exact: true,
  });
export const privateChip = (p: Page, x: Question) =>
  readSheet(p).getByRole("button", {
    name: `${x.text}, 나만 보는 내 답 보기`,
    exact: true,
  });
/** 답 카드(3-2): 이름 "{닉네임}[(나)], [나만 보는 답, ]{12월 N일}, 넘겨 읽기" */
const CARD_NAME = /,\s*넘겨 읽기$/;
export const answerCards = (p: Page) =>
  readSheet(p).getByRole("button", { name: CARD_NAME });
export const answerCard = (p: Page, nickname: string) =>
  readSheet(p).getByRole("button", {
    name: new RegExp(
      `^${escapeRe(nickname)}\\s*(\\(나\\))?\\s*,.*,\\s*넘겨 읽기$`,
    ),
  });
/**
 * [함께한 사람] 사람 줄(3-5): 펼침 버튼, 이름 "{닉네임}[(나)], 답 목록"(12-16 #460, docs/content/read-sheet-459-460-copy.md 1-A).
 * 앞 판(#201)은 "{닉네임}[(나)], 답 넘겨 읽기"(누르면 사람별 넘겨보기)였다.
 */
const PERSON_ROW_NAME = /,\s*답 목록$/;
export const personRows = (p: Page) =>
  readSheet(p).getByRole("button", { name: PERSON_ROW_NAME });
export const personRow = (p: Page, nickname: string) =>
  readSheet(p).getByRole("button", {
    name: new RegExp(
      `^${escapeRe(nickname)}\\s*(\\(나\\))?\\s*,\\s*답 목록$`,
    ),
  });
/**
 * 펼친 사람 줄의 답 목록(#460, 07 "[함께한 사람] 칸: 사람 아래 답 목록" 접근성): 사람 줄의 `aria-controls`가 가리키는 요소.
 * 사람 줄에 `aria-controls`가 없으면 실패한다.
 */
export async function personPanel(page: Page, nickname: string): Promise<Locator> {
  const row = personRow(page, nickname);
  await expect(row).toHaveAttribute("aria-controls", /\S/);
  const ids = ((await row.getAttribute("aria-controls")) ?? "").trim().split(/\s+/);
  const id = (ids[0] ?? "").replace(/["\\]/g, (c) => `\\${c}`);
  return page.locator(`[id="${id}"]`);
}
/** 펼친 답 줄(#460): 버튼, 이름 "{질문}, [나만 보는 답, ]{날짜}, 넘겨 읽기"(content 2) */
export const personAnswerLines = (scope: Locator) =>
  scope.getByRole("button", { name: /,\s*넘겨 읽기$/ });
export const personAnswerLine = (scope: Locator, x: Question) =>
  scope.getByRole("button", {
    name: new RegExp(`^${escapeRe(x.text)}\\s*,.*,\\s*넘겨 읽기$`),
  });
/** 사람 줄을 펼친다(이미 펼쳤으면 그대로). 펼친 답 목록을 돌려준다 */
export async function unfoldPerson(page: Page, nickname: string): Promise<Locator> {
  const row = personRow(page, nickname);
  await expect(row).toBeVisible();
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  const panel = await personPanel(page, nickname);
  await expect(panel).toBeVisible();
  return panel;
}
/**
 * 공개일 질문 카드들이 든 "공개일 질문" 묶음(region). 12-24 #737 Q7-737g(07 "읽기 시트 [질문]의 구역 머리글"):
 * 글 "공개일 질문"은 묶음 머리글 하나이고 카드는 그 아래다. 질문이 여럿이어도 묶음은 하나다(앞 판: 카드마다 region 하나).
 */
export const revealCard = (p: Page) =>
  readSheet(p).getByRole("region", { name: "공개일 질문", exact: true });
/** "공개일 질문" 묶음 머리글 */
export const revealHeading = (p: Page) =>
  readSheet(p).getByRole("heading", { name: "공개일 질문", exact: true });
/** 불러오지 못함(Q7-19)의 다시 시도 */
export const retryButton = (p: Page) =>
  readSheet(p).getByRole("button", { name: "다시 시도하기", exact: true });
/** 함께하지 않은 사람 읽기 시트 맨 위 한 줄(3-7, 자리 문구) */
export const OUTSIDER_LEAD = "답을 하나 남기면 모두의 답을 읽을 수 있어요.";
/** [함께한 사람] 남기기 전 한 줄(3-8, 12-06 9차 4) */
export const PEOPLE_BEFORE = "답을 하나 남기면 함께한 사람이 보여요.";
/** 연출 다시 보기(3-9, ③ 몫). ①은 함께하지 않은 사람의 시트에 없음만 본다 */
export const REPLAY = "공개일 연출 다시 보기";

// ----- 따라가기 -----

/** 초대 링크를 열고 마당(트리)이 보일 때까지 */
export async function openYard(
  page: Page,
  tree: (p: Page) => Locator = readTree,
): Promise<void> {
  await page.goto(YARD_PATH);
  await expect(tree(page)).toBeVisible();
}

/** 다시 들어온다(새로고침) */
export async function reenter(
  page: Page,
  tree: (p: Page) => Locator = readTree,
): Promise<void> {
  await page.reload();
  await expect(tree(page)).toBeVisible();
}

/** 트리를 눌러 읽기 시트를 연다. 말풍선이 떠 있어도 누름이 트리로 지나간다 */
export async function openReadSheet(
  page: Page,
  tree: (p: Page) => Locator = readTree,
): Promise<void> {
  await tree(page).click({ force: true });
  await expect(readSheet(page)).toBeVisible();
}

/** 질문 줄을 펼친다(이미 펼쳤으면 그대로) */
export async function unfold(page: Page, x: Question): Promise<void> {
  const row = foldRow(page, x);
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
}

/** 질문 줄이 여닫는 곳(aria-controls). 줄이 여럿 펼쳐졌을 때 그 질문의 카드와 쓰기 줄만 찾는다 */
export async function rowPanel(page: Page, x: Question): Promise<Locator> {
  const row = foldRow(page, x);
  await expect(row).toHaveAttribute("aria-controls", /\S/);
  const ids = ((await row.getAttribute("aria-controls")) ?? "").trim().split(/\s+/);
  const id = (ids[0] ?? "").replace(/["\\]/g, (c) => `\\${c}`);
  return readSheet(page).locator(`[id="${id}"]`);
}
/** 이 범위 안의 "이 질문에 답 쓰기" 줄 */
const writeLineIn = (scope: Locator) =>
  scope.getByRole("button", { name: new RegExp(escapeRe(WRITE_LINE)) });

/**
 * #714: 질문 줄을 펼치고 그 안의 내 답 카드(이 본문)를 눌러 내 답 고치기로 간다(07 "펼침" 표 "내 답 있음 × 열린 시즌").
 * 고치기 상태(입력칸에 포커스, 쓸 수 있음)가 될 때까지 기다린다. 카드는 내 답 읽기로 열리고(#870) 글 칸을 한 번 눌러 고치기로 간다
 * (흐름 01 openMyAnswerEditor). 읽기로 여는지는 ../my-answer/card-opens-read.e2e.ts가 본다.
 */
export async function openMyCardEditor(
  page: Page,
  x: Question,
  body: string,
): Promise<void> {
  await unfold(page, x);
  await openMyAnswerEditorFrom(page, myCardWith(page, body));
}

/** #714: 질문 줄을 펼치고 맨 아래 "이 질문에 답 쓰기" 줄을 눌러 새 답 글쓰기를 연다 */
export async function openWriteLine(page: Page, x: Question): Promise<void> {
  await unfold(page, x);
  // 다른 줄도 펼쳐져 있을 수 있다(#870: 글쓰기를 닫고 돌아온 시트는 펼쳤던 줄을 그대로 둔다). 이 질문의 줄 안에서만 찾는다
  const line = writeLineIn(await rowPanel(page, x));
  await expect(line).toHaveCount(1);
  await line.click();
  await expect(page.locator("textarea")).toBeVisible();
}

/** 시트의 닫기 버튼으로 읽기 시트를 닫는다 */
export async function closeReadSheet(page: Page): Promise<void> {
  await readSheet(page)
    .getByRole("button", { name: "닫기", exact: true })
    .click();
  await expect(readSheet(page)).toBeHidden();
}

/** 지금 보이는 답 카드의 닉네임(위에서 아래로). 카드 이름 앞의 닉네임만 */
export async function cardNicknames(page: Page): Promise<string[]> {
  return namesBeforeComma(readSheet(page), answerCards(page), CARD_NAME);
}

/**
 * #714: 읽는 사람이 펼친 줄의 카드 차례. 내 카드(글에 "(나)")는 ME, 남의 카드는 닉네임(위에서 아래로).
 * 내 카드는 이제 넘겨보기 카드가 아니라 내 답을 여는 단추라 cardNicknames에 들지 않을 수 있다(07 "펼침" 표).
 * 내 카드가 남의 카드보다 모두 위인지는 comesBefore로 확인하고, 아니면 던진다.
 */
export async function readerCardOrder(page: Page): Promise<string[]> {
  const mine = await myCards(page).count();
  const othersLoc = answerCards(page).filter({ hasNotText: /\(나\)/ });
  const others = (await cardNicknames(page)).filter((n) => n !== ME);
  if (mine > 0 && others.length > 0) {
    const ok = await comesBefore(myCards(page).last(), othersLoc.first());
    if (!ok) throw new Error("내 카드가 남의 카드보다 위가 아니다");
  }
  return [...Array.from({ length: mine }, () => ME), ...others];
}

/** [함께한 사람]의 사람 줄 닉네임(위에서 아래로) */
export async function personRowNicknames(page: Page): Promise<string[]> {
  return namesBeforeComma(readSheet(page), personRows(page), PERSON_ROW_NAME);
}

/**
 * 접근 가능한 이름의 첫 쉼표 앞(닉네임), "(나)"는 뺀다.
 * 이름은 scope의 aria 스냅샷(ariaSnapshotJSON) 한 번에서 읽는다(#595). 앞 판은 요소마다 accessibleName을 불러
 * 요소 수의 제곱으로 느렸다(230개에 5.6초).
 * 스냅샷에서 고르는 규칙은 list(scope.getByRole("button", { name }))와 같다: 역할 button, 접근 가능한 이름이 name에 맞음,
 * 문서(트리) 순서. 같은 요소를 읽었는지 확인한다: 개수가 list.count()와 같고, 첫·끝 이름이 accessibleName(list.nth())과 같다.
 * 다르면 던진다(조용히 다른 목록을 비교하지 않게).
 * 한계: 스냅샷은 aria-owns를 따라 자식 순서를 바꾸고, getByRole은 DOM 순서다. 앱이 aria-owns를 쓰면 가운데 순서가
 * 어긋날 수 있고 첫·끝 대조는 일부만 잡는다. 2026-12-19 web/src에는 aria-owns가 없다(#595 QA).
 */
async function namesBeforeComma(
  scope: Locator,
  list: Locator,
  name: RegExp,
): Promise<string[]> {
  const names = buttonNamesIn(await scope.ariaSnapshotJSON(), name);
  const n = await list.count();
  if (names.length !== n)
    throw new Error(
      `aria 스냅샷의 버튼 ${names.length}개와 getByRole ${n}개가 다르다`,
    );
  if (n > 0) {
    const first = await accessibleName(list.first());
    const last = await accessibleName(list.last());
    if (first !== names[0] || last !== names[n - 1])
      throw new Error(
        `aria 스냅샷과 getByRole의 첫·끝 이름이 다르다: ${JSON.stringify([names[0], names[n - 1]])} / ${JSON.stringify([first, last])}`,
      );
  }
  return names.map((x) =>
    (x.split(",")[0] ?? "").replace(/\s*\(나\)\s*$/, "").trim(),
  );
}

/** ariaSnapshotJSON 트리를 앞에서부터(문서 순서) 돌며 역할 button이고 이름이 name에 맞는 노드의 이름 */
function buttonNamesIn(tree: unknown, name: RegExp): string[] {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const { role, name: own, children } = node as {
      role?: unknown;
      name?: unknown;
      children?: unknown;
    };
    if (role === "button" && typeof own === "string" && name.test(own))
      out.push(own);
    walk(children);
  };
  walk(tree);
  return out;
}

/** 상태 알림(role=status)이 timeoutMs 안에 이 글로 뜨는가 */
export async function statusAppears(
  page: Page,
  text: RegExp,
  timeoutMs = 3000,
): Promise<boolean> {
  return page
    .getByRole("status")
    .filter({ hasText: text })
    .first()
    .waitFor({ state: "visible", timeout: timeoutMs })
    .then(
      () => true,
      () => false,
    );
}

/** 글이 있는 상태 알림이 timeoutMs 안에 뜨면 그 글, 아니면 null */
export async function anyStatusTextWithin(
  page: Page,
  timeoutMs = 3000,
): Promise<string | null> {
  const loc = page.getByRole("status").filter({ hasText: /\S/ }).first();
  const ok = await loc.waitFor({ state: "visible", timeout: timeoutMs }).then(
    () => true,
    () => false,
  );
  return ok ? (await loc.innerText()).trim() : null;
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
