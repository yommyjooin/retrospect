// 늦게 온 다이어리 응답은 버린다(QA 2차 반려 R3, 12-17).
// ① 계정 A의 GET /me/diary 응답이 늦는 사이 A가 로그아웃하고 B로 로그인했다 → 늦게 온 A의 응답이 와도 A의 시즌 줄·본문이 화면에 한 번도 나오지 않는다.
// ①-2 A가 시즌 안 화면 주소를 바로 열고 그 응답이 늦는 사이 로그아웃·B 로그인, B가 다이어리를 열기 전에 A 응답이 온다 →
//   B가 앱 안에서(뒤로 가기) A의 시즌 주소로 가도 A의 본문이 한 번도 나오지 않고, B로 다시 받아 시즌 목록 화면으로 간다(QA 3차 R4).
// ② 시즌 목록 화면의 더 불러오기(cursor 요청)가 늦는 사이 다시 부름이 있었다 → 늦게 온 더 불러오기 응답의 시즌이 목록에 섞이지 않는다.
// 명세:
// - docs/design/flows/11-azit-diary.md "다시 부름이 실패하면" 표: "더 불러오는 중에 다시 부름 | 늦게 온 더 불러오기 응답은 버린다".
// - 같은 절 "시즌 목록 화면으로 돌아오면: 시즌 안 화면에서 서버 상태를 바꾼 동작(고치기, 나만 보기, 다시 남기기, 지우기)이나
//   다시 부름이 있었으면 시즌 목록을 다시 부른다".
// - docs/architecture/web-client-auth.md 2-3 표 "로그아웃(`POST /auth/logout`) | 세션을 무효로 하고 쿠키를 지운다 | 메모리 상태를 끈다."
// - AGENTS.md 원칙: "공개 뒤에도 답 본문은 그 시즌 참여자와 시즌 주인에게만 내려준다." B는 A 시즌의 참여자가 아니다.
// 늦은 응답은 테스트가 문(gate)을 열 때까지 가짜 API가 붙잡아 둔다. 화면에 나왔는지는 페이지보다 먼저 심은 MutationObserver가 본다.
import { expect, test, type Page } from "@playwright/test";
import { FakeApi, installApi } from "./fake-api";
import {
  B1,
  B2,
  B3,
  DIARY_PATH,
  PRIVATE_CONFIRM,
  Q1,
  ROW_PRIVATE,
  T_YEAR_END,
  backArrow,
  book,
  cover,
  enterSeason,
  expandAll,
  menuRow,
  openActions,
  privateSheet,
  seasonPathOf,
  tabItem,
  yearEnd,
} from "./helpers";
import {
  B_TITLE,
  addAccounts,
  backTo,
  bDiary,
  logInAsB,
  logOutFromMore,
  seenTexts,
  textWatch,
  type Accounts,
} from "./accounts";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 테스트가 열 때까지 닫혀 있는 문 */
function gate(): { wait: Promise<void>; open: () => void } {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((r) => {
    open = r;
  });
  return { wait, open };
}

/** 붙잡아 둔 응답까지 모든 GET /me/diary 요청에 응답이 나갔다 */
async function allDiaryAnswered(api: FakeApi): Promise<void> {
  await expect
    .poll(
      () =>
        api.sent.filter((s) => s.key === "GET /me/diary").length -
        api.callsTo("GET /me/diary").length,
      { message: "늦은 응답이 나가지 않았다" },
    )
    .toBe(0);
}

const pathname = (page: Page) => new URL(page.url()).pathname;

test.describe("late diary responses are dropped", () => {
  test("a_late_diary_response_of_the_account_before_logout_never_shows_after_logging_in_as_another_account", async ({
    page,
  }) => {
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    await page.addInitScript(textWatch([T_YEAR_END, B1, B2, B3]));
    const api = await installApi(page, { seasons: [yearEnd()] });
    addAccounts(api, acc);
    const g = gate();
    let held = 0;
    api.on("GET /me/diary", async (call, a) => {
      if (acc.who === "B") {
        acc.bDiaryCalls += 1;
        return bDiary.defaultReply(call);
      }
      if (acc.who === "A") {
        // A의 응답은 A가 로그인한 지금 만들고, 문이 열릴 때까지 붙잡는다
        const reply = a.defaultReply(call);
        held += 1;
        await g.wait;
        return reply;
      }
      return undefined;
    });
    await page.goto(DIARY_PATH);
    await expect.poll(() => held, { message: "A의 다이어리 요청" }).toBe(1);

    await logOutFromMore(page);
    await logInAsB(page, acc);
    await tabItem(page, "다이어리").click();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(cover(page, B_TITLE)).toBeVisible();
    expect(acc.bDiaryCalls).toBeGreaterThan(0);

    // 이제 A의 늦은 응답이 온다
    g.open();
    await allDiaryAnswered(api);
    await page.waitForTimeout(800);
    await expect(cover(page, B_TITLE)).toBeVisible();
    await expect(cover(page, T_YEAR_END)).toHaveCount(0);
    expect(await seenTexts(page), "A의 시즌·본문이 보인 적").toEqual([]);
  });

  test("a_late_season_page_response_of_the_account_before_that_lands_before_the_next_account_opens_the_diary_never_shows", async ({
    page,
  }) => {
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    await page.addInitScript(textWatch([T_YEAR_END, B1, B2, B3]));
    const api = await installApi(page, { seasons: [yearEnd()] });
    addAccounts(api, acc);
    const aPath = seasonPathOf(api, T_YEAR_END);
    const g = gate();
    let held = 0;
    api.on("GET /me/diary", async (call, a) => {
      if (acc.who === "B") {
        acc.bDiaryCalls += 1;
        return bDiary.defaultReply(call);
      }
      if (acc.who === "A") {
        const reply = a.defaultReply(call);
        held += 1;
        await g.wait;
        return reply;
      }
      return undefined;
    });
    // A가 시즌 안 화면 주소를 바로 연다. 응답은 붙잡힌다
    await page.goto(aPath);
    await expect.poll(() => held, { message: "A의 다이어리 요청" }).toBe(1);

    await logOutFromMore(page);
    await logInAsB(page, acc);
    // B가 다이어리를 열기 전에 A의 늦은 응답이 실제로 나간다
    g.open();
    await allDiaryAnswered(api);
    await page.waitForTimeout(800);
    expect(acc.bDiaryCalls, "B는 아직 다이어리를 열지 않았다").toBe(0);

    // B가 앱 안에서(새로 고침 없이) 뒤로 가기로 A의 시즌 주소에 간다
    await backTo(page, aPath);
    await expect
      .poll(() => acc.bDiaryCalls, { message: "B로 GET /me/diary" })
      .toBeGreaterThan(0);
    await expect
      .poll(() => pathname(page), { timeout: 10_000 })
      .toBe(DIARY_PATH);
    await expect(cover(page, B_TITLE)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(cover(page, T_YEAR_END)).toHaveCount(0);
    for (const b of [B1, B2, B3])
      await expect(page.getByText(b)).toHaveCount(0);
    expect(await seenTexts(page), "A의 시즌·본문이 보인 적").toEqual([]);
  });

  test("a_late_more_rows_response_that_comes_after_a_refetch_does_not_mix_into_the_season_list", async ({
    page,
  }) => {
    const STALE = "늦게 온 옛 시즌";
    await page.addInitScript(textWatch([STALE]));
    const stale = new FakeApi({
      seasons: [
        {
          title: STALE,
          revealAt: "2026-10-01T19:00:00+09:00",
          answers: [{ question: "늦게 온 질문은?", body: "늦게 온 답 본문" }],
        },
      ],
    });
    const api = await installApi(page, { seasons: [yearEnd(), book()] });
    const g = gate();
    let moreAsked = 0;
    api.on("GET /me/diary", async (call, a) => {
      if (call.query.get("cursor") === "c-late") {
        moreAsked += 1;
        if (moreAsked > 1)
          return { status: 200, body: { seasons: [], next_cursor: null } };
        // 첫 더 불러오기: 문이 열릴 때까지 붙잡고, 그 사이 서버에서 없어진 시즌을 준다
        await g.wait;
        return {
          status: 200,
          body: {
            seasons: stale.seasons.map((s) => stale.diarySeason(s)),
            next_cursor: null,
          },
        };
      }
      // 처음 받기만 다음 쪽이 있다. 다시 부름 때 서버에는 다음 쪽이 없다
      const firstAsks = a
        .callsTo("GET /me/diary")
        .filter((c) => c.query.get("cursor") === null).length;
      return {
        status: 200,
        body: {
          seasons: a.seasons.map((s) => a.diarySeason(s)),
          next_cursor: firstAsks === 1 ? "c-late" : null,
        },
      };
    });
    await page.goto(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    // 목록 끝까지 내려 더 불러오기를 부른다
    for (let i = 0; i < 10 && moreAsked === 0; i += 1) {
      await page.mouse.wheel(0, 2000);
      await page.waitForTimeout(200);
    }
    await expect.poll(() => moreAsked, { message: "더 불러오기" }).toBe(1);

    // 더 불러오기가 늦는 사이: 시즌 안에서 나만 보기로 바꾸고 목록으로 돌아온다 → 다시 부름
    await enterSeason(page, api, T_YEAR_END);
    const menu = await openActions(page, Q1);
    await menuRow(menu, ROW_PRIVATE).click();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect
      .poll(() => api.callsTo("PATCH /answers/{answer_id}").length)
      .toBe(1);
    await expect(privateSheet(page)).toHaveCount(0);
    const firstAsks = () =>
      api.callsTo("GET /me/diary").filter((c) => c.query.get("cursor") === null)
        .length;
    const before = firstAsks();
    await (await backArrow(page)).click();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect
      .poll(firstAsks, { message: "돌아온 뒤 다시 부름" })
      .toBeGreaterThan(before);
    await expect(cover(page, T_YEAR_END)).toBeVisible();

    // 이제 늦은 더 불러오기 응답이 온다
    g.open();
    await allDiaryAnswered(api);
    await page.waitForTimeout(800);
    await expandAll(page);
    await expect(cover(page, STALE)).toHaveCount(0);
    expect(await seenTexts(page), "늦게 온 시즌이 보인 적").toEqual([]);
  });
});
