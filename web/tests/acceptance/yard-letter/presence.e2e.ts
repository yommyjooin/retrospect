// 우체통이 있는 때와 없는 때, 그 모습과 이름(#871 10-9 "어느 모습인가" 표, 10-10 문장 1, 2, 3, 8, 13, 25).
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
import { expectReadOnlyWriter } from "../closed-season/helpers";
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
  MINE,
  MY_ANSWERS,
  SAID,
  SECOND,
  THIRD,
  anyMailbox,
  boxOf,
  closeBy,
  enter,
  expectBackOnMailbox,
  expectMailbox,
  expectNewWriter,
  expectNoMailbox,
  expectNoSheet,
  expectSameBox,
  expectYardOnly,
  install,
  letNoticesPass,
  mailbox,
  openYard,
  setLetters,
  watchLooks,
  withMine,
} from "./helpers";

/** 크리스마스 시즌이 지난 시즌이 되는 때: 공개 뒤 14일 */
const PAST_AT = "2027-01-08T19:00:00+09:00";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("the mailbox is there", () => {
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
    test(`s01_one_mailbox_with_the_flag_and_the_words__${id}`, async ({
      page,
    }) => {
      await openYard(page, o);
      await expectMailbox(page, "flag");
    });
  }

  test("s01_one_mailbox_in_a_season_only_for_me", async ({ context }) => {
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
    await expectMailbox(t.a, "flag");
    await mailbox(t.a).click();
    await expectNewWriter(t.a);
    await closeBy(t.a, "back");
    await expect(mailbox(t.a)).toBeFocused();
  });

  for (const isPrivate of [false, true]) {
    test(`s01_with_my_answer_the_mailbox_holds_a_letter__${isPrivate ? "private" : "visible"}`, async ({
      page,
    }) => {
      const y = await openYard(page, { seeds: withMine(isPrivate) });
      await expectMailbox(page, "letter");
      await letNoticesPass(page, y);
      await expectMailbox(page, "letter");
    });
  }

  test("s21_mailbox_follows_my_answer_through_leaving_hiding_and_deleting", async ({
    page,
  }) => {
    const y = await openYard(page);
    await expectMailbox(page, "flag");
    const before = await boxOf(page);
    await mailbox(page).click();
    await paper(page).fill("처음 남기는 글");
    await leaveIn(page).click();
    await expect(toastExactly(page, LEFT)).toBeVisible();
    await expectYardOnly(page);
    await expectMailbox(page, "letter");
    expectSameBox(await boxOf(page), before);
    const mine = y.api.answers.find((a) => a.body === "처음 남기는 글");
    if (!mine) throw new Error("남긴 답이 없다");
    mine.is_private = true;
    await enter(page, y);
    await expectMailbox(page, "letter");
    y.api.answers.splice(y.api.answers.indexOf(mine), 1);
    await enter(page, y);
    await expectMailbox(page, "flag");
    expectSameBox(await boxOf(page), before);
  });

  test("s01_mailbox_comes_after_the_reveal_show_and_not_during_it", async ({
    page,
  }) => {
    const y = await install(page, { revealSeenAt: null });
    await page.goto(YARD_PATH);
    await expect(revealScene(page)).toBeVisible();
    await settle(page, y.tracker);
    await expect(anyMailbox(page)).toHaveCount(0);
    await skipButton(page).click();
    await laterButton(page).click();
    await expectMailbox(page, "flag");
  });

  test("s01_a_person_who_joins_by_answering_gets_the_mailbox", async ({ page }) => {
    // 연출은 전에 봤다(답을 모두 지운 사람)
    const y = await openYard(page, { ...OUTSIDER, revealSeenAt: SEEN_AT });
    await expectNoMailbox(page);
    y.api.answers.push({
      id: "00000000-0000-4000-8000-0000000008a1",
      question_id: y.api.questions[0]?.id ?? "",
      by: "털실",
      created_at: NOW,
      body: "처음 남긴 답",
      is_private: false,
    });
    await enter(page, y);
    await expectMailbox(page, "flag");
  });
});

for (const answered of [false, true]) {
  test(`s03_three_questions_make_one_mailbox_and_only_the_first_counts__${answered ? "first_answered" : "none_answered"}`, async ({
    page,
  }) => {
    const y = await install(page, answered ? { seeds: withMine() } : {});
    setLetters(y.api, [LETTER, SECOND, THIRD]);
    await enter(page, y);
    await expectMailbox(page, answered ? "letter" : "flag");
    for (const other of [LETTER, SECOND, THIRD])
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
    await expectMailbox(page, "flag");
    await mailbox(page).click();
    await expectNewWriter(page, { question: LETTER });
  });
}

test("s03_after_answering_the_first_question_the_mailbox_still_opens_the_first", async ({
  page,
}) => {
  const y = await install(page);
  setLetters(y.api, [LETTER, SECOND, THIRD]);
  await enter(page, y);
  await mailbox(page).click();
  await paper(page).fill("첫 질문의 답");
  await leaveIn(page).click();
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await expectMailbox(page, "letter");
  await mailbox(page).click();
  await expectReadMode(page, "첫 질문의 답");
  await closeBy(page, "close_button");
  await expectMailbox(page, "letter");
});

for (const c of MY_ANSWERS) {
  test(`s08_mailbox_shows_only_its_words_and_has_no_way_to_put_it_away__${c.id}`, async ({
    page,
  }) => {
    const y = await install(page, { seeds: c.seeds() });
    setLetters(y.api, [LETTER, SECOND, THIRD]);
    await enter(page, y);
    await letNoticesPass(page, y);
    await expectMailbox(page, c.mine ? "letter" : "flag");
    const text = await mailbox(page).evaluate((el) =>
      (el as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
    );
    expect(text).toBe(c.mine ? "" : SAID);
    await expect(page.getByText(/열어보기|아직/)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /닫기|치우|숨기|그만/ }),
    ).toHaveCount(0);
  });
}

test.describe("the mailbox is not there", () => {
  const before: YardOptions = {
    revealAt: "2026-12-31T19:00:00+09:00",
    stage: "before_reveal",
  };
  for (const [id, o] of [
    ["closed_season", { closed: true }],
    ["closed_season_of_the_owner", { ...OWNER_WITHOUT_ANSWER, closed: true }],
    ["past_season", { stage: "past" }],
    ["person_who_did_not_join", OUTSIDER],
    ["person_with_only_a_private_answer", PRIVATE_ONLY],
    ["logged_out", { loggedIn: false }],
    ["before_the_reveal", before],
  ] satisfies [string, YardOptions][]) {
    test(`s02_no_mailbox__${id}`, async ({ page }) => {
      await openYard(page, o);
      await expectNoMailbox(page);
    });
  }

  for (const [id, o] of [
    ["closed", { closed: true }],
    ["past", { stage: "past" }],
  ] satisfies [string, YardOptions][]) {
    for (const isPrivate of [false, true]) {
      test(`s02_my_letter_stays_in_a_${id}_season_and_opens_read_only__${isPrivate ? "private" : "visible"}`, async ({
        page,
      }) => {
        const y = await openYard(page, { ...o, seeds: withMine(isPrivate) });
        await expectMailbox(page, "letter");
        await mailbox(page).click();
        await expectReadOnlyWriter(page, MINE);
        await expectNoSheet(page);
        await closeBy(page, "close_button");
        await expectBackOnMailbox(page);
        await settle(page, y.tracker);
        await expectBackOnMailbox(page);
        await expectMailbox(page, "letter");
      });
    }
  }

  for (const answered of [false, true]) {
    test(`s25_nothing_changes_when_the_season_turns_past_while_the_yard_is_open__${answered ? "answered" : "not_answered"}`, async ({
      page,
    }) => {
      // 지난 시즌이 되는 때(2027-01-08 19:00) 1분 앞에 마당을 열었다
      let now = Date.parse(PAST_AT) - 60_000;
      const y = await install(page, {
        ...(answered ? { seeds: withMine() } : {}),
        deviceNow: new Date(now).toISOString(),
        clock: () => new Date(now),
      });
      await enter(page, y);
      await letNoticesPass(page, y);
      const look = answered ? "letter" : "flag";
      await expectMailbox(page, look);
      const before = await boxOf(page);
      const looks = await watchLooks(page);
      now += 120_000;
      await page.clock.fastForward(120_000);
      await letFramesPass(page);
      await expectMailbox(page, look);
      expectSameBox(await boxOf(page), before);
      expect(await looks()).toEqual([look]);
      setSeason(y.api, { stage: "past" });
      await enter(page, y);
      if (answered) await expectMailbox(page, "letter");
      else await expectNoMailbox(page);
    });
  }

  test("s02_no_mailbox__no_reveal_question", async ({ page }) => {
    const y = await install(page);
    setLetters(y.api, []);
    await enter(page, y);
    await expectNoMailbox(page);
  });

  test("s02_no_mailbox__question_text_is_null", async ({ page }) => {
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
    await expectNoMailbox(page);
  });

  test("s02_no_mailbox_when_the_reveal_time_passes_while_the_yard_is_open", async ({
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
    await expectNoMailbox(page);
    now += 120_000;
    setSeason(y.api, { stage: "revealed" });
    await page.clock.fastForward(120_000);
    await settle(page, y.tracker);
    await expect(anyTree(page)).toBeVisible();
    await expectNoMailbox(page);
  });

  test("s02_mailbox_comes_back_when_the_season_is_opened_again", async ({
    page,
  }) => {
    const y = await openYard(page, { closed: true });
    await expectNoMailbox(page);
    setSeason(y.api, { closed: false });
    await enter(page, y);
    await expectMailbox(page, "flag");
  });
});

test("s13_no_mailbox_while_the_summary_is_on_its_way", async ({ page }) => {
  const y = await install(page);
  const summary = missSummary(y.api);
  await page.goto(YARD_PATH);
  await expect.poll(summary.count).toBeGreaterThan(0);
  await letFramesPass(page);
  await expectNoMailbox(page);
  summary.fail("unavailable");
  summary.heal();
  await expectMailbox(page, "flag");
});

for (const f of FAILURES) {
  test(`s13_no_mailbox_when_the_summary_fails__${f}`, async ({ page }) => {
    const y = await install(page);
    const summary = missSummary(y.api);
    summary.fail(f);
    await page.goto(YARD_PATH);
    // 요약을 받지 못한 마당은 로그인 전 모습이다(지금 실패 규칙)
    await expect(outsiderTree(page)).toBeVisible();
    await settle(page, y.tracker);
    await expectNoMailbox(page);
    summary.heal();
    await enter(page, y);
    await expectMailbox(page, "flag");
  });
}
