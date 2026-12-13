// 읽기 시트 "질문별로 읽기"(시안 3-1–3-6): 85% 높이·손잡이로 전체 화면, [질문 | 함께한 사람], 질문 줄은 처음 모두 접힘,
// 펼치면 내 답 맨 위 → 가나다순, 답 카드(얼굴·닉네임·본문·서울 날짜 "12월 N일"), 내가 답하지 않은 질문에 빈 자리 없음,
// 나만 보는 답 회색 표시(내 화면만), 공개일 질문 카드(맨 아래), [함께한 사람](나 → 가나다순, 맨 아래 초대),
// 불러오지 못함(Q7-19: 시트 모양 남김 + "다시 시도하기", [질문]과 [함께한 사람]은 따로).
// 명세: design/current/flow-03-reveal.md 3-1–3-6·"기존 시안과 다른 점"(3-2 날짜, 3-3, 3-4)·"문구", flow-03-reveal.html,
// docs/design/flows.md 7절(읽기 시트, 누르는 곳 → 결과, 공개일 질문, Q7-11·Q7-19), 0-14, 계약 answers.md(답 목록·페이지 나누기).
import { expect, test } from "@playwright/test";
import {
  BODY,
  FIFTEEN,
  LATE_JOINERS,
  LATE_JOINERS_ON_REVEAL,
  ME,
  OWNER,
  REVEAL_QUESTION,
  installApi,
  overHundredSeeds,
  q,
  seedsWithoutMe,
  seoulDay,
  standardSeeds,
  type Seed,
} from "./fake-api";
import {
  answerCard,
  answerCards,
  cardNicknames,
  comesBefore,
  foldRow,
  grip,
  inviteButtons,
  myAnswerChip,
  openReadSheet,
  openYard,
  peopleTab,
  personRowNicknames,
  personRows,
  privateChip,
  questionsTab,
  readSheet,
  retryButton,
  revealCard,
  unfold,
  wholeDom,
  writeChip,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 기본 시즌 + 내 질문 1 답을 나만 보는 답으로 */
function withMyPrivateQ1(): Seed[] {
  return standardSeeds().map((s) =>
    s.by === ME && s.q === 1 ? { ...s, private: true } : s,
  );
}

test.describe("reading sheet opens from the tree (3-1, 3-6)", () => {
  test("tree_opens_the_reading_sheet_titled_read_by_question_with_question_and_people_tabs", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await expect(
      readSheet(page).getByText("질문별로 읽기", { exact: true }),
    ).toBeVisible();
    await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(peopleTab(page)).toBeVisible();
  });

  test("reading_sheet_opens_at_eighty_five_percent_height", async ({
    page,
  }) => {
    // 11-18 "질문별 목록 시트 85%", ui README Sheet tall: 공개 후 기본 높이(위 15%)
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await page.waitForTimeout(600);
    const box = await readSheet(page).boundingBox();
    const h = page.viewportSize()?.height ?? 0;
    expect(box).not.toBeNull();
    expect(Math.abs((box?.y ?? 0) - h * 0.15)).toBeLessThanOrEqual(8);
  });

  test("the_handle_makes_the_reading_sheet_full_screen_and_back", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await expect(grip(page)).toHaveAccessibleName("크게 보기");
    await grip(page).click();
    await expect(grip(page)).toHaveAccessibleName("원래 크기로");
    await page.waitForTimeout(600);
    expect((await readSheet(page).boundingBox())?.y ?? 99).toBeLessThanOrEqual(
      1,
    );
    await grip(page).click();
    await expect(grip(page)).toHaveAccessibleName("크게 보기");
  });

  test("every_question_row_starts_folded_with_no_answer_cards_showing", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    for (const x of [q(0), q(1), q(2), REVEAL_QUESTION]) {
      await expect(foldRow(page, x), x.text).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    }
    await expect(answerCards(page)).toHaveCount(0);
  });

  test("question_rows_carry_my_answer_or_write_chips", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await expect(myAnswerChip(page, q(0))).toBeVisible();
    await expect(myAnswerChip(page, q(1))).toBeVisible();
    await expect(writeChip(page, q(2))).toBeVisible();
    await expect(writeChip(page, q(0))).toHaveCount(0);
  });
});

test.describe("unfolding a question (3-2, 3-3)", () => {
  test("unfolding_shows_my_answer_first_then_others_in_ganada_order", async ({
    page,
  }) => {
    // 11-18 읽는 순서: 내 답 맨 위, 나머지 가나다순. 서버(created_at) 순서는 하늘·가람·털실·눈오리
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(0));
    await expect(answerCards(page)).toHaveCount(4);
    expect(await cardNicknames(page)).toEqual([ME, "가람", "눈오리", "하늘"]);
  });

  test("a_post_reveal_answer_follows_the_same_order_rule", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(1));
    expect(await cardNicknames(page)).toEqual([ME, "가람", "눈오리", "다온"]);
  });

  test("answer_card_shows_nickname_body_and_the_seoul_date_it_was_first_left", async ({
    page,
  }) => {
    // 12-06 11차 5: "12월 2일", created_at 기준, Asia/Seoul(Q7-11). 하늘은 12-01 14:59:59Z = 서울 12월 1일, 가람은 15:00Z = 12월 2일
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(0));
    const sky = answerCard(page, "하늘");
    await expect(sky).toContainText("하늘");
    await expect(sky).toContainText(BODY.skyQ0.slice(0, 8));
    await expect(sky).toContainText(seoulDay("2026-12-01T14:59:59Z"));
    await expect(sky).toHaveAccessibleName(/12월 1일/);
    const garam = answerCard(page, "가람");
    await expect(garam).toContainText(seoulDay("2026-12-01T15:00:00Z"));
    await expect(garam).toHaveAccessibleName(/12월 2일/);
  });

  test("a_question_i_did_not_answer_shows_others_without_an_empty_slot_for_me", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(2));
    expect(await cardNicknames(page)).toEqual(["하늘"]);
    await expect(readSheet(page).getByText(/아직|안 씀|비어/)).toHaveCount(0);
  });

  test("my_private_answer_shows_on_my_card_with_the_gray_only_me_label", async ({
    page,
  }) => {
    // 12-05 나만 보는 답 구분(시안 3-3): 내 화면에서만 카드 위 "나만 보는 답"
    await installApi(page, { seeds: withMyPrivateQ1() });
    await openYard(page);
    await openReadSheet(page);
    await expect(privateChip(page, q(1))).toBeVisible();
    await unfold(page, q(1));
    const mine = answerCard(page, ME);
    await expect(mine).toContainText("나만 보는 답");
    await expect(mine).toHaveAccessibleName(/나만 보는 답/);
    expect((await cardNicknames(page))[0]).toBe(ME);
    for (const name of ["가람", "눈오리", "다온"]) {
      await expect(answerCard(page, name)).not.toContainText("나만 보는 답");
    }
  });

  test("others_private_answers_are_nowhere_in_the_reading_sheet", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    for (const x of [q(0), q(1), q(2), REVEAL_QUESTION]) await unfold(page, x);
    const dom = await wholeDom(page);
    expect(dom).not.toContain(BODY.monglQ0);
    expect(dom).not.toContain(BODY.monglQ1);
    await expect(answerCard(page, "몽글")).toHaveCount(0);
  });

  test("an_answer_list_over_one_hundred_follows_next_cursor_and_shows_every_answer_once_in_order", async ({
    page,
  }) => {
    // 계약 페이지 나누기(#44): limit 최대 100. 답 230개라 limit=100으로도 페이지가 넘어간다(M11, 대표 12-10 #221 "제안 1 승인").
    // 한꺼번에 받으면 100 + 100 + 30, 질문별로 받으면 질문 0이 100 + 1(overHundredSeeds).
    const api = await installApi(page, { seeds: overHundredSeeds() });
    const issued = new Set<string>();
    const sent: { cursor: string | null; questionId: string | null }[] = [];
    api.on("GET /invites/{code}/answers", (call, a) => {
      const params = new URL(call.url).searchParams;
      sent.push({
        cursor: params.get("cursor"),
        questionId: params.get("question_id"),
      });
      const reply = a.defaultReply(call);
      const next = (reply.body as { next_cursor?: string | null } | undefined)
        ?.next_cursor;
      if (typeof next === "string") issued.add(next);
      return reply;
    });
    await openYard(page);
    await openReadSheet(page);
    for (const x of [q(0), q(1), q(2), REVEAL_QUESTION]) {
      await unfold(page, x);
    }
    await expect(answerCards(page)).toHaveCount(230);

    // 순서: 질문 순서대로, 질문 안에서는 나 → 가나다순(서버 created_at 순서와 다르다). 중복·누락이 없다.
    const ganada = (xs: readonly string[]) => [...xs].sort();
    const expected = [
      [ME, ...ganada([...FIFTEEN, ...LATE_JOINERS])],
      [ME, ...ganada(FIFTEEN)],
      [ME, ...ganada(FIFTEEN)],
      [
        ME,
        ...ganada([
          ...FIFTEEN,
          ...LATE_JOINERS.slice(0, LATE_JOINERS_ON_REVEAL),
        ]),
      ],
    ].flat();
    expect(await cardNicknames(page)).toEqual(expected);

    // 페이지 넘김이 실제로 일어났다: 요청 2번 이상, 커서를 실은 요청이 하나 이상
    expect(sent.length).toBeGreaterThanOrEqual(2);
    const withCursor = sent.filter((s) => s.cursor !== null);
    expect(withCursor.length).toBeGreaterThanOrEqual(1);
    // 커서는 서버가 준 next_cursor 그대로다(만들거나 고치지 않는다). 마지막 페이지(next_cursor null) 뒤로는 커서가 없다.
    for (const s of withCursor) expect(issued.has(s.cursor ?? "")).toBe(true);
    // 같은 커서를 두 번 보내지 않는다(같은 페이지를 다시 받지 않는다)
    const keys = withCursor.map((s) => `${s.questionId ?? ""}|${s.cursor}`);
    expect(new Set(keys).size).toBe(keys.length);
    // 다 받은 뒤 더 요청하지 않는다
    const settled = sent.length;
    await page.waitForTimeout(800);
    expect(sent.length).toBe(settled);
  });
});

test.describe("reveal question card (3-4)", () => {
  test("reveal_question_card_sits_below_every_other_question", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    const card = revealCard(page);
    await expect(card).toBeVisible();
    await expect(card).toContainText("공개일 질문");
    await expect(card).toContainText(REVEAL_QUESTION.text);
    for (const x of [q(0), q(1), q(2)]) {
      expect(await comesBefore(foldRow(page, x), card), x.text).toBe(true);
    }
  });

  test("all_reveal_questions_have_their_own_cards_in_order_after_the_other_questions", async ({
    page,
  }) => {
    const extra = ["답에서 자주 만난 마음은?", "읽은 뒤 기억하고 싶은 문장은?"];
    await installApi(page, { extraRevealQuestions: extra });
    await openYard(page);
    await openReadSheet(page);

    const cards = revealCard(page);
    const orderedTexts = [REVEAL_QUESTION.text, ...extra];
    await expect(cards).toHaveCount(orderedTexts.length);
    for (const [index, text] of orderedTexts.entries()) {
      await expect(cards.nth(index)).toContainText(text);
      await expect(
        cards.nth(index).getByRole("button", { name: `${text}, 쓰기`, exact: true }),
      ).toBeVisible();
    }
    for (const question of [q(0), q(1), q(2)]) {
      expect(await comesBefore(foldRow(page, question), cards.first())).toBe(true);
    }
  });

  test("reveal_question_card_has_a_fold_row_and_a_write_chip_for_a_reader", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await expect(
      revealCard(page).getByRole("button", {
        name: REVEAL_QUESTION.text,
        exact: true,
      }),
    ).toHaveAttribute("aria-expanded", "false");
    await expect(
      revealCard(page).getByRole("button", {
        name: `${REVEAL_QUESTION.text}, 쓰기`,
        exact: true,
      }),
    ).toBeVisible();
  });

  test("reveal_question_without_answers_unfolds_to_nothing_but_write", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, REVEAL_QUESTION);
    await expect(answerCards(page)).toHaveCount(0);
    await expect(writeChip(page, REVEAL_QUESTION)).toBeVisible();
  });

  test("reveal_question_with_answers_unfolds_to_their_cards", async ({
    page,
  }) => {
    const seeds: Seed[] = [
      ...standardSeeds(),
      {
        by: "가람",
        q: "reveal",
        body: "가람은 지금 조금 떨려요",
        at: "2026-12-25T11:30:00Z",
      },
    ];
    await installApi(page, { seeds });
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, REVEAL_QUESTION);
    expect(await cardNicknames(page)).toEqual(["가람"]);
    await expect(answerCard(page, "가람")).toContainText("12월 25일");
  });
});

test.describe("people tab for a reader (3-5)", () => {
  test("people_tab_lists_me_first_then_ganada_with_invite_at_the_bottom", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await peopleTab(page).click();
    await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
    const others = api
      .participants()
      .filter((p) => !p.is_me)
      .map((p) => p.nickname);
    await expect(personRows(page)).toHaveCount(others.length + 1);
    expect(await personRowNicknames(page)).toEqual([ME, ...[...others].sort()]);
    const invite = readSheet(page).getByRole("button", {
      name: "초대 링크 보내기",
      exact: true,
    });
    await expect(invite).toBeVisible();
    expect(await comesBefore(personRows(page).last(), invite)).toBe(true);
  });

  test("people_tab_includes_the_answerless_owner_and_the_post_reveal_participant", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await peopleTab(page).click();
    const names = await personRowNicknames(page);
    expect(names).toContain(OWNER);
    expect(names).toContain("다온");
  });

  test("answerless_owner_is_first_in_their_own_people_tab", async ({
    page,
  }) => {
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
    });
    await openYard(page);
    await openReadSheet(page);
    await peopleTab(page).click();
    expect((await personRowNicknames(page))[0]).toBe(OWNER);
  });

  test("answerless_owner_reads_others_answers_with_write_chips_everywhere", async ({
    page,
  }) => {
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
    });
    await openYard(page);
    await openReadSheet(page);
    for (const x of [q(0), q(1), q(2), REVEAL_QUESTION])
      await expect(writeChip(page, x), x.text).toBeVisible();
    await unfold(page, q(0));
    expect(await cardNicknames(page)).toEqual(["가람", "눈오리", "하늘"]);
    await expect(answerCard(page, "가람")).toContainText(
      BODY.garamQ0.slice(0, 8),
    );
  });
});

test.describe("reading sheet load failure (Q7-19)", () => {
  for (const kind of ["server-error", "network-cut"] as const) {
    test(`answers_load_failure_keeps_the_sheet_and_retry_loads_again_${kind}`, async ({
      page,
    }) => {
      const api = await installApi(page);
      let broken = true;
      api.on("GET /invites/{code}/answers", () =>
        broken
          ? kind === "server-error"
            ? { status: 500, body: { error: "unavailable" } }
            : { status: 0, abort: true }
          : undefined,
      );
      await openYard(page);
      await openReadSheet(page);
      // 답 목록을 펼칠 때 부르는 구현이면 펼침에서 실패가 드러난다
      await foldRow(page, q(0))
        .click({ timeout: 2000 })
        .catch(() => undefined);
      await expect(retryButton(page)).toBeVisible();
      // 시트 모양(칸)은 남는다
      await expect(questionsTab(page)).toBeVisible();
      await expect(peopleTab(page)).toBeVisible();
      const before = api.callsTo("GET /invites/{code}/answers").length;
      broken = false;
      await retryButton(page).click();
      await expect
        .poll(() => api.callsTo("GET /invites/{code}/answers").length)
        .toBeGreaterThan(before);
      await unfold(page, q(0));
      expect(await cardNicknames(page)).toEqual([ME, "가람", "눈오리", "하늘"]);
      await expect(retryButton(page)).toHaveCount(0);
    });
  }

  test("people_tab_still_works_when_the_answers_list_fails", async ({
    page,
  }) => {
    // [질문]과 [함께한 사람]은 따로 불러오고 따로 실패한다(flows 7 Q7-19, 2절과 같음)
    const api = await installApi(page);
    api.on("GET /invites/{code}/answers", () => ({
      status: 500,
      body: { error: "unavailable" },
    }));
    await openYard(page);
    await openReadSheet(page);
    await peopleTab(page).click();
    await expect(personRows(page).first()).toBeVisible();
    await expect(inviteButtons(page).last()).toBeVisible();
  });
});
