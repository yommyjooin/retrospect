// 시즌 목록 화면 = 책장(#480 안 A): 시즌 줄(표지)에 보이는 것(이름, 공개일 한 줄, 꼬리표, 답 개수 없음), 해 머리(공개일의 해, 서울 기준,
// 최근 두 해만 펼침, 나머지 해와 "지운 시즌"은 접힘, 시즌 수 없음, 더 불러온 시즌도 제 해 머리로), 긴 제목(표지 3줄, 높이 같음,
// 이름은 전체, 시즌 안 머리는 자르지 않음), 표지 색(그 시즌의 색 테마 = 지금 모두 같은 색, Q11-480e A).
// 명세: docs/design/flows/11-azit-diary.md "다이어리 두 단계"(시즌 목록 화면 표)·"책장 보강"(1, 1b, 2, 4 "표지 색")·❓ 정함 표
// (Q11-480a A 개수 없음, Q11-480e A), design/current/diary-1216.md "2차"(1 연도, 2 긴 제목, 4 표지 색)·접근성,
// docs/design/flows/00-common-states.md 0-16(날짜: 해가 다르면 연도), contracts/diary.md(reveal_at, 순서, 페이지 나누기).
// 한마디 점(Q11-480b, 1a)은 #481 계약 뒤라 보지 않는다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import fc from "fast-check";
import { installApi, type SeedSeason } from "./fake-api";
import {
  CLOSED_TAG,
  DELETED_TAG,
  DIARY_PATH,
  T_GONE,
  cover,
  deletedHead,
  diaryHeading,
  enterSeason,
  escapeRe,
  expandAll,
  gone,
  openDiaryList,
  scrollUntilVisible,
  yearEnd,
  yearHead,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 한 시즌, 한 답 */
const season = (
  title: string,
  revealAt: string,
  extra: Partial<SeedSeason> = {},
): SeedSeason => ({
  title,
  revealAt,
  answers: [{ question: `${title}에서 떠올린 장면은?`, body: "창가의 귤" }],
  ...extra,
});

/** 날짜 글("2025년 12월 25일", "12월 25일") */
const DAY_RE = /(\d{4}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일/g;

/** 시즌 줄의 보이는 글에서 시즌 이름과 날짜를 뺀 나머지 */
async function rowTextWithoutNameAndDays(
  row: Locator,
  title: string,
): Promise<string> {
  const text = await row.innerText();
  return text.replace(new RegExp(escapeRe(title), "g"), "").replace(DAY_RE, "");
}

/** 머리가 펼쳐졌는가(aria-expanded, diary-1216.md 2차 1) */
const expanded = (head: Locator) => head.getAttribute("aria-expanded");

test.describe("what a season row shows", () => {
  test("season_row_shows_name_and_reveal_day_and_no_answer_count", async ({
    page,
  }) => {
    // Q11-480a A(12-16 대표): 답 개수를 보이지 않는다. 답이 많은 시즌과 하나인 시즌이 같은 정보다
    const many = {
      ...season("답이 많은 겨울 모임", "2026-12-25T19:00:00+09:00"),
      answers: Array.from({ length: 7 }, (_, i) => ({
        question: `겨울 질문 ${"가나다라마바사"[i] ?? ""}`,
        body: "창가의 귤",
      })),
    };
    const one = season("답이 하나인 가을 모임", "2026-11-30T19:00:00+09:00");
    await openDiaryList(page, { seasons: [many, one] });
    await expect(cover(page, many.title)).toContainText("12월 25일");
    await expect(cover(page, one.title)).toContainText("11월 30일");
    for (const s of [many, one]) {
      const rest = await rowTextWithoutNameAndDays(
        cover(page, s.title),
        s.title,
      );
      expect(rest, `${s.title}: 이름·날짜 말고 숫자 없음`).not.toMatch(/\d/);
      expect(rest).not.toMatch(/개|답\s*\d/);
    }
  });

  test("season_row_of_another_year_shows_the_year_in_the_reveal_day", async ({
    page,
  }) => {
    // 0-16 날짜 규칙: 해가 다르면 연도(flows 11절 시즌 목록 화면 "공개일 한 줄")
    const last = season("작년 연말 모임", "2025-12-25T19:00:00+09:00");
    const now = season("올해 연말 모임", "2026-12-25T19:00:00+09:00");
    await openDiaryList(page, { seasons: [now, last] });
    await expect(cover(page, last.title)).toContainText("2025년 12월 25일");
    const thisYear = await cover(page, now.title).innerText();
    expect(thisYear).toContain("12월 25일");
    expect(thisYear).not.toMatch(/2026\s*년/);
  });

  test("closed_row_has_the_closed_tag_and_an_open_row_has_no_tag", async ({
    page,
  }) => {
    const closed = season("닫힌 뜨개 모임", "2026-12-24T19:00:00+09:00", {
      closed: true,
    });
    const open = season("열린 연말 모임", "2026-12-25T19:00:00+09:00");
    await openDiaryList(page, { seasons: [open, closed] });
    await expect(
      cover(page, closed.title).getByText(CLOSED_TAG, { exact: true }),
    ).toBeVisible();
    for (const tag of [CLOSED_TAG, DELETED_TAG])
      await expect(
        cover(page, open.title).getByText(tag, { exact: true }),
      ).toHaveCount(0);
  });

  test("no_season_row_shows_numbers_other_than_its_name_and_reveal_day_for_any_list", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const api = await installApi(page, { seasons: [] });
    const arb = fc.array(
      fc.record({
        answers: fc.integer({ min: 1, max: 8 }),
        privateCount: fc.integer({ min: 0, max: 3 }),
        revealed: fc.boolean(),
        closed: fc.boolean(),
        solo: fc.boolean(),
      }),
      { minLength: 1, maxLength: 4 },
    );
    await fc.assert(
      fc.asyncProperty(arb, async (list) => {
        const seeds: SeedSeason[] = list.map((s, i) => {
          const title = `숲속 시즌 ${"가나다라"[i] ?? ""}`;
          return {
            title,
            revealAt: s.revealed
              ? `2026-11-${String(20 + i).padStart(2, "0")}T19:00:00+09:00`
              : `2026-12-${String(20 + i).padStart(2, "0")}T19:00:00+09:00`,
            closed: s.closed,
            solo: s.solo,
            answers: Array.from({ length: s.answers }, (_, j) => ({
              question: `${title} 질문 ${"가나다라마바사아"[j] ?? ""}`,
              body: "창가의 귤",
              private: j < s.privateCount,
            })),
          };
        });
        api.setSeasons(seeds);
        await page.goto(DIARY_PATH);
        await expect(diaryHeading(page)).toBeVisible();
        for (const s of seeds) {
          await expect(cover(page, s.title)).toBeVisible();
          const rest = await rowTextWithoutNameAndDays(
            cover(page, s.title),
            s.title,
          );
          expect(rest, s.title).not.toMatch(/\d/);
        }
      }),
      { numRuns: 5 },
    );
  });
});

test.describe("year heads", () => {
  /** 2026·2025·2024·2023년 시즌 하나씩 + 지운 시즌(2026-05 공개) */
  const years = () => [
    season("이천이십육 연말", "2026-12-25T19:00:00+09:00"),
    season("이천이십오 연말", "2025-12-25T19:00:00+09:00"),
    season("이천이십사 여름", "2024-07-01T19:00:00+09:00"),
    season("이천이십삼 봄", "2023-04-01T19:00:00+09:00"),
    gone(),
  ];

  test("only_the_two_most_recent_years_are_open_at_first_and_other_years_and_deleted_seasons_are_folded", async ({
    page,
  }) => {
    await openDiaryList(page, { seasons: years() });
    for (const y of [2026, 2025]) {
      await expect(yearHead(page, y), `${y}`).toBeVisible();
      expect(await expanded(yearHead(page, y)), `${y} 펼침`).toBe("true");
    }
    await expect(cover(page, "이천이십육 연말")).toBeVisible();
    await expect(cover(page, "이천이십오 연말")).toBeVisible();
    for (const y of [2024, 2023]) {
      await expect(yearHead(page, y), `${y}`).toBeVisible();
      expect(await expanded(yearHead(page, y)), `${y} 접힘`).toBe("false");
    }
    await expect(cover(page, "이천이십사 여름")).toBeHidden();
    await expect(cover(page, "이천이십삼 봄")).toBeHidden();
    await expect(deletedHead(page)).toBeVisible();
    expect(await expanded(deletedHead(page))).toBe("false");
    await expect(cover(page, T_GONE)).toBeHidden();
  });

  test("pressing_a_folded_year_head_opens_it_in_place", async ({ page }) => {
    await openDiaryList(page, { seasons: years() });
    await yearHead(page, 2024).click();
    expect(await expanded(yearHead(page, 2024))).toBe("true");
    await expect(cover(page, "이천이십사 여름")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(DIARY_PATH);
    await deletedHead(page).click();
    await expect(cover(page, T_GONE)).toBeVisible();
    // 다시 누르면 접힌다
    await yearHead(page, 2024).click();
    expect(await expanded(yearHead(page, 2024))).toBe("false");
    await expect(cover(page, "이천이십사 여름")).toBeHidden();
  });

  test("year_heads_go_from_the_latest_year_down_with_the_deleted_seasons_head_last", async ({
    page,
  }) => {
    await openDiaryList(page, { seasons: years() });
    const tops = [];
    for (const h of [
      yearHead(page, 2026),
      yearHead(page, 2025),
      yearHead(page, 2024),
      yearHead(page, 2023),
      deletedHead(page),
    ]) {
      await expect(h).toHaveCount(1);
      tops.push(
        await h.evaluate((el) => el.getBoundingClientRect().top + scrollY),
      );
    }
    for (let i = 1; i < tops.length; i += 1)
      expect(tops[i]).toBeGreaterThan(tops[i - 1] ?? 0);
  });

  test("a_year_head_shows_no_season_count", async ({ page }) => {
    // flows 11절 "책장 보강" 1: 해 머리에 시즌 수를 쓰지 않는다
    await openDiaryList(page, {
      seasons: [
        season("올해 하나", "2026-12-25T19:00:00+09:00"),
        season("올해 둘", "2026-11-30T19:00:00+09:00"),
        season("올해 셋", "2026-10-30T19:00:00+09:00"),
        season("작년 하나", "2025-12-25T19:00:00+09:00"),
        gone(),
      ],
    });
    for (const [h, y] of [
      [yearHead(page, 2026), "2026"],
      [yearHead(page, 2025), "2025"],
      [deletedHead(page), ""],
    ] as const) {
      const text = (await h.innerText()).replace(y, "");
      expect(text, `머리 "${y || "지운 시즌"}"`).not.toMatch(/\d/);
      const name = ((await h.getAttribute("aria-label")) ?? "").replace(y, "");
      expect(name).not.toMatch(/\d/);
    }
  });

  test("a_season_belongs_to_the_year_of_its_reveal_day_and_a_deleted_season_only_to_the_deleted_head", async ({
    page,
  }) => {
    // 지운 시즌(공개일 2026-05)은 2026 머리 안에 있지 않다: 2026이 펼쳐져도 처음에는 보이지 않는다
    await openDiaryList(page, {
      seasons: [season("올해 연말", "2026-12-25T19:00:00+09:00"), gone()],
    });
    expect(await expanded(yearHead(page, 2026))).toBe("true");
    await expect(cover(page, "올해 연말")).toBeVisible();
    await expect(cover(page, T_GONE)).toBeHidden();
    await deletedHead(page).click();
    await expect(cover(page, T_GONE)).toBeVisible();
    expect(
      await cover(page, T_GONE).evaluate(
        (el) => el.getBoundingClientRect().top + scrollY,
      ),
    ).toBeGreaterThan(
      await deletedHead(page).evaluate(
        (el) => el.getBoundingClientRect().top + scrollY,
      ),
    );
  });

  test("more_loaded_seasons_go_under_their_own_year_heads_and_a_new_old_year_stays_folded", async ({
    page,
  }) => {
    // flows 11절 "책장 보강" 1b: 받은 시즌은 제 해 머리 안. 처음 나타난 해 머리는 "최근 두 해"가 아니면 접힌 채
    const base = Date.parse("2026-12-20T19:00:00+09:00");
    const recent = Array.from({ length: 21 }, (_, k) =>
      season(
        `올해 모임 ${String(k + 1).padStart(2, "0")}호`,
        new Date(base - k * 86_400_000).toISOString(),
      ),
    );
    const api = await installApi(page, {
      seasons: [
        ...recent,
        season("작년 모임", "2025-06-01T19:00:00+09:00"),
        season("재작년 모임", "2024-06-01T19:00:00+09:00"),
      ],
    });
    await page.goto(DIARY_PATH);
    await expect(cover(page, "올해 모임 01호")).toBeVisible();
    await scrollUntilVisible(page, yearHead(page, 2024));
    await expect(yearHead(page, 2024)).toHaveCount(1);
    // 받은 차례: 20개(2026) → 다음 페이지 3개(2026·2025·2024)
    expect(api.callsTo("GET /me/diary").length).toBeGreaterThanOrEqual(2);
    await expect(yearHead(page, 2026)).toHaveCount(1);
    await expect(yearHead(page, 2025)).toHaveCount(1);
    expect(await expanded(yearHead(page, 2025))).toBe("true");
    await expect(cover(page, "작년 모임")).toBeVisible();
    expect(await expanded(yearHead(page, 2024))).toBe("false");
    await expect(cover(page, "재작년 모임")).toBeHidden();
    // 다음 페이지에 온 2026년 시즌은 2026 머리 안(2025 머리 위)
    const y2025 = await yearHead(page, 2025).evaluate(
      (el) => el.getBoundingClientRect().top + scrollY,
    );
    const lastOf2026 = await cover(page, "올해 모임 21호").evaluate(
      (el) => el.getBoundingClientRect().top + scrollY,
    );
    expect(lastOf2026).toBeLessThan(y2025);
  });
});

test.describe("year of the reveal day is counted in Seoul", () => {
  test.use({ timezoneId: "America/New_York", locale: "ko-KR" });

  test("a_season_revealed_just_after_seoul_new_year_belongs_to_the_new_year_head", async ({
    page,
  }) => {
    // flows 11절 "책장 보강" 1: 해는 공개일의 해(Asia/Seoul). 서울 2026-01-01 00:30 = UTC·뉴욕 2025-12-31
    const newYear = season("새해 첫 모임", "2026-01-01T00:30:00+09:00");
    const lastYear = season("작년 여름 모임", "2025-06-01T19:00:00+09:00");
    const older = season("재작년 모임", "2024-06-01T19:00:00+09:00");
    await openDiaryList(page, { seasons: [newYear, lastYear, older] });
    await expect(yearHead(page, 2026)).toHaveCount(1);
    expect(await expanded(yearHead(page, 2026))).toBe("true");
    await expect(cover(page, newYear.title)).toBeVisible();
    // 2026 머리 아래, 2025 머리 위
    const top = (l: Locator) =>
      l.evaluate((el) => el.getBoundingClientRect().top + scrollY);
    expect(await top(cover(page, newYear.title))).toBeGreaterThan(
      await top(yearHead(page, 2026)),
    );
    expect(await top(cover(page, newYear.title))).toBeLessThan(
      await top(yearHead(page, 2025)),
    );
    expect(await expanded(yearHead(page, 2024))).toBe("false");
  });
});

/** 표지의 이름 글이 잘렸는가(표지 링크 안에서 넘친 요소가 자른다) */
async function nameIsClipped(row: Locator, title: string): Promise<boolean> {
  return row.evaluate((link, t) => {
    const leaf = Array.from(link.querySelectorAll("*")).find(
      (el) => el.textContent?.trim() === t,
    ) as HTMLElement | undefined;
    if (!leaf) return false;
    for (let n: HTMLElement | null = leaf; n; n = n.parentElement) {
      if (
        n.scrollHeight > n.clientHeight + 1 &&
        getComputedStyle(n).overflow !== "visible"
      )
        return true;
      if (n === link) break;
    }
    return false;
  }, title);
}

test.describe("long names", () => {
  /** 계약 최대 40자 시즌 이름 */
  const LONG =
    "우리 동네 책방 사람들과 함께하는 아주 긴 이름의 겨울 시즌 모임 이야기";

  test("long_name_is_cut_on_the_row_which_keeps_the_same_height_and_the_full_name_is_its_name", async ({
    page,
  }) => {
    expect([...LONG].length).toBeLessThanOrEqual(40);
    // flows 11절 "책장 보강" 2: 표지는 3줄까지. diary-1216.md 2차 2: 표지 높이는 제목 길이와 상관없이 같다, 스크린리더 이름은 전체 제목
    const short = season("짧은 모임", "2026-12-24T19:00:00+09:00");
    const long = season(LONG, "2026-12-25T19:00:00+09:00");
    await openDiaryList(page, { seasons: [long, short] });
    const longRow = page.getByRole("link", {
      name: new RegExp(escapeRe(LONG)),
    });
    await expect(longRow).toHaveCount(1);
    await expect(longRow).toBeVisible();
    expect(await nameIsClipped(longRow, LONG), "긴 이름은 잘린다").toBe(true);
    expect(
      await nameIsClipped(cover(page, short.title), short.title),
      "짧은 이름은 잘리지 않는다",
    ).toBe(false);
    const a = await longRow.boundingBox();
    const b = await cover(page, short.title).boundingBox();
    expect(
      a && b && Math.abs(a.height - b.height),
      "표지 높이",
    ).toBeLessThanOrEqual(1);
  });

  test("long_name_is_shown_whole_on_the_season_page_head", async ({ page }) => {
    const long = season(LONG, "2026-12-25T19:00:00+09:00");
    const api = await openDiaryList(page, { seasons: [long] });
    await enterSeason(page, api, LONG);
    // 시즌 안 머리는 자르지 않는다(← 줄의 한 줄 제목은 잘려도 된다)
    const whole = await page
      .getByText(LONG, { exact: true })
      .evaluateAll((els) =>
        els.some((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          for (
            let n: HTMLElement | null = el as HTMLElement;
            n;
            n = n.parentElement
          ) {
            if (
              n.scrollHeight > n.clientHeight + 1 &&
              getComputedStyle(n).overflow !== "visible" &&
              n !== document.documentElement &&
              n !== document.body
            )
              return false;
            if (
              n.scrollWidth > n.clientWidth + 1 &&
              getComputedStyle(n).overflow !== "visible" &&
              n !== document.documentElement &&
              n !== document.body
            )
              return false;
          }
          return true;
        }),
      );
    expect(whole, "머리에 전체 이름이 잘리지 않고 보인다").toBe(true);
  });
});

/** 표지 안의 바탕색 모음(투명 빼고, 정렬) */
async function coverColors(page: Page, title: string): Promise<string[]> {
  return cover(page, title).evaluate((link) => {
    const set = new Set<string>();
    for (const el of [link, ...Array.from(link.querySelectorAll("*"))]) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const bg = getComputedStyle(el).backgroundColor;
      if (bg && bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg))
        set.add(bg);
    }
    return [...set].sort();
  });
}

test.describe("cover color", () => {
  test("every_cover_of_the_same_state_has_the_same_colors_whatever_the_season", async ({
    page,
  }) => {
    // Q11-480e A(12-16 대표): 12/25 표지 색 = 그 시즌의 색 테마. 지금 모든 시즌의 색 테마는 같다(남색).
    // 화면이 시즌 id·차례로 색을 고르지 않는다(diary-1216.md 2차 4 "오브제나 목록 순서로 색을 정하지 않는다")
    const seeds = [
      season("첫째 겨울 모임", "2026-12-25T19:00:00+09:00"),
      season("둘째 겨울 모임", "2026-12-24T19:00:00+09:00"),
      season("셋째 겨울 모임", "2026-12-23T19:00:00+09:00"),
      season("넷째 겨울 모임", "2026-12-22T19:00:00+09:00"),
    ];
    await openDiaryList(page, { seasons: seeds });
    const first = await coverColors(page, seeds[0]?.title ?? "");
    expect(first.length, "표지 바탕색").toBeGreaterThan(0);
    for (const s of seeds.slice(1))
      expect(await coverColors(page, s.title), s.title).toEqual(first);
  });

  test("covers_after_reveal_share_one_color_set_too", async ({ page }) => {
    const seeds = [
      season("첫째 가을 모임", "2026-11-30T19:00:00+09:00"),
      season("둘째 가을 모임", "2026-11-29T19:00:00+09:00"),
      season("셋째 가을 모임", "2026-11-28T19:00:00+09:00"),
    ];
    await openDiaryList(page, { seasons: [yearEnd(), ...seeds] });
    const first = await coverColors(page, seeds[0]?.title ?? "");
    for (const s of seeds.slice(1))
      expect(await coverColors(page, s.title), s.title).toEqual(first);
  });
});

test.describe("deleted seasons head", () => {
  test("opening_the_deleted_seasons_head_shows_its_rows_with_the_deleted_tag", async ({
    page,
  }) => {
    await openDiaryList(page, { seasons: [yearEnd(), gone()] });
    await expandAll(page);
    await expect(
      cover(page, T_GONE).getByText(DELETED_TAG, { exact: true }),
    ).toBeVisible();
  });
});
