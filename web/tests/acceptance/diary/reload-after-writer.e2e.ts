// 글쓰기 결과 뒤 다이어리 다시 부르기(이슈 #425, #414 후속).
// 명세: docs/design/flows/11-azit-diary.md "글쓰기 결과 뒤 다이어리 다시 부르기 (12-15 #414)":
//   - 표: 409 season_closed → 거절 한 문장 + 바로 다시 부름("답 받기 멈춤" 꼬리표). 글쓰기는 flows 03-answer.md 3절 95줄(#426 Q-426a, PM 판단 12-15)
//     "글쓰기를 연 사이 시즌이 닫힘 × 내 답 고치기"를 따른다: 글쓰기에 머물고 닫힌 시즌 모양(읽기 전용, 서버 본문)으로 바뀐다
//     (11절 표도 37fb38c에서 3절에 맞췄다). 404 not_found → 바로 닫힘 + 거절 한 문장 +
//     바로 다시 부름(그 카드가 없어짐). 409 last_visible_answer·409 solo_season(글쓰기 아래 "나만 보기로 바꾸기" 확인 시트) →
//     확인 시트만 닫힘, 토스트, 글쓰기에 머묾·글 그대로, 바로 다시 부름(solo_season이면 나만 보기 동작이 사라짐).
//   - "더 불러온 묶음" planner 판단 B: 받은 묶음 수 N만큼 처음부터 다시 받는다. 첫 요청 limit = N(20보다 작으면 20, 50보다 크면 50),
//     받은 묶음이 N보다 적고 next_cursor가 있으면 이어 받는다. 보던 자리: 글쓰기를 연 답의 묶음이 남아 있으면 같은 높이.
//   flows 03-answer.md 3절 분기표 83줄("확인 시트를 연 사이 그 답이 마지막 보이는 답이 됨": 시트가 닫히고 토스트, 글쓰기에 머묾),
//   요구사항 diary.md 오류 표 190줄·분기표 3 139줄.
// C-414a: 더 불러온 묶음이 다시 부른 뒤에도 있다. C-414b: 확인 시트 거절 뒤 글쓰기에 머물고 다이어리는 바로 다시 부른다.
// #480(12-16) flows 11절 "다이어리 두 단계" → "다시 부르기": 시즌 안 화면의 다시 부름은 GET /me/diary를 처음부터 limit 50으로 받아
// 그 시즌 id를 찾고 찾으면 멈춘다. 시즌 목록 화면으로 돌아올 때 서버 상태를 바꾼 동작이나 다시 부름이 있었으면 B 규칙으로 다시 부른다.
import { expect, test, type Page } from "@playwright/test";
import type { Call, FakeApi, SeedSeason } from "./fake-api";
import {
  DIARY_PATH,
  LAST_VISIBLE,
  PRIVATE_CONFIRM,
  PRIVATE_TAG,
  CLOSED_TAG,
  ROW_EDIT,
  ROW_PRIVATE,
  TOAST_PRIVATE,
  TOAST_EDITED,
  anyStatusText,
  backArrow,
  buttonOrLink,
  chooseAction,
  cover,
  diaryAnswer,
  enterSeason,
  expectReadOnlyDiaryWriter,
  saveButton,
  openActions,
  actionRows,
  openDiary,
  openDiaryList,
  paper,
  privateSheet,
  scrollUntilVisible,
  seasonPathOf,
  toast,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEW_TEXT = "실 고르는 데만 한 시간";
const CLOSE_WRITER = "고치지 않고 닫기";
/** 닫힌 시즌 모양(읽기 전용) 글쓰기의 닫기 */
const CLOSE_READ_ONLY = "닫기";
const DAY = 86_400_000;

const pad = (i: number) => String(i).padStart(2, "0");
/** 서버 순서 i번째(1부터) 묶음 이름. 길이가 같아 서로의 부분 글이 되지 않는다 */
const title = (i: number) => `묶음 ${pad(i)} 모임`;
/** i번째 묶음의 첫 질문과 둘째 질문 */
const qa = (i: number) => `${pad(i)}번째 묶음에서 떠올린 장면은?`;
const qb = (i: number) => `${pad(i)}번째 묶음에서 들은 말은?`;
const ba = (i: number) => `${pad(i)}번째 장면: 창가의 귤`;
const bb = (i: number) => `${pad(i)}번째 말: 천천히 가도 돼`;

/** 열린 링크 시즌 n개(공개 전). 차례 = reveal_at 내림차순이라 i가 작을수록 위. 묶음마다 보이는 답 둘 */
function manySeasons(n: number): SeedSeason[] {
  const base = Date.parse("2027-06-01T19:00:00+09:00");
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1;
    return {
      title: title(i),
      revealAt: new Date(base - i * DAY).toISOString(),
      closed: false,
      answers: [
        { question: qa(i), body: ba(i), questionState: "visible" as const },
        { question: qb(i), body: bb(i), questionState: "visible" as const },
      ],
    };
  });
}

const diaryCalls = (api: FakeApi): Call[] => api.callsTo("GET /me/diary");

/** 시즌 목록 화면에서 n번째 시즌 줄까지 더 불러와 모두 받는다 */
async function loadAll(page: Page, n: number): Promise<void> {
  await scrollUntilVisible(page, cover(page, title(n)));
  await expect(cover(page, title(n))).toHaveCount(1);
}

/** 모든 시즌 줄이 하나씩 있다(화면 밖이어도 된다) */
async function expectAllRows(page: Page, n: number): Promise<void> {
  for (let i = 1; i <= n; i += 1) {
    await expect(cover(page, title(i)), title(i)).toHaveCount(1);
  }
}

/** from번째 요청부터 다시 부름의 요청들(처음부터 = 커서 없는 요청으로 시작) */
async function reloadCalls(api: FakeApi, from: number): Promise<Call[]> {
  await expect
    .poll(() => diaryCalls(api).length, { message: "다시 부름이 없다" })
    .toBeGreaterThan(from);
  return diaryCalls(api).slice(from);
}

/** 늦게 오는 요청까지 기다린 뒤 from번째부터의 요청들 */
async function settledCalls(
  page: Page,
  api: FakeApi,
  from: number,
): Promise<Call[]> {
  await page.waitForTimeout(1_000);
  return diaryCalls(api).slice(from);
}

/**
 * 글이 정확히 text인 맨 끝 요소 수의 가장 작은 값을 잰다(MutationObserver).
 * 다시 부름 중에 더 불러온 시즌 줄이 잠깐이라도 사라지면(첫 페이지만 받고 무한 스크롤이 다시 채움, 불러오는 중 화면) 0이 남는다.
 * 글쓰기(textarea를 품은 role=dialog) 안은 세지 않는다. 글쓰기가 dialog가 아니면 글쓰기가 있는 동안은 세지 않는다.
 * 그 글이 처음 나타나기 전(시즌 안 화면에서 목록으로 돌아오는 중)은 세지 않는다.
 */
async function watchMinCount(
  page: Page,
  text: string,
): Promise<() => Promise<number>> {
  const key = `__min_${Math.random().toString(36).slice(2)}`;
  await page.evaluate(
    ({ text, key }) => {
      const w = window as unknown as Record<string, number>;
      w[key] = Number.POSITIVE_INFINITY;
      const check = () => {
        const ta = document.querySelector("textarea");
        const box = ta?.closest('[role="dialog"]') ?? null;
        if (ta && !box) return;
        const n = Array.from(document.querySelectorAll("body *")).filter(
          (el) =>
            el.children.length === 0 &&
            el.textContent?.trim() === text &&
            !(box && box.contains(el)),
        ).length;
        if (n > 0) w[`${key}_seen`] = 1;
        if (!w[`${key}_seen`]) return;
        w[key] = Math.min(w[key] ?? Number.POSITIVE_INFINITY, n);
      };
      new MutationObserver(check).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    },
    { text, key },
  );
  return () =>
    page.evaluate(
      (key) => (window as unknown as Record<string, number>)[key] ?? -1,
      key,
    );
}

/**
 * 409 season_closed 뒤(flows 03 3절 95줄): 글쓰기에 머물고 읽기 전용, 서버 본문(closed-save와 같은 단언).
 * 그다음 닫는다. 닫기 이름 "닫기": flows 03 76·77줄, docs/content/closed-season-writer-copy.md 추천(화면 이름·스크린 리더 이름).
 */
async function expectReadOnlyThenClose(
  page: Page,
  serverBody: string,
): Promise<void> {
  await expectReadOnlyDiaryWriter(page, serverBody);
  await buttonOrLink(page, CLOSE_READ_ONLY).click();
  await expect(paper(page)).toHaveCount(0);
}

async function openWriter(
  page: Page,
  question: string,
  body: string,
): Promise<void> {
  const card = diaryAnswer(page, question);
  await card.scrollIntoViewIfNeeded();
  await chooseAction(page, question, ROW_EDIT);
  await expect(paper(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(body);
}

/** 시즌 안 화면에서 첫 답을 고쳐 남긴다(서버 상태를 바꾼 동작) */
async function editFirstAnswer(page: Page, i: number): Promise<void> {
  await openWriter(page, qa(i), ba(i));
  await paper(page).fill(NEW_TEXT);
  await saveButton(page).click();
  await expect(toast(page, TOAST_EDITED)).toBeVisible();
  await expect(paper(page)).toHaveCount(0);
}

// #480 acceptance-change: 앞 판(C-414a)은 한 화면 목록에서 "받은 묶음 수만큼 처음부터"를 봤다. 두 단계가 되면서
// 시즌 안 화면의 다시 부름은 "처음부터 limit 50으로 받아 그 시즌 id를 찾고, 찾으면 멈춘다"이고, 받은 묶음 수(B) 규칙은
// 시즌 목록 화면으로 돌아올 때 든다(flows 11절 "다이어리 두 단계" → "다시 부르기").
test.describe("reload on the season page finds that season from the start (#480)", () => {
  test("season_closed_on_a_more_loaded_season_page_reloads_from_the_start_with_limit_fifty_and_stops_when_found", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    await enterSeason(page, api, title(23));
    // 23번째 시즌의 답을 고친다. 그 사이 시즌 주인이 시즌을 닫았다
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(title(23)).is_closed = true;
      return undefined; // 기본 동작: ⑤b 409 season_closed
    });
    await openWriter(page, qa(23), ba(23));
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await saveButton(page).click();
    // 거절 한 문장. 글쓰기는 머물고 닫힌 시즌 모양(읽기 전용, 서버 본문)으로 바뀐다
    await expect(anyStatusText(page).first()).toBeVisible();
    await expect(toast(page, TOAST_EDITED)).toHaveCount(0);
    await reloadCalls(api, before);
    await expectReadOnlyThenClose(page, ba(23));
    const calls = await settledCalls(page, api, before);
    // 처음부터 limit 50. 25개가 한 번에 와서 찾았으니 멈춘다
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe("50");
    expect(calls, "찾으면 멈춘다").toHaveLength(1);
    // 시즌 안 화면에 머물고 "답 받기 멈춤" 꼬리표가 생긴다
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, title(23)));
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
    await expect(diaryAnswer(page, qa(23))).toContainText(ba(23));
  });

  test("answer_gone_on_another_device_reloads_the_season_page_and_only_that_answer_goes_away", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await enterSeason(page, api, title(3));
    // 3번째 시즌의 둘째 답을 다른 기기에서 지웠다
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      const s = a.season(title(3));
      s.answers.splice(s.answers.indexOf(a.answer(qb(3))), 1);
      return { status: 404, body: { error: "not_found" } };
    });
    await openWriter(page, qb(3), bb(3));
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await saveButton(page).click();
    await expect(paper(page)).toHaveCount(0);
    await expect(anyStatusText(page).first()).toBeVisible();
    const calls = await reloadCalls(api, before);
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe("50");
    await expect(diaryAnswer(page, qb(3))).toHaveCount(0);
    await expect(diaryAnswer(page, qa(3))).toHaveCount(1);
    expect(new URL(page.url()).pathname).toBe(seasonPathOf(api, title(3)));
  });

  test("a_season_beyond_the_first_fifty_is_found_by_continuing_with_the_cursor_then_stops", async ({
    page,
  }) => {
    test.slow();
    const N = 55;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    await enterSeason(page, api, title(52));
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(title(52)).is_closed = true;
      return undefined;
    });
    await openWriter(page, qa(52), ba(52));
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await saveButton(page).click();
    await reloadCalls(api, before);
    await expectReadOnlyThenClose(page, ba(52));
    const calls = await settledCalls(page, api, before);
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe("50");
    // 첫 50개에 없으니 next_cursor로 이어 받고, 찾았으니 멈춘다
    expect(calls).toHaveLength(2);
    expect(calls[1]?.query.get("cursor")).not.toBeNull();
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
  });

  test("a_season_found_in_the_first_page_of_many_stops_after_one_request", async ({
    page,
  }) => {
    test.slow();
    const N = 55;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await enterSeason(page, api, title(2));
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(title(2)).is_closed = true;
      return undefined;
    });
    await openWriter(page, qa(2), ba(2));
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await saveButton(page).click();
    await reloadCalls(api, before);
    await expectReadOnlyThenClose(page, ba(2));
    const calls = await settledCalls(page, api, before);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.query.get("limit")).toBe("50");
  });
});

test.describe("back to the season list after a change keeps every loaded season (C-414a on two screens)", () => {
  test("back_after_a_change_refetches_from_the_start_with_limit_n_and_keeps_every_loaded_season", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    await enterSeason(page, api, title(23));
    await editFirstAnswer(page, 23);
    const min25 = await watchMinCount(page, title(25));
    const before = diaryCalls(api).length;
    await (await backArrow(page)).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    const calls = await reloadCalls(api, before);
    // 처음부터, limit = 받은 묶음 수(25)(flows 11절 "더 불러온 묶음" B)
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe(String(N));
    await expectAllRows(page, N);
    // 다시 부르는 동안에도 더 불러온 시즌 줄이 사라지지 않는다
    await page.waitForTimeout(800);
    expect(
      await min25(),
      "25번째 시즌 줄이 잠깐 사라졌다",
    ).toBeGreaterThanOrEqual(1);
  });

  test("back_after_a_season_closed_reload_shows_the_closed_tag_on_that_row_only", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    await enterSeason(page, api, title(23));
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(title(23)).is_closed = true;
      return undefined;
    });
    await openWriter(page, qa(23), ba(23));
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await saveButton(page).click();
    await reloadCalls(api, before);
    await expectReadOnlyThenClose(page, ba(23));
    await (await backArrow(page)).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expectAllRows(page, N);
    await expect(
      cover(page, title(23)).getByText(CLOSED_TAG, { exact: true }),
    ).toHaveCount(1);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
  });

  test("more_than_fifty_seasons_back_after_a_change_refetches_with_limit_fifty_then_the_cursor", async ({
    page,
  }) => {
    test.slow();
    const N = 55;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    await enterSeason(page, api, title(2));
    await editFirstAnswer(page, 2);
    const before = diaryCalls(api).length;
    await (await backArrow(page)).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    const calls = await reloadCalls(api, before);
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe("50");
    // 받은 묶음(50)이 N(55)보다 적고 next_cursor가 있으니 이어 받는다
    await expect
      .poll(() =>
        diaryCalls(api)
          .slice(before)
          .some((c) => c.query.get("cursor") !== null),
      )
      .toBe(true);
    await expectAllRows(page, N);
  });

  test("fewer_than_twenty_seasons_back_after_a_change_refetches_with_limit_twenty", async ({
    page,
  }) => {
    // 경계: N이 20보다 작으면 limit 20(계약 기본값과 같다. limit을 빼도 같은 뜻으로 본다)
    const N = 3;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await enterSeason(page, api, title(2));
    await editFirstAnswer(page, 2);
    const before = diaryCalls(api).length;
    await page.goBack();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    const calls = await reloadCalls(api, before);
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(["20", null]).toContain(calls[0]?.query.get("limit"));
    await expectAllRows(page, N);
  });

  test("the_pressed_season_row_is_at_the_same_height_after_coming_back_from_a_change", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiaryList(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    const row = cover(page, title(17));
    await row.scrollIntoViewIfNeeded();
    const beforeTop = await row.evaluate(
      (el) => el.getBoundingClientRect().top,
    );
    await enterSeason(page, api, title(17));
    await editFirstAnswer(page, 17);
    await (await backArrow(page)).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(DIARY_PATH);
    await expect(row).toHaveCount(1);
    await page.waitForTimeout(1_000);
    const afterTop = await row.evaluate((el) => el.getBoundingClientRect().top);
    expect(Math.abs(afterTop - beforeTop), "보던 자리").toBeLessThanOrEqual(8);
  });
});

/** 열린 링크 시즌, 공개 전, 보이는 답 둘(Q1·Q2). 확인 시트를 열 수 있다 */
const T_TWO = "2026 연말 회고";
const QV1 = "올해 나를 신나게 한 작은 물건이나 장소는?";
const QV2 = "요즘 하루 중 기다려지는 작은 낙은?";
const BV1 = "뜨개 가게 2층 작업대";
const BV2 = "퇴근길 붕어빵";
const twoVisible = (): SeedSeason => ({
  title: T_TWO,
  revealAt: "2026-12-25T19:00:00+09:00",
  closed: false,
  answers: [
    { question: QV1, body: BV1, questionState: "visible" },
    { question: QV2, body: BV2, questionState: "visible" },
  ],
});

/** 글쓰기 아래 "나만 보기로 바꾸기" → 확인 시트 → "나만 보기" */
async function confirmPrivateFromWriter(page: Page): Promise<void> {
  await buttonOrLink(page, ROW_PRIVATE).click();
  const sheet = privateSheet(page);
  await expect(sheet).toBeVisible();
  await sheet
    .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
    .click();
}

test.describe("confirm sheet refusal keeps the writer open and reloads the diary (C-414b)", () => {
  test("server_last_visible_refusal_on_the_writer_confirm_sheet_closes_only_the_sheet_and_keeps_the_writer_with_the_text", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisible()] });
    // 시트를 연 사이 다른 기기에서 QV2를 나만 보기로 바꿨다 → 기본 동작 hide_problem이 409 last_visible_answer
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.answer(QV2).is_private = true;
      return undefined;
    });
    await openWriter(page, QV1, BV1);
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await confirmPrivateFromWriter(page);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    // 다이어리는 글쓰기가 열린 채로 바로 다시 부른다
    await expect.poll(() => diaryCalls(api).length).toBeGreaterThan(before);
    // 글쓰기에 머묾, 고친 글 그대로
    await page.waitForTimeout(800);
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(NEW_TEXT);
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
    expect(api.answer(QV1).is_private).toBe(false);
    expect(api.answer(QV1).body).toBe(BV1);
  });

  test("after_the_last_visible_refusal_the_reloaded_diary_shows_the_other_device_change", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisible()] });
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.answer(QV2).is_private = true;
      return undefined;
    });
    await openWriter(page, QV1, BV1);
    await confirmPrivateFromWriter(page);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(paper(page)).toBeVisible();
    await buttonOrLink(page, CLOSE_WRITER).click();
    await expect(paper(page)).toHaveCount(0);
    await expect(
      diaryAnswer(page, QV2).getByText(PRIVATE_TAG, { exact: true }),
    ).toBeVisible();
    await expect(
      diaryAnswer(page, QV1).getByText(PRIVATE_TAG, { exact: true }),
    ).toHaveCount(0);
  });

  test("server_solo_season_refusal_on_the_writer_confirm_sheet_closes_only_the_sheet_keeps_the_writer_and_reloads", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [twoVisible()] });
    // 연 채 시즌 주인이 혼자 시즌으로 바꿨다 → 기본 동작 409 solo_season
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(T_TWO).is_solo = true;
      return undefined;
    });
    await openWriter(page, QV1, BV1);
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await confirmPrivateFromWriter(page);
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(anyStatusText(page).first()).toBeVisible();
    await expect(toast(page, TOAST_PRIVATE)).toHaveCount(0);
    await expect.poll(() => diaryCalls(api).length).toBeGreaterThan(before);
    await page.waitForTimeout(800);
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(NEW_TEXT);
    expect(api.answer(QV1).is_private).toBe(false);
    // 다시 받은 목록에서는 혼자 시즌: 글쓰기를 닫으면 나만 보기 동작이 없다
    await buttonOrLink(page, CLOSE_WRITER).click();
    await expect(paper(page)).toHaveCount(0);
    const sheet = await openActions(page, QV1);
    expect(await actionRows(sheet)).not.toContain(ROW_PRIVATE);
  });
});
