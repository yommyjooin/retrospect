// 종이 글쓰기가 열린 동안 뒤 화면은 inert, 토스트는 inert 밖(이슈 #437, #426 후속).
// 명세: docs/design/system.md 6절 시트 "접근성" 줄("role=dialog, aria-modal, 제목으로 이름. 뒤 화면 inert"), 이슈 #437 본문
// ("뒤 화면을 inert로 두고, 토스트 영역은 inert 밖에 둔다"), flows 03-answer.md 3절(빈 채로 남기기 토스트·글쓰기에 머묾, 남기기 실패 띠,
// 남긴 뒤 글쓰기만 닫히고 연 시트에 머묾 + 토스트(12-24 #737 F4), 마지막 보이는 답 토스트·글쓰기에 머묾), flows 11절(다이어리 카드에서 연 같은 종이 글쓰기).
// 틀렸다면 보일 증거: 뒤 화면을 inert로 두면서 토스트도 inert 안에 두면, 글쓰기를 연 채 뜬 토스트가 접근성 트리에서 빠진다.
// 그래서 "글쓰기가 열린 채 뜨는 토스트" 테스트는 토스트가 읽히는 것과 뒤 화면이 그 순간 inert인 것을 함께 본다.
// 접근성 트리: Chromium은 CDP 접근성 트리(a11y.ts), WebKit은 포커스로 본 브라우저의 inert 판단만 본다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  installApi as installYardApi,
  q,
  type FakeApi as YardApi,
} from "../flow-02/fake-api";
import {
  backButton,
  closeWriter,
  expectOnSheet,
  inviteButtons,
  leaveButton,
  LEAVE_FAILED,
  myAnswerRow,
  openRow,
  openYard,
  paper,
  questionSheet,
  questionsTab,
  saveButton,
  toast as yardToast,
  tree,
  writeRow,
} from "../flow-02/helpers";
import {
  ACTIONS_NAME,
  B1,
  B2,
  LAST_VISIBLE,
  Q1,
  Q2,
  ROW_EDIT,
  ROW_PRIVATE,
  TOAST_EDITED,
  buttonOrLink,
  chooseAction,
  diaryAnswer,
  openDiary,
  tabItem,
  toast as diaryToast,
  yearEnd,
} from "../diary/helpers";
import { axTreeHasText, inAxTree, isInertForBrowser } from "./a11y";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const EMPTY_LEAVE = "한 줄만 적어도 남길 수 있어요";
const LEFT = "남겼어요";
const TEXT = "실 고르는 데만 한 시간";

interface Behind {
  /** 접근성 트리에서 찾을 정확한 이름 */
  name: string;
  at: (p: Page) => Locator;
}

/** 뒤 화면 요소가 접근성 트리에서 빠지고 포커스를 받지 못한다 */
async function expectOutOfTree(page: Page, items: Behind[]): Promise<void> {
  for (const b of items) {
    expect(
      await isInertForBrowser(b.at(page)),
      `${b.name}: 뒤 화면이 inert가 아니다`,
    ).toBe(true);
    const ax = await inAxTree(page, b.name);
    if (ax !== null)
      expect(ax, `${b.name}: 접근성 트리에 남아 있다`).toBe(false);
  }
}

/** 요소가 접근성 트리에 있고 inert가 아니다 */
async function expectInTree(page: Page, items: Behind[]): Promise<void> {
  for (const b of items) {
    await expect(b.at(page).first(), b.name).toBeVisible();
    expect(
      await isInertForBrowser(b.at(page).first()),
      `${b.name}: inert다`,
    ).toBe(false);
    const ax = await inAxTree(page, b.name);
    if (ax !== null) expect(ax, `${b.name}: 접근성 트리에 없다`).toBe(true);
  }
}

/** 토스트(또는 띠)가 그려졌고, inert가 아니고, 접근성 트리에 그 글이 있다 */
async function expectReadable(
  page: Page,
  el: Locator,
  text: string,
): Promise<void> {
  await expect(el).toBeVisible();
  expect(await isInertForBrowser(el), `"${text}"가 inert 안에 있다`).toBe(
    false,
  );
  const ax = await axTreeHasText(page, text);
  if (ax !== null) expect(ax, `"${text}"가 접근성 트리에 없다`).toBe(true);
}

// --- 마당(/i/[code]) ---

const yardBehind: Behind[] = [
  { name: "시즌 목록으로", at: (p) => backButton(p) },
  { name: "트리: 질문 보기", at: (p) => tree(p) },
  { name: "초대 링크 보내기", at: (p) => inviteButtons(p).first() },
];
/**
 * 질문 시트의 요소. 글쓰기가 열린 동안 시트가 DOM에 남는지는 명세가 정하지 않는다(README 모호한 점).
 * 남아 있으면 inert여야 한다.
 */
const sheetBehind: Behind[] = [
  { name: `${q(1).text}, 쓰기`, at: (p) => writeRow(p, q(1)) },
  { name: "질문", at: (p) => questionsTab(p) },
];

/** 질문 0을 남긴 뒤의 질문 시트: 남긴 줄은 "내 답", 다른 줄은 "쓰기" */
const sheetAfterLeaving: Behind[] = [
  { name: `${q(0).text}, 내 답 보기`, at: (p) => myAnswerRow(p, q(0)) },
  ...sheetBehind,
];

/** 남아 있는 것만 본다: DOM에 있으면 inert이고 접근성 트리에 없다 */
async function expectOutOfTreeIfPresent(
  page: Page,
  items: Behind[],
): Promise<void> {
  for (const b of items) {
    if ((await b.at(page).count()) === 0) continue;
    await expectOutOfTree(page, [b]);
  }
}
const yardWriterOwn: Behind[] = [
  { name: "남기기", at: (p) => leaveButton(p) },
  { name: "쓰지 않고 닫기", at: (p) => closeWriter(p) },
];

async function openYardWriter(page: Page): Promise<YardApi> {
  const api = await installYardApi(page, { mine: [], others: ["몽글"] });
  await openYard(page);
  await openRow(page, (p) => writeRow(p, q(0)));
  return api;
}

test.describe("yard writer keeps the screen behind inert (#437)", () => {
  test("yard_screen_behind_is_in_the_accessibility_tree_before_the_writer_opens", async ({
    page,
  }) => {
    // 반례: 글쓰기를 열기 전에는 마당과 질문 시트가 읽힌다(뒤 화면 검사가 늘 참이 아님을 보인다)
    await installYardApi(page, { mine: [], others: ["몽글"] });
    await openYard(page);
    await expectInTree(page, yardBehind);
    await tree(page).click({ force: true });
    await expect(questionSheet(page)).toBeVisible();
    await expectInTree(page, sheetBehind);
  });

  test("yard_writer_open_takes_the_yard_and_the_question_sheet_out_of_the_accessibility_tree", async ({
    page,
  }) => {
    await openYardWriter(page);
    await expectOutOfTree(page, yardBehind);
    await expectOutOfTreeIfPresent(page, sheetBehind);
    // 글쓰기 자신은 읽히고 누를 수 있다
    await expectInTree(page, yardWriterOwn);
    await expect(paper(page)).toBeFocused();
  });

  test("yard_toast_shown_while_the_writer_stays_open_is_outside_inert_and_read", async ({
    page,
  }) => {
    await openYardWriter(page);
    await leaveButton(page).click(); // 빈 채로 남기기 → 토스트, 글쓰기에 머묾
    const t = yardToast(page, EMPTY_LEAVE);
    await expectReadable(page, t, EMPTY_LEAVE);
    // 같은 순간 글쓰기는 열려 있고 뒤 화면은 inert다(토스트만 inert 밖)
    await expect(paper(page)).toBeVisible();
    await expectOutOfTree(page, yardBehind);
    await expectOutOfTreeIfPresent(page, sheetBehind);
  });

  test("yard_leave_failure_band_while_the_writer_stays_open_is_read", async ({
    page,
  }) => {
    const api = await openYardWriter(page);
    api.on("POST /invites/{code}/answers", () => ({
      status: 500,
      body: { error: "unavailable" },
    }));
    await paper(page).fill(TEXT);
    await leaveButton(page).click();
    const band = page.getByText(LEAVE_FAILED).first();
    await expectReadable(page, band, "남기지 못했어요");
    await expect(paper(page)).toHaveValue(TEXT);
    await expectOutOfTree(page, yardBehind);
    await expectOutOfTreeIfPresent(page, sheetBehind);
  });

  test("yard_after_leaving_the_toast_and_the_question_sheet_are_read_and_the_yard_returns_after_the_sheet_closes", async ({
    page,
  }) => {
    await openYardWriter(page);
    await paper(page).fill(TEXT);
    await leaveButton(page).click();
    const t = yardToast(page, LEFT);
    await expectReadable(page, t, LEFT);
    await expect(paper(page)).toHaveCount(0);
    // 12-24 #737 F4: 글쓰기만 닫히고 연 시트에 머문다. 시트가 읽히고 마당은 아직 시트 뒤라 inert다
    await expectOnSheet(page);
    await expectInTree(page, sheetAfterLeaving);
    await expectOutOfTree(page, yardBehind);
    // 시트를 닫으면 마당이 다시 읽힌다
    await page.evaluate(() => history.back());
    await expect(questionSheet(page)).toHaveCount(0);
    await expectInTree(page, yardBehind);
  });

  test("yard_closing_the_writer_returns_what_is_left_to_the_accessibility_tree", async ({
    page,
  }) => {
    await openYardWriter(page);
    await expectOutOfTree(page, yardBehind);
    await closeWriter(page).click();
    await expect(paper(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    // 글쓰기를 닫으면 질문 시트로 돌아오거나 마당으로 돌아온다. 어느 쪽이든 그 화면은 다시 읽힌다
    if (await questionSheet(page).isVisible()) {
      await expectInTree(page, sheetBehind);
    } else {
      await expectInTree(page, yardBehind);
    }
  });
});

// --- 다이어리(/diary) ---

const diaryBehind: Behind[] = [
  { name: "더보기", at: (p) => tabItem(p, "더보기") },
  { name: "시즌", at: (p) => tabItem(p, "시즌") },
  {
    name: ACTIONS_NAME,
    at: (p) =>
      diaryAnswer(p, Q2).getByRole("button", {
        name: ACTIONS_NAME,
        exact: true,
      }),
  },
];

/** 보이는 답 하나(Q1)와 둘(Q1·Q2)인 링크 시즌, 공개 전 */
const onlyVisible = () =>
  yearEnd([
    { question: Q1, body: B1 },
    { question: Q2, body: B2, private: true },
  ]);

async function openDiaryWriter(page: Page): Promise<void> {
  await openDiary(page, { seasons: [onlyVisible()] });
  await chooseAction(page, Q1, ROW_EDIT);
  await expect(paper(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(B1);
}

test.describe("diary writer keeps the screen behind inert (#437)", () => {
  test("diary_screen_behind_is_in_the_accessibility_tree_before_the_writer_opens", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [onlyVisible()] });
    await expectInTree(page, diaryBehind);
  });

  test("diary_writer_open_takes_the_diary_and_the_tab_bar_out_of_the_accessibility_tree", async ({
    page,
  }) => {
    await openDiaryWriter(page);
    await expectOutOfTree(page, diaryBehind);
    // 12-22 #691 Q3-691c A: 다이어리 고치기의 머리 알약은 처음부터 "저장"
    await expectInTree(page, [{ name: "저장", at: (p) => saveButton(p) }]);
  });

  test("diary_last_visible_toast_shown_while_the_writer_stays_open_is_outside_inert_and_read", async ({
    page,
  }) => {
    await openDiaryWriter(page);
    // Q1은 마지막 보이는 답: 확인 시트 없이 토스트, 글쓰기에 머묾(flows 3절 분기표)
    await buttonOrLink(page, ROW_PRIVATE).click();
    const t = diaryToast(page, LAST_VISIBLE);
    await expectReadable(page, t, LAST_VISIBLE);
    await expect(paper(page)).toBeVisible();
    await expectOutOfTree(page, diaryBehind);
  });

  test("diary_after_editing_the_toast_is_read_and_the_diary_returns_to_the_accessibility_tree", async ({
    page,
  }) => {
    await openDiaryWriter(page);
    await paper(page).fill(TEXT);
    await saveButton(page).click();
    const t = diaryToast(page, TOAST_EDITED);
    await expectReadable(page, t, TOAST_EDITED);
    await expect(paper(page)).toHaveCount(0);
    await expectInTree(page, diaryBehind);
  });
});
