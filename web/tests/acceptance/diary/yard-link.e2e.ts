// 다이어리 시즌 안 화면에서 그 시즌 마당으로 가는 길(#544, 12-17 대표 "다이어리에서 마당으로 가는 링크 추가해줘.").
// 명세: contracts/diary.md "초대 코드 (#544)"(DiarySeason.invite_code: 지운 시즌 null, 그 밖에 "XXXX-XXXX"),
// docs/design/flows/11-azit-diary.md "다이어리에서 마당으로 가는 길 (12-17 #544)"(분기표: invite_code가 문자열이면 길, null이면 길 없음,
// 화면은 is_solo·revealed·is_closed로 거르지 않음, 시즌 줄에는 길 없음), design/current/diary-1216.md "3차 (12/17, #544)"
// (시즌 이름 아래 공개일 줄 맨 오른쪽 글자 링크(12-17 대표 결정으로 머리 줄에서 옮김), <a href>, href = /i/{invite_code}, 새 창 없음, 높이 48px, 지운 시즌은 흐린 길·빈 자리 없음),
// docs/content/diary-to-madang-copy.md(보이는 글자 "마당 보기", 화면 읽기 이름 "{시즌 이름} 마당 보기").
// 대표 질문 Q11-544a·b·c(남의 아지트, 지운 뒤 누름, 마당 ←)는 답 전이라 여기서 보지 않는다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import fc from "fast-check";
import {
  installApi,
  normalizeInviteCode,
  type FakeApi,
  type SeedSeason,
} from "./fake-api";
import {
  DIARY_PATH,
  QB1,
  T_BOOK,
  T_GONE,
  T_SOLO,
  T_YEAR_END,
  backArrow,
  book,
  cover,
  diaryAnswer,
  diaryHeading,
  enterSeason,
  expandAll,
  gone,
  openDiary,
  openDiaryList,
  seasonPathOf,
  solo,
  yearEnd,
} from "./helpers";
import { expectReallyVisible } from "../visible";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 보이는 글자(문구 3절). 끝의 "›"는 aria-hidden으로 붙을 수 있다(diary-1216.md 3차 "글자") */
const YARD_TEXT = "마당 보기";
const YARD_TEXT_ONLY = /^\s*마당 보기\s*›?\s*$/;
/** 화면 읽기 이름(문구 3절): "{시즌 이름} 마당 보기" */
const yardName = (title: string) => `${title} ${YARD_TEXT}`;

/** 그 시즌의 마당 길: 이름이 정확히 "{시즌 이름} 마당 보기"인 링크 */
const yardLink = (p: Page, title: string) =>
  p.getByRole("link", { name: yardName(title), exact: true });
/** 마당 길로 읽힐 만한 것 전부(이름에 "마당"이 든 링크·버튼) */
const anyYardControl = (p: Page) =>
  p
    .getByRole("link", { name: /마당/ })
    .or(p.getByRole("button", { name: /마당/ }));

const pathname = (page: Page) => new URL(page.url()).pathname;

/** 주소(경로)가 /i/{code}면 그 코드의 정규형, 아니면 null. 보여주는 형이든 정규형이든 받는다(flow-14 카드와 같다) */
function yardCodeOf(path: string): string | null {
  const m = /^\/i\/([^/]+)\/?$/.exec(path);
  if (!m?.[1]) return null;
  try {
    return normalizeInviteCode(decodeURIComponent(m[1]));
  } catch {
    return null;
  }
}

/** 링크 href의 경로(상대 주소면 지금 주소에 맞춰 푼다) */
async function hrefPath(link: Locator): Promise<string> {
  return link.evaluate(
    (el) => new URL(el.getAttribute("href") ?? "", location.href).pathname,
  );
}

/** 가짜 서버가 가진 그 시즌의 초대 코드(정규형). 계약 모양이 아니면 테스트 준비가 틀린 것이라 멈춘다 */
function codeOf(api: FakeApi, title: string): string {
  const c = normalizeInviteCode(api.season(title).code);
  if (c === null)
    throw new Error(`가짜 초대 코드가 계약 모양이 아니다: ${title}`);
  return c;
}

/** 화면이 부른 초대 코드 경로(/invites/{code}...)들의 코드(정규형) */
const invitedCodes = (api: FakeApi) =>
  api.calls
    .filter((c) => c.path.startsWith("/invites/"))
    .map((c) => {
      try {
        return normalizeInviteCode(
          decodeURIComponent(c.path.split("/")[2] ?? ""),
        );
      } catch {
        return null;
      }
    });

/** 그 시즌의 마당 길이 하나 있고, 보이는 글자는 "마당 보기", href는 그 시즌 코드의 /i/{code}, 새 창이 아니다 */
async function expectYardLinkOf(
  page: Page,
  api: FakeApi,
  title: string,
): Promise<void> {
  const link = yardLink(page, title);
  await expect(link, `${title}: 마당 길`).toHaveCount(1);
  await expect(link).toBeVisible();
  await expectReallyVisible(link);
  await expect(link).toContainText(YARD_TEXT);
  expect(
    (await link.innerText()).trim(),
    "보이는 글자는 마당 보기뿐(› 는 있어도 된다)",
  ).toMatch(YARD_TEXT_ONLY);
  const expected = codeOf(api, title);
  expect(
    yardCodeOf(await hrefPath(link)),
    `${title}: href는 /i/{그 시즌 코드}`,
  ).toBe(expected);
  const target = await link.getAttribute("target");
  expect(target === null || target === "_self", "새 창으로 열지 않는다").toBe(
    true,
  );
}

/** 지운 시즌 화면에 마당 길이 없다: 이름·글자·주소·흐린 링크 어느 것으로 찾아도 0개 */
async function expectNoYardLink(page: Page, title: string): Promise<void> {
  await expect(yardLink(page, title)).toHaveCount(0);
  await expect(anyYardControl(page)).toHaveCount(0);
  await expect(page.getByText(/마당/)).toHaveCount(0);
  await expect(page.locator('[aria-label*="마당"]')).toHaveCount(0);
  await expect(page.locator('a[href*="/i/"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.innerText)).not.toContain(
    "마당",
  );
}

// --- 길이 있는 시즌(분기표 "있다" 줄들) ---

const PAST = "2026-11-28T19:00:00+09:00"; // NOW(12-11) 전
const FUTURE = "2026-12-24T19:00:00+09:00"; // NOW 뒤

interface OpenCase {
  id: string;
  seed: SeedSeason;
}
/** 함께 두는 다른 시즌(어느 경우와도 이름·코드가 겹치지 않는다). 길이 이 시즌 코드로 가면 잡힌다 */
const NEIGHBOR: SeedSeason = {
  title: "이웃 골목 모임",
  revealAt: "2026-12-31T19:00:00+09:00",
  code: "NB0R-7777",
  answers: [{ question: "골목에서 자주 본 고양이는?", body: "치즈 고양이" }],
};

const OPEN_CASES: OpenCase[] = [
  {
    id: "link_season_before_reveal",
    seed: { ...yearEnd(), code: "7K3M-Q9TD" },
  },
  { id: "link_season_after_reveal", seed: { ...book(), code: "M1NE-CCCC" } },
  {
    id: "closed_season_before_reveal",
    seed: {
      title: "닫힌 겨울 뜨개 모임",
      revealAt: FUTURE,
      closed: true,
      code: "C1SD-B4FR",
      answers: [{ question: "겨울에 뜬 첫 목도리 색은?", body: "짙은 초록" }],
    },
  },
  {
    id: "closed_season_after_reveal",
    seed: {
      title: "닫힌 가을 산책 모임",
      revealAt: PAST,
      closed: true,
      code: "C1SD-AFTR",
      answers: [{ question: "가을 산책길에서 본 것은?", body: "은행잎 더미" }],
    },
  },
  { id: "solo_season_before_reveal", seed: { ...solo(), code: "S0X0-NT26" } },
  {
    id: "solo_season_after_reveal",
    seed: {
      title: "혼자 쓰는 가을 노트",
      revealAt: PAST,
      solo: true,
      code: "S0X0-AFTR",
      answers: [{ question: "가을에 혼자 간 곳은?", body: "바닷가 서점" }],
    },
  },
  {
    // 시즌 탭에 없는 시즌(flows 11 분기표 "나만 보는 답만 있는 시즌"): 다이어리 길이 앱 안 유일한 길
    id: "season_with_only_my_private_answers",
    seed: {
      title: "나만 보는 답만 남은 모임",
      revealAt: FUTURE,
      code: "PR1V-0NXY",
      answers: [
        {
          question: "올해 가장 조용했던 날은?",
          body: "비 오는 일요일",
          private: true,
        },
      ],
    },
  },
  {
    id: "season_with_answers_only_to_archived_or_deleted_questions",
    seed: {
      title: "보관한 질문만 남은 모임",
      revealAt: PAST,
      code: "ARCH-QQ26",
      answers: [
        {
          question: "보관된 질문의 답은?",
          body: "따뜻한 코코아",
          questionState: "archived",
        },
        {
          question: "지워진 질문의 답은?",
          body: "눈 오는 창밖",
          questionState: "deleted",
        },
      ],
    },
  },
];

/** 시즌 이름이 390에서 두 줄이 되는 긴 시즌(공개일 "11월 28일"은 답 날짜와 겹치지 않는다) */
const LONG_NAME = "동네 골목 뜨개질과 겨울 산책을 함께 하는 이웃 모임";
const LONG_NAME_Q = "골목 산책에서 가장 오래 머문 곳은?";
const LONG_NAME_SEASON: SeedSeason = {
  title: LONG_NAME,
  revealAt: PAST,
  code: "L0NG-NAME",
  answers: [
    {
      question: LONG_NAME_Q,
      body: "모퉁이 붕어빵 가게",
      createdAt: "2026-11-20T03:00:00Z",
    },
  ],
};

type Box = { x: number; y: number; width: number; height: number };
const midY = (b: Box) => b.y + b.height / 2;

/**
 * 시즌 안 화면 머리글의 공개일 글 자리. 공개일 문구는 content-writer라 날(예 "11월 30일")만 찾는다
 * (two-step.e2e.ts 머리 공개일 테스트와 같다). 글 순서에서 처음 나오는 그 날 글자의 상자
 */
async function revealDayBox(page: Page, day: string): Promise<Box | null> {
  return page.evaluate((d) => {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent ?? "";
      const at = text.indexOf(d);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(n, at);
      range.setEnd(n, at + d.length);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }
    return null;
  }, day);
}

/**
 * 마당 길이 공개일 줄의 맨 오른쪽 끝에 있다:
 * 세로 가운데가 공개일 글과 12px 안, 공개일 글보다 오른쪽, 오른쪽 끝이 본문 칸(첫 답 카드 폭) 90% 지점 이상이고 화면 안,
 * 위끝이 시즌 이름 아래끝보다 아래, ← 와 같은 줄이 아니다
 */
async function expectYardLinkOnRevealRow(
  page: Page,
  title: string,
  day: string,
  firstQuestion: string,
): Promise<void> {
  const back = await backArrow(page); // 맨 위로 올린다
  const link = yardLink(page, title);
  await expect(link).toBeVisible();
  const vw = page.viewportSize()?.width ?? 390;
  const lb = await link.boundingBox();
  const bb = await back.boundingBox();
  const nb = await page.getByText(title, { exact: true }).first().boundingBox();
  const cb = await diaryAnswer(page, firstQuestion).first().boundingBox();
  const db = await revealDayBox(page, day);
  if (!lb || !bb || !nb || !cb || !db)
    throw new Error(
      "마당 길·←·시즌 이름·첫 답·공개일 글 중 보이지 않는 것이 있다",
    );

  expect(
    Math.abs(midY(lb) - midY(db)),
    "공개일 글과 같은 줄(세로 가운데 12px 안)",
  ).toBeLessThanOrEqual(12);
  expect(lb.x, "공개일 글보다 오른쪽").toBeGreaterThanOrEqual(db.x + db.width);
  expect(
    lb.x + lb.width,
    "줄의 맨 오른쪽 끝(본문 칸 90% 지점 이상)",
  ).toBeGreaterThanOrEqual(cb.x + cb.width * 0.9);
  expect(lb.x + lb.width, "화면 밖으로 나가지 않는다").toBeLessThanOrEqual(vw);
  expect(lb.y, "시즌 이름 아래").toBeGreaterThanOrEqual(nb.y + nb.height - 1);
  expect(
    Math.abs(midY(lb) - midY(bb)),
    "← 의 머리 줄이 아니다",
  ).toBeGreaterThan(12);
}

test.describe("season page has a link to its yard", () => {
  test("season_page_has_a_link_named_season_name_madang_bogi_to_its_invite_code", async ({
    page,
  }) => {
    // 여러 시즌 중 맨 위가 아닌 시즌에 들어가도 그 시즌의 코드로 간다(다른 시즌 코드·시즌 id가 아니다)
    const api = await openDiary(
      page,
      {
        seasons: [
          { ...yearEnd(), code: "7K3M-Q9TD" },
          { ...book(), code: "M1NE-CCCC" },
          { ...solo(), code: "S0X0-NT26" },
          gone(),
        ],
      },
      T_BOOK,
    );
    await expectYardLinkOf(page, api, T_BOOK);
    // 이 화면에는 그 시즌의 길 하나뿐이다
    await expect(anyYardControl(page)).toHaveCount(1);
    for (const other of [T_YEAR_END, T_SOLO, T_GONE])
      await expect(yardLink(page, other), other).toHaveCount(0);
  });

  test("href_code_may_be_shown_or_canonical_but_is_the_code_the_server_gave", async ({
    page,
  }) => {
    // href의 코드는 서버가 준 코드와 정규형으로 같다. 시즌 id(UUID)는 코드 모양이 아니다
    const api = await openDiary(
      page,
      { seasons: [{ ...book(), code: "HJKM-NPQR" }] },
      T_BOOK,
    );
    const path = await hrefPath(yardLink(page, T_BOOK));
    expect(path).toMatch(/^\/i\/[^/]+\/?$/);
    expect(path, "시즌 id가 아니다").not.toContain(api.season(T_BOOK).id);
    expect(yardCodeOf(path)).toBe("HJKMNPQR");
  });

  for (const c of OPEN_CASES) {
    test(`yard_link_is_there_for_${c.id}`, async ({ page }) => {
      // flows 11 "화면 규칙": invite_code가 문자열이면 길이 있다. is_solo·revealed·is_closed로 거르지 않는다
      const api = await openDiary(
        page,
        { seasons: [c.seed, NEIGHBOR] },
        c.seed.title,
      );
      await expectYardLinkOf(page, api, c.seed.title);
    });
  }

  test("yard_link_sits_at_the_right_end_of_the_reveal_date_row", async ({
    page,
  }) => {
    // diary-1216.md 3차 "자리"(12-17 대표 "마당 보기를 \"12월 24일의 열려요\" 와 같은 줄의 맨 오른쪽에 배치"):
    // 시즌 이름 아래 공개일 줄의 맨 오른쪽 끝. ← 의 머리 줄이 아니다
    await openDiary(page, { seasons: [book()] }, T_BOOK);
    await expectYardLinkOnRevealRow(page, T_BOOK, "11월 30일", QB1);
  });

  test("yard_link_stays_on_the_reveal_date_row_when_the_season_name_wraps_to_two_lines", async ({
    page,
  }) => {
    // 이름이 길어 두 줄이어도 링크는 이름 줄이 아니라 그 아래 공개일 줄 오른쪽 끝에 있다(diary-1216.md 3차 "폭" 390)
    await openDiary(page, { seasons: [LONG_NAME_SEASON] }, LONG_NAME);
    const name = page.getByText(LONG_NAME, { exact: true }).first();
    const lines = await name.evaluate((el) => {
      const lh = parseFloat(getComputedStyle(el).lineHeight);
      const h = el.getBoundingClientRect().height;
      return Number.isFinite(lh) && lh > 0 ? h / lh : 0;
    });
    expect(lines, "준비: 시즌 이름이 두 줄 이상").toBeGreaterThanOrEqual(1.5);
    await expectYardLinkOnRevealRow(page, LONG_NAME, "11월 28일", LONG_NAME_Q);
  });

  test("yard_link_touch_target_is_at_least_44px_high", async ({ page }) => {
    // diary-1216.md 3차 "크기": 높이 48px. 이 테스트는 누를 곳 하한 44px을 본다
    await openDiary(page, { seasons: [yearEnd()] }, T_YEAR_END);
    const box = await yardLink(page, T_YEAR_END).boundingBox();
    if (!box) throw new Error("마당 길이 보이지 않는다");
    expect(box.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe("pressing the yard link", () => {
  for (const c of [
    { id: "link_season", seed: { ...book(), code: "M1NE-CCCC" } },
    { id: "solo_season", seed: { ...solo(), code: "S0X0-NT26" } },
    {
      id: "closed_season",
      seed: {
        title: "닫힌 겨울 뜨개 모임",
        revealAt: FUTURE,
        closed: true,
        code: "C1SD-B4FR",
        answers: [{ question: "겨울에 뜬 첫 목도리 색은?", body: "짙은 초록" }],
      } satisfies SeedSeason,
    },
  ]) {
    test(`pressing_the_yard_link_of_a_${c.id}_goes_to_that_season_yard_address_and_asks_for_that_code`, async ({
      page,
    }) => {
      const api = await openDiary(
        page,
        { seasons: [{ ...yearEnd(), code: "7K3M-Q9TD" }, c.seed] },
        c.seed.title,
      );
      const expected = codeOf(api, c.seed.title);
      const seasonPath = seasonPathOf(api, c.seed.title);
      expect(pathname(page)).toBe(seasonPath);
      expect(invitedCodes(api), "누르기 전에는 마당을 부르지 않는다").toEqual(
        [],
      );
      await yardLink(page, c.seed.title).click();
      await expect
        .poll(() => yardCodeOf(pathname(page)), {
          message: "주소가 그 시즌 마당",
        })
        .toBe(expected);
      await expect
        .poll(() => invitedCodes(api).length, {
          message: "마당이 초대 코드 경로를 부른다",
        })
        .toBeGreaterThan(0);
      expect(
        invitedCodes(api).filter((x) => x !== expected),
        "다른 코드를 부르지 않는다",
      ).toEqual([]);
    });
  }

  test("hovering_or_focusing_the_yard_link_does_not_ask_for_the_yard_before_it_is_pressed", async ({
    page,
  }) => {
    // 다이어리 화면은 GET /me/diary 하나로 그린다(principles.e2e.ts). 길은 누를 때만 마당을 연다
    const api = await openDiary(page, { seasons: [book()] }, T_BOOK);
    const link = yardLink(page, T_BOOK);
    await link.hover();
    await link.focus();
    await page.waitForTimeout(1_000);
    expect(api.calls.filter((c) => c.path.startsWith("/invites/"))).toEqual([]);
    expect(pathname(page)).toBe(seasonPathOf(api, T_BOOK));
  });
});

test.describe("no yard link", () => {
  for (const c of [
    { id: "deleted_season", closed: false },
    { id: "deleted_and_closed_season", closed: true },
  ]) {
    test(`${c.id}_page_has_no_yard_link_and_no_dim_placeholder`, async ({
      page,
    }) => {
      // 지운 시즌 묶음의 invite_code는 null(계약). 길·흐린 길·"마당이 없어요" 줄·빈 자리 없음(flows 11, diary-1216.md 3차)
      const api = await openDiaryList(page, {
        seasons: [
          { ...book(), code: "M1NE-CCCC" },
          { ...gone(), closed: c.closed },
        ],
      });
      await enterSeason(page, api, T_GONE);
      await expect(
        diaryAnswer(page, api.season(T_GONE).answers[0]?.question_text ?? ""),
      ).toBeVisible();
      await expectNoYardLink(page, T_GONE);
    });
  }

  test("season_rows_on_the_season_list_have_no_yard_link", async ({ page }) => {
    // flows 11 분기표 "시즌 줄(시즌 목록 화면) | 두지 않는다"
    await openDiaryList(page, {
      seasons: [
        { ...yearEnd(), code: "7K3M-Q9TD" },
        { ...solo(), code: "S0X0-NT26" },
        { ...book(), code: "M1NE-CCCC" },
        gone(),
      ],
    });
    await expandAll(page);
    for (const t of [T_YEAR_END, T_SOLO, T_BOOK, T_GONE])
      await expect(cover(page, t), t).toBeVisible();
    await expect(anyYardControl(page)).toHaveCount(0);
    await expect(page.getByText(YARD_TEXT)).toHaveCount(0);
    await expect(page.locator('a[href*="/i/"]')).toHaveCount(0);
    for (const t of [T_YEAR_END, T_SOLO, T_BOOK])
      expect(
        yardCodeOf(await hrefPath(cover(page, t))),
        `${t}: 시즌 줄은 마당이 아니라 시즌 안 화면으로 간다`,
      ).toBeNull();
  });
});

test.describe("property", () => {
  test("for_any_diary_each_season_page_has_a_yard_link_iff_its_invite_code_is_not_null_and_it_points_to_that_code", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const api = await installApi(page, { seasons: [] });
    const arb = fc.array(
      fc.record({
        deleted: fc.boolean(),
        closed: fc.boolean(),
        solo: fc.boolean(),
        revealed: fc.boolean(),
        private: fc.boolean(),
      }),
      { minLength: 1, maxLength: 3 },
    );
    await fc.assert(
      fc.asyncProperty(arb, async (list) => {
        const seeds: SeedSeason[] = list.map((s, i) => {
          const title = `눈길 시즌 ${"가나다"[i] ?? ""}`;
          return {
            title,
            revealAt: s.revealed
              ? `2026-11-${String(20 + i).padStart(2, "0")}T19:00:00+09:00`
              : `2026-12-${String(20 + i).padStart(2, "0")}T19:00:00+09:00`,
            deleted: s.deleted,
            closed: s.closed,
            solo: s.solo,
            answers: [
              {
                question: `${title}에서 떠올린 장면은?`,
                body: "창가의 귤",
                private: s.private,
              },
            ],
          };
        });
        api.setSeasons(seeds);
        for (const s of seeds) {
          await page.goto(seasonPathOf(api, s.title));
          await expect(
            diaryAnswer(page, `${s.title}에서 떠올린 장면은?`),
          ).toBeVisible();
          if (s.deleted) {
            await expectNoYardLink(page, s.title);
          } else {
            await expect(yardLink(page, s.title), s.title).toHaveCount(1);
            expect(
              yardCodeOf(await hrefPath(yardLink(page, s.title))),
              s.title,
            ).toBe(codeOf(api, s.title));
            await expect(anyYardControl(page)).toHaveCount(1);
          }
        }
        await page.goto(DIARY_PATH);
        await expect(diaryHeading(page)).toBeVisible();
      }),
      { numRuns: 4 },
    );
  });
});
