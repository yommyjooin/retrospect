// 다이어리 시즌 안 화면(/diary/{시즌 id})에만 있는 것(#568).
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "한마디를 부르는 답"(다이어리 × 공개 전·지운 시즌·보관·지운 질문은 부르지 않는다,
// 그 밖은 부른다), "다이어리" "한마디 자리 [12/25]" 표(혼자 시즌, 나만 보는 답, 닫힌 시즌), "다이어리 시즌 안 화면에만 있는 것" 표
// (⋯ 는 한 장을 열지 않음, 한 장의 ⋯, 나만 보기 성공은 다시 부르지 않고 열린 채, 지우기 성공은 한 장을 닫고 다음 카드),
// "미리보기할 한마디"(숨김 표시가 아닌 첫 한마디), 경계 표 "답 주인이 한 장에서 최근 한마디를 숨김".
// 07-after-reveal.md "다이어리의 한마디 표시 [12/25]", "`409`가 생기는 경우" 4. features.json steps 6·7·8.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  DELETE_CONFIRM,
  PRIVATE_CONFIRM,
  PRIVATE_TAG,
  ROW_DELETE,
  ROW_PRIVATE,
  actionMenu,
  deleteSheet,
  menuRow,
  privateSheet,
} from "../diary/helpers";
import { DIARY_REVEAL_FUTURE, GET_COMMENTS, ME, PATCH_COMMENT } from "./fake";
import {
  ACTIONS_NAME,
  C_HIDDEN,
  C_MINE,
  C_NEW,
  C_OLD,
  MY_PLACEHOLDER,
  OPEN_WORD,
  answers,
  card,
  commentAt,
  expectShown,
  meMark,
  nextButton,
  onePage,
  openCard,
  openList,
  pageBack,
  pageItems,
  prevButton,
  settle,
  twoOn,
  visibleInputs,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const S = "diary" as const;

// 공개 전 안내 한 줄(flows 11 "다이어리 시즌 안 화면에만 있는 것" "공개 전 시즌", docs/content/diary-before-reveal-note-copy.md).
// 문장이 다시 바뀌면 이 두 상수만 고친다. 혼자 시즌 문장(2-A)은 content-writer가 다시 볼 수 있다.
const REVEAL_DAY = "12월 25일";
const NOTE_LINKED = `${REVEAL_DAY}에 함께 열려요. 그 전에는 다른 사람이 볼 수 없어요.`;
const NOTE_SOLO = `이 시즌은 나만 봐요. ${REVEAL_DAY}에 열려요.`;
/** 어느 안내 문장의 조각이든(공개 후에는 없어야 한다) */
const ANY_NOTE = /열려요|그 전에는|볼 수 없어요|나만 봐요/;

/** 안내 줄이 목록 맨 위(첫 카드 위)에 있다 */
async function expectNoteAboveFirstCard(
  page: Page,
  note: Locator,
  firstQuestion: string,
): Promise<void> {
  await expect(note).toHaveCount(1);
  await expect(note).toBeVisible();
  const n = await note.boundingBox();
  const c = await card(page, firstQuestion).boundingBox();
  expect(
    (n?.y ?? 0) + (n?.height ?? 0),
    "안내 줄은 첫 카드 위",
  ).toBeLessThanOrEqual((c?.y ?? 0) + 1);
}

test.describe("diary answers that never load comments", () => {
  test("a_season_before_reveal_loads_no_comments_and_its_pages_have_no_input", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(3),
      diarySeason: { revealAt: DIARY_REVEAL_FUTURE, title: "2026 연말 회고" },
    });
    await settle(page, 1_500);
    for (const q of o.questions)
      await expect(card(page, q)).toContainText(OPEN_WORD);
    await openCard(page, o.questions[0] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await expect(pageItems(page)).toHaveCount(0);
    await expect(nextButton(page)).toBeVisible();
    await nextButton(page).click();
    await expectShown(page, o.questions, o.questions[1] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await settle(page);
    expect(
      o.comments.callsTo(GET_COMMENTS),
      "공개 전 시즌은 한마디를 부르지 않는다",
    ).toHaveLength(0);
  });

  test("a_deleted_season_loads_no_comments_and_its_pages_have_no_input", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      diarySeason: { deleted: true, title: "지난봄 모임" },
    });
    await settle(page, 1_500);
    await expect(card(page, o.questions[0] ?? "")).toContainText(OPEN_WORD);
    await openCard(page, o.questions[0] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await nextButton(page).click();
    await expect(visibleInputs(page)).toHaveCount(0);
    await settle(page);
    expect(o.comments.callsTo(GET_COMMENTS)).toHaveLength(0);
  });

  test("answers_to_archived_or_deleted_questions_load_no_comments_and_have_no_input", async ({
    page,
  }) => {
    const base = answers(3);
    const o = await openList(page, S, {
      answers: [
        { ...(base[0] ?? { q: "", body: "" }) },
        { ...(base[1] ?? { q: "", body: "" }), questionState: "archived" },
        { ...(base[2] ?? { q: "", body: "" }), questionState: "deleted" },
      ],
      comments: twoOn(S, 0),
    });
    await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
    await settle(page);
    expect(o.ids.map((id) => o.comments.getsOf(id))).toEqual([1, 0, 0]);
    await expect(card(page, o.questions[1] ?? "")).toContainText(OPEN_WORD);
    await expect(card(page, o.questions[2] ?? "")).toContainText(OPEN_WORD);
    await openCard(page, o.questions[1] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await nextButton(page).click();
    await expectShown(page, o.questions, o.questions[2] ?? "");
    await expect(visibleInputs(page)).toHaveCount(0);
    await prevButton(page).click();
    await prevButton(page).click();
    await expectShown(page, o.questions, o.questions[0] ?? "");
    await expect(visibleInputs(page)).toHaveCount(1);
    await settle(page);
    expect(o.ids.map((id) => o.comments.getsOf(id))).toEqual([1, 0, 0]);
  });
});

test.describe("diary note above the list before reveal", () => {
  test("a_linked_season_before_reveal_shows_the_together_note_above_the_list", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      diarySeason: { revealAt: DIARY_REVEAL_FUTURE, title: "2026 연말 회고" },
    });
    const note = page.getByText(NOTE_LINKED, { exact: true });
    await expectNoteAboveFirstCard(page, note, o.questions[0] ?? "");
    await expect(page.getByText(NOTE_SOLO)).toHaveCount(0);
  });

  test("a_solo_season_before_reveal_shows_the_solo_note_without_together", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      diarySeason: {
        revealAt: DIARY_REVEAL_FUTURE,
        solo: true,
        title: "혼자 쓰는 겨울 노트",
      },
    });
    const note = page.getByText(NOTE_SOLO, { exact: true });
    await expectNoteAboveFirstCard(page, note, o.questions[0] ?? "");
    // 혼자 시즌에는 "함께"·"다른 사람"이 맞지 않는다(copy 문서 "문제 두 가지" 2, 2-B를 버린 이유)
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).not.toMatch(/함께/);
    expect(text).not.toMatch(/다른 사람/);
    await expect(page.getByText(NOTE_LINKED)).toHaveCount(0);
  });
});

test.describe("diary answers that load comments", () => {
  test("my_private_answer_shows_comments_and_an_input_for_me", async ({
    page,
  }) => {
    const base = answers(2);
    const o = await openList(page, S, {
      answers: [
        { ...(base[0] ?? { q: "", body: "" }), private: true },
        base[1] ?? { q: "", body: "" },
      ],
      comments: [{ on: 0, by: ME, body: C_MINE, at: commentAt(S, 1) }],
    });
    const c = card(page, o.questions[0] ?? "");
    await expect(c).toContainText(PRIVATE_TAG);
    await expect(c).toContainText(C_MINE);
    await expect(c).toContainText(meMark(ME));
    await openCard(page, o.questions[0] ?? "");
    await expect(onePage(page)).toContainText(PRIVATE_TAG);
    await expect(
      onePage(page).getByPlaceholder(MY_PLACEHOLDER, { exact: true }),
    ).toBeVisible();
  });

  test("a_closed_season_keeps_the_preview_and_the_input", async ({ page }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: twoOn(S, 0),
      diarySeason: { closed: true },
    });
    await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
    // 공개 후 시즌에는 공개 전 안내 줄이 없다
    await expect(page.getByText(ANY_NOTE)).toHaveCount(0);
    await openCard(page, o.questions[0] ?? "");
    await expect(
      onePage(page).getByPlaceholder(MY_PLACEHOLDER, { exact: true }),
    ).toBeVisible();
  });

  test("a_solo_season_after_reveal_shows_my_comment_and_an_input", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: [{ on: 0, by: ME, body: C_MINE, at: commentAt(S, 1) }],
      diarySeason: { solo: true, title: "혼자 쓰는 겨울 노트" },
    });
    await expect(card(page, o.questions[0] ?? "")).toContainText(C_MINE);
    await expect(card(page, o.questions[0] ?? "")).not.toContainText(
      PRIVATE_TAG,
    );
    await expect(page.getByText(ANY_NOTE)).toHaveCount(0);
    await openCard(page, o.questions[0] ?? "");
    await expect(
      onePage(page).getByPlaceholder(MY_PLACEHOLDER, { exact: true }),
    ).toBeVisible();
    await expect(
      onePage(page).getByRole("button", {
        name: "숨긴 한마디 보기",
        exact: true,
      }),
    ).toHaveCount(0);
  });

  test("a_hidden_comment_is_never_the_preview", async ({ page }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: [
        { on: 0, by: "하늘", body: C_OLD, at: commentAt(S, 0) },
        {
          on: 0,
          by: "눈오리",
          body: C_HIDDEN,
          at: commentAt(S, 3),
          hidden: true,
        },
        {
          on: 1,
          by: "눈오리",
          body: C_HIDDEN,
          at: commentAt(S, 3),
          hidden: true,
        },
      ],
    });
    const c0 = card(page, o.questions[0] ?? "");
    await expect(c0).toContainText(C_OLD);
    await expect(c0).not.toContainText(C_HIDDEN);
    // 숨긴 한마디만 있는 답은 "열기"
    await expect(card(page, o.questions[1] ?? "")).toContainText(OPEN_WORD);
    await expect(card(page, o.questions[1] ?? "")).not.toContainText(C_HIDDEN);
  });

  test("hiding_the_preview_comment_on_a_page_moves_the_preview_to_the_next_one", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(2),
      comments: twoOn(S, 0),
    });
    const q = o.questions[0] ?? "";
    await expect(card(page, q)).toContainText(C_NEW);
    await openCard(page, q);
    await pageItems(page)
      .filter({ hasText: C_NEW })
      .getByRole("button", { name: /숨기기/ })
      .click();
    await expect.poll(() => o.comments.callsTo(PATCH_COMMENT).length).toBe(1);
    await expect(pageItems(page).filter({ hasText: C_NEW })).toHaveCount(0);
    await pageBack(page).click();
    await expect(card(page, q)).toContainText(C_OLD);
    await expect(card(page, q)).not.toContainText(C_NEW);
  });
});

test.describe("diary actions menu with the one page", () => {
  test("the_actions_button_on_a_card_opens_the_menu_not_the_page", async ({
    page,
  }) => {
    const o = await openList(page, S, { answers: answers(2) });
    await card(page, o.questions[0] ?? "")
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await expect(actionMenu(page)).toBeVisible();
    await settle(page, 500);
    await expect(onePage(page)).toHaveCount(0);
  });

  test("the_page_has_the_same_actions_button", async ({ page }) => {
    const o = await openList(page, S, { answers: answers(2) });
    await openCard(page, o.questions[0] ?? "");
    await onePage(page)
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await expect(actionMenu(page)).toBeVisible();
    await expect(menuRow(actionMenu(page), ROW_DELETE)).toBeVisible();
  });

  test("deleting_from_a_page_closes_it_and_shows_the_next_card", async ({
    page,
  }) => {
    const o = await openList(page, S, { answers: answers(3) });
    const [, q1, q2] = o.questions as [string, string, string];
    await openCard(page, q1);
    await onePage(page)
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await menuRow(actionMenu(page), ROW_DELETE).click();
    await deleteSheet(page)
      .getByRole("button", { name: DELETE_CONFIRM, exact: true })
      .click();
    await expect(onePage(page)).toHaveCount(0);
    await expect(card(page, q1)).toHaveCount(0);
    await expect(card(page, q2)).toBeInViewport();
  });

  test("making_private_from_a_page_keeps_it_open_and_does_not_reload_comments", async ({
    page,
  }) => {
    const o = await openList(page, S, {
      answers: answers(3),
      comments: twoOn(S, 0),
    });
    const q0 = o.questions[0] ?? "";
    await expect(card(page, q0)).toContainText(C_NEW);
    await openCard(page, q0);
    await onePage(page)
      .getByRole("button", { name: ACTIONS_NAME, exact: true })
      .click();
    await menuRow(actionMenu(page), ROW_PRIVATE).click();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(onePage(page)).toContainText(PRIVATE_TAG);
    await expectShown(page, o.questions, q0);
    await expect(pageItems(page)).toHaveCount(2);
    await settle(page);
    expect(o.comments.getsOf(o.ids[0] ?? "")).toBe(1);
    await pageBack(page).click();
    await expect(card(page, q0)).toContainText(PRIVATE_TAG);
    await expect(card(page, q0)).toContainText(C_NEW);
  });
});

test.describe("diary season head tag", () => {
  // flows 11 "두 화면이 다른 곳" 머리 띠(다이어리): 공개일 줄은 왼쪽부터 공개일 → 꼬리표 "닫힘"/"지운 시즌" → (오른쪽 끝) "마당 보기".
  // "마당 보기" 줄: 지운 시즌에는 없다(invite_code null). 닫힌 시즌에는 꼬리표 "닫힘"과 함께 있다(12-17 대표 #544, #559 뒤).
  // 좁은 폭에서 "마당 보기"가 아랫줄로 내려가는 것은 #619가 맡는다(design/current/diary-1216.md 241). 여기서는 "한 줄"을 보지 않고
  // 순서(공개일 → 꼬리표 → 마당 보기)와 "마당 보기"의 오른쪽 끝이 공개일 줄 칸의 오른쪽 끝인지만 본다(12-20 PM).
  for (const [id, season, tag, hasYard] of [
    ["closed", { closed: true }, "닫힘", true],
    ["deleted", { deleted: true }, "지운 시즌", false],
  ] as const) {
    test(`the_${id}_tag_follows_the_reveal_day_${hasYard ? "and_comes_before_the_yard_link_at_the_right_end" : "and_ends_the_line_without_a_yard_link"}`, async ({
      page,
    }) => {
      const o = await openList(page, S, {
        answers: answers(2),
        diarySeason: season,
      });
      const yard = page.getByRole("link", { name: /마당 보기$/ });
      await expect(
        yard,
        hasYard ? "닫힌 시즌에는 마당 보기가 하나" : "지운 시즌에는 마당 보기가 없다",
      ).toHaveCount(hasYard ? 1 : 0);
      const firstTop = await card(page, o.questions[0] ?? "").evaluate(
        (el) => el.getBoundingClientRect().top,
      );
      const r = await page.evaluate(
        ({ tag, day, above, hasYard }) => {
          type R = { text: string; l: number; r: number; t: number; b: number; node: Node };
          const rects: R[] = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const text = (n.textContent ?? "").trim();
            const el = n.parentElement;
            if (!text || !el || el.closest('[role="dialog"]')) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === "hidden" || cs.display === "none") continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            const b = range.getBoundingClientRect();
            if (!b.width || !b.height || b.bottom > above + 1) continue;
            rects.push({ text, l: b.left, r: b.right, t: b.top, b: b.bottom, node: n });
          }
          const dayLine = rects.find((x) => x.text.includes(day));
          const chip = rects.find((x) => x.text === tag);
          if (!dayLine || !chip) return null;
          const onRow = (x: { t: number; b: number }) => {
            const cy = (x.t + x.b) / 2;
            return cy > dayLine.t && cy < dayLine.b;
          };
          const base = {
            sameRow: onRow(chip),
            afterDay: chip.l >= dayLine.r - 1,
            rightOfChip: rects
              .filter((x) => x !== chip && x.l >= chip.r - 1 && onRow(x))
              .map((x) => x.text),
          };
          if (!hasYard) return { ...base, yard: null };
          const link = Array.from(document.querySelectorAll("a")).find((a) =>
            /마당 보기$/.test((a.getAttribute("aria-label") ?? a.textContent ?? "").trim()),
          );
          if (!link) return { ...base, yard: null };
          // 보이는 글 "마당 보기"의 자리(링크 상자는 누르는 영역 48px을 위해 글보다 크다)
          const lr = document.createRange();
          lr.selectNodeContents(link);
          const lb = lr.getBoundingClientRect();
          // 공개일 줄 칸: 공개일 글과 마당 보기를 함께 품는 가장 가까운 요소. 오른쪽 끝은 안쪽 여백·테두리를 뺀 내용 끝
          let box: Element | null = dayLine.node.parentElement;
          while (box && !box.contains(link)) box = box.parentElement;
          if (!box) return { ...base, yard: null };
          const bs = getComputedStyle(box);
          const boxRight =
            box.getBoundingClientRect().right -
            parseFloat(bs.paddingRight) -
            parseFloat(bs.borderRightWidth);
          // 같은 줄: 세로 범위가 겹친다
          const sameRowAsChip = lb.top < chip.b - 1 && lb.bottom > chip.t + 1;
          return {
            ...base,
            yard: {
              sameRowAsChip,
              rightOfChip: lb.left >= chip.r - 1,
              belowChip: lb.top >= chip.b - 1,
              rightEndGap: Math.abs(lb.right - boxRight),
            },
          };
        },
        { tag, day: "11월 30일", above: firstTop, hasYard },
      );
      expect(r, `머리에 공개일 글과 꼬리표 ${tag}`).not.toBeNull();
      expect(r?.sameRow, "꼬리표는 공개일 글과 같은 줄").toBe(true);
      expect(r?.afterDay, "꼬리표는 공개일 글 뒤").toBe(true);
      if (!hasYard) {
        expect(r?.rightOfChip, "꼬리표가 줄 끝(오른쪽에 같은 줄 글이 없다)").toEqual([]);
        return;
      }
      const y = r?.yard;
      expect(y, "마당 보기와 공개일 줄 칸").toBeTruthy();
      if (y?.sameRowAsChip)
        expect(y.rightOfChip, "같은 줄이면 마당 보기는 꼬리표 오른쪽").toBe(true);
      else expect(y?.belowChip, "아랫줄이면 마당 보기는 꼬리표 아래").toBe(true);
      expect(
        y?.rightEndGap ?? 99,
        "마당 보기의 오른쪽 끝 = 공개일 줄 칸의 오른쪽 끝(1px 안)",
      ).toBeLessThanOrEqual(1);
    });
  }
});
