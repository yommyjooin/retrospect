// 다이어리 목록: 불러오는 중, 처음 불러오기 실패("다시 시도하기"), 빈 상태 한 줄, 시즌 묶음(서버 순서, 지운 시즌 맨 아래),
// 묶음 머리(시즌 이름, "지운 시즌" 꼬리표), 다이어리 답(질문·본문 세 줄 뒤 "더 읽기"·날짜·"나만 보는 답", 혼자 시즌은 표시 없음),
// next_cursor 이어 받기와 시즌 id 겹침 없애기.
// 명세: contracts/diary.md(GET /me/diary, 순서, 페이지 나누기 "예외(db-reviewer 12-11)": 화면은 시즌 id로 겹친 묶음을 없앤다),
// requirements/diary.md "화면 순서" 1–6·"빈 상태·로딩·오류", design/current/diary-more.md 2-1–2-6·3-1·3-5·3-7·"상태별 규칙"·"문구",
// flows 11절 "다이어리", Q0-169g(혼자 시즌에서 나만 보는 상태로 남은 답은 표시 없이).
import { expect, test } from "@playwright/test";
import { installApi, type DiarySeason } from "./fake-api";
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
  LONG_BODY,
  LONG_TAIL,
  PRIVATE_TAG,
  Q1,
  Q2,
  Q3,
  QB1,
  QB2,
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
  diaryAnswer,
  diaryHeading,
  docTop,
  exactly,
  gone,
  nonTabControls,
  openDiary,
  scrollUntilVisible,
  seasonTitle,
  solo,
  visibleText,
  yearEnd,
} from "./helpers";

/** 본 뒤 끊김 토스트(시안 2-7, 임시) */
const DROPPED = "연결이 끊겼어요.";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("loading, failure, empty", () => {
  test("shows_loading_line_while_the_diary_is_on_its_way", async ({ page }) => {
    const api = await installApi(page, { seasons: [yearEnd()] });
    api.on("GET /me/diary", (call, a) => ({
      ...a.defaultReply(call),
      delayMs: 2000,
    }));
    await page.goto(DIARY_PATH);
    await expect(page.getByText(exactly(LOADING)).first()).toBeVisible();
    await expect(diaryAnswer(page, Q1)).toBeVisible({ timeout: 10_000 });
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
    await expect(page.getByRole("article")).toHaveCount(0);
    await page.getByRole("button", { name: TRY_AGAIN, exact: true }).click();
    await expect(diaryAnswer(page, Q1)).toContainText(B1);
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
    await expect(diaryAnswer(page, Q1)).toBeVisible();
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

test.describe("season bundles", () => {
  test("bundles_follow_server_order_with_the_deleted_season_bundle_last", async ({
    page,
  }) => {
    // 가짜 서버는 계약 순서로 준다: 연말(12/25) → 혼자(12/20) → 독서(11/30) → 지운 시즌
    await openDiary(page, { seasons: [gone(), book(), solo(), yearEnd()] });
    const order = [T_YEAR_END, T_SOLO, T_BOOK, T_GONE];
    const tops: number[] = [];
    for (const t of order) {
      await expect(seasonTitle(page, t)).toHaveCount(1);
      tops.push(await docTop(seasonTitle(page, t)));
    }
    for (let i = 1; i < tops.length; i += 1)
      expect(tops[i]).toBeGreaterThan(tops[i - 1] ?? 0);
  });

  test("each_answer_sits_under_its_own_season_head_in_server_order", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd(), solo(), book()] });
    const heads = [T_YEAR_END, T_SOLO, T_BOOK];
    const groups = [
      [Q1, Q2, Q3],
      [QS1, QS2],
      [QB1, QB2, QB3],
    ];
    const headTops = [];
    for (const t of heads) headTops.push(await docTop(seasonTitle(page, t)));
    for (const [g, qs] of groups.entries()) {
      let prev = headTops[g] ?? 0;
      for (const q of qs) {
        const y = await docTop(diaryAnswer(page, q));
        expect(y, `${q}는 앞 답 아래`).toBeGreaterThan(prev);
        const nextHead = headTops[g + 1];
        if (nextHead !== undefined)
          expect(y, `${q}는 다음 묶음 머리 위`).toBeLessThan(nextHead);
        prev = y;
      }
    }
  });

  test("deleted_season_head_has_the_deleted_season_tag_and_other_heads_do_not", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd(), gone()] });
    const tag = page.getByText(DELETED_TAG, { exact: true });
    await expect(tag).toHaveCount(1);
    const tagTop = await docTop(tag);
    // 꼬리표는 지운 시즌 머리 곁(이름보다 아래 답 위), 다른 묶음 머리에는 없다
    expect(tagTop).toBeGreaterThan(
      (await docTop(seasonTitle(page, T_YEAR_END))) + 1,
    );
    expect(tagTop).toBeGreaterThanOrEqual(
      (await docTop(seasonTitle(page, T_GONE))) - 40,
    );
    expect(tagTop).toBeLessThan(await docTop(diaryAnswer(page, QG1)));
    await expect(diaryAnswer(page, QG1)).toContainText(BG1);
  });

  test("season_head_shows_the_season_name_in_full", async ({ page }) => {
    const longTitle =
      "우리 동네 책방 사람들과 함께하는 아주 긴 이름의 겨울 시즌";
    await openDiary(page, { seasons: [{ ...yearEnd(), title: longTitle }] });
    await expect(seasonTitle(page, longTitle)).toBeVisible();
  });
});

test.describe("diary answer", () => {
  test("answer_shows_question_and_body", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    const a = diaryAnswer(page, Q1);
    await expect(a).toContainText(Q1);
    await expect(a).toContainText(B1);
    await expect(diaryAnswer(page, Q2)).toContainText(B2);
    await expect(diaryAnswer(page, Q3)).toContainText(B3);
  });

  test("long_body_is_cut_after_three_lines_with_read_more_that_opens_it_in_place", async ({
    page,
  }) => {
    await openDiary(page, {
      seasons: [
        yearEnd([
          { question: Q1, body: LONG_BODY },
          { question: Q2, body: B2 },
        ]),
      ],
    });
    const a = diaryAnswer(page, Q1);
    const more = buttonOrLink(a, READ_MORE);
    await expect(more).toBeVisible();
    // 세 줄 뒤는 보이지 않는다: 본문 끝 문장이 잘려 있다
    const tail = a.getByText(LONG_TAIL, { exact: false });
    const clipped = await tail.evaluate((el) => {
      // 본문 요소부터 다이어리 답(article)까지 올라가며 잘린(넘친) 요소가 있는지 본다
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
    expect(clipped, "긴 본문은 세 줄 뒤가 잘린다").toBe(true);
    await more.click();
    await expect(buttonOrLink(a, READ_MORE)).toHaveCount(0);
    await expect(tail).toBeVisible();
    // 그 자리에서 펼친다(다른 화면으로 가지 않는다)
    expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
  });

  test("short_body_has_no_read_more", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    await expect(buttonOrLink(diaryAnswer(page, Q2), READ_MORE)).toHaveCount(0);
  });

  test("date_is_month_and_day_in_seoul_for_this_year_and_full_for_another_year", async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd(), gone()] });
    // 2026-12-08T16:30Z = 서울 12월 9일
    const thisYear = await diaryAnswer(page, Q1).innerText();
    expect(thisYear).toContain("12월 9일");
    expect(thisYear).not.toContain("12월 8일");
    expect(thisYear).not.toMatch(/2026\s*년/);
    const otherYear = await diaryAnswer(page, QG1).innerText();
    expect(otherYear).toContain("2025년 11월 20일");
  });

  test("every_answer_shows_a_date", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd(), book()] });
    for (const q of [Q1, Q2, Q3, QB1, QB3]) {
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
    const api = await openDiary(page, { seasons: [yearEnd(), book()] });
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await page.waitForTimeout(800);
    expect(api.callsTo("GET /me/diary")).toHaveLength(1);
  });

  test("next_cursor_brings_the_next_bundles_with_that_cursor", async ({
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
    await expect(diaryAnswer(page, Q1)).toBeVisible();
    await scrollUntilVisible(page, seasonTitle(page, T_GONE));
    await expect(seasonTitle(page, T_BOOK)).toHaveCount(1);
    await expect(seasonTitle(page, T_GONE)).toHaveCount(1);
    await expect(diaryAnswer(page, QB1)).toContainText(BB1);
    const calls = api.callsTo("GET /me/diary");
    expect(calls.map((c) => c.query.get("cursor"))).toEqual([null, "c-2"]);
    // 뒤 페이지 묶음은 앞 페이지 묶음 아래, 지운 시즌은 맨 아래
    expect(await docTop(seasonTitle(page, T_BOOK))).toBeGreaterThan(
      await docTop(seasonTitle(page, T_SOLO)),
    );
    expect(await docTop(seasonTitle(page, T_GONE))).toBeGreaterThan(
      await docTop(seasonTitle(page, T_BOOK)),
    );
  });

  test("next_page_network_drop_keeps_shown_bundles_shows_toast_and_retry_brings_the_next_bundles", async ({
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
    await expect(diaryAnswer(page, Q1)).toBeVisible();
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
    // 토스트는 잠깐만 떠 있으니 기다리지 않고 바로 본다: 이미 보인 묶음은 그대로, 화면 전체 실패가 아니다
    expect(await diaryAnswer(page, Q1).count()).toBe(1);
    expect(await diaryAnswer(page, QS1).count()).toBe(1);
    expect(
      await page.getByRole("button", { name: TRY_AGAIN, exact: true }).count(),
    ).toBe(0);
    expect(await seasonTitle(page, T_BOOK).count()).toBe(0);
    released = true;
    await page
      .getByRole("button", { name: /^\s*(다시 시도|더 불러오기)\s*$/ })
      .first()
      .click();
    await expect(seasonTitle(page, T_BOOK)).toHaveCount(1);
    await expect(diaryAnswer(page, QB1)).toContainText(BB1);
    await scrollUntilVisible(page, seasonTitle(page, T_GONE));
    await expect(seasonTitle(page, T_GONE)).toHaveCount(1);
    await expect(seasonTitle(page, T_YEAR_END)).toHaveCount(1);
    const cursors = api
      .callsTo("GET /me/diary")
      .map((c) => c.query.get("cursor"));
    expect(cursors.filter((c) => c === "c-2").length).toBeGreaterThanOrEqual(2);
  });

  test("a_bundle_that_comes_again_on_the_next_page_is_shown_once", async ({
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
    await expect(diaryAnswer(page, Q1)).toBeVisible();
    await scrollUntilVisible(page, seasonTitle(page, T_BOOK));
    await expect(seasonTitle(page, T_BOOK)).toHaveCount(1);
    await expect(seasonTitle(page, T_SOLO)).toHaveCount(1);
    await expect(diaryAnswer(page, QS1)).toHaveCount(1);
    await expect(diaryAnswer(page, QS2)).toHaveCount(1);
    await expect(seasonTitle(page, T_YEAR_END)).toHaveCount(1);
  });
});
