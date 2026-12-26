// 다이어리 화면을 따라가는 손잡이와 준비 데이터. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 흐름 04·02 helpers.ts에서 필요한 것을 본떠 새로 썼다(다른 폴더 파일은 import하지 않는다).
import { errors, expect, type Locator, type Page } from "@playwright/test";
import {
  installApi,
  type FakeApi,
  type FakeApiOptions,
  type SeedSeason,
} from "./fake-api";
import { expectReallyVisible } from "../visible";
import { AZIT_TAB_ON } from "../../../src/lib/features/azit/tab-switch";

/** 다이어리 경로(가정: web-client.md 1-2에 아직 없다. README "가정") */
export const DIARY_PATH = "/diary";

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 문구(design/current/diary-more.md "문구". ※ = 임시, README "문구") ---
/**
 * 아래 탭 이름, 왼쪽부터. #489(12-16 대표 "응 그렇게 하자."): 아지트·다이어리·시즌·더보기 넷.
 * 대비책(flows 11 "대비책", PM 결정 12-17 `AZIT_TAB_ON` 꺼짐): 다이어리·시즌·더보기 셋.
 */
export const TAB_NAMES: readonly string[] = AZIT_TAB_ON
  ? ["아지트", "다이어리", "시즌", "더보기"]
  : ["다이어리", "시즌", "더보기"];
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
// 12-24 #737 flows 10 "화면 이름" 22: 앞 판 "닫힘"
export const CLOSED_TAG = "답 받기 멈춤";
/** #360: 연 채 시즌이 닫혀 서버가 거절했을 때 토스트(시안 4-14, content-writer 확인 전 ※) */
// 12-24 #737 flows 10 "화면 이름" 27: 앞 판 "이 시즌은 닫혔어요."
export const TOAST_SEASON_CLOSED = "이 시즌은 답 받기를 멈췄어요."; // ※
/** #385: 연 채 질문이 보관·지워져 서버가 거절했을 때 토스트(시안 4-14 "문구", content-writer 확인 전 ※) */
export const TOAST_QUESTION_GONE = "이 질문은 이제 없어요."; // ※
/** #385: 글쓰기에서 같은 거절의 문장(flows 3 "질문이 그 사이 보관·지워짐"은 끝 마침표가 없다. 있어도 없어도 된다) */
export const QUESTION_GONE_LINE = /^\s*이 질문은 이제 없어요\.?\s*$/;
export const READ_MORE = "더 읽기";
export const ACTIONS_NAME = "이 답에 할 수 있는 것";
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
/** 끊김·20초(03 W-454f, #454). 5xx는 DELETE_FAILED */
export const DELETE_UNSURE =
  /^\s*지워졌는지 확인하지 못했어요\.\s*한 번 더 눌러도 괜찮아요\.?\s*$/;
// 12-26 #454 C-454e acceptance-change: 마당 띠와 같은 문장. 앞 판 "다시 남기지 못했어요. 다시 해 주세요."
export const LEAVE_AGAIN_FAILED =
  /^\s*저장하지 못했어요\.\s*다시 해 주세요\.?\s*$/;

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
/**
 * 답 동작 메뉴(#483 ① ⋯ 옆 작은 메뉴, design/current/action-menu-1216.md M-7): role=menu, 줄은 role=menuitem.
 * 동작 시트(아래에서 올라오는 창)는 다이어리 답 동작에서 쓰지 않는다(flows 11절 "답 동작 (12-16 #483)").
 */
export const actionMenu = (p: Page) => p.getByRole("menu");
/** 메뉴의 줄 하나 */
export const menuRow = (menu: Locator, row: string) =>
  menu.getByRole("menuitem", { name: row, exact: true });
/** 확인 창: dialog 또는 alertdialog(action-menu-1216.md 1-6 "role=alertdialog"), 이름이 정확히 그 제목 */
const confirmNamed = (p: Page, name: string) =>
  p
    .getByRole("alertdialog", { name, exact: true })
    .or(p.getByRole("dialog", { name, exact: true }));
/** 나만 보기 확인(#483: 지우기 확인과 같은 가운데 작은 창, action-menu-1216.md "지우기 확인") */
export const privateSheet = (p: Page) => confirmNamed(p, PRIVATE_TITLE);
/** 지우기 확인(#483: 화면 가운데 작은 창, flows 11절 "답 동작") */
export const deleteSheet = (p: Page) => confirmNamed(p, DELETE_TITLE);
/** 옛 동작 시트(dialog "이 답"). #483 뒤에는 어디에도 없다 */
export const oldActionSheet = (p: Page) =>
  p.getByRole("dialog", { name: "이 답", exact: true });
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

// --- 두 단계(#480): 시즌 목록 화면(책장) → 시즌 안 화면(/diary/{시즌 id}) ---

/** 시즌 안 화면 경로(flows 11절 "주소": 시즌 id는 DiarySeason.id) */
export const seasonPathOf = (api: FakeApi, title: string) =>
  `${DIARY_PATH}/${api.season(title).id}`;

/**
 * 시즌 줄(책장의 표지 한 권). 링크이고 접근 가능한 이름에 시즌 이름 전체가 든다
 * (design/current/diary-1216.md 접근성 "시즌 덩어리 전체가 <a>", 2차 2 "스크린리더 이름에는 전체 제목").
 */
export const cover = (p: Page, title: string) =>
  p.getByRole("link", { name: new RegExp(escapeRe(title)) });

/** 해 머리(flows 11절 "책장 보강" 1): 누르는 곳이고 이름이 그 해로 시작한다(diary-1216.md 2차 1, aria-expanded) */
export const yearHead = (p: Page, year: number) =>
  p.getByRole("button", { name: new RegExp(`^\\s*${year}(?!\\d)`) });
/** "지운 시즌" 머리(flows 11절 "책장 보강" 1: 처음에 접힌다) */
export const deletedHead = (p: Page) =>
  p.getByRole("button", { name: /^\s*지운 시즌/ });

/** 시즌 목록 화면의 접힌 머리(해·"지운 시즌")를 모두 펼친다 */
export async function expandAll(page: Page): Promise<void> {
  const closed = page.locator(
    'button[aria-expanded="false"], [role="button"][aria-expanded="false"]',
  );
  // #514: 센 뒤 클릭 전에 머리가 스스로 펼쳐지면(뒤로 가기 뒤 등) 제한 없는 click이 시험 제한(180초)까지 멈췄다.
  // 클릭은 짧게 기다리고, 못 하면 다시 센다. 상한에 닿으면 멈춤을 숨기지 않고 실패한다.
  const maxTries = 30;
  for (let i = 0; i < maxTries; i += 1) {
    const before = await closed.count();
    if (before === 0) return;
    try {
      await closed.first().click({ timeout: 2_000 });
    } catch (e) {
      if (e instanceof errors.TimeoutError) continue; // 그 사이 펼쳐짐 → 다시 센다
      throw e;
    }
    // 클릭이 닿았으면 접힌 머리 수가 줄어들 때까지(다시 셀 때 같은 머리를 두 번 누르지 않게)
    await expect
      .poll(() => closed.count(), { timeout: 2_000 })
      .toBeLessThan(before)
      .catch(() => undefined); // 줄지 않으면 다음 바퀴에서 다시 센다
  }
  const left = await closed.count();
  if (left > 0)
    throw new Error(
      `expandAll: ${maxTries}번 시도한 뒤에도 접힌 머리 ${left}개가 남았다`,
    );
}

/** 로그인한 사람이 다이어리 탭 첫 화면(시즌 목록 화면)을 열고 목록(또는 빈 상태)이 보일 때까지 */
export async function openDiaryList(
  page: Page,
  o: FakeApiOptions = {},
): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true, ...o });
  await page.goto(DIARY_PATH);
  await expect(diaryHeading(page)).toBeVisible();
  const first = api.seasons[0];
  if (first)
    await expect(
      cover(page, first.title).or(deletedHead(page)).first(),
    ).toBeVisible();
  return api;
}

/** 시즌 목록 화면에서 그 시즌 줄을 눌러 시즌 안 화면으로 간다(접힌 머리 안이면 먼저 펼친다) */
export async function enterSeason(
  page: Page,
  api: FakeApi,
  title: string,
): Promise<void> {
  const c = cover(page, title);
  if (!(await c.isVisible())) await expandAll(page);
  await c.scrollIntoViewIfNeeded();
  await c.click();
  await expect
    .poll(() => new URL(page.url()).pathname)
    .toBe(seasonPathOf(api, title));
  const first = api.season(title).answers[0];
  if (first)
    await expect(diaryAnswer(page, first.question_text).first()).toBeVisible();
}

/**
 * 다이어리를 열고 시즌 하나의 시즌 안 화면까지 간다(#480 뒤 내 답은 시즌 안 화면에 있다).
 * title이 없으면 서버 순서 맨 위 시즌. 그 시즌의 첫 답이 보일 때까지 기다린다.
 */
export async function openDiary(
  page: Page,
  o: FakeApiOptions = {},
  title?: string,
): Promise<FakeApi> {
  const api = await openDiaryList(page, o);
  const target = title ?? api.seasons[0]?.title;
  if (target !== undefined) await enterSeason(page, api, target);
  return api;
}

/**
 * 시즌 안 화면 머리의 ←(flows 11절 화면 순서 2). 이름이 정해지지 않아(README "모호한 점") 자리로 찾는다:
 * 화면 맨 위 100px 안, 왼쪽 1/3 안의 첫 버튼·링크(아래 탭 밖). 화면을 맨 위로 올린 뒤 찾는다.
 */
export async function backArrow(page: Page): Promise<Locator> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const all = page.locator("button, a[href], [role=button], [role=link]");
  const idx = await all.evaluateAll((els) => {
    const vw = window.innerWidth;
    return els.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.top >= -1 &&
        r.bottom <= 100 &&
        r.left < vw / 3 &&
        getComputedStyle(el).visibility !== "hidden" &&
        el.closest("nav, [role=navigation], [role=tablist]") === null
      );
    });
  });
  if (idx < 0) throw new Error("시즌 안 화면 머리의 ←를 찾지 못했다");
  return all.nth(idx);
}

/** 다이어리 답의 ⋯를 눌러 답 동작 메뉴를 연다 */
export async function openActions(
  page: Page,
  question: string,
): Promise<Locator> {
  await actionsButton(diaryAnswer(page, question)).click();
  const menu = actionMenu(page);
  await expect(menu).toBeVisible();
  return menu;
}

/** 메뉴의 줄 이름(위에서 아래 차례) */
export async function actionRows(menu: Locator): Promise<string[]> {
  const names = await menu
    .getByRole("menuitem")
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

/** 답 동작 메뉴에서 줄 하나를 누른다 */
export async function chooseAction(
  page: Page,
  question: string,
  row: string,
): Promise<void> {
  const menu = await openActions(page, question);
  await menuRow(menu, row).click();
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
  return names.filter((n) => !TAB_NAMES.includes(n));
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

/** 요소의 문서 안 자리(왼쪽 위). 스크롤과 상관없이 */
export async function docBox(
  l: Locator,
): Promise<{ top: number; left: number; width: number; height: number }> {
  return l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top + window.scrollY,
      left: r.left + window.scrollX,
      width: r.width,
      height: r.height,
    };
  });
}

/**
 * 시즌 줄이 읽는 차례(위에서 아래, 같은 선반이면 왼쪽에서 오른쪽)로 놓였다.
 * 책장은 한 선반에 책 여럿을 둘 수 있어(diary-1216.md A-1 "두 권씩 한 줄") 세로 자리만으로 보지 않는다.
 */
export async function expectReadingOrder(
  page: Page,
  titles: readonly string[],
): Promise<void> {
  const boxes = [];
  for (const t of titles) {
    await expect(cover(page, t), t).toHaveCount(1);
    boxes.push(await docBox(cover(page, t)));
  }
  for (let i = 1; i < boxes.length; i += 1) {
    const a = boxes[i - 1];
    const b = boxes[i];
    if (!a || !b) continue;
    const after =
      b.top > a.top + 2 || (Math.abs(b.top - a.top) <= 2 && b.left > a.left);
    expect(after, `${titles[i]}는 ${titles[i - 1]} 뒤에 놓인다`).toBe(true);
  }
}

/** 본문의 끝 글이 접혀(넘친 조상이 잘라) 보이지 않는가. 다이어리 답(article)까지 올라가며 본다 */
export async function isClipped(tail: Locator): Promise<boolean> {
  return tail.evaluate((el) => {
    for (
      let n: HTMLElement | null = el as HTMLElement;
      n;
      n = n.parentElement
    ) {
      if (
        n.scrollHeight > n.clientHeight + 1 &&
        getComputedStyle(n).overflow !== "visible"
      )
        return true;
      if (n.tagName === "ARTICLE" || n.getAttribute("role") === "article")
        return false;
    }
    return false;
  });
}
