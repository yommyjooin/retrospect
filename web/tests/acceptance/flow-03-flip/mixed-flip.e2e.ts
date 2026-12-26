// "한 통씩 넘겨 읽기"(시안 4-4·4-5, 섞인 순서): 연출 끝 장면에서 열림, 첫 장 내 답, 읽을 수 있는 답이 모두 한 번씩,
// 같은 사람 연달아 없음, 내 나만 보는 답은 넣지 않음(Q7-20), 내 공개 답이 없으면 섞인 순서 첫 장(Q6-6), 소인 "M.D 도착",
// 카드의 닉네임·질문·서울 날짜, 끝 장 "모두 넘겨 읽었어요" + "트리로 가기", ← = 마당, 순번·진행 막대 없음.
// 명세: docs/design/flows/06-reveal.md 끝 장면·"끝 → 한 통씩 넘겨 읽기"·분기표, 07-after-reveal.md 읽기 시트 Q7-20 줄·Q7-20,
// design/current/flow-03-reveal.md 4-4·4-5, "문구"(넘겨보기 머리, 끝 장), "디자이너가 판단한 것"(354행), 결정 대조표 11-18.
// 입구는 공개일 연출 끝 장면이다(README 모호한 점 1). 보는 계정은 연출을 아직 보지 않았다(revealSeenAt: null).
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  ME,
  q,
  PRIVATE_BODIES_OF_OTHERS,
  installApi,
  seedsWithoutMe,
  seoulDay,
  type FakeApi,
} from "../flow-03/fake-api";
import { realReload } from "../clock";
import { seenFromStart } from "../seen-from-start";
import { sheetCloseIn } from "../read-sheet-login/helpers";
import { REPLAY, YARD_PATH, openReadSheet, openYard, readTree, wholeDom } from "../flow-03/helpers";
import { mixedSequenceProblems, type Card } from "./flip-rules";
import {
  END,
  MIXED_END_LINE,
  MIXED_END_TITLE,
  STAMP_WORD,
  flipBack,
  flipScreen,
  flipState,
  goTreeButton,
  mixedEntry,
  openMixedFlip,
  openQuestionFlip,
  parseLine,
  readSheet,
  walkToEnd,
} from "./helpers";
import { QUESTION_ORDER, questionById, readableCards, withAllMinePrivate, withMyPrivate } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 화면의 aria-live 문장 차례를 읽을 수 있는 답 카드로 바꾼다. 맞는 카드가 없으면 그 문장을 본문 자리에 둔다(검사기가 "읽을 수 없는 답"으로 잡는다) */
function toCards(states: readonly string[], api: FakeApi): Card[] {
  const readable = readableCards(api);
  return states
    .filter((s) => s !== END)
    .map((s) => {
      const p = parseLine(s);
      const qid = QUESTION_ORDER.find((id) => questionById(id).text === p?.question);
      const hit = readable.find((c) => c.by === p?.nickname && c.questionId === qid);
      return hit ?? { by: p?.nickname ?? s, questionId: qid ?? "?", body: s, mine: p?.nickname === ME, private: false };
    });
}

async function walkMixed(page: Page, api: FakeApi): Promise<Card[]> {
  await openMixedFlip(page);
  const states = await walkToEnd(page);
  expect(states.at(-1)).toBe(END);
  return toCards(states, api);
}

test.describe("mixed flip order (4-4, flows 6)", () => {
  test("mixed_flip_opens_from_the_reveal_end_scene_with_my_answer_first", async ({ page }) => {
    await installApi(page, { revealSeenAt: null });
    await openMixedFlip(page);
    const first = parseLine(await flipState(page));
    expect(first?.nickname).toBe(ME);
  });

  test("mixed_flip_reads_every_shared_answer_once_with_no_one_twice_in_a_row", async ({ page }) => {
    const api = await installApi(page, { revealSeenAt: null });
    const shown = await walkMixed(page, api);
    expect(mixedSequenceProblems(shown, readableCards(api))).toEqual([]);
  });

  test("mixed_flip_never_shows_another_persons_private_answer", async ({ page }) => {
    const api = await installApi(page, { revealSeenAt: null });
    const shown = await walkMixed(page, api);
    expect(shown.map((c) => c.by)).not.toContain("몽글");
    const dom = await wholeDom(page);
    for (const b of PRIVATE_BODIES_OF_OTHERS) expect(dom).not.toContain(b);
  });

  test("my_private_answer_is_left_out_of_the_mixed_flip", async ({ page }) => {
    // Q7-20 A: 내 나만 보는 답은 넣지 않는다. 첫 장은 나만 보는 답이 아닌 내 답(질문 0)
    const api = await installApi(page, { revealSeenAt: null, seeds: withMyPrivate(1) });
    const shown = await walkMixed(page, api);
    expect(mixedSequenceProblems(shown, readableCards(api))).toEqual([]);
    expect(shown.map((c) => c.body)).not.toContain(BODY.meQ1);
    expect(shown[0]?.body).toBe(BODY.meQ0);
  });

  test("when_all_my_answers_are_private_the_mixed_flip_starts_at_the_mixed_order", async ({ page }) => {
    // Q7-20 A·Q6-6: 내 답이 모두 나만 보는 답이면 첫 장은 섞인 순서 첫 장(내 답 아님). 보는 계정은 시즌 주인(답이 있어 볼 수 있다)
    const api = await installApi(page, {
      revealSeenAt: null,
      viewerIsOwner: true,
      seeds: withAllMinePrivate(),
    });
    const shown = await walkMixed(page, api);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.some((c) => c.mine)).toBe(false);
    expect(mixedSequenceProblems(shown, readableCards(api))).toEqual([]);
  });

  test("answerless_owner_mixed_flip_reads_everyone_elses_shared_answers", async ({ page }) => {
    const api = await installApi(page, {
      revealSeenAt: null,
      viewerIsOwner: true,
      seeds: seedsWithoutMe(),
    });
    const shown = await walkMixed(page, api);
    expect(mixedSequenceProblems(shown, readableCards(api))).toEqual([]);
  });
});

test.describe("mixed flip cards (4-4)", () => {
  test("mixed_cards_show_the_nickname_question_and_the_seoul_day", async ({ page }) => {
    const api = await installApi(page, { revealSeenAt: null });
    await openMixedFlip(page);
    const [card] = toCards([await flipState(page)], api);
    expect(card?.mine).toBe(true);
    const stored = api.answers.find((a) => a.body === card?.body);
    expect(stored).toBeDefined();
    await expect(flipScreen(page)).toContainText(ME);
    await expect(flipScreen(page)).toContainText(questionById(card?.questionId ?? "").text);
    await expect(flipScreen(page).getByText(card?.body ?? "", { exact: true })).toBeVisible();
    await expect(flipScreen(page)).toContainText(seoulDay(stored?.created_at ?? ""));
  });

  test("mixed_cards_carry_the_reveal_day_stamp", async ({ page }) => {
    // 시안 4-4 소인 "12.25 도착". 공개일을 12월 24일로 두어 날짜를 고정 글로 박은 화면을 잡는다
    await installApi(page, { revealSeenAt: null, revealAt: "2026-12-24T19:00:00+09:00" });
    await openMixedFlip(page);
    await expect(flipScreen(page)).toContainText(/12\.24/);
    await expect(flipScreen(page)).toContainText(STAMP_WORD);
  });

  test("mixed_flip_shows_no_position_counter_or_progress_bar", async ({ page }) => {
    // 11-18 "처음 읽을 때 한 통씩, 순번 없음", 원칙: 개수·진행 표시 없음
    await installApi(page, { revealSeenAt: null });
    await openMixedFlip(page);
    const text = await flipScreen(page).innerText();
    expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
    expect(text).not.toMatch(/\d+\s*번째/);
    await expect(flipScreen(page).getByRole("progressbar")).toHaveCount(0);
  });
});

test.describe("mixed flip end and leaving (4-5)", () => {
  test("mixed_end_card_says_all_read_and_goes_to_the_tree", async ({ page }) => {
    await installApi(page, { revealSeenAt: null });
    await openMixedFlip(page);
    await walkToEnd(page);
    await expect(flipScreen(page)).toContainText(MIXED_END_TITLE);
    await expect(flipScreen(page)).toContainText(MIXED_END_LINE);
    await goTreeButton(page).click();
    await expect(flipBack(page)).toBeHidden();
    await expect(readTree(page)).toBeVisible();
    await expect(readSheet(page)).toHaveCount(0);
  });

  // 넘겨보기는 새로고침하면 닫힌 채 다시 연다(#744). 한 번도 그려지지 않는 것을 문서 시작부터 본다
  test("the_flip_is_not_drawn_even_once_after_a_reload", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    const next = "다음 답";
    await expect(page.getByRole("button", { name: next, exact: true })).toBeVisible();
    const seen = await seenFromStart(page);
    await realReload(page);
    await expect(readTree(page)).toBeVisible();
    await expect(flipBack(page)).toHaveCount(0);
    const { buttons } = await seen();
    expect(buttons.some((b) => b.startsWith("트리: ")), "지켜보기가 마당을 봤다").toBe(true);
    expect(buttons).not.toContain(next);
  });

  // 다시 보기는 읽기 시트에서 연다(06 "위 줄 × 다시 보기"). 그래서 넘겨보기의 ←는 들어온 시트로 간다(README 공개 이름).
  // 그 뒤 ×도 브라우저 뒤로 한 번도 시트를 한 번에 닫는다(뒤로는 PM 12-26 #744)
  for (const how of ["back_once", "close_button"] as const) {
    test(`after_a_replay_the_mixed_flip_goes_back_to_the_read_sheet__then_${how}`, async ({ page }) => {
      await installApi(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openYard(page);
      await openReadSheet(page);
      await page.getByRole("button", { name: REPLAY, exact: true }).click();
      await mixedEntry(page).click();
      await flipBack(page).click();
      await expect(flipBack(page)).toHaveCount(0);
      await expect(readSheet(page)).toBeVisible();
      await expect(mixedEntry(page), "연출 끝 장면이 다시 나오지 않는다").toHaveCount(0);
      if (how === "close_button") await sheetCloseIn(readSheet(page)).click();
      else await page.evaluate(() => history.back());
      await expect(readSheet(page), "한 번에 닫힌다").toHaveCount(0);
      await expect(readTree(page)).toBeVisible();
      await expect(flipBack(page)).toHaveCount(0);
      await expect(mixedEntry(page)).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(YARD_PATH);
      await page.evaluate(() => history.back());
      await expect.poll(() => page.url(), { message: "시트가 닫힌 마당에서 뒤로 한 번이면 떠난다" }).toBe("about:blank");
    });
  }

  test("back_arrow_from_the_mixed_flip_goes_to_the_yard", async ({ page }) => {
    await installApi(page, { revealSeenAt: null });
    await openMixedFlip(page);
    await flipBack(page).click();
    await expect(flipBack(page)).toBeHidden();
    await expect(readTree(page)).toBeVisible();
  });
});
