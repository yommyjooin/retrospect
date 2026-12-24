// 다이어리 시즌 안 화면에서 연 마당의 ←(#544 2차, 12-17 대표 Q11-544c B "다이어리에서 연 마당이면 뒤로가기처럼 다이어리로 가야하는게 아닌가...??")와
// 연 채 열 수 없게 된 시즌의 길(Q11-544b A "링크오류").
// 명세: docs/design/flows/11-azit-diary.md "마당 ← (12-17 #544)"(분기표: 다이어리에서 연 마당 → 그 시즌 안 화면·보던 스크롤 자리,
// 마당 안 시트를 열고 닫은 뒤에도 ← 한 번에 들어온 곳, 다른 탭에 갔다가 브라우저 뒤로 돌아온 마당도 들어온 곳, 새로 고침·다른 곳에서 연 마당 → 시즌 탭,
// ← 두 번 → 한 번만 돌아감, "돌아온 화면": 다시 부른다), "다이어리에서 마당으로 가는 길 (12-17 #544)" 경계(지운 시즌·혼자 시즌으로 바뀜 → 링크 오류 화면 1-4,
// 그 화면에서 브라우저 뒤로 → 다이어리 시즌 안 화면, 다시 불러 꼬리표 "지운 시즌"·길 없음), docs/content/diary-to-madang-copy.md 6절
// (← 화면 읽기 이름 "다이어리 시즌으로", 그 밖 "시즌 목록으로").
import { expect, test, type Locator, type Page } from "@playwright/test";
import { markTourSeen } from "../tour-seen";
import { installApi, type FakeApi, type SeedSeason } from "./fake-api";
import {
  CLOSED_TAG,
  DELETED_TAG,
  Q1,
  T_SOLO,
  T_YEAR_END,
  backArrow,
  diaryAnswer,
  DIARY_PATH,
  openDiary,
  openDiaryList,
  QS1,
  seasonPathOf,
  solo,
  yearEnd,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(async ({ page }) => {
  // 둘러보기·도착 장면이 마당 머리를 덮지 않게(../tour-seen.ts, 마당 테스트들이 쓰는 방법)
  await markTourSeen(page);
});

/** 마당 ←의 화면 읽기 이름(문구 6절) */
const BACK_TO_DIARY = "다이어리 시즌으로";
const BACK_TO_LIST = "시즌 목록으로";
/** 시즌 탭 주소(flow-14 helpers SEASON_TAB_PATH) */
const SEASON_TAB_PATH = "/seasons";
/** 링크 오류 화면(1-4) 제목과 주 버튼(page-titles·center-column·flow-01b 테스트가 찾는 방식) */
const LINK_ERROR_TITLE = "이 링크로는 마당을 찾지 못했어요";
const enterByCode = (p: Page) =>
  p
    .getByRole("button", { name: "코드로 들어가기", exact: true })
    .or(p.getByRole("link", { name: "코드로 들어가기", exact: true }));

/** 이름이 정확히 그것인 버튼이나 링크 */
const buttonOrLink = (p: Page, name: string) =>
  p
    .getByRole("button", { name, exact: true })
    .or(p.getByRole("link", { name, exact: true }));
/** 마당 머리 ←: 이름으로 찾는다 */
const yardBack = (p: Page, name: string) => buttonOrLink(p, name);
/** 다이어리 시즌 안 화면의 마당 길(yard-link.e2e.ts와 같은 이름) */
const yardLink = (p: Page, title: string) =>
  p.getByRole("link", { name: `${title} 마당 보기`, exact: true });
/** 마당의 트리(공개 전·후 어느 쪽이든. 흐름 01·03 이름 "트리: …") */
const anyTree = (p: Page) => p.getByRole("button", { name: /^트리: / });

const pathname = (page: Page) => new URL(page.url()).pathname;
const isYardPath = (path: string) => /^\/i\/[^/]+\/?$/.test(path);
const diaryCalls = (api: FakeApi) => api.callsTo("GET /me/diary").length;

/** 마당 길을 눌러 마당에 들어가고 트리가 보일 때까지 */
async function goToYard(page: Page, title: string): Promise<void> {
  await yardLink(page, title).click();
  await expect.poll(() => isYardPath(pathname(page))).toBe(true);
  await expect(anyTree(page)).toBeVisible();
}

/** 공개 전 링크 시즌(NOW 12-11 기준 공개 전). 마당은 흐름 02 모양 */
const YEAR_END: SeedSeason = { ...yearEnd(), code: "7K3M-Q9TD" };

/** 답이 많은 시즌(390에서 여러 화면 높이). 아래로 내린 자리를 잰다 */
const MANY_TITLE = "긴 겨울 기록 모임";
const MANY_Q = (i: number) =>
  `겨울 기록 질문 ${"가나다라마바사아자차카타"[i] ?? ""}의 답은?`;
const MANY: SeedSeason = {
  title: MANY_TITLE,
  revealAt: "2026-12-24T19:00:00+09:00",
  code: "SCRW-2468",
  answers: Array.from({ length: 12 }, (_, i) => ({
    question: MANY_Q(i),
    body:
      "창가에 앉아 오래 생각했다. 눈이 내리는 골목을 보며 따뜻한 차를 마셨다. " +
      "그날의 이야기를 천천히 적어 두었다.",
  })),
};

/**
 * 앱 안 이동으로 다른 화면에 간다(문서를 다시 불러오지 않는다). 공개 전 마당에는 아래 탭이 보이지 않아
 * 앱 안에 그 주소의 링크 하나를 두고 누른다(앱 라우터가 받는 실제 링크 클릭)
 */
async function leaveInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    const a = document.createElement("a");
    a.href = to;
    a.textContent = "다른 화면";
    a.id = "leave-in-app";
    (document.querySelector("body > div") ?? document.body).appendChild(a);
  }, path);
  await page
    .locator("#leave-in-app")
    .evaluate((el) => (el as HTMLElement).click());
  await expect.poll(() => pathname(page)).toBe(path);
}

/** 열린 시트(dialog)를 닫는다: Esc, 안 닫히면 "닫기" */
async function closeSheet(page: Page, sheet: Locator): Promise<void> {
  await page.keyboard.press("Escape");
  try {
    await expect(sheet).toBeHidden({ timeout: 1_500 });
  } catch {
    await page
      .getByRole("button", { name: "닫기", exact: true })
      .first()
      .click();
    await expect(sheet).toBeHidden();
  }
}

// --- 마당 안 다른 화면(내 답 읽기·고치기). 흐름 01·02 공개 이름: 질문 줄 "{질문}, 내 답 보기", 읽기 머리 ⋯ "이 답에 할 수 있는 것", 닫기 "닫기",
// 바뀐 글이 있는 고치기 닫기 "고치지 않고 내 답으로 돌아가기"(docs/content/my-answer-read-edit-copy.md, flow-02 helpers, 12-22 #691) ---
const myAnswerRow = (p: Page, question: string) =>
  p
    .getByRole("dialog")
    .getByRole("button", { name: `${question}, 내 답 보기`, exact: true });
/** 글쓰기 머리 ⋯(내 답 읽기·바뀐 글 없는 고치기에만 있다, 12-22 #691) */
const answerMore = (p: Page) =>
  p.getByRole("button", { name: "이 답에 할 수 있는 것", exact: true });
/** 글 칸: 입력칸이거나 읽기 글 칸 article "내 답"(#479) */
const textBox = (p: Page) =>
  p
    .locator("textarea")
    .or(p.getByRole("article", { name: "내 답", exact: true }))
    .first();
const closeReadMode = (p: Page) =>
  p.getByRole("button", { name: "닫기", exact: true });
const closeWithoutEditing = (p: Page) =>
  p.getByRole("button", {
    name: "고치지 않고 내 답으로 돌아가기",
    exact: true,
  });
const paperField = (p: Page) => p.locator("textarea");

/** 마당에서 트리 → 시트 → "{질문}, 내 답 보기"로 내 답 읽기를 연다 */
async function openMyAnswerRead(page: Page, question: string): Promise<void> {
  await anyTree(page).click({ force: true });
  await expect(myAnswerRow(page, question)).toBeVisible();
  await myAnswerRow(page, question).click();
  await expect(answerMore(page)).toBeVisible();
}

/** 남은 시트·글쓰기를 모두 닫고 마당(트리)만 남긴다 */
async function closeEverythingInYard(page: Page): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    const open =
      (await page.getByRole("dialog").count()) +
      (await paperField(page).count());
    if (open === 0) break;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(paperField(page)).toHaveCount(0);
  await expect(anyTree(page)).toBeVisible();
}

test.describe("yard back from a yard opened on the diary season page", () => {
  test("yard_back_is_named_diary_season_and_returns_to_that_diary_season_page", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    await expect(yardBack(page, BACK_TO_DIARY)).toHaveCount(1);
    await expect(yardBack(page, BACK_TO_DIARY)).toBeVisible();
    await expect(
      yardBack(page, BACK_TO_LIST),
      "다른 곳에서 연 마당의 이름이 아니다",
    ).toHaveCount(0);
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await expect(diaryAnswer(page, Q1).first()).toBeVisible();
    await expect(
      yardLink(page, T_YEAR_END),
      "돌아온 시즌 안 화면에 길이 그대로",
    ).toBeVisible();
  });

  test("yard_back_returns_to_about_the_scroll_position_the_diary_season_page_was_at", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [MANY] }, MANY_TITLE);
    const seasonPath = seasonPathOf(api, MANY_TITLE);
    // 아래로 내린다(마지막 답 쪽)
    await diaryAnswer(page, MANY_Q(9)).first().scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 200));
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => window.scrollY);
    expect(before, "준비: 화면을 아래로 내렸다").toBeGreaterThan(300);
    // 길은 위로 사라졌다. 스크롤을 움직이지 않고 누른다(요소의 click: 라우터가 받는 실제 클릭 사건)
    await yardLink(page, MANY_TITLE).evaluate((el) =>
      (el as HTMLElement).click(),
    );
    await expect.poll(() => isYardPath(pathname(page))).toBe(true);
    await expect(anyTree(page)).toBeVisible();
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await expect(diaryAnswer(page, MANY_Q(9)).first()).toBeVisible();
    await expect
      .poll(
        async () =>
          Math.abs((await page.evaluate(() => window.scrollY)) - before),
        {
          message: `보던 스크롤 자리(${before}px) 근처로 돌아온다`,
        },
      )
      .toBeLessThanOrEqual(120);
  });

  test("after_opening_and_closing_the_question_sheet_one_yard_back_press_returns_to_the_diary_season_page", async ({
    page,
  }) => {
    // 분기표 "마당 안에서 다른 화면(질문 시트 등)을 열고 닫은 뒤 → 들어온 곳. 그 사이 기록은 건너뛴다. ← 한 번"
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    for (let i = 0; i < 2; i += 1) {
      await anyTree(page).click({ force: true });
      const sheet = page.getByRole("dialog").first();
      await expect(sheet).toBeVisible();
      await closeSheet(page, sheet);
    }
    await expect(anyTree(page)).toBeVisible();
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await expect(diaryAnswer(page, Q1).first()).toBeVisible();
  });

  // 분기표 "마당 안에서 다른 화면(질문 시트, 읽기 시트, 넘겨보기 …)을 열고 닫은 뒤 → 들어온 곳". 내 답 읽기·고치기도 마당 안 화면이다(QA 3차 반려 12-17)
  for (const how of ["app_close", "browser_back"] as const) {
    test(`after_opening_my_answer_read_from_the_question_sheet_and_closing_it_by_${how}_yard_back_still_returns_to_the_diary_season_page`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
      const seasonPath = seasonPathOf(api, T_YEAR_END);
      await goToYard(page, T_YEAR_END);
      const yardPath = pathname(page);
      await openMyAnswerRead(page, Q1);
      if (how === "app_close") await closeReadMode(page).first().click();
      else await page.goBack();
      await expect(answerMore(page)).toHaveCount(0);
      expect(pathname(page), "아직 그 마당").toBe(yardPath);
      await closeEverythingInYard(page);
      await expect(
        yardBack(page, BACK_TO_DIARY),
        "← 이름이 그대로 다이어리 시즌으로",
      ).toBeVisible();
      await expect(yardBack(page, BACK_TO_LIST)).toHaveCount(0);
      await yardBack(page, BACK_TO_DIARY).click();
      await expect.poll(() => pathname(page)).toBe(seasonPath);
      await expect(diaryAnswer(page, Q1).first()).toBeVisible();
    });

    test(`after_opening_my_answer_edit_and_closing_it_by_${how}_yard_back_still_returns_to_the_diary_season_page`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
      const seasonPath = seasonPathOf(api, T_YEAR_END);
      await goToYard(page, T_YEAR_END);
      await openMyAnswerRead(page, Q1);
      // 12-22 #691: 글 칸을 누르면 고치기
      await textBox(page).click();
      await expect(paperField(page)).toBeFocused();
      await expect(paperField(page)).toBeEditable();
      await paperField(page).press("End");
      await paperField(page).pressSequentially(" 더");
      await expect(closeWithoutEditing(page)).toBeVisible();
      if (how === "app_close") {
        // 바뀐 글 → 버릴지 묻는 시트 → "나가기" → 내 답 읽기 → 닫기
        await closeWithoutEditing(page).click();
        await page
          .getByRole("button", { name: "나가기", exact: true })
          .click();
        await expect(answerMore(page)).toBeVisible();
        await closeReadMode(page).first().click();
      } else {
        // 뒤로 = × (03 Esc·뒤로). 시트가 뜨면 "나가기" → 내 답 읽기 → 뒤로
        await page.goBack();
        await page
          .getByRole("button", { name: "나가기", exact: true })
          .click();
        await expect(closeWithoutEditing(page), "고치기가 닫혔다").toHaveCount(
          0,
        );
        await expect(answerMore(page)).toBeVisible();
        await page.goBack();
      }
      await expect(answerMore(page)).toHaveCount(0);
      await closeEverythingInYard(page);
      await expect(
        yardBack(page, BACK_TO_DIARY),
        "← 이름이 그대로 다이어리 시즌으로",
      ).toBeVisible();
      await yardBack(page, BACK_TO_DIARY).click();
      await expect.poll(() => pathname(page)).toBe(seasonPath);
      await expect(diaryAnswer(page, Q1).first()).toBeVisible();
    });
  }

  test("returning_to_the_diary_season_page_by_yard_back_asks_the_diary_again", async ({
    page,
  }) => {
    // "돌아온 화면" 다이어리 시즌 안 화면: 다시 부른다(planner 판단 (가))
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    await page.waitForTimeout(500);
    const onYard = diaryCalls(api);
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await expect
      .poll(() => diaryCalls(api), {
        message: "돌아오면 GET /me/diary를 한 번 더 부른다",
      })
      .toBeGreaterThan(onYard);
    await expect(diaryAnswer(page, Q1).first()).toBeVisible();
  });

  test("returning_shows_what_the_server_says_now_an_answer_deleted_meanwhile_is_gone", async ({
    page,
  }) => {
    // 다시 부르기의 뜻: 돌아온 화면이 서버와 맞는다(기준 ①). 마당에 있는 동안 서버에서 답 하나가 없어졌다
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    const s = api.season(T_YEAR_END);
    const q1 = s.answers.findIndex((a) => a.question_text === Q1);
    s.answers.splice(q1, 1);
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await expect(
      diaryAnswer(page, s.answers[0]?.question_text ?? "").first(),
    ).toBeVisible();
    await expect(diaryAnswer(page, Q1)).toHaveCount(0);
  });

  test("pressing_yard_back_twice_goes_back_only_once_and_not_past_the_diary_season_page", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    // 화면이 바뀌기 전에 같은 ←를 두 번 누른다
    await yardBack(page, BACK_TO_DIARY).evaluate((el) => {
      (el as HTMLElement).click();
      (el as HTMLElement).click();
    });
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await page.waitForTimeout(1_000);
    expect(pathname(page), "시즌 목록 화면이나 그 앞으로 가지 않는다").toBe(
      seasonPath,
    );
    await expect(diaryAnswer(page, Q1).first()).toBeVisible();
  });

  test("yard_reached_again_by_browser_back_from_another_screen_still_has_back_to_the_diary_season", async ({
    page,
  }) => {
    // 분기표 "다른 탭·화면에 갔다가 브라우저 뒤로 그 마당에 돌아옴 → 들어온 곳"
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    const yardPath = pathname(page);
    await leaveInApp(page, SEASON_TAB_PATH);
    await page.goBack();
    await expect.poll(() => pathname(page)).toBe(yardPath);
    await expect(anyTree(page)).toBeVisible();
    await expect(yardBack(page, BACK_TO_DIARY)).toBeVisible();
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
  });

  test("browser_back_from_a_yard_opened_on_the_diary_returns_to_the_diary_season_page", async ({
    page,
  }) => {
    // 브라우저 뒤로는 기록 그대로(분기표 마지막 줄들). 지금도 맞는 동작
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    await page.goBack();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await expect(diaryAnswer(page, Q1).first()).toBeVisible();
  });
});

test.describe("yard back when the yard was not opened from the diary (지금 규칙)", () => {
  test("reloading_a_yard_opened_from_the_diary_makes_its_back_the_season_list", async ({
    page,
  }) => {
    // 분기표 "위 둘의 마당을 새로 고침 → 시즌 탭(지금 규칙)"
    await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    const yardPath = pathname(page);
    await page.reload();
    await expect(anyTree(page)).toBeVisible();
    expect(pathname(page)).toBe(yardPath);
    await expect(yardBack(page, BACK_TO_LIST)).toBeVisible();
    await expect(yardBack(page, BACK_TO_DIARY)).toHaveCount(0);
    await yardBack(page, BACK_TO_LIST).click();
    await expect.poll(() => pathname(page)).toBe(SEASON_TAB_PATH);
  });

  test("yard_opened_by_its_address_keeps_back_named_season_list_to_the_season_tab", async ({
    page,
  }) => {
    // 분기표 "주소로 바로 엶·링크로 엶 … 그 밖의 모든 마당 → 시즌 탭(지금 규칙)". 다이어리를 먼저 보고 주소로 마당을 연다
    await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    await page.goto("/i/7K3M-Q9TD");
    await expect(anyTree(page)).toBeVisible();
    await expect(yardBack(page, BACK_TO_LIST)).toBeVisible();
    await expect(yardBack(page, BACK_TO_DIARY)).toHaveCount(0);
    await yardBack(page, BACK_TO_LIST).click();
    await expect.poll(() => pathname(page)).toBe(SEASON_TAB_PATH);
  });
});

test.describe("season became unopenable while the diary season page was open (Q11-544b A)", () => {
  test("pressing_the_yard_link_after_the_season_was_deleted_elsewhere_shows_the_link_error_screen", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    // 다른 기기에서 지움: 이제 모든 초대 코드 경로가 404(seasons 계약 "지운 시즌")
    api.season(T_YEAR_END).is_deleted = true;
    await expect(
      yardLink(page, T_YEAR_END),
      "연 화면에는 길이 아직 있다",
    ).toBeVisible();
    await yardLink(page, T_YEAR_END).click();
    await expect.poll(() => isYardPath(pathname(page))).toBe(true);
    await expect(page.getByText(LINK_ERROR_TITLE).first()).toBeVisible();
    await expect(enterByCode(page).first()).toBeVisible();
    await expect(anyTree(page)).toHaveCount(0);
  });

  test("pressing_the_yard_link_after_the_season_turned_unopenable_404_shows_the_link_error_screen", async ({
    page,
  }) => {
    // 내 답이 모두 지워지고 주인이 혼자 시즌으로 바꿈: 마당이 404를 받는다(경계 표 둘째 줄)
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    for (const key of [
      "GET /invites/{code}",
      "GET /invites/{code}/summary",
      "GET /invites/{code}/answers",
    ])
      api.on(key, () => ({ status: 404, body: { error: "not_found" } }));
    await yardLink(page, T_YEAR_END).click();
    await expect(page.getByText(LINK_ERROR_TITLE).first()).toBeVisible();
    await expect(enterByCode(page).first()).toBeVisible();
  });

  test("browser_back_from_that_link_error_screen_returns_to_the_diary_season_page_asked_again_with_deleted_tag_and_no_link", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [YEAR_END] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    api.season(T_YEAR_END).is_deleted = true;
    await yardLink(page, T_YEAR_END).click();
    await expect(page.getByText(LINK_ERROR_TITLE).first()).toBeVisible();
    const onError = diaryCalls(api);
    await page.goBack();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    await expect
      .poll(() => diaryCalls(api), { message: "다시 부른다" })
      .toBeGreaterThan(onError);
    await expect(page.getByText(DELETED_TAG).first()).toBeVisible();
    await expect(
      yardLink(page, T_YEAR_END),
      "지운 시즌이 되었으니 길이 사라진다",
    ).toHaveCount(0);
    await expect(diaryAnswer(page, Q1).first()).toBeVisible();
  });
});

// --- 마당 ← 표의 남은 줄(QA 4차 반려 12-17): 내가 주인인 시즌의 마당에서 "관리", 관리에서 답 받기 멈추기, 초대 시트 ---
// flows 11 "마당 ← (12-17 #544)" 셋째 줄 "질문 시트, 읽기 시트, 넘겨보기, 초대 시트, '관리' 등을 열고 닫은 뒤 → 들어온 곳".
// 관리 화면 공개 이름은 flow-04 README: 마당 머리 버튼 "관리", 관리 heading "시즌 관리", 맨 아래 "답 받기 멈추기" → 확인 시트 "답 받기 멈추기",
// 관리 ←는 화면 위·왼쪽의 아이콘 버튼(이름 보지 않음, flow-04와 같다). 초대 시트는 dialog "초대 링크 보내기"(flow-04 helpers).

/** 내가 주인인 공개 전 링크 시즌(가짜 owned: 관리 화면 요청까지 흉내 낸다) */
const OWNED: SeedSeason = { ...yearEnd(), code: "7K3M-Q9TD", owned: true };
const manageButton = (p: Page) =>
  p.getByRole("button", { name: "관리", exact: true });
const manageHeading = (p: Page) =>
  p.getByRole("heading", { name: "시즌 관리", exact: true });

/** 주인 마당에서 "관리"를 눌러 관리 화면이 그려질 때까지 */
async function openManageFromYard(page: Page, yardPath: string): Promise<void> {
  await manageButton(page).click();
  await expect(manageHeading(page)).toBeVisible();
  expect(pathname(page)).toBe(`${yardPath.replace(/\/$/, "")}/manage`);
}

test.describe("yard back after the owner opens manage, closes the season, or opens the invite sheet", () => {
  for (const how of ["manage_back_arrow", "browser_back"] as const) {
    test(`after_going_to_manage_and_back_by_${how}_yard_back_still_returns_to_the_diary_season_page`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [OWNED] }, T_YEAR_END);
      const seasonPath = seasonPathOf(api, T_YEAR_END);
      await goToYard(page, T_YEAR_END);
      const yardPath = pathname(page);
      await expect(
        yardBack(page, BACK_TO_DIARY),
        "준비: 주인 마당에서도 ← 이름은 연 곳",
      ).toBeVisible();
      await openManageFromYard(page, yardPath);
      if (how === "manage_back_arrow") await (await backArrow(page)).click();
      else await page.goBack();
      await expect.poll(() => pathname(page)).toBe(yardPath);
      await expect(anyTree(page)).toBeVisible();
      await expect(
        yardBack(page, BACK_TO_DIARY),
        "관리를 다녀와도 ← 이름이 그대로",
      ).toBeVisible();
      await expect(yardBack(page, BACK_TO_LIST)).toHaveCount(0);
      await yardBack(page, BACK_TO_DIARY).click();
      await expect.poll(() => pathname(page)).toBe(seasonPath);
      await expect(diaryAnswer(page, Q1).first()).toBeVisible();
    });
  }

  test("after_closing_the_season_in_manage_and_landing_on_the_yard_yard_back_returns_to_the_diary_season_page_showing_closed", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [OWNED] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    const yardPath = pathname(page);
    await openManageFromYard(page, yardPath);
    await page.getByRole("button", { name: "답 받기 멈추기", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "답 받기 멈추기", exact: true })
      .click();
    await expect
      .poll(() => api.callsTo("POST /seasons/{id}/close").length)
      .toBe(1);
    await expect
      .poll(() => pathname(page), { message: "닫은 뒤 마당으로" })
      .toBe(yardPath);
    await expect(anyTree(page)).toBeVisible();
    await expect(
      yardBack(page, BACK_TO_DIARY),
      "닫은 뒤 돌아온 마당의 ← 이름이 그대로",
    ).toBeVisible();
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
    // 돌아온 화면은 다시 부른다: 닫힌 시즌 꼬리표
    await expect(
      page.getByText(CLOSED_TAG, { exact: true }).first(),
    ).toBeVisible();
  });

  test("after_opening_and_closing_the_invite_sheet_yard_back_still_returns_to_the_diary_season_page", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [OWNED] }, T_YEAR_END);
    const seasonPath = seasonPathOf(api, T_YEAR_END);
    await goToYard(page, T_YEAR_END);
    await page
      .getByRole("button", { name: "초대 링크 보내기", exact: true })
      .first()
      .click();
    const sheet = page.getByRole("dialog", { name: "초대 링크 보내기" });
    await expect(sheet).toBeVisible();
    await closeSheet(page, sheet);
    await expect(anyTree(page)).toBeVisible();
    await expect(yardBack(page, BACK_TO_DIARY)).toBeVisible();
    await yardBack(page, BACK_TO_DIARY).click();
    await expect.poll(() => pathname(page)).toBe(seasonPath);
  });
});

// --- 관리를 주소로 연 뒤 브라우저 뒤로 관리에 돌아온 경우(QA 5차 반려 12-17) ---
// flows 11 "마당 ← (12-17 #544)" 새로 고침 이유: 들어온 곳을 모를 때 history.back()을 쓰지 않는다(링크로 바로 연 사람이 사이트를 떠난다).
// 관리 ←는 그 마당으로 간다(flow-04). 어느 차례로 관리에 왔든 관리 ←는 마당 주소에 서고 사이트를 떠나지 않는다.
// 마당에서 연 관리의 ←가 마당 기록으로 돌아가는 것은 위 after_going_to_manage_and_back_by_manage_back_arrow_… 가 본다.

/** 관리 ←를 누르면 그 마당 주소에 서고(사이트를 떠나지 않고) 1초 뒤에도 그대로다 */
async function expectManageBackLandsOnYard(
  page: Page,
  yardPath: string,
): Promise<void> {
  await (await backArrow(page)).click();
  await expect
    .poll(() => page.url(), {
      message: "관리 ←는 마당으로(사이트를 떠나지 않는다)",
    })
    .toMatch(/^https?:\/\//);
  await expect
    .poll(() => pathname(page), { message: "관리 ←는 마당 주소" })
    .toBe(yardPath);
  await expect(anyTree(page)).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(page.url(), "about:blank 등 사이트 밖이 아니다").toMatch(
    /^https?:\/\//,
  );
  expect(pathname(page), "1초 뒤에도 마당").toBe(yardPath);
}

/** 관리 화면 → ← → 마당 → 브라우저 뒤로 → 관리 → ← → 다시 마당 */
async function manageBackTwiceAroundBrowserBack(
  page: Page,
  yardPath: string,
): Promise<void> {
  await expect(manageHeading(page)).toBeVisible();
  await expectManageBackLandsOnYard(page, yardPath);
  await page.goBack();
  await expect.poll(() => pathname(page)).toBe(`${yardPath}/manage`);
  await expect(manageHeading(page)).toBeVisible();
  await expectManageBackLandsOnYard(page, yardPath);
}

test.describe("manage back when manage was opened by its address (QA 5차)", () => {
  test("manage_opened_by_address_in_a_fresh_tab_back_then_browser_back_then_back_again_stays_on_the_yard_not_leaving_the_site", async ({
    page,
  }) => {
    // (a) 탭 첫 칸에서 관리 주소를 바로 연다
    await installApi(page, { loggedIn: true, seasons: [OWNED] });
    const yardPath = "/i/7K3M-Q9TD";
    await page.goto(`${yardPath}/manage`);
    await manageBackTwiceAroundBrowserBack(page, yardPath);
  });

  test("manage_opened_by_address_after_the_diary_back_then_browser_back_then_back_again_stays_on_the_yard_not_the_diary", async ({
    page,
  }) => {
    // (b) 다이어리를 연 뒤 같은 탭에서 관리 주소를 연다
    await openDiaryList(page, { seasons: [OWNED] });
    expect(pathname(page)).toBe(DIARY_PATH);
    const yardPath = "/i/7K3M-Q9TD";
    await page.goto(`${yardPath}/manage`);
    await manageBackTwiceAroundBrowserBack(page, yardPath);
  });
});

// --- 혼자 시즌 주인의 "시즌 관리 열기" 링크로 간 관리(QA 6차 반려 12-17) ---
// requirements/diary.md: 혼자 시즌도 다이어리 시즌 안 화면에 마당 길이 있다. flows 11 "마당 ← (12-17 #544)" 셋째 줄("관리" 등을 열고 닫은 뒤 → 들어온 곳).
// 링크 공개 이름은 flow-02/solo-note.e2e.ts(0-15, 문구 solo-season-logout-copy.md 2절): 질문 시트 [함께한 사람]의
// 링크(또는 버튼) "시즌 관리 열기, 링크 시즌으로 바꾸는 곳". 혼자 시즌 공개 전 관리에는 "답 받기 멈추기"가 없다(flow-04 manage.e2e.ts 혼자 전).

/** 내가 주인인 공개 전 혼자 시즌(가짜 solo + owned: GET /invites/{code} 404, 마당은 GET /seasons로 찾는다) */
const SOLO_OWNED: SeedSeason = { ...solo(), code: "S0X0-NT26", owned: true };
const SOLO_MANAGE_NAME = "시즌 관리 열기, 링크 시즌으로 바꾸는 곳";

test.describe("solo season owner: manage opened from the people tab link (QA 6차)", () => {
  for (const way of ["manage_back_arrow", "browser_back"] as const) {
    test(`after_opening_manage_from_the_solo_people_tab_link_and_leaving_it_by_${way}_yard_back_still_returns_to_the_diary_season_page`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [SOLO_OWNED] }, T_SOLO);
      const seasonPath = seasonPathOf(api, T_SOLO);
      await goToYard(page, T_SOLO);
      const yardPath = pathname(page);
      await expect(
        yardBack(page, BACK_TO_DIARY),
        "준비: 혼자 시즌 주인 마당의 ← 이름은 연 곳",
      ).toBeVisible();
      await anyTree(page).click({ force: true });
      const sheet = page
        .getByRole("dialog")
        .filter({
          has: page.getByRole("tab", { name: "함께한 사람", exact: true }),
        });
      await expect(sheet).toBeVisible();
      await sheet
        .getByRole("tab", { name: "함께한 사람", exact: true })
        .evaluate((el) => (el as HTMLElement).click());
      const manageLink = sheet
        .getByRole("link", { name: SOLO_MANAGE_NAME, exact: true })
        .or(sheet.getByRole("button", { name: SOLO_MANAGE_NAME, exact: true }));
      await expect(manageLink).toBeVisible();
      await manageLink.evaluate((el) => (el as HTMLElement).click());
      await expect(manageHeading(page)).toBeVisible();
      expect(pathname(page)).toBe(`${yardPath.replace(/\/$/, "")}/manage`);
      if (way === "manage_back_arrow") await (await backArrow(page)).click();
      else await page.goBack();
      await expect
        .poll(() => pathname(page), { message: "관리에서 나오면 마당" })
        .toBe(yardPath);
      await expect(
        yardBack(page, BACK_TO_DIARY),
        "관리를 다녀와도 ← 이름이 그대로",
      ).toBeVisible();
      await expect(yardBack(page, BACK_TO_LIST)).toHaveCount(0);
      // 시트를 연 기록으로 돌아오면 질문 시트가 조금 늦게 다시 열릴 수 있다. 열려 있으면 닫고 ←를 누른다
      await expect(async () => {
        await closeEverythingInYard(page);
        await yardBack(page, BACK_TO_DIARY).click({ timeout: 1_000 });
      }).toPass();
      await expect
        .poll(() => pathname(page), { message: "그 시즌 안 화면으로" })
        .toBe(seasonPath);
      await expect(diaryAnswer(page, QS1).first()).toBeVisible();
    });
  }
});
