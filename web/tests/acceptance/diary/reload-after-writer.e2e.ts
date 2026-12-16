// 글쓰기 결과 뒤 다이어리 다시 부르기(이슈 #425, #414 후속).
// 명세: docs/design/flows/11-azit-diary.md "글쓰기 결과 뒤 다이어리 다시 부르기 (12-15 #414)":
//   - 표: 409 season_closed → 거절 한 문장 + 바로 다시 부름("닫힘" 꼬리표). 글쓰기는 flows 03-answer.md 3절 95줄(#426 Q-426a, PM 판단 12-15)
//     "글쓰기를 연 사이 시즌이 닫힘 × 내 답 고치기"를 따른다: 글쓰기에 머물고 닫힌 시즌 모양(읽기 전용, 서버 본문)으로 바뀐다
//     (11절 표의 "글쓰기 바로 닫힘"은 낡은 줄, PM 판단으로 3절을 따른다). 404 not_found → 바로 닫힘 + 거절 한 문장 +
//     바로 다시 부름(그 카드가 없어짐). 409 last_visible_answer·409 solo_season(글쓰기 아래 "나만 보기로 바꾸기" 확인 시트) →
//     확인 시트만 닫힘, 토스트, 글쓰기에 머묾·글 그대로, 바로 다시 부름(solo_season이면 나만 보기 동작이 사라짐).
//   - "더 불러온 묶음" planner 판단 B: 받은 묶음 수 N만큼 처음부터 다시 받는다. 첫 요청 limit = N(20보다 작으면 20, 50보다 크면 50),
//     받은 묶음이 N보다 적고 next_cursor가 있으면 이어 받는다. 보던 자리: 글쓰기를 연 답의 묶음이 남아 있으면 같은 높이.
//   flows 03-answer.md 3절 분기표 83줄("확인 시트를 연 사이 그 답이 마지막 보이는 답이 됨": 시트가 닫히고 토스트, 글쓰기에 머묾),
//   요구사항 diary.md 오류 표 190줄·분기표 3 139줄.
// C-414a: 더 불러온 묶음이 다시 부른 뒤에도 있다. C-414b: 확인 시트 거절 뒤 글쓰기에 머물고 다이어리는 바로 다시 부른다.
import { expect, test, type Page } from "@playwright/test";
import type { Call, FakeApi, SeedSeason } from "./fake-api";
import {
  LAST_VISIBLE,
  PRIVATE_CONFIRM,
  PRIVATE_TAG,
  CLOSED_TAG,
  ROW_EDIT,
  ROW_PRIVATE,
  TOAST_PRIVATE,
  TOAST_EDITED,
  anyStatusText,
  buttonOrLink,
  chooseAction,
  diaryAnswer,
  expectReadOnlyDiaryWriter,
  leaveButton,
  openActions,
  actionRows,
  openDiary,
  paper,
  privateSheet,
  scrollUntilVisible,
  seasonTitle,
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

/** n번째 묶음까지 더 불러와 모두 받는다 */
async function loadAll(page: Page, n: number): Promise<void> {
  await scrollUntilVisible(page, seasonTitle(page, title(n)));
  await expect(seasonTitle(page, title(n))).toHaveCount(1);
}

/** 모든 묶음 머리가 하나씩 있다(화면 밖이어도 된다) */
async function expectAllBundles(page: Page, n: number): Promise<void> {
  for (let i = 1; i <= n; i += 1) {
    await expect(seasonTitle(page, title(i)), title(i)).toHaveCount(1);
  }
}

/** from번째 요청부터 다시 부름의 요청들(처음부터 = 커서 없는 요청으로 시작) */
async function reloadCalls(api: FakeApi, from: number): Promise<Call[]> {
  await expect
    .poll(() => diaryCalls(api).length, { message: "다시 부름이 없다" })
    .toBeGreaterThan(from);
  return diaryCalls(api).slice(from);
}

/**
 * 다이어리 목록에서 글이 정확히 text인 맨 끝 요소 수의 가장 작은 값을 잰다(MutationObserver).
 * 다시 부름 중에 더 불러온 묶음이 잠깐이라도 사라지면(첫 페이지만 받고 무한 스크롤이 다시 채움) 0이 남는다.
 * 글쓰기 머리에도 시즌 이름이 있어 글쓰기(textarea를 품은 role=dialog, docs/design/system.md 6절 시트) 안은 세지 않는다.
 * 글쓰기가 dialog가 아니면 글쓰기가 있는 동안은 세지 않는다.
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

test.describe("reload after a writer refusal keeps the more loaded bundles (C-414a)", () => {
  test("season_closed_from_a_more_loaded_bundle_reloads_from_the_start_with_limit_n_and_keeps_every_bundle", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiary(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    // 더 불러온 묶음(23번째)의 답을 고친다. 그 사이 시즌 주인이 시즌을 닫았다
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(title(23)).is_closed = true;
      return undefined; // 기본 동작: ⑤b 409 season_closed
    });
    await openWriter(page, qa(23), ba(23));
    await paper(page).fill(NEW_TEXT);
    const min23 = await watchMinCount(page, title(23));
    const min25 = await watchMinCount(page, title(25));
    const before = diaryCalls(api).length;
    await leaveButton(page).click();
    // 거절 한 문장. 글쓰기는 머물고 닫힌 시즌 모양(읽기 전용, 서버 본문)으로 바뀐다
    await expect(anyStatusText(page).first()).toBeVisible();
    await expect(toast(page, TOAST_EDITED)).toHaveCount(0);
    const calls = await reloadCalls(api, before);
    await expectReadOnlyThenClose(page, ba(23));
    // 처음부터, limit = 받은 묶음 수(25)
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe(String(N));
    // 더 불러온 묶음이 다시 부른 뒤에도 모두 있고, 닫힌 묶음에 "닫힘"이 생긴다
    await expectAllBundles(page, N);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
    await expect(diaryAnswer(page, qa(25))).toHaveCount(1);
    // 다시 부르는 동안에도 더 불러온 묶음이 사라지지 않는다(목록이 짧아져 자리가 튀지 않는다)
    expect(await min23(), "23번째 묶음이 잠깐 사라졌다").toBe(1);
    expect(await min25(), "25번째 묶음이 잠깐 사라졌다").toBe(1);
  });

  test("answer_gone_from_a_first_page_bundle_reloads_with_limit_n_and_keeps_the_more_loaded_bundles", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiary(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    // 첫 페이지 묶음(3번째)의 답을 다른 기기에서 지웠다
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      const s = a.season(title(3));
      s.answers.splice(s.answers.indexOf(a.answer(qb(3))), 1);
      return { status: 404, body: { error: "not_found" } };
    });
    await openWriter(page, qb(3), bb(3));
    await paper(page).fill(NEW_TEXT);
    const min25 = await watchMinCount(page, title(25));
    const before = diaryCalls(api).length;
    await leaveButton(page).click();
    await expect(paper(page)).toHaveCount(0);
    await expect(anyStatusText(page).first()).toBeVisible();
    const calls = await reloadCalls(api, before);
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(calls[0]?.query.get("limit")).toBe(String(N));
    await expect(diaryAnswer(page, qb(3))).toHaveCount(0);
    await expect(diaryAnswer(page, qa(3))).toHaveCount(1);
    await expectAllBundles(page, N);
    for (const i of [21, 22, 23, 24, 25]) {
      await expect(diaryAnswer(page, qa(i)), qa(i)).toHaveCount(1);
    }
    expect(await min25(), "25번째 묶음이 잠깐 사라졌다").toBe(1);
  });

  test("more_than_fifty_bundles_reload_with_limit_fifty_then_continue_with_the_cursor_and_keep_every_bundle", async ({
    page,
  }) => {
    test.slow();
    const N = 55;
    const api = await openDiary(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(title(2)).is_closed = true;
      return undefined;
    });
    await openWriter(page, qa(2), ba(2));
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await leaveButton(page).click();
    const calls = await reloadCalls(api, before);
    await expectReadOnlyThenClose(page, ba(2));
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
    await expectAllBundles(page, N);
    await expect(page.getByText(CLOSED_TAG, { exact: true })).toHaveCount(1);
  });

  test("fewer_than_twenty_bundles_reload_from_the_start_with_limit_twenty", async ({
    page,
  }) => {
    // 경계: N이 20보다 작으면 limit 20(계약 기본값과 같다. limit을 빼도 같은 뜻으로 본다)
    const N = 3;
    const api = await openDiary(page, { seasons: manySeasons(N) });
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      a.season(title(2)).is_closed = true;
      return undefined;
    });
    await openWriter(page, qa(2), ba(2));
    await paper(page).fill(NEW_TEXT);
    const before = diaryCalls(api).length;
    await leaveButton(page).click();
    const calls = await reloadCalls(api, before);
    await expectReadOnlyThenClose(page, ba(2));
    expect(calls[0]?.query.get("cursor")).toBeNull();
    expect(["20", null]).toContain(calls[0]?.query.get("limit"));
    await expectAllBundles(page, N);
  });

  test("the_bundle_of_the_refused_answer_stays_at_the_same_height_after_the_reload", async ({
    page,
  }) => {
    const N = 25;
    const api = await openDiary(page, { seasons: manySeasons(N) });
    await loadAll(page, N);
    // 더 불러온 묶음(23번째)의 아래 답(qb)을 다른 기기에서 지웠다. 묶음 머리와 위 답은 그대로 남는다
    api.on("PATCH /answers/{answer_id}", (_c, a) => {
      const s = a.season(title(23));
      s.answers.splice(s.answers.indexOf(a.answer(qb(23))), 1);
      return { status: 404, body: { error: "not_found" } };
    });
    // 연 답의 묶음 머리 자리를 글쓰기를 열기 전에 잰다(글쓰기 머리에도 시즌 이름이 있다)
    await diaryAnswer(page, qb(23)).scrollIntoViewIfNeeded();
    const head = seasonTitle(page, title(23));
    await expect(head).toHaveCount(1);
    const beforeTop = await head.evaluate(
      (el) => el.getBoundingClientRect().top,
    );
    await openWriter(page, qb(23), bb(23));
    const before = diaryCalls(api).length;
    await paper(page).fill(NEW_TEXT);
    const min23 = await watchMinCount(page, title(23));
    await leaveButton(page).click();
    await expect(paper(page)).toHaveCount(0);
    await reloadCalls(api, before);
    await expect(diaryAnswer(page, qb(23))).toHaveCount(0);
    await expect(head).toHaveCount(1);
    await expect
      .poll(() => head.evaluate((el) => el.getBoundingClientRect().top))
      .toBeGreaterThan(beforeTop - 4);
    const afterTop = await head.evaluate(
      (el) => el.getBoundingClientRect().top,
    );
    expect(Math.abs(afterTop - beforeTop)).toBeLessThanOrEqual(4);
    // 다시 부르는 동안 그 묶음이 사라졌다 다시 오지 않는다
    expect(await min23(), "23번째 묶음이 잠깐 사라졌다").toBe(1);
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
