// 다이어리 화면을 따라가는 손잡이와 준비 데이터. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 흐름 04·02 helpers.ts에서 필요한 것을 본떠 새로 썼다(다른 폴더 파일은 import하지 않는다).
import { expect, type Locator, type Page } from "@playwright/test";
import {
  installApi,
  type FakeApi,
  type FakeApiOptions,
  type SeedSeason,
} from "./fake-api";
import { expectReallyVisible } from "../visible";

/** 다이어리 경로(가정: web-client.md 1-2에 아직 없다. README "가정") */
export const DIARY_PATH = "/diary";

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 문구(design/current/diary-more.md "문구". ※ = 임시, README "문구") ---
export const TAB_NAMES = ["다이어리", "시즌", "더보기"] as const;
export const LOADING = "불러오는 중…";
export const LOAD_FAIL_TITLE = "다이어리를 불러오지 못했어요"; // ※
export const LOAD_FAIL_LINE = "연결을 확인하고 다시 시도해 주세요."; // ※
export const TRY_AGAIN = "다시 시도하기";
export const EMPTY_LINE = "아직 남긴 답이 없어요."; // ※
export const PRIVATE_TAG = "나만 보는 답";
export const DELETED_TAG = "지운 시즌";
/** #360: 질문 상태 표시(정함 12-04, flows 5절 표)와 닫힌 시즌 꼬리표(추천, 요구사항 diary.md 분기표 2) */
export const ARCHIVED_Q_TAG = "시즌에서 보관된 질문";
export const DELETED_Q_TAG = "시즌에서 지워진 질문";
export const CLOSED_TAG = "닫힘";
/** #360: 연 채 시즌이 닫혀 서버가 거절했을 때 토스트(시안 4-14, content-writer 확인 전 ※) */
export const TOAST_SEASON_CLOSED = "이 시즌은 닫혔어요."; // ※
/** #385: 연 채 질문이 보관·지워져 서버가 거절했을 때 토스트(시안 4-14 "문구", content-writer 확인 전 ※) */
export const TOAST_QUESTION_GONE = "이 질문은 이제 없어요."; // ※
/** #385: 글쓰기에서 같은 거절의 문장(flows 3 "질문이 그 사이 보관·지워짐"은 끝 마침표가 없다. 있어도 없어도 된다) */
export const QUESTION_GONE_LINE = /^\s*이 질문은 이제 없어요\.?\s*$/;
export const READ_MORE = "더 읽기";
export const ACTIONS_NAME = "이 답에 할 수 있는 것";
export const ACTION_SHEET_TITLE = "이 답"; // ※
export const ROW_EDIT = "고치기";
export const ROW_PRIVATE = "나만 보기로 바꾸기";
export const ROW_LEAVE_AGAIN = "다시 남기기";
export const ROW_DELETE = "지우기";
export const PRIVATE_TITLE = "이 답을 나만 볼까요?";
export const PRIVATE_DESC_BEFORE =
  "다른 사람에게는 보이지 않고, 나에게는 그대로 남아요.";
export const PRIVATE_DESC_AFTER =
  "이 답에 남은 한마디도 다른 사람에게 보이지 않고, 나에게는 그대로 남아요.";
export const PRIVATE_CONFIRM = "나만 보기";
export const KEEP = "그대로 두기";
export const TOAST_PRIVATE = "이제 나만 봐요";
export const TOAST_LEAVE_AGAIN = "다시 남겼어요";
export const TOAST_EDITED = "고쳐 남겼어요";
export const TOAST_SAVED_PRIVATE = "나만 보기로 저장했어요";
export const DELETE_TITLE = "이 답을 지울까요?"; // ※
export const DELETE_LINE = "지운 답은 되돌릴 수 없어요."; // ※
/** 옛 "공개 전 마지막 답" 확인 문장. 12-15 #420 뒤에는 쓰지 않는다(요구사항 diary.md "공개 전 마지막 답의 확인 문장: 필요 없어짐") */
export const DELETE_LINE_LAST =
  "지운 답은 되돌릴 수 없고, 이 시즌 함께한 사람에서도 빠져요.";
export const DELETE_CONFIRM = "지우기";
export const TOAST_DELETED = "답을 지웠어요"; // ※
/** 마지막 보이는 답 거절 토스트. 공개 전후 같은 한 문장(12-15 #420 P13, PM이 정함) */
export const LAST_VISIBLE =
  "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.";
/** 옛 문장(공개 후에만 맞던 말, 12-15 #420에서 바뀜). 어디에도 나오지 않는다 */
export const OLD_LAST_VISIBLE = /공개 뒤에는/;
/** 시트 안 실패 한 문장(※). 시안 표는 나만 보기 문장에 마침표가 없어 마침표는 있어도 없어도 된다 */
export const PRIVATE_FAILED =
  /^\s*나만 보기로 바꾸지 못했어요\.\s*다시 해 주세요\.?\s*$/;
export const DELETE_FAILED = /^\s*지우지 못했어요\.\s*다시 해 주세요\.?\s*$/;
export const LEAVE_AGAIN_FAILED =
  /^\s*다시 남기지 못했어요\.\s*다시 해 주세요\.?\s*$/;

// --- 준비 데이터(시안 예시를 따름: 나 = 털실, 오늘 12월 11일) ---
export const T_YEAR_END = "2026 연말 회고"; // 링크, 공개 전
export const T_SOLO = "혼자 쓰는 겨울 노트"; // 혼자, 공개 전
export const T_BOOK = "가을 독서 모임"; // 링크, 공개 후
export const T_GONE = "지난봄 모임"; // 지운 시즌

export const Q1 = "올해 나를 신나게 한 작은 물건이나 장소는?";
export const Q2 = "요즘 하루 중 기다려지는 작은 낙은?";
export const Q3 = "내년 크리스마스, 어디서 무엇을 먹고 있을까?";
export const QS1 = "이번 겨울에 꼭 해 보고 싶은 것은?";
export const QS2 = "요즘 자주 듣는 노래는?";
export const QB1 = "올가을 가장 오래 붙잡고 있던 책은?";
export const QB2 = "책 모임에서 새로 알게 된 것은?";
export const QB3 = "지금 이 답들을 읽는 기분은?";
export const QG1 = "봄에 새로 시작한 일은?";

export const B1 = "뜨개 가게 2층 작업대";
export const B2 = "퇴근길 붕어빵";
export const B3 = "할머니 댁 부엌에서 떡국";
export const BS1 = "혼자 기차 타고 바다 보기";
export const BS2 = "겨울 플레이리스트";
export const BB1 = "두꺼운 소설 한 권";
export const BB2 = "같은 문장을 다르게 읽는 사람들";
export const BB3 = "조금 쑥스럽고 따뜻해요";
export const BG1 = "아침 달리기";

/** 세 줄을 넘는 긴 본문(좁은 화면에서도) */
export const LONG_BODY =
  "올해는 뜨개를 처음 배웠다. 처음에는 코를 잡는 것도 어려워서 몇 번이나 풀고 다시 떴다. " +
  "그래도 주말마다 뜨개 가게 2층 작업대에 앉아 있으면 시간이 금방 갔다. 옆자리 사람들과 실 이야기를 하다 보면 " +
  "어느새 저녁이었다. 목도리 하나를 끝냈을 때는 정말 기뻤다. 내년에는 스웨터에 도전하고 싶다. " +
  "LONG-TAIL-END 마지막 문장은 펼쳐야만 보인다.";
export const LONG_TAIL = "LONG-TAIL-END 마지막 문장은 펼쳐야만 보인다.";

export const REVEAL_YEAR_END = "2026-12-25T19:00:00+09:00";
export const REVEAL_SOLO = "2026-12-20T19:00:00+09:00";
export const REVEAL_BOOK = "2026-11-30T19:00:00+09:00";
export const REVEAL_GONE = "2026-05-01T19:00:00+09:00";

/** 서울 2026-12-09 01:30 = UTC 12-08 16:30. 날짜는 서울 기준 "12월 9일" */
export const CREATED_DEC9 = "2026-12-08T16:30:00Z";
/** 다른 해: "2025년 11월 20일" */
export const CREATED_2025 = "2025-11-20T03:00:00Z";

export const yearEnd = (answers?: SeedSeason["answers"]): SeedSeason => ({
  title: T_YEAR_END,
  revealAt: REVEAL_YEAR_END,
  answers: answers ?? [
    { question: Q1, body: B1, createdAt: CREATED_DEC9 },
    { question: Q2, body: B2 },
    { question: Q3, body: B3, private: true },
  ],
});
export const solo = (answers?: SeedSeason["answers"]): SeedSeason => ({
  title: T_SOLO,
  revealAt: REVEAL_SOLO,
  solo: true,
  answers: answers ?? [
    { question: QS1, body: BS1 },
    { question: QS2, body: BS2, private: true },
  ],
});
export const book = (answers?: SeedSeason["answers"]): SeedSeason => ({
  title: T_BOOK,
  revealAt: REVEAL_BOOK,
  answers: answers ?? [
    { question: QB1, body: BB1, createdAt: "2026-11-20T03:00:00Z" },
    { question: QB2, body: BB2, createdAt: "2026-11-21T03:00:00Z" },
    {
      question: QB3,
      body: BB3,
      phase: "after_reveal",
      createdAt: "2026-12-01T03:00:00Z",
    },
  ],
});
export const gone = (answers?: SeedSeason["answers"]): SeedSeason => ({
  title: T_GONE,
  revealAt: REVEAL_GONE,
  deleted: true,
  answers: answers ?? [{ question: QG1, body: BG1, createdAt: CREATED_2025 }],
});

// --- 화면 요소 ---
export const diaryHeading = (p: Page) =>
  p.getByRole("heading", { name: "다이어리", exact: true });
/** 아래 탭 바: navigation 또는 tablist */
export const tabBar = (p: Page) =>
  p.getByRole("navigation").or(p.getByRole("tablist"));
/** 아래 탭 하나: 바 안의 링크·탭·버튼, 이름이 정확히 그 글 */
export const tabItem = (p: Page, name: string) => {
  const bar = tabBar(p);
  return bar
    .getByRole("link", { name, exact: true })
    .or(bar.getByRole("tab", { name, exact: true }))
    .or(bar.getByRole("button", { name, exact: true }));
};
/** 다이어리 답(article). 질문 글로 찾는다 */
export const diaryAnswer = (p: Page, question: string) =>
  p.getByRole("article").filter({ hasText: question });
export const actionsButton = (scope: Locator) =>
  scope.getByRole("button", { name: ACTIONS_NAME, exact: true });
export const actionSheet = (p: Page) =>
  p.getByRole("dialog", { name: ACTION_SHEET_TITLE, exact: true });
export const privateSheet = (p: Page) =>
  p.getByRole("dialog", { name: PRIVATE_TITLE, exact: true });
export const deleteSheet = (p: Page) =>
  p.getByRole("dialog", { name: DELETE_TITLE, exact: true });
export const buttonOrLink = (scope: Page | Locator, name: string) =>
  scope
    .getByRole("button", { name, exact: true })
    .or(scope.getByRole("link", { name, exact: true }));
export const toast = (p: Page, text: string) =>
  p.getByRole("status").filter({ hasText: exactly(text) });
export const anyStatusText = (p: Page) =>
  p.getByRole("status").filter({ hasText: /\S/ });
export const paper = (p: Page) => p.locator("textarea");
export const leaveButton = (p: Page) =>
  p.getByRole("button", { name: "남기기", exact: true });
export const saveButton = (p: Page) =>
  p.getByRole("button", { name: "저장", exact: true });

/** 로그인한 사람이 다이어리를 열고 목록(또는 빈 상태)이 보일 때까지 */
export async function openDiary(
  page: Page,
  o: FakeApiOptions = {},
): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true, ...o });
  await page.goto(DIARY_PATH);
  await expect(diaryHeading(page)).toBeVisible();
  const first = api.seasons[0]?.answers[0];
  if (first)
    await expect(diaryAnswer(page, first.question_text).first()).toBeVisible();
  return api;
}

/** 다이어리 답의 ⋯를 눌러 동작 시트를 연다 */
export async function openActions(
  page: Page,
  question: string,
): Promise<Locator> {
  await actionsButton(diaryAnswer(page, question)).click();
  const sheet = actionSheet(page);
  await expect(sheet).toBeVisible();
  return sheet;
}

/** 동작 시트의 줄 이름(닫기 × 빼고, 위에서 아래 차례) */
export async function actionRows(sheet: Locator): Promise<string[]> {
  const names = await sheet
    .getByRole("button")
    .evaluateAll((els) =>
      els
        .filter(
          (el) =>
            (el as HTMLElement).offsetParent !== null ||
            getComputedStyle(el).position === "fixed",
        )
        .map((el) =>
          (
            (el as HTMLElement).innerText ||
            el.getAttribute("aria-label") ||
            ""
          ).trim(),
        ),
    );
  return names.filter((n) => n !== "" && n !== "닫기" && n !== "×");
}

/** 동작 시트에서 줄 하나를 누른다 */
export async function chooseAction(
  page: Page,
  question: string,
  row: string,
): Promise<void> {
  const sheet = await openActions(page, question);
  await sheet.getByRole("button", { name: row, exact: true }).click();
}

/** 화면 맨 위에서 잰 요소의 세로 자리 */
export async function topOf(l: Locator): Promise<number> {
  const box = await l.boundingBox();
  if (!box) throw new Error("요소가 보이지 않는다");
  return box.y;
}

/** 묶음 머리의 시즌 이름(정확히 그 글인 첫 요소) */
export const seasonTitle = (p: Page, title: string) =>
  p.getByText(title, { exact: true });

/** 문서 안 세로 자리(스크롤과 상관없이) */
export async function docTop(l: Locator): Promise<number> {
  return l.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
}

/** 다음 묶음을 받을 때까지 아래로 내린다(무한 스크롤 또는 "더 보기"). README 모호한 점 */
export async function scrollUntilVisible(
  page: Page,
  target: Locator,
): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    if ((await target.count()) > 0) return;
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    const scrollers = page.locator("main, [role=main]");
    if ((await scrollers.count()) > 0) {
      await scrollers.first().evaluate((el) => el.scrollTo(0, el.scrollHeight));
    }
    await page.mouse.wheel(0, 4000);
    const more = page.getByRole("button", { name: /^더 (보기|불러오기)$/ });
    if ((await more.count()) > 0 && (await more.first().isVisible()))
      await more.first().click();
    await page.waitForTimeout(300);
  }
}

export async function visibleText(page: Page): Promise<string> {
  return page.evaluate(() => document.body.innerText);
}

/** 화면에 보이는 버튼·링크 이름 중 아래 탭 이름이 아닌 것 */
export async function nonTabControls(page: Page): Promise<string[]> {
  const names = await page
    .locator("button, a[href], [role=button], [role=link]")
    .evaluateAll((els) =>
      els
        .filter((el) => {
          const r = (el as HTMLElement).getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            getComputedStyle(el).visibility !== "hidden"
          );
        })
        .map((el) =>
          (
            (el as HTMLElement).innerText ||
            el.getAttribute("aria-label") ||
            ""
          ).trim(),
        ),
    );
  return names.filter((n) => !(TAB_NAMES as readonly string[]).includes(n));
}

/** 마지막 PATCH /answers/{id} 요청 본문 */
export function lastPatch(api: FakeApi): Record<string, unknown> {
  const c = api.callsTo("PATCH /answers/{answer_id}").at(-1);
  if (!c) throw new Error("PATCH /answers 요청이 없다");
  return c.body as Record<string, unknown>;
}

/** 마지막 PATCH /answers/{id}에 가짜 API가 실제로 준 응답(상태와 error). #385: 거절 코드를 테스트가 직접 본다 */
export function lastPatchSent(api: FakeApi): {
  status: number;
  error?: string;
} {
  const r = api.sent
    .filter((x) => x.key === "PATCH /answers/{answer_id}")
    .at(-1);
  if (!r) throw new Error("PATCH /answers 응답이 없다");
  return r.error === undefined
    ? { status: r.status }
    : { status: r.status, error: r.error };
}

/**
 * 닫힌 시즌의 다이어리 글쓰기(#426, flows 03 "닫힌 시즌 × 내 답 열기", 요구사항 diary.md 분기표 2):
 * 입력칸이 정말 보이고, 서버의 본문을 보이고, 읽기 전용이다. 글자를 쳐도 글이 바뀌지 않는다.
 * "저장"·"남기기"·"다시 남기기"가 없다.
 */
export async function expectReadOnlyDiaryWriter(
  page: Page,
  serverBody: string,
): Promise<void> {
  await expect(paper(page)).toBeVisible();
  await expectReallyVisible(paper(page));
  await expect(paper(page)).toHaveValue(serverBody);
  await expect(paper(page), "입력칸 읽기 전용").not.toBeEditable();
  await paper(page).focus();
  await page.keyboard.type("눈");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(paper(page), "글자를 쳐도 그대로").toHaveValue(serverBody);
  await expect(saveButton(page)).toHaveCount(0);
  await expect(leaveButton(page)).toHaveCount(0);
  await expect(buttonOrLink(page, "다시 남기기")).toHaveCount(0);
}
