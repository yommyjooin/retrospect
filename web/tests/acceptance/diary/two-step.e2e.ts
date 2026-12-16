// 다이어리 두 단계(#480): 시즌 목록 화면 → 시즌 안 화면(/diary/{시즌 id}) → ← 또는 기기 뒤로 가기 → 시즌 목록 화면.
// 보던 스크롤 자리, 돌아올 때 다시 부르기(바꾼 것이 있을 때만), 아래 탭 "다이어리"를 다시 누름, 주소로 바로 열기(처음부터 limit 50,
// 찾으면 멈춤), 내 다이어리에 없는 시즌 주소(목록 + 토스트, 기록을 남기지 않음), 시즌 안 화면에 마당 가는 길 없음(Q11-480d A).
// 명세: docs/design/flows/11-azit-diary.md "다이어리 두 단계: 시즌 목록 → 시즌 안 (12-16 #480)"(들어오는 길, 화면 순서, 주소,
// 시즌 안 화면 표, 빈 상태·로딩·오류, 다시 부르기, 경계), requirements/diary.md "화면 순서" 12-16 #480, contracts/diary.md
// (GET /me/diary limit·cursor, DiarySeason.id).
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { installApi, type FakeApi, type SeedSeason } from "./fake-api";
import {
  B1,
  BB1,
  BB2,
  BS1,
  DIARY_PATH,
  PRIVATE_CONFIRM,
  PRIVATE_TAG,
  Q1,
  Q2,
  QB1,
  QB2,
  QB3,
  QS1,
  ROW_DELETE,
  ROW_PRIVATE,
  T_BOOK,
  T_GONE,
  T_SOLO,
  T_YEAR_END,
  actionMenu,
  anyStatusText,
  backArrow,
  book,
  chooseAction,
  cover,
  deleteSheet,
  DELETE_CONFIRM,
  diaryAnswer,
  diaryHeading,
  enterSeason,
  expandAll,
  gone,
  openActions,
  openDiary,
  openDiaryList,
  privateSheet,
  seasonPathOf,
  solo,
  tabItem,
  toast,
  TOAST_PRIVATE,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const diaryCalls = (api: FakeApi) => api.callsTo("GET /me/diary");
const pathname = (page: Page) => new URL(page.url()).pathname;

const pad = (i: number) => String(i).padStart(2, "0");
/** 서버 순서 i번째(1부터) 시즌 이름. 길이가 같아 서로의 부분 글이 되지 않는다 */
const title = (i: number) => `책장 ${pad(i)}번 모임`;
const qOf = (i: number) => `${pad(i)}번 모임에서 떠올린 장면은?`;
const bOf = (i: number) => `${pad(i)}번 장면: 창가의 귤`;

/** 열린 링크 시즌 n개(공개 전, 모두 같은 해 2027). i가 작을수록 위 */
function manySeasons(n: number): SeedSeason[] {
  const base = Date.parse("2027-11-30T19:00:00+09:00");
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1;
    return {
      title: title(i),
      revealAt: new Date(base - i * 86_400_000).toISOString(),
      answers: [{ question: qOf(i), body: bOf(i) }],
    };
  });
}

test.describe("list to season and back", () => {
  test("list_to_a_season_to_my_answers_and_back_with_four_seasons", async ({
    page,
  }) => {
    // 모의 데이터 시즌 넷(링크 공개 전·혼자·링크 공개 후·지운 시즌): 목록 → 시즌 → 내 답 → 뒤로
    const api = await openDiaryList(page, {
      seasons: [yearEnd(), solo(), book(), gone()],
    });
    for (const t of [T_YEAR_END, T_SOLO, T_BOOK])
      await expect(cover(page, t), t).toBeVisible();
    await enterSeason(page, api, T_BOOK);
    await expect(diaryAnswer(page, QB1)).toContainText(BB1);
    await expect(diaryAnswer(page, QB2)).toContainText(BB2);
    await expect(diaryAnswer(page, QB3)).toBeVisible();
    await openActions(page, QB1);
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
    await (await backArrow(page)).click();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(cover(page, T_BOOK)).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    await enterSeason(page, api, T_SOLO);
    await expect(diaryAnswer(page, QS1)).toContainText(BS1);
    await page.goBack();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expandAll(page);
    await enterSeason(page, api, T_GONE);
    await page.goBack();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
  });

  for (const how of ["back_arrow", "device_back"] as const) {
    test(`${how}_on_the_season_page_returns_to_the_season_list`, async ({
      page,
    }) => {
      await openDiary(page, { seasons: [yearEnd(), book()] }, T_BOOK);
      if (how === "back_arrow") await (await backArrow(page)).click();
      else await page.goBack();
      await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
      await expect(diaryHeading(page)).toBeVisible();
      await expect(cover(page, T_YEAR_END)).toBeVisible();
      await expect(cover(page, T_BOOK)).toBeVisible();
      await expect(diaryAnswer(page, QB1)).toHaveCount(0);
    });

    test(`${how}_brings_the_list_back_to_the_scroll_place_it_was_at`, async ({
      page,
    }) => {
      // flows 11절 화면 순서 4: 보던 스크롤 자리로 돌아간다
      const api = await openDiaryList(page, { seasons: manySeasons(14) });
      const row = cover(page, title(11));
      await row.scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(300);
      const beforeTop = await row.evaluate(
        (el) => el.getBoundingClientRect().top,
      );
      await enterSeason(page, api, title(11));
      if (how === "back_arrow") await (await backArrow(page)).click();
      else await page.goBack();
      await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
      await expect(row).toBeVisible();
      await page.waitForTimeout(500);
      const afterTop = await row.evaluate(
        (el) => el.getBoundingClientRect().top,
      );
      expect(Math.abs(afterTop - beforeTop), "보던 자리").toBeLessThanOrEqual(
        8,
      );
    });
  }

  test("back_arrow_on_a_directly_opened_season_page_goes_to_the_season_list", async ({
    page,
  }) => {
    // 주소로 바로 연 시즌 안 화면(앞 기록 없음)에서도 ←는 시즌 목록 화면으로 간다(flows 11절 화면 순서 4)
    const api = await installApi(page, { seasons: [yearEnd(), book()] });
    await page.goto(seasonPathOf(api, T_BOOK));
    await expect(diaryAnswer(page, QB1)).toBeVisible();
    await (await backArrow(page)).click();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
  });

  test("pressing_the_diary_tab_on_a_season_page_goes_to_the_top_of_the_season_list", async ({
    page,
  }) => {
    // flows 11절 들어오는 길: 시즌 안 화면에서 아래 탭 "다이어리"를 다시 누름 → 시즌 목록 화면 맨 위
    const api = await openDiaryList(page, { seasons: manySeasons(14) });
    await cover(page, title(13)).scrollIntoViewIfNeeded();
    await enterSeason(page, api, title(13));
    await tabItem(page, "다이어리").click();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(cover(page, title(1))).toBeVisible();
    await page.waitForTimeout(500);
    const box = await cover(page, title(1)).boundingBox();
    const vh = page.viewportSize()?.height ?? 0;
    expect(box, "첫 시즌 줄").not.toBeNull();
    expect(box?.y ?? vh, "맨 위").toBeLessThan(vh / 2);
    expect(box?.y ?? -1, "맨 위").toBeGreaterThanOrEqual(0);
  });
});

test.describe("coming back to the list asks the server again only after a change", () => {
  test("coming_back_without_a_change_shows_the_list_it_had_without_asking_again", async ({
    page,
  }) => {
    // flows 11절 "다시 부르기": 바꾼 것이 없으면 받은 목록을 그대로 보인다
    const api = await openDiaryList(page, {
      seasons: [yearEnd(), solo(), book()],
    });
    await enterSeason(page, api, T_BOOK);
    await openActions(page, QB1);
    await page.keyboard.press("Escape");
    const before = diaryCalls(api).length;
    await (await backArrow(page)).click();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(cover(page, T_BOOK)).toBeVisible();
    await page.waitForTimeout(1_000);
    expect(diaryCalls(api)).toHaveLength(before);
  });

  test("coming_back_after_making_an_answer_private_asks_again_from_the_start", async ({
    page,
  }) => {
    const api = await openDiaryList(page, {
      seasons: [yearEnd(), solo(), book()],
    });
    await enterSeason(page, api, T_YEAR_END);
    await chooseAction(page, Q1, ROW_PRIVATE);
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, TOAST_PRIVATE)).toBeVisible();
    const before = diaryCalls(api).length;
    await page.goBack();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect
      .poll(() => diaryCalls(api).length, { message: "돌아올 때 다시 부름" })
      .toBeGreaterThan(before);
    expect(diaryCalls(api)[before]?.query.get("cursor")).toBeNull();
    for (const t of [T_YEAR_END, T_SOLO, T_BOOK])
      await expect(cover(page, t), t).toBeVisible();
  });
});

test.describe("season address", () => {
  test("opening_a_season_address_directly_shows_that_season_and_asks_from_the_start_with_limit_fifty", async ({
    page,
  }) => {
    // 새로 고침·기록으로 연 시즌 안 화면: 처음부터 받아 그 시즌 id를 찾는다(flows 11절 "다시 부르기", "주소")
    const api = await installApi(page, {
      seasons: [yearEnd(), solo(), book()],
    });
    await page.goto(seasonPathOf(api, T_SOLO));
    await expect(diaryAnswer(page, QS1)).toContainText(BS1);
    await expect(diaryAnswer(page, Q1)).toHaveCount(0);
    await expect(diaryAnswer(page, QB1)).toHaveCount(0);
    const calls = diaryCalls(api);
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe("50");
    await page.waitForTimeout(800);
    expect(diaryCalls(api), "찾으면 멈춘다").toHaveLength(1);
  });

  test("reloading_a_season_page_keeps_that_season_page", async ({ page }) => {
    const api = await openDiary(page, { seasons: [yearEnd(), book()] }, T_BOOK);
    await page.reload();
    await expect(diaryAnswer(page, QB1)).toContainText(BB1);
    expect(pathname(page)).toBe(seasonPathOf(api, T_BOOK));
  });

  test("a_season_address_beyond_the_first_fifty_seasons_continues_with_the_cursor_and_stops_when_found", async ({
    page,
  }) => {
    test.slow();
    // 경계(flows 11절 "경계"): 2쪽 이후 시즌을 주소로 바로 엶 → 처음부터 받아 찾는다
    const api = await installApi(page, { seasons: manySeasons(120) });
    await page.goto(seasonPathOf(api, title(53)));
    await expect(diaryAnswer(page, qOf(53))).toContainText(bOf(53));
    await page.waitForTimeout(800);
    const calls = diaryCalls(api);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe("50");
    expect(calls[1]?.query.get("cursor")).not.toBeNull();
  });

  for (const c of [
    { id: "unknown_season_id", path: () => `${DIARY_PATH}/${randomUUID()}` },
    { id: "not_a_season_id", path: () => `${DIARY_PATH}/not-a-season-id` },
  ] as const) {
    test(`a_season_address_not_in_my_diary_goes_to_the_season_list_with_a_toast_${c.id}`, async ({
      page,
    }) => {
      // 시즌 id가 틀림·남의 시즌·내 답을 모두 지운 시즌은 같게: 시즌 목록 화면(기록을 남기지 않음) + 토스트(문구 content-writer)
      await installApi(page, { seasons: [yearEnd(), book()] });
      await page.goto("/seasons");
      await page.goto(c.path());
      await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
      await expect(anyStatusText(page).first()).toBeVisible();
      await expect(cover(page, T_YEAR_END)).toBeVisible();
      await expect(page.getByRole("article")).toHaveCount(0);
      // 기록을 남기지 않는다: 뒤로 가면 그 앞 화면이다
      await page.goBack();
      await expect.poll(() => pathname(page)).toBe("/seasons");
    });
  }

  test("a_season_address_of_a_season_whose_answers_are_all_gone_gives_the_same_toast_as_an_unknown_id", async ({
    page,
  }) => {
    // 세 경우를 같게 보여 남의 시즌이 있는지 드러내지 않는다(flows 11절 "주소의 시즌이 내 다이어리에 없음")
    const api = await installApi(page, { seasons: [yearEnd(), book()] });
    await page.goto(`${DIARY_PATH}/${randomUUID()}`);
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    const unknown = (await anyStatusText(page).first().innerText()).trim();
    const goneId = api.season(T_BOOK).id;
    api.seasons.splice(api.seasons.indexOf(api.season(T_BOOK)), 1);
    await page.goto(`${DIARY_PATH}/${goneId}`);
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(anyStatusText(page).first()).toBeVisible();
    expect((await anyStatusText(page).first().innerText()).trim()).toBe(
      unknown,
    );
  });

  test("when_my_answers_of_the_open_season_are_all_deleted_on_another_device_the_next_refusal_goes_to_the_list", async ({
    page,
  }) => {
    // 경계: 시즌 안 화면을 연 채 다른 기기에서 그 시즌의 내 답을 모두 지움 → 다음 동작 404 → 다시 부름 → 시즌이 없음 → 목록 + 토스트
    const api = await openDiary(page, { seasons: [yearEnd(), book()] });
    api.on("DELETE /answers/{answer_id}", (_c, a) => {
      a.seasons.splice(a.seasons.indexOf(a.season(T_YEAR_END)), 1);
      return { status: 404, body: { error: "not_found" } };
    });
    await chooseAction(page, Q2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect.poll(() => pathname(page)).toBe(DIARY_PATH);
    await expect(anyStatusText(page).first()).toBeVisible();
    await expect(cover(page, T_BOOK)).toBeVisible();
    await expect(cover(page, T_YEAR_END)).toHaveCount(0);
  });
});

test.describe("season page", () => {
  test("season_page_has_no_way_to_the_yard", async ({ page }) => {
    // Q11-480d A(12-16 대표 "5번은 마당으로 가는길 없는걸로."): 마당은 시즌 탭에서 간다
    const api = await openDiary(page, { seasons: [book(), yearEnd()] }, T_BOOK);
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
    expect(hrefs.filter((h) => /^\/i\//.test(h) || h.includes("/i/"))).toEqual(
      [],
    );
    await expect(
      page
        .getByRole("link", { name: /마당/ })
        .or(page.getByRole("button", { name: /마당/ })),
    ).toHaveCount(0);
    expect(api.calls.filter((c) => c.path.startsWith("/invites/"))).toEqual([]);
  });

  test("season_page_head_shows_the_reveal_day_and_the_season_name", async ({
    page,
  }) => {
    // 머리: ← + 시즌 이름 + 꼬리표 + 공개일 한 줄(flows 11절 시즌 안 화면 표). 공개일 문구는 content-writer라 날만 본다
    await openDiary(page, { seasons: [yearEnd(), book()] }, T_BOOK);
    await expect(page.getByText(T_BOOK, { exact: true }).first()).toBeVisible();
    const head = await page.evaluate(() => document.body.innerText);
    const firstAnswerAt = head.indexOf(QB1);
    expect(firstAnswerAt).toBeGreaterThan(0);
    expect(head.slice(0, firstAnswerAt)).toMatch(/11월 30일/);
  });

  test("deleting_an_answer_that_is_not_the_last_keeps_the_season_page_and_private_tag_of_others", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(diaryAnswer(page, Q2)).toHaveCount(0);
    expect(pathname(page)).toBe(seasonPathOf(api, T_YEAR_END));
    await expect(diaryAnswer(page, Q1)).toContainText(B1);
    await expect(page.getByText(PRIVATE_TAG, { exact: true })).toHaveCount(1);
  });
});
