// 계정이 바뀐 뒤 뒤로 가기로 앞 계정의 시즌 안 화면 주소에 돌아와도 앞 계정의 답 본문이 보이지 않는다(QA 반려 R1, 12-17).
// 계정 A가 다이어리 시즌 안 화면(/diary/{시즌 id})을 보고, 같은 탭(더보기 → 로그아웃) 또는 다른 탭에서 로그아웃한 뒤
// 계정 B로 로그인한다. 뒤로 가기로 A의 /diary/{시즌 id}에 돌아오면: A의 답 본문(나만 보는 답 포함)이 화면에 한 번도 보이지 않고,
// GET /me/diary를 B로 다시 부르고, B의 다이어리에 그 시즌이 없으니 시즌 목록 화면(B의 시즌 줄)으로 간다(토스트는 two-step.e2e.ts가 본다).
// 명세:
// - AGENTS.md 원칙: "공개 뒤에도 답 본문은 그 시즌 참여자와 시즌 주인에게만 내려준다." B는 A 시즌의 참여자가 아니다.
// - docs/architecture/web-client-auth.md 2-3 표 "로그아웃(`POST /auth/logout`) | 세션을 무효로 하고 쿠키를 지운다 | 메모리 상태를 끈다."
//   2-4 "추천: 로그인·로그아웃을 `BroadcastChannel`로 다른 탭에 알린다. 다른 탭은 `GET /auth/me`를 다시 보낸다."
//   2-2 적용 "다른 탭의 `login`은 `GET /auth/me`를 다시, `logout`은 상태를 끄고 쓰던 글을 지운다."
// - docs/architecture/web-client-rules.md "탭 여러 개 | 한 탭에서 로그아웃하면 다른 탭이 로그인 전 상태가 된다(`BroadcastChannel`)."
// - flows 11절 "다이어리 두 단계"의 주소 규칙: 내 다이어리에 없는 시즌 주소는 시즌 목록 화면 + 토스트(two-step.e2e.ts와 같다).
// 계약 auth.md에는 웹의 로그아웃 뒤 로컬 상태 문장이 없다. 위 web-client-auth.md가 웹 쪽 근거다(README 모호한 점 12).
// 다른 탭 경로는 진짜 두 번째 탭(같은 context)에서 더보기 → 로그아웃 → 로그인으로 만든다. BroadcastChannel 메시지 모양을 가정하지 않는다.
import { expect, test, type Page } from "@playwright/test";
import { installApi } from "./fake-api";
import {
  B1,
  B2,
  B3,
  DIARY_PATH,
  T_YEAR_END,
  cover,
  diaryAnswer,
  openDiary,
  seasonPathOf,
  tabItem,
  yearEnd,
  Q1,
} from "./helpers";
import {
  B_TITLE,
  addAccounts,
  clearSeen,
  logInAsB,
  logOutFromMore,
  seenTexts,
  textWatch,
  type Accounts,
} from "./accounts";
import { logoutRow, sheetConfirm, logoutSheet } from "../more-logout/helpers";
import { phoneLogin } from "../flow-01c/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** A의 답 본문. B3는 A가 나만 보는 답이다 */
const A_BODIES = [B1, B2, B3];
const A_WATCH = textWatch(A_BODIES);
const aSeen = seenTexts;
const clearASeen = clearSeen;

/** 기록을 거슬러 A의 시즌 안 화면 주소에 닿을 때까지 뒤로 간다(그 주소를 지나간 것도 닿은 것으로 본다) */
async function backTo(page: Page, path: string): Promise<void> {
  const visited: string[] = [];
  const onNav = () => visited.push(new URL(page.url()).pathname);
  page.on("framenavigated", onNav);
  for (let i = 0; i < 5 && !visited.includes(path); i += 1) {
    await page.goBack();
    await page.waitForTimeout(400);
  }
  page.off("framenavigated", onNav);
  expect(visited, `뒤로 가기로 ${path}에 닿지 못했다`).toContain(path);
}

/** 돌아온 뒤: B로 다이어리를 다시 받고, B의 시즌 목록 화면에 머물며, A의 본문은 한 번도 보이지 않았다 */
async function expectBsDiaryWithoutA(
  page: Page,
  acc: Accounts,
  before: number,
): Promise<void> {
  await expect
    .poll(() => acc.bDiaryCalls, { message: "B로 GET /me/diary" })
    .toBeGreaterThan(before);
  await expect
    .poll(() => new URL(page.url()).pathname, { timeout: 10_000 })
    .toBe(DIARY_PATH);
  await expect(cover(page, B_TITLE)).toBeVisible();
  await expect(cover(page, T_YEAR_END)).toHaveCount(0);
  await page.waitForTimeout(500);
  for (const b of A_BODIES)
    await expect(page.getByText(b, { exact: false })).toHaveCount(0);
  expect(await aSeen(page), "A의 본문이 보인 적").toEqual([]);
}

test.describe("after an account switch, back to the season page shows no answers of the account before", () => {
  test("logging_out_in_the_same_tab_then_in_as_another_account_and_going_back_shows_no_answer_of_the_first_account", async ({
    page,
  }) => {
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    await page.addInitScript(A_WATCH);
    const api = await openDiary(page, { seasons: [yearEnd()] });
    addAccounts(api, acc);
    const aPath = seasonPathOf(api, T_YEAR_END);
    // A는 자기 답을 본다(나만 보는 답 포함)
    await expect(diaryAnswer(page, Q1)).toContainText(B1);
    await expect(page.getByText(B3)).toBeVisible();

    await logOutFromMore(page);
    await logInAsB(page, acc);
    const before = acc.bDiaryCalls;
    await clearASeen(page);
    await backTo(page, aPath);
    await expectBsDiaryWithoutA(page, acc, before);
  });

  test("logging_out_in_another_tab_then_in_as_another_account_and_going_back_shows_no_answer_of_the_first_account", async ({
    page,
  }) => {
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    await page.addInitScript(A_WATCH);
    const api = await openDiary(page, { seasons: [yearEnd()] });
    addAccounts(api, acc);
    const aPath = seasonPathOf(api, T_YEAR_END);
    await expect(page.getByText(B3)).toBeVisible();
    // 이 탭은 시즌 탭으로 옮겨 둔다(기록: … → /diary/{A 시즌} → /seasons)
    await tabItem(page, "시즌").click();
    await expect.poll(() => new URL(page.url()).pathname).not.toBe(aPath);

    // 다른 탭에서 로그아웃하고 B로 로그인한다
    const other = await page.context().newPage();
    const otherApi = await installApi(other, { seasons: [] });
    addAccounts(otherApi, acc);
    await other.goto("/more");
    await expect(logoutRow(other)).toBeVisible();
    await logoutRow(other).click();
    await expect(logoutSheet(other)).toBeVisible();
    await sheetConfirm(other).click();
    await expect(phoneLogin(other)).toBeVisible();
    await logInAsB(other, acc);
    await other.waitForTimeout(500);

    // 처음 탭: 다시 불러오지 않고 뒤로 가기만
    await page.bringToFront();
    const before = acc.bDiaryCalls;
    await clearASeen(page);
    await backTo(page, aPath);
    await expectBsDiaryWithoutA(page, acc, before);
  });
});
