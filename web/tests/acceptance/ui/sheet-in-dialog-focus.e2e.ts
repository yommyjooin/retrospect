// #304 후속(QA 빈틈): dialog(role=dialog) 안의 버튼으로 연 시트도 닫으면 그 버튼으로 포커스가 돌아간다.
// 명세: web-client-parts.md 1-3 접근성(닫으면 연 버튼으로), 이 폴더 README "정한 약속"(포인터로 열어도 같다).
// WebKit은 버튼을 눌러도 포커스를 옮기지 않는다(sheet.e2e.ts "포인터로 열기" 묶음 머리 주석). 연 버튼이
// 다른 dialog 안에 있어도 같은지 실제 화면 흐름 둘로 본다. 데모 페이지에는 겹친 시트가 없다.
//
// (a) 전체 화면 dialog 안의 버튼: 마당 → 질문 시트 → 종이 글쓰기(role=dialog, 질문 글이 이름) → 로그인 전 "남기기" → 로그인 시트.
//     가짜 API·손잡이는 흐름 01(`../flow-01/`).
// (b) 겹친 시트: 공개 후 마당 → 읽기 시트(role=dialog) → "이미 답을 남겼다면 로그인" → 로그인 시트(읽기 시트 위).
//     로그인 시트를 닫으면 읽기 시트가 남고(read-sheet-login/sheet.e2e.ts), 포커스는 읽기 시트 안의 링크로 간다.
//     이어서 읽기 시트를 닫으면 트리로 간다. 가짜 API·손잡이는 `../read-sheet-login/`(흐름 03 ① 위).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi } from "../flow-01/fake-api";
import {
  YARD_PATH,
  first,
  leaveButton,
  openWriter,
  paper,
  phoneLogin,
  sheetClose,
} from "../flow-01/helpers";
import { standardSeeds } from "../flow-03/fake-api";
import { outsiderTree, readSheet } from "../flow-03/helpers";
import {
  installReadSheetApi,
  loginLink,
  loginSheet,
  openGuestReadSheet,
  phoneLogin as phoneLoginIn,
  sheetCloseIn,
} from "../read-sheet-login/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

type Act = (l: Locator) => Promise<void>;
const OPEN_BY: readonly (readonly [string, Act])[] = [
  ["click", (l) => l.click()],
  ["tap", (l) => l.tap()],
];

// ----- (a) 전체 화면 글쓰기 안의 "남기기" -----

/** 종이 글쓰기: 질문 글이 이름인 dialog */
const writer = (p: Page) =>
  p.getByRole("dialog", { name: first().text, exact: true });

async function openWriterWithText(page: Page): Promise<void> {
  await installApi(page);
  await page.goto(YARD_PATH);
  await openWriter(page, first());
  await expect(writer(page), "종이 글쓰기는 role=dialog다").toBeVisible();
  await paper(page).pressSequentially("뜨개방 창가 자리");
}

test.describe("시트를 닫으면 dialog 안의 연 버튼으로 포커스가 돌아간다(전체 화면 글쓰기)", () => {
  for (const [openId, openBy] of OPEN_BY) {
    for (const [closeId, closeBy] of [
      ["escape", (p: Page) => p.keyboard.press("Escape")],
      ["close_button_click", (p: Page) => sheetClose(p).click()],
      ["close_button_tap", (p: Page) => sheetClose(p).tap()],
    ] as const) {
      test(`login sheet opened by ${openId} on the writer leave button and closed by ${closeId} returns focus to the leave button`, async ({
        page,
      }) => {
        await openWriterWithText(page);
        await openBy(leaveButton(page));
        await expect(phoneLogin(page)).toBeVisible();
        await closeBy(page);
        await expect(phoneLogin(page)).toBeHidden();
        await expect(writer(page), "글쓰기는 그대로 열려 있다").toBeVisible();
        await expect(leaveButton(page)).toBeFocused();
      });
    }
  }

  test("opening the login sheet from the leave button twice by tap still returns focus to the leave button", async ({
    page,
  }) => {
    await openWriterWithText(page);
    for (let i = 0; i < 2; i += 1) {
      await leaveButton(page).tap();
      await expect(phoneLogin(page)).toBeVisible();
      await sheetClose(page).tap();
      await expect(phoneLogin(page)).toBeHidden();
      await expect(leaveButton(page)).toBeFocused();
    }
  });
});

// ----- (b) 겹친 시트: 읽기 시트 위의 로그인 시트 -----

const GUEST = { seeds: standardSeeds() } as const;

async function openLoginOverReadSheet(page: Page, openBy: Act): Promise<void> {
  await installReadSheetApi(page, GUEST);
  await openGuestReadSheet(page);
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await expect(loginLink(readSheet(page))).toBeVisible();
  await openBy(loginLink(readSheet(page)));
  await expect(phoneLoginIn(loginSheet(page))).toBeVisible();
}

test.describe("겹친 시트를 닫으면 아래 시트 안의 연 버튼으로 포커스가 돌아간다(읽기 시트 위 로그인 시트)", () => {
  for (const [openId, openBy] of OPEN_BY) {
    for (const [closeId, closeBy] of [
      ["escape", (p: Page) => p.keyboard.press("Escape")],
      ["close_button_click", (p: Page) => sheetCloseIn(loginSheet(p)).click()],
      ["close_button_tap", (p: Page) => sheetCloseIn(loginSheet(p)).tap()],
    ] as const) {
      test(`login sheet opened by ${openId} on the read sheet link and closed by ${closeId} returns focus to the link`, async ({
        page,
      }) => {
        await openLoginOverReadSheet(page, openBy);
        await closeBy(page);
        await expect(loginSheet(page)).toHaveCount(0);
        await expect(
          readSheet(page),
          "아래 읽기 시트는 그대로 열려 있다",
        ).toBeVisible();
        await expect(loginLink(readSheet(page))).toBeFocused();
      });
    }
  }

  test("closing the login sheet then the read sheet returns focus to the link and then to the tree", async ({
    page,
  }) => {
    await openLoginOverReadSheet(page, (l) => l.tap());
    await sheetCloseIn(loginSheet(page)).tap();
    await expect(loginSheet(page)).toHaveCount(0);
    await expect(loginLink(readSheet(page))).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(readSheet(page)).toHaveCount(0);
    await expect(outsiderTree(page)).toBeFocused();
  });
});
