// 로그아웃 뒤 초대 마당은 같은 주소에서 로그인 전 모습이다(#607, 계약 web-client-auth.md 2-2 13).
// 13: 초대 마당에서 auth.status가 out이 되면(다른 탭의 logout·계정 삭제 알림, 요청의 401) 주소를 바꾸지 않고 로그인 전 모습으로 다시 그린다:
//     ← 없음, "관리" 없음, "{닉네임}(나)" 없음. 열린 시트·넘겨보기·한 장은 모두 닫는다(Q1-607a A). 토스트 없음.
//     절대 일어나지 않는다: 로그아웃 뒤 새로고침 없이 그 마당에 앞 계정의 닉네임이 "(나)"로 남음.
// 다른 탭 로그아웃은 이 탭의 쓰던 글도 지운다(#605, 계약 2-2 14, flows 03-answer 3절 "다른 탭에서 로그아웃" 줄).
// 14: 이 탭은 draft:*를 모두 지우고 열린 글쓰기를 닫는다. 그 뒤 이 탭은 그 글을 기기에 다시 저장하지 않는다(0.5초 저장·화면이 숨을 때 저장 모두).
//     절대 일어나지 않는다: 다른 탭 로그아웃 뒤 이 탭의 입력·저장 타이머 때문에 draft:*가 다시 생김.
// 로그인 전 모습을 보기 전에 열린 dialog가 없는지 본다(모달 뒤의 마당은 접근성 트리에서 빠질 수 있어 "없음"이 거짓으로 통과한다).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  OWNER_NICKNAME,
  backInYard,
  draftKeys,
  endSession,
  hideAndShow,
  installSharedApi,
  leaveButton,
  localStorageText,
  logoutFromMore,
  manageInYard,
  meInYard,
  paper,
  pathname,
  phoneLogin,
  questionSheet,
  settle,
  tab,
  trackApi,
  tree,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "앞 계정이 쓰던 글";

/** 로그인한 채 연 자기 시즌의 초대 마당(←·관리·"(나)"가 보임). B는 더보기 */
async function yardOpenWhileLoggedIn(context: BrowserContext) {
  const api = await installSharedApi(context, {
    loggedIn: true,
    seasons: [{}],
  });
  const b = await context.newPage();
  await b.goto("/more");
  await expect(tab(b, "시즌")).toBeVisible();
  const a = await context.newPage();
  const tracker = trackApi(a);
  const yard = `/i/${api.season.invite_code}`;
  await a.goto(yard);
  await expect(meInYard(a)).toBeVisible();
  await expect(backInYard(a)).toBeVisible();
  await expect(manageInYard(a)).toBeVisible();
  await settle(a, tracker);
  return { api, a, b, tracker, yard };
}

/** 같은 주소, 시트 없음, 로그인 전 모습(←·관리·"(나)" 없음, 토스트 없음) */
async function expectLoggedOutYard(
  a: Page,
  yard: string,
  tracker: ReturnType<typeof trackApi>,
  mark: number,
) {
  await a.bringToFront();
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await expect(meInYard(a)).toHaveCount(0);
  await expect(backInYard(a)).toHaveCount(0);
  await expect(manageInYard(a)).toHaveCount(0);
  await settle(a, tracker);
  expect(pathname(a)).toBe(yard);
  expect(tracker.navigations.slice(mark).filter((p) => p !== yard)).toEqual([]);
  await expect(tree(a)).toBeVisible();
  await expect(phoneLogin(a)).toHaveCount(0);
  await expect(a.getByRole("status").filter({ hasText: /\S/ })).toHaveCount(0);
  const all = await a.evaluate(() => document.body.innerText);
  expect(all).not.toContain(`${OWNER_NICKNAME}(나)`);
  expect(all).not.toContain(`${OWNER_NICKNAME} (나)`);
}

/** 열린 시트를 위에서부터 닫는다(로그인 시트 → 글쓰기 → 질문 시트). 닫을 것이 없으면 그친다 */
async function closeAllSheets(a: Page) {
  const writerClose = a.getByRole("button", {
    name: "쓰지 않고 닫기",
    exact: true,
  });
  const open = async () =>
    (await a.getByRole("dialog").count()) + (await writerClose.count());
  for (let i = 0; i < 4; i += 1) {
    const before = await open();
    if (before === 0) return;
    if ((await phoneLogin(a).count()) === 0 && (await writerClose.count()) > 0)
      await writerClose.click();
    else
      await a
        .getByRole("dialog")
        .last()
        .getByRole("button", { name: "닫기", exact: true })
        .click();
    await expect.poll(open).toBeLessThan(before);
  }
}

async function openWriter(a: Page) {
  await tree(a).click({ force: true });
  await expect(questionSheet(a)).toBeVisible();
  await questionSheet(a)
    .getByRole("button", { name: /, 쓰기$/ })
    .first()
    .click();
  await expect(paper(a)).toBeEditable();
}

test.describe("invite yard shows the logged-out look after logout (contract 13)", () => {
  test("invite_yard_shows_the_logged_out_look_on_its_address_on_other_tab_logout", async ({
    context,
  }) => {
    const { a, b, tracker, yard } = await yardOpenWhileLoggedIn(context);
    const mark = tracker.navigations.length;
    await logoutFromMore(b);
    await expectLoggedOutYard(a, yard, tracker, mark);
  });

  test("invite_yard_question_sheet_closes_on_other_tab_logout", async ({
    context,
  }) => {
    const { a, b, tracker, yard } = await yardOpenWhileLoggedIn(context);
    await tree(a).click({ force: true });
    await expect(questionSheet(a)).toBeVisible();
    const mark = tracker.navigations.length;
    await logoutFromMore(b);
    await a.bringToFront();
    await expect(questionSheet(a)).toHaveCount(0);
    await expectLoggedOutYard(a, yard, tracker, mark);
  });

  test("invite_yard_shows_the_logged_out_look_on_other_tab_account_delete", async ({
    context,
  }) => {
    const { a, b, tracker, yard } = await yardOpenWhileLoggedIn(context);
    const mark = tracker.navigations.length;
    await b.bringToFront();
    await b.goto("/more/delete");
    await b.getByRole("button", { name: /^인증번호 받기/ }).click();
    await b.locator('input[autocomplete="one-time-code"]').fill("123456");
    await expect.poll(() => pathname(b)).toBe("/");
    await expectLoggedOutYard(a, yard, tracker, mark);
  });

  test("invite_yard_shows_the_logged_out_look_after_a_request_401", async ({
    context,
  }) => {
    const { api, a, tracker, yard } = await yardOpenWhileLoggedIn(context);
    await openWriter(a);
    await paper(a).fill(BODY);
    const mark = tracker.navigations.length;
    // 서버에서 세션이 끝났다(다른 기기에서 계정 삭제 등). 이 탭은 알림을 받지 않는다. 남기기의 401로 안다
    endSession(api);
    await leaveButton(a).click();
    // 2-3 "401" 줄: 그 일이 로그인이 필요하면 로그인 시트. 그 뒤 남은 시트를 사람이 모두 닫고 마당을 본다.
    // (13의 "열린 시트를 모두 닫는다"와 2-3의 "로그인 시트를 연다"가 이 경우에 어떻게 겹치는지는 계약이 말하지 않는다. README 모호한 점 2)
    await expect(phoneLogin(a)).toBeVisible();
    await closeAllSheets(a);
    await expectLoggedOutYard(a, yard, tracker, mark);
  });
});

test.describe("other tab logout clears this tab drafts and never saves them again (contract 14)", () => {
  test("open_writer_closes_and_draft_is_not_saved_again_after_other_tab_logout", async ({
    context,
  }) => {
    const { a, b, tracker, yard } = await yardOpenWhileLoggedIn(context);
    await openWriter(a);
    await paper(a).pressSequentially(BODY);
    // 쓰던 글이 기기에 저장됐다(0.5초 저장)
    await expect.poll(() => draftKeys(a)).toHaveLength(1);
    const mark = tracker.navigations.length;
    await logoutFromMore(b);
    await a.bringToFront();
    // 화면이 숨을 때 저장을 부르고, 0.5초 저장 간격의 두 배를 지나도 다시 생기지 않는다
    await hideAndShow(a);
    await a.waitForTimeout(1_000);
    expect(await draftKeys(a)).toEqual([]);
    expect(await localStorageText(a)).not.toContain(BODY);
    // 글쓰기가 닫힌다(위 시트도)
    await expect(paper(a)).toHaveCount(0);
    await expect(a.getByRole("dialog")).toHaveCount(0);
    await expectLoggedOutYard(a, yard, tracker, mark);
  });

  test("typing_in_this_tab_after_other_tab_logout_does_not_save_a_draft_again", async ({
    context,
  }) => {
    const { a, b } = await yardOpenWhileLoggedIn(context);
    await openWriter(a);
    await paper(a).pressSequentially(BODY);
    await expect.poll(() => draftKeys(a)).toHaveLength(1);
    await logoutFromMore(b);
    await a.bringToFront();
    // 다른 탭의 로그아웃이 기기의 쓰던 글을 지웠다
    await expect.poll(() => draftKeys(a)).toEqual([]);
    // 이 탭에 글쓰기가 아직 남아 있으면(고치기 전 모습) 더 입력한다. 계약대로면 글쓰기가 이미 닫혀 입력할 곳이 없다
    if ((await paper(a).count()) > 0) await paper(a).pressSequentially(" 더");
    await a.waitForTimeout(1_000);
    await hideAndShow(a);
    expect(await draftKeys(a)).toEqual([]);
    expect(await localStorageText(a)).not.toContain(BODY);
    await expect(paper(a)).toHaveCount(0);
  });
});
