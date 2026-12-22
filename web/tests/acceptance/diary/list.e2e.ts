// 다이어리 두 단계(#480): 시즌 목록 화면(불러오는 중, 처음 불러오기 실패 "다시 시도하기", 빈 상태 한 줄, 시즌 줄 차례·꼬리표,
// 목록에는 답 본문이 없음, next_cursor 이어 받기와 시즌 id 겹침 없애기) → 시즌 안 화면(다이어리 답: 질문·본문 8줄 뒤 "더 읽기"·
// "접기"·날짜·"나만 보는 답", 혼자 시즌은 표시 없음).
// 명세: contracts/diary.md(GET /me/diary, 순서, 페이지 나누기 "예외(db-reviewer 12-11)": 화면은 시즌 id로 겹친 묶음을 없앤다),
// flows 11절 "다이어리 두 단계: 시즌 목록 → 시즌 안 (12-16 #480)"(시즌 목록 화면 표, 시즌 안 화면 표, 빈 상태·로딩·오류)·
// "책장 보강" 6(긴 답 8줄), requirements/diary.md "화면 순서"·"빈 상태·로딩·오류", design/current/diary-1216.md 2차 6,
// design/current/diary-more.md 2-1–2-3·2-7·"문구", Q0-169g(혼자 시즌에서 나만 보는 상태로 남은 답은 표시 없이).
// #480 acceptance-change: 앞 판은 한 화면 목록(묶음 머리 아래 답)이었다. 바뀐 것은 README "#480 #483 바꾼 테스트".
import { expect, test } from "@playwright/test";
import { installApi, type DiarySeason } from "./fake-api";
import { spokenHas, visibleTextsMatching } from "../feedback-714/helpers";
import {
  B1,
  B2,
  B3,
  BB1,
  BG1,
  BS1,
  BS2,
  DELETED_TAG,
  DIARY_PATH,
  EMPTY_LINE,
  LOADING,
  LOAD_FAIL_LINE,
  LOAD_FAIL_TITLE,
  PRIVATE_TAG,
  Q1,
  Q2,
  Q3,
  QB1,
  QB3,
  QG1,
  QS1,
  QS2,
  READ_MORE,
  TRY_AGAIN,
  T_BOOK,
  T_GONE,
  T_SOLO,
  T_YEAR_END,
  book,
  buttonOrLink,
  cover,
  deletedHead,
  diaryAnswer,
  diaryHeading,
  enterSeason,
  exactly,
  expandAll,
  expectReadingOrder,
  gone,
  isClipped,
  nonTabControls,
  openDiary,
  openDiaryList,
  scrollUntilVisible,
  seasonPathOf,
  solo,
  visibleText,
  yearEnd,
} from "./helpers";

/** 본 뒤 끊김 토스트(시안 2-7, 임시) */
const DROPPED = "연결이 끊겼어요.";
/** 펼친 긴 답을 다시 접는 글자 링크(flows 11절 "책장 보강" 6, diary-1216.md 2차 6) */
const FOLD = "접기";

/** 여섯 줄 답(8줄 안). 줄바꿈을 한 줄로 이어 그려도 좁은 화면에서 8줄을 넘지 않는 길이다 */
const SIX_LINES = [
  "아침에 실을 골랐다",
  "점심에 코를 잡았다",
  "저녁에 한 단을 떴다",
  "밤에 두 단을 풀었다",
  "다음 날 다시 떴다",
  "SIX-LINES-END 끝까지 보인다",
].join("\n");
const SIX_TAIL = "SIX-LINES-END 끝까지 보인다";

/** 8줄을 훨씬 넘는 답(좁은 화면·넓은 화면 모두) */
const VERY_LONG_BODY =
  "올해는 뜨개를 처음 배웠다. 처음에는 코를 잡는 것도 어려워서 몇 번이나 풀고 다시 떴다. ".repeat(
    9,
  ) + "VERY-LONG-END 마지막 문장은 펼쳐야만 보인다.";
const VERY_LONG_TAIL = "VERY-LONG-END 마지막 문장은 펼쳐야만 보인다.";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("loading, failure, empty", () => {
  test("while_the_season_list_is_on_its_way_no_loading_text_shows_but_screen_readers_hear_it", async ({
    page,
  }) => {
    // 12-22 #714(flows 0-17): 다이어리 불러오기에는 보이는 글이 없다(점만, 자리는 ../feedback-714/loading-center.e2e.ts).
    // 화면 읽기에는 "불러오는 중"을 읽는다. 앞 판(#480)은 보이는 글 "불러오는 중…"이었다
    const api = await installApi(page, { seasons: [yearEnd()] });
    api.on("GET /me/diary", (call, a) => ({
      ...a.defaultReply(call),
      delayMs: 2000,
    }));
    await page.goto(DIARY_PATH);
    await expect
      .poll(() => spokenHas(page, /불러오는\s*중/), {
        message: "화면 읽기에 불러오는 중",
      })
      .toBe(true);
    expect(
      await visibleTextsMatching(page, /불러오/),
      "보이는 글 없음",
    ).toEqual([]);
    await expect(cover(page, T_YEAR_END)).toBeVisible({ timeout: 10_000 });
    expect(await spokenHas(page, /불러오는\s*중/), "받은 뒤에는 없다").toBe(
      false,
    );
    await expect(page.getByText(exactly(LOADING))).toHaveCount(0);
  });

  test("first_load_failure_shows_title_line_and_try_again_then_loads_the_list", async ({
    page,
  }) => {
    const api = await installApi(page, { seasons: [yearEnd()] });
    let failed = false;
    api.on("GET /me/diary", () => {
      if (failed) return undefined;
      failed = true;
      return { status: 503, body: { error: "unavailable" } };
    });
    await page.goto(DIARY_PATH);
    await expect(
      page.getByText(exactly(LOAD_FAIL_TITLE)).first(),
    ).toBeVisible();
    await expect(page.getByText(exactly(LOAD_FAIL_LINE)).first()).toBeVisible();
    await expect(cover(page, T_YEAR_END)).toHaveCount(0);
    await page.getByRole("button", { name: TRY_AGAIN, exact: true }).click();
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    await expect(
      page.getByRole("button", { name: TRY_AGAIN, exact: true }),
    ).toHaveCount(0);
    expect(api.callsTo("GET /me/diary")).toHaveLength(2);
  });

  test("first_load_network_drop_shows_try_again_too", async ({ page }) => {
    const api = await installApi(page, { seasons: [yearEnd()] });
    let failed = false;
    api.on("GET /me/diary", () => {
      if (failed) return undefined;
      failed = true;
      return { status: 0, abort: true };
    });
    await page.goto(DIARY_PATH);
    await page.getByRole("button", { name: TRY_AGAIN, exact: true }).click();
    await expect(cover(page, T_YEAR_END)).toBeVisible();
  });

  test("no_answers_shows_one_line_without_buttons_or_numbers", async ({
    page,
  }) => {
    const api = await installApi(page, { seasons: [] });
    await page.goto(DIARY_PATH);
    await expect(diaryHeading(page)).toBeVisible();
    await expect(page.getByText(exactly(EMPTY_LINE))).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    // 버튼 없음(아래 탭만), 숫자 없음
    expect(await nonTabControls(page)).toEqual([]);
    expect(await visibleText(page)).not.toMatch(/[0-9]/);
    expect(api.callsTo("GET /me/diary")).toHaveLength(1);
  });
});

test.describe("season list", () => {
  test("season_rows_follow_server_order_with_the_deleted_season_row_last", async ({
    page,
  }) => {
    // 가짜 서버는 계약 순서로 준다: 연말(12/25) → 혼자(12/20) → 독서(11/30) → 지운 시즌
    await openDiaryList(page, {
      seasons: [gone(), book(), solo(), yearEnd()],
    });
    await expandAll(page);
    await expectReadingOrder(page, [T_YEAR_END, T_SOLO, T_BOOK, T_GONE]);
  });

  test("season_list_shows_season_rows_and_no_answers", async ({ page }) => {
    // 첫 화면은 시즌 목록이다. 내 답은 시즌 줄을 누른 뒤 시즌 안 화면에 나온다(대표 원문 12-16 #480)
    await openDiaryList(page, { seasons: [yearEnd(), solo(), book()] });
    for (const t of [T_YEAR_END, T_SOLO, T_BOOK])
      await expect(cover(page, t), t).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    const text = await visibleText(page);
    for (const body of [B1, B2, B3, BS1, BS2, BB1])
      expect(text, body).not.toContain(body);
    for (const q of [Q1, Q2, QS1, QB1]) expect(text, q).not.toContain(q);
    expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
  });

  test("pressing_a_season_row_opens_that_season_page_with_my_answers_only_from_that_season", async ({
    page,
  }) => {
    const api = await openDiaryList(page, {
      seasons: [yearEnd(), solo(), book()],
    });
    await enterSeason(page, api, T_SOLO);
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, T_SOLO));
    await expect(diaryAnswer(page, QS1)).toContainText(BS1);
    await expect(diaryAnswer(page, QS2)).toContainText(BS2);
    // 다른 시즌의 답은 이 화면에 없다
    await expect(diaryAnswer(page, Q1)).toHaveCount(0);
    await expect(diaryAnswer(page, QB1)).toHaveCount(0);
    await expect(page.getByRole("article")).toHaveCount(2);
  });

  test("deleted_season_row_has_the_deleted_season_tag_and_other_rows_do_not", async ({
    page,
  }) => {
    await openDiaryList(page, { seasons: [yearEnd(), gone()] });
    await expandAll(page);
    await expect(
      cover(page, T_GONE).getByText(DELETED_TAG, { exact: true }),
    ).toHaveCount(1);
    await expect(
      cover(page, T_YEAR_END).getByText(DELETED_TAG, { exact: true }),
    ).toHaveCount(0);
  });

  test("deleted_season_page_head_has_the_deleted_season_tag_and_keeps_answers", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd(), gone()] }, T_GONE);
    await expect(page.getByText(DELETED_TAG, { exact: true })).toHaveCount(1);
    const tag = page.getByText(DELETED_TAG, { exact: true });
    // 꼬리표는 머리에 있다(답 위), 다이어리 답 안에는 없다
    expect((await tag.boundingBox())?.y ?? 0).toBeLessThan(
      (await diaryAnswer(page, QG1).boundingBox())?.y ?? 0,
    );
    await expect(
      diaryAnswer(page, QG1).getByText(DELETED_TAG, { exact: true }),
    ).toHaveCount(0);
    await expect(diaryAnswer(page, QG1)).toContainText(BG1);
  });
});

test.describe("diary answer on the season page", () => {
  test("answer_shows_question_and_body", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    const a = diaryAnswer(page, Q1);
    await expect(a).toContainText(Q1);
    await expect(a).toContainText(B1);
    await expect(diaryAnswer(page, Q2)).toContainText(B2);
    await expect(diaryAnswer(page, Q3)).toContainText(B3);
  });

  // #568 acceptance-change(12-19 대표 U1·4줄 "ㅇㅇ"): 시즌 안 화면 목록 카드는 4줄 뒤 흐림, "더 읽기"·"접기" 없음, 누르면 한 장에 본문 전체.
  // 새 규칙은 ../season-view/list-card.e2e.ts·one-page.e2e.ts가 본다.
  test.skip("answer_up_to_eight_lines_is_shown_whole_without_read_more", async ({
    page,
  }) => {
    // #480 acceptance-change: 앞 판은 세 줄 뒤 "더 읽기"였다. 시즌 안 화면은 8줄까지 펼친 채(flows 11절 "책장 보강" 6)
    await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: SIX_LINES },
          { question: Q2, body: B2 },
        ]),
      ],
    });
    const a = diaryAnswer(page, Q1);
    await expect(a.getByText(SIX_TAIL, { exact: false })).toBeVisible();
    expect(await isClipped(a.getByText(SIX_TAIL, { exact: false }))).toBe(
      false,
    );
    await expect(buttonOrLink(a, READ_MORE)).toHaveCount(0);
  });

  // #568 acceptance-change(12-19 대표 U1·4줄 "ㅇㅇ"): 시즌 안 화면 목록 카드는 4줄 뒤 흐림, "더 읽기"·"접기" 없음, 누르면 한 장에 본문 전체.
  // 새 규칙은 ../season-view/list-card.e2e.ts·one-page.e2e.ts가 본다.
  test.skip("answer_over_eight_lines_is_cut_at_eight_with_read_more_that_opens_in_place_and_folds_back", async ({
    page,
  }) => {
    const api = await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: VERY_LONG_BODY },
          { question: Q2, body: B2 },
        ]),
      ],
    });
    const a = diaryAnswer(page, Q1);
    const more = buttonOrLink(a, READ_MORE);
    await expect(more).toBeVisible();
    const tail = a.getByText(VERY_LONG_TAIL, { exact: false });
    expect(await isClipped(tail), "8줄 뒤는 잘린다").toBe(true);
    // 보이는 높이는 대략 8줄이다(3줄이나 전부가 아니다)
    const lines = await tail.evaluate((el) => {
      const lh = (n: Element) => {
        const cs = getComputedStyle(n);
        const v = parseFloat(cs.lineHeight);
        return Number.isFinite(v) ? v : parseFloat(cs.fontSize) * 1.2;
      };
      for (
        let n: HTMLElement | null = el as HTMLElement;
        n;
        n = n.parentElement
      ) {
        if (
          n.scrollHeight > n.clientHeight + 1 &&
          getComputedStyle(n).overflow !== "visible"
        )
          return n.clientHeight / lh(el);
      }
      return -1;
    });
    expect(lines, "접힌 본문 줄 수").toBeGreaterThanOrEqual(7);
    expect(lines, "접힌 본문 줄 수").toBeLessThanOrEqual(9.5);
    await more.click();
    await expect(buttonOrLink(a, READ_MORE)).toHaveCount(0);
    await expect(tail).toBeVisible();
    expect(await isClipped(tail)).toBe(false);
    // 그 자리에서 펼친다(다른 화면으로 가지 않는다)
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, T_YEAR_END));
    // "접기"로 돌린다
    await buttonOrLink(a, FOLD).click();
    await expect(buttonOrLink(a, READ_MORE)).toBeVisible();
    expect(await isClipped(tail)).toBe(true);
  });

  test("short_body_has_no_read_more", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    await expect(buttonOrLink(diaryAnswer(page, Q2), READ_MORE)).toHaveCount(0);
  });

  test("date_is_month_and_day_in_seoul_for_this_year", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd(), gone()] });
    // 2026-12-08T16:30Z = 서울 12월 9일
    const thisYear = await diaryAnswer(page, Q1).innerText();
    expect(thisYear).toContain("12월 9일");
    expect(thisYear).not.toContain("12월 8일");
    expect(thisYear).not.toMatch(/2026\s*년/);
  });

  test("date_is_full_for_another_year", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd(), gone()] }, T_GONE);
    const otherYear = await diaryAnswer(page, QG1).innerText();
    expect(otherYear).toContain("2025년 11월 20일");
  });

  test("every_answer_shows_a_date", async ({ page }) => {
    const api = await openDiary(page, { seasons: [yearEnd(), book()] });
    for (const q of [Q1, Q2, Q3]) {
      expect(await diaryAnswer(page, q).innerText(), q).toMatch(
        /\d{1,2}월 \d{1,2}일/,
      );
    }
    await page.goBack();
    await enterSeason(page, api, T_BOOK);
    for (const q of [QB1, QB3]) {
      expect(await diaryAnswer(page, q).innerText(), q).toMatch(
        /\d{1,2}월 \d{1,2}일/,
      );
    }
  });

  test("private_answer_in_a_link_season_shows_only_me_tag_and_visible_answers_do_not", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    await expect(
      diaryAnswer(page, Q3).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
    await expect(
      diaryAnswer(page, Q1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
    await expect(
      diaryAnswer(page, Q2).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
  });

  test("solo_season_answers_show_no_only_me_tag_even_when_private", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [solo()] });
    await expect(diaryAnswer(page, QS1)).toContainText(BS1);
    await expect(diaryAnswer(page, QS2)).toContainText(BS2);
    await expect(page.getByText(PRIVATE_TAG, { exact: true })).toHaveCount(0);
  });

  test("answers_of_a_deleted_season_keep_body_and_private_tag", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [
        gone([
          { question: QG1, body: BG1 },
          { question: QS1, body: BS1, private: true },
        ]),
      ],
    });
    await expect(diaryAnswer(page, QG1)).toContainText(BG1);
    await expect(
      diaryAnswer(page, QS1).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
  });
});

test.describe("paging", () => {
  test("one_page_with_null_next_cursor_asks_only_once", async ({ page }) => {
    const api = await openDiaryList(page, { seasons: [yearEnd(), book()] });
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await page.waitForTimeout(800);
    expect(api.callsTo("GET /me/diary")).toHaveLength(1);
  });

  test("next_cursor_brings_the_next_season_rows_with_that_cursor", async ({
    page,
  }) => {
    const api = await installApi(page, {
      seasons: [yearEnd(), solo(), book(), gone()],
    });
    // 한 페이지에 묶음 둘(서버가 limit을 정한 것처럼)
    api.on("GET /me/diary", (call, a) => {
      const all = a.seasons.map((s) => a.diarySeason(s));
      const cursor = call.query.get("cursor");
      if (cursor === null)
        return {
          status: 200,
          body: { seasons: all.slice(0, 2), next_cursor: "c-2" },
        };
      if (cursor === "c-2")
        return {
          status: 200,
          body: { seasons: all.slice(2, 4), next_cursor: null },
        };
      return { status: 400, body: { error: "invalid_cursor" } };
    });
    await page.goto(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    await scrollUntilVisible(page, deletedHead(page));
    await expandAll(page);
    await expect(cover(page, T_BOOK)).toHaveCount(1);
    await expect(cover(page, T_GONE)).toHaveCount(1);
    const calls = api.callsTo("GET /me/diary");
    expect(calls.map((c) => c.query.get("cursor"))).toEqual([null, "c-2"]);
    // 뒤 페이지 시즌 줄은 앞 페이지 줄 뒤, 지운 시즌은 맨 끝
    await expectReadingOrder(page, [T_YEAR_END, T_SOLO, T_BOOK, T_GONE]);
  });

  test("next_page_network_drop_keeps_shown_rows_shows_toast_and_retry_brings_the_next_rows", async ({
    page,
  }) => {
    // 본 뒤 끊김: 화면 그대로 + 토스트 "연결이 끊겼어요." + 다시 받는 길(요구사항 "빈 상태·로딩·오류", 시안 2-7, QA 12-11)
    const api = await installApi(page, {
      seasons: [yearEnd(), solo(), book(), gone()],
    });
    let dropped = false;
    let released = false;
    api.on("GET /me/diary", (call, a) => {
      const all = a.seasons.map((s) => a.diarySeason(s));
      const cursor = call.query.get("cursor");
      if (cursor === null)
        return {
          status: 200,
          body: { seasons: all.slice(0, 2), next_cursor: "c-2" },
        };
      // 끊긴 뒤에는 테스트가 다시 받는 길을 누를 때까지 계속 끊는다(저절로 다시 받아도 결과가 같다)
      if (!released) {
        dropped = true;
        return { status: 0, abort: true };
      }
      return {
        status: 200,
        body: { seasons: all.slice(2, 4), next_cursor: null },
      };
    });
    await page.goto(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    // 다음 페이지 요청이 나갈 때까지 내린다. 끊기기 전에만 "더 보기"·"더 불러오기"를 누른다(scrollUntilVisible은 쓰지 않는다)
    const status = page
      .getByRole("status")
      .filter({ hasText: exactly(DROPPED) });
    for (let i = 0; i < 12 && !dropped; i += 1) {
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight),
      );
      await page.mouse.wheel(0, 4000);
      const more = page.getByRole("button", { name: /^더 (보기|불러오기)$/ });
      if (
        !dropped &&
        (await more.count()) > 0 &&
        (await more.first().isVisible())
      )
        await more.first().click();
      await page.waitForTimeout(300);
    }
    expect(dropped, "다음 페이지 요청").toBe(true);
    await expect(status.first(), `토스트 "${DROPPED}"`).toBeVisible();
    // 토스트는 잠깐만 떠 있으니 기다리지 않고 바로 본다: 이미 보인 줄은 그대로, 화면 전체 실패가 아니다
    expect(await cover(page, T_YEAR_END).count()).toBe(1);
    expect(await cover(page, T_SOLO).count()).toBe(1);
    expect(
      await page.getByRole("button", { name: TRY_AGAIN, exact: true }).count(),
    ).toBe(0);
    expect(await cover(page, T_BOOK).count()).toBe(0);
    released = true;
    await page
      .getByRole("button", { name: /^\s*(다시 시도|더 불러오기)\s*$/ })
      .first()
      .click();
    await expect(cover(page, T_BOOK)).toHaveCount(1);
    await scrollUntilVisible(page, deletedHead(page));
    await expandAll(page);
    await expect(cover(page, T_GONE)).toHaveCount(1);
    await expect(cover(page, T_YEAR_END)).toHaveCount(1);
    const cursors = api
      .callsTo("GET /me/diary")
      .map((c) => c.query.get("cursor"));
    expect(cursors.filter((c) => c === "c-2").length).toBeGreaterThanOrEqual(2);
  });

  test("a_season_that_comes_again_on_the_next_page_is_shown_once", async ({
    page,
  }) => {
    const api = await installApi(page, {
      seasons: [yearEnd(), solo(), book()],
    });
    // 이어 받는 사이 공개일이 바뀌어 같은 시즌이 한 번 더 온다(diary 계약 "예외(db-reviewer 12-11)")
    api.on("GET /me/diary", (call, a) => {
      const [ye, so, bo] = a.seasons.map((s) => a.diarySeason(s)) as [
        DiarySeason,
        DiarySeason,
        DiarySeason,
      ];
      if (call.query.get("cursor") === null)
        return { status: 200, body: { seasons: [ye, so], next_cursor: "c-2" } };
      return { status: 200, body: { seasons: [so, bo], next_cursor: null } };
    });
    await page.goto(DIARY_PATH);
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    await scrollUntilVisible(page, cover(page, T_BOOK));
    await expect(cover(page, T_BOOK)).toHaveCount(1);
    await expect(cover(page, T_SOLO)).toHaveCount(1);
    await expect(cover(page, T_YEAR_END)).toHaveCount(1);
    // 그 시즌 안 화면에도 답이 한 번씩
    await enterSeason(page, api, T_SOLO);
    await expect(diaryAnswer(page, QS1)).toHaveCount(1);
    await expect(diaryAnswer(page, QS2)).toHaveCount(1);
  });
});
