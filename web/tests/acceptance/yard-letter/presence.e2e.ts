// 줄이 있는 때와 없는 때, 줄의 글(#871 10-9 "있는 때" 표, 10-10 문장 1, 2, 3, 8, 13).
import { expect, test } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import {
  A,
  openTabs,
  openYard as openTabYard,
  skipKeepsake,
} from "../login-change/helpers";
import { NOW, REVEAL_AT, SEEN_AT, standardSeeds } from "../flow-03/fake-api";
import { YARD_PATH, anyTree, outsiderTree } from "../flow-03/helpers";
import {
  laterButton,
  revealScene,
  skipButton,
} from "../flow-03-reveal/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  expectReadMode,
  leaveIn,
  paper,
  toastExactly,
} from "../my-answer/helpers";
import {
  FAILURES,
  MEMBER,
  OUTSIDER,
  OWNER_WITHOUT_ANSWER,
  PRIVATE_ONLY,
  missSummary,
  setSeason,
  type YardOptions,
} from "../past-season-yard-293/helpers";
import {
  LEFT,
  LETTER,
  MY_ANSWERS,
  NAME,
  SECOND,
  THIRD,
  anyLine,
  closeBy,
  enter,
  expectNewWriter,
  expectNoLine,
  expectSameLook,
  expectYardOnly,
  install,
  line,
  lookOf,
  openYard,
  setLetters,
  withMine,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("the line is there", () => {
  for (const [id, o] of [
    ["person_who_joined", MEMBER],
    ["season_owner_without_an_answer", OWNER_WITHOUT_ANSWER],
    ["person_in_a_season_without_an_owner", { ...MEMBER, owner: null }],
    [
      "owner_alone",
      {
        ...OWNER_WITHOUT_ANSWER,
        seeds: standardSeeds().filter((s) => s.by === "털실"),
      },
    ],
  ] satisfies [string, YardOptions][]) {
    test(`s01_one_line_with_the_question_text__${id}`, async ({ page }) => {
      await openYard(page, o);
      await expect(anyLine(page)).toHaveCount(1);
      await expect(line(page)).toBeVisible();
      await expect(line(page)).toContainText(NAME);
      await expect(line(page)).toContainText(LETTER);
    });
  }

  test("s01_one_line_in_a_season_only_for_me", async ({ context }) => {
    // 혼자 시즌(visibility private). 계정 여럿의 가짜 API만 이 시즌을 만든다
    const t = await openTabs(context, {
      visibility: "private",
      revealed: true,
      owner: A,
      loggedIn: A,
      seen: [A],
      answers: [{ q: 0, by: A, body: "혼자 적어 둔 답" }],
    });
    await openTabYard(t);
    await skipKeepsake(t.a);
    await expect(anyLine(t.a)).toHaveCount(1);
    await expect(line(t.a)).toBeVisible();
    await line(t.a).click();
    await expectNewWriter(t.a);
    await closeBy(t.a, "back");
    await expect(line(t.a)).toBeFocused();
  });

  test("s01_line_looks_the_same_before_and_after_answering_hiding_and_deleting", async ({
    page,
  }) => {
    const y = await openYard(page);
    const before = await lookOf(page);
    await line(page).click();
    await paper(page).fill("처음 남기는 글");
    await leaveIn(page).click();
    await expect(toastExactly(page, LEFT)).toBeVisible();
    await expectYardOnly(page);
    expectSameLook(await lookOf(page), before);
    const mine = y.api.answers.find((a) => a.body === "처음 남기는 글");
    if (!mine) throw new Error("남긴 답이 없다");
    await enter(page, y);
    expectSameLook(await lookOf(page), before);
    mine.is_private = true;
    await enter(page, y);
    expectSameLook(await lookOf(page), before);
    y.api.answers.splice(y.api.answers.indexOf(mine), 1);
    await enter(page, y);
    expectSameLook(await lookOf(page), before);
  });

  test("s01_line_comes_after_the_reveal_show_and_not_during_it", async ({
    page,
  }) => {
    const y = await install(page, { revealSeenAt: null });
    await page.goto(YARD_PATH);
    await expect(revealScene(page)).toBeVisible();
    await settle(page, y.tracker);
    await expect(anyLine(page)).toHaveCount(0);
    await skipButton(page).click();
    await laterButton(page).click();
    await expect(line(page)).toBeVisible();
    await expect(anyLine(page)).toHaveCount(1);
  });

  test("s01_a_person_who_joins_by_answering_gets_the_line", async ({ page }) => {
    // 연출은 전에 봤다(답을 모두 지운 사람)
    const y = await openYard(page, { ...OUTSIDER, revealSeenAt: SEEN_AT });
    await expectNoLine(page);
    y.api.answers.push({
      id: "00000000-0000-4000-8000-0000000008a1",
      question_id: y.api.questions[0]?.id ?? "",
      by: "털실",
      created_at: NOW,
      body: "처음 남긴 답",
      is_private: false,
    });
    await enter(page, y);
    await expect(line(page)).toBeVisible();
  });
});

for (const answered of [false, true]) {
  test(`s03_three_questions_make_one_line_with_the_first_question__${answered ? "first_answered" : "none_answered"}`, async ({
    page,
  }) => {
    const y = await install(page, answered ? { seeds: withMine() } : {});
    setLetters(y.api, [LETTER, SECOND, THIRD]);
    await enter(page, y);
    await expect(anyLine(page)).toHaveCount(1);
    await expect(line(page)).toBeVisible();
    for (const other of [SECOND, THIRD])
      await expect(page.getByText(other)).toHaveCount(0);
  });
}

for (const [id, order] of [
  ["reversed", [2, 1, 0]],
  ["first_in_the_middle", [1, 0, 2]],
] as const) {
  test(`s03_the_first_question_is_the_one_with_the_lowest_position__${id}`, async ({
    page,
  }) => {
    const y = await install(page);
    setLetters(y.api, [LETTER, SECOND, THIRD]);
    const letters = y.api.questions.splice(-3);
    // 받는 순서만 바꾼다. position은 그대로다
    for (const i of order) {
      const q = letters[i];
      if (!q) throw new Error("공개일 질문이 셋이어야 한다");
      y.api.questions.push(q);
    }
    await enter(page, y);
    await expect(anyLine(page)).toHaveCount(1);
    await expect(line(page, LETTER)).toBeVisible();
    await line(page, LETTER).click();
    await expectNewWriter(page, { question: LETTER });
  });
}

test("s03_after_answering_the_first_question_the_line_still_opens_the_first", async ({
  page,
}) => {
  const y = await install(page);
  setLetters(y.api, [LETTER, SECOND, THIRD]);
  await enter(page, y);
  await line(page).click();
  await paper(page).fill("첫 질문의 답");
  await leaveIn(page).click();
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await expect(anyLine(page)).toHaveCount(1);
  await line(page).click();
  await expectReadMode(page, "첫 질문의 답");
  await closeBy(page, "close_button");
  await expect(line(page)).toBeVisible();
});

for (const c of MY_ANSWERS) {
  test(`s08_line_has_no_count_and_no_new_or_not_yet__${c.id}`, async ({
    page,
  }) => {
    const y = await install(page, { seeds: c.seeds() });
    setLetters(y.api, [LETTER, SECOND, THIRD]);
    await enter(page, y);
    const look = await lookOf(page);
    for (const said of [look.text, look.name]) {
      const rest = said.replaceAll(LETTER, "").replaceAll(NAME, "");
      expect(rest).not.toMatch(/\d|새|아직|안 (씀|쓴|읽)|남은|하나|둘|셋/);
    }
  });
}

test.describe("the line is not there", () => {
  const before: YardOptions = {
    revealAt: "2026-12-31T19:00:00+09:00",
    stage: "before_reveal",
  };
  for (const [id, o] of [
    ["closed_season", { closed: true }],
    ["closed_season_of_the_owner", { ...OWNER_WITHOUT_ANSWER, closed: true }],
    ["closed_season_with_my_answer", { closed: true, seeds: withMine() }],
    ["past_season", { stage: "past" }],
    ["past_season_with_my_answer", { stage: "past", seeds: withMine() }],
    ["person_who_did_not_join", OUTSIDER],
    ["person_with_only_a_private_answer", PRIVATE_ONLY],
    ["logged_out", { loggedIn: false }],
    ["before_the_reveal", before],
  ] satisfies [string, YardOptions][]) {
    test(`s02_no_line__${id}`, async ({ page }) => {
      await openYard(page, o);
      await expectNoLine(page);
    });
  }

  test("s02_no_line__no_reveal_question", async ({ page }) => {
    const y = await install(page);
    setLetters(y.api, []);
    await enter(page, y);
    await expectNoLine(page);
  });

  test("s02_no_line__question_text_is_null", async ({ page }) => {
    const y = await install(page);
    for (const key of [
      "GET /invites/{code}",
      "GET /invites/{code}/summary",
    ]) {
      const usual = y.api.overrides.get(key);
      y.api.on(key, async (c, a) => {
        const r = (await usual?.(c, a)) ?? a.defaultReply(c);
        const body = r.body as {
          season: { questions: { answer_phase: string; text: string | null }[] };
        };
        for (const x of body.season.questions)
          if (x.answer_phase === "after_reveal") x.text = null;
        return r;
      });
    }
    await enter(page, y);
    await expectNoLine(page);
  });

  test("s02_no_line_when_the_reveal_time_passes_while_the_yard_is_open", async ({
    page,
  }) => {
    let now = Date.parse(REVEAL_AT) - 60_000;
    const y = await install(page, {
      stage: "before_reveal",
      revealSeenAt: null,
      deviceNow: new Date(now).toISOString(),
      clock: () => new Date(now),
    });
    await enter(page, y);
    await expectNoLine(page);
    now += 120_000;
    setSeason(y.api, { stage: "revealed" });
    await page.clock.fastForward(120_000);
    await settle(page, y.tracker);
    await expect(anyTree(page)).toBeVisible();
    await expectNoLine(page);
  });

  test("s02_line_comes_back_when_the_season_is_opened_again", async ({
    page,
  }) => {
    const y = await openYard(page, { closed: true });
    await expectNoLine(page);
    setSeason(y.api, { closed: false });
    await enter(page, y);
    await expect(line(page)).toBeVisible();
  });
});

test("s13_no_line_while_the_summary_is_on_its_way", async ({ page }) => {
  const y = await install(page);
  const summary = missSummary(y.api);
  await page.goto(YARD_PATH);
  await expect.poll(summary.count).toBeGreaterThan(0);
  await letFramesPass(page);
  await expectNoLine(page);
  summary.fail("unavailable");
  summary.heal();
  await expect(line(page)).toBeVisible();
});

for (const f of FAILURES) {
  test(`s13_no_line_when_the_summary_fails__${f}`, async ({ page }) => {
    const y = await install(page);
    const summary = missSummary(y.api);
    summary.fail(f);
    await page.goto(YARD_PATH);
    // 요약을 받지 못한 마당은 로그인 전 모습이다(지금 실패 규칙)
    await expect(outsiderTree(page)).toBeVisible();
    await settle(page, y.tracker);
    await expectNoLine(page);
    summary.heal();
    await enter(page, y);
    await expect(line(page)).toBeVisible();
  });
}
