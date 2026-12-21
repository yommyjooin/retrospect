// 시즌 안 화면 목록 카드(#568): 남의 아지트(/azit/{닉네임}/{코드})와 다이어리(/diary/{시즌 id})가 같은 카드를 쓴다.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" — "목록 카드" 표(표면, 본문 4줄 흐림, 누르는 곳, 글자 링크 없음,
// 입력 줄 0, 카드 아래 띠 × 받음/그 밖, 미리보기할 한마디, "(나)", 개수, 접근성), "한마디를 부르는 답"(남의 아지트 모든 답, 다이어리 그 밖),
// 07-after-reveal.md "시즌 안 화면 목록 카드". features.json season-view-unified steps 1·3·4·8.
// 대표 원문(12-19 #568): "같은 기능을 하는건데 화면이 다른게 이상해", "평평한카드로 해줘", 4줄 "ㅇㅇ", 표시 "x-b-390 · 안 B · 아래 띠 (최근 한마디 + ›)".
// 12-21 대표 #644 3번: "카드열기는 안b가 좋은데, 댓글 없을 때 화살표도 가운데가 아니라 아래쪽 우측에 위치." → 한마디가 없으면 "열기" 띠 없이
// 카드 오른쪽 아래 › 하나(장식). 높이 질문에 "밀림 받아들이기" → 한마디가 오면 띠가 생겨 아래 카드가 밀린다.
import { expect, test } from "@playwright/test";
import { ME, type ScreenId } from "./fake";
import {
  ACTIONS_NAME,
  BANNED_NAMES,
  C_MINE,
  C_NEW,
  C_OLD,
  LONG_TAIL,
  OPEN_WORD,
  answers,
  expectBand,
  expectNoBand,
  card,
  cardButton,
  clippedLines,
  commentAt,
  commentDay,
  expectShown,
  hasFade,
  meMark,
  onePage,
  openList,
  pageBack,
  textAndLabelsOf,
  twoOn,
  viewportTop,
  visibleInputs,
  visibleSends,
  withoutDates,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];

for (const screen of SCREENS) {
  test.describe(`list card on ${screen} season page`, () => {
    test("the_list_has_no_comment_input_however_many_answers", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(5),
        comments: twoOn(screen, 0),
      });
      for (const q of o.questions) await expect(card(page, q)).toHaveCount(1);
      await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
      await expect(visibleInputs(page)).toHaveCount(0);
      await expect(visibleSends(page)).toHaveCount(0);
      // 끝까지 내려도 그대로
      await card(page, o.questions[4] ?? "").scrollIntoViewIfNeeded();
      await expect(visibleInputs(page)).toHaveCount(0);
      await expect(
        page.getByRole("textbox").filter({ visible: true }),
      ).toHaveCount(0);
    });

    test("a_card_has_no_text_links_and_no_named_buttons_besides_the_question", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3, [0]),
        comments: twoOn(screen, 0),
      });
      for (const q of o.questions) {
        const c = card(page, q);
        await expect(c.getByRole("link")).toHaveCount(0);
        const names: string[] = await c
          .getByRole("button")
          .evaluateAll((els) =>
            els.map((el) =>
              (
                el.getAttribute("aria-label") ?? (el as HTMLElement).innerText
              ).trim(),
            ),
          );
        const allowed = screen === "diary" ? [q, ACTIONS_NAME] : [q];
        expect(
          names.filter((n) => !allowed.includes(n)),
          `${q} 카드의 다른 단추`,
        ).toEqual([]);
      }
      for (const name of BANNED_NAMES) {
        await expect(
          page.getByRole("button", { name, exact: true }),
          name,
        ).toHaveCount(0);
        await expect(
          page.getByRole("link", { name, exact: true }),
          name,
        ).toHaveCount(0);
        await expect(page.getByText(name, { exact: true }), name).toHaveCount(
          0,
        );
      }
    });

    test("the_question_button_is_the_card_name_and_covers_the_card", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      const q = o.questions[0] ?? "";
      const c = card(page, q);
      await expect(c).toHaveAttribute(
        "aria-label",
        /^\s*12월 1일에 남긴 답\s*$/,
      );
      const btn = await cardButton(page, q).boundingBox();
      expect(btn?.height ?? 0).toBeGreaterThanOrEqual(48);
    });

    test("a_long_body_stops_after_four_lines_with_a_fade", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(2, [0]) });
      const longCard = card(page, o.questions[0] ?? "");
      const tail = longCard.getByText(LONG_TAIL, { exact: false });
      await expect(tail).toHaveCount(1);
      const lines = await clippedLines(tail);
      expect(lines, "긴 본문은 잘린다").not.toBeNull();
      expect(lines ?? 0).toBeGreaterThan(3.5);
      expect(lines ?? 0).toBeLessThan(5.1);
      expect(await hasFade(longCard), "4줄 끝이 흐려진다").toBe(true);
      // 짧은 답은 잘리지 않는다
      const shortCard = card(page, o.questions[1] ?? "");
      const shortText = shortCard.getByText(answers(2)[1]?.body ?? "", {
        exact: true,
      });
      expect(await clippedLines(shortText)).toBeNull();
    });

    test("the_band_shows_the_newest_comment_with_its_writer_and_no_date", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
      });
      const c = card(page, o.questions[0] ?? "");
      await expect(c).toContainText(C_NEW);
      await expect(c).toContainText("눈오리");
      await expect(c).not.toContainText(C_OLD);
      await expect(c).not.toContainText("하늘");
      await expect(c).not.toContainText(commentDay(screen));
      await expectBand(c, C_NEW);
    });

    test("a_card_without_comments_has_no_band_and_only_a_decorative_arrow_at_the_bottom_right", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
      });
      const withBand = card(page, o.questions[0] ?? "");
      await expectBand(withBand, C_NEW);
      const empty = card(page, o.questions[1] ?? "");
      await expect.poll(() => o.comments.getsOf(o.ids[1] ?? "")).toBe(1);
      await expectNoBand(empty);
      await expect(empty).not.toContainText(/아직|없어요/);
      // 띠 자리를 비워 두지 않는다: 두 카드는 본문 한 줄씩인데, 띠 없는 카드가 띠(사람 아이콘 28)만큼 이상 낮다
      const h = (l: typeof empty) =>
        l.evaluate((el) => el.getBoundingClientRect().height);
      expect(
        (await h(withBand)) - (await h(empty)),
        "띠 없는 카드는 띠 높이를 차지하지 않는다",
      ).toBeGreaterThanOrEqual(28);
      // 접근 이름은 그대로: 카드 "{날짜}에 남긴 답", 단추는 질문 글. ›는 읽히지 않는다
      await expect(empty).toHaveAccessibleName(/에 남긴 답$/);
      await expect(cardButton(page, o.questions[1] ?? "")).toHaveAccessibleName(
        o.questions[1] ?? "",
      );
      expect(await empty.ariaSnapshot()).not.toContain("›");
      expect(await empty.ariaSnapshot()).not.toContain(OPEN_WORD);
    });

    test("my_comment_in_the_band_has_the_me_mark", async ({ page }) => {
      const o = await openList(page, screen, {
        answers: answers(1),
        comments: [
          { on: 0, by: "하늘", body: C_OLD, at: commentAt(screen, 0) },
          { on: 0, by: ME, body: C_MINE, at: commentAt(screen, 2) },
        ],
      });
      const c = card(page, o.questions[0] ?? "");
      await expect(c).toContainText(C_MINE);
      await expect(c).toContainText(meMark(ME));
    });

    test("no_count_of_comments_or_answers_appears_on_cards", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: [
          ...twoOn(screen, 0),
          {
            on: 0,
            by: "다온",
            body: "다온의 한마디",
            at: commentAt(screen, 3),
          },
        ],
      });
      await expect(card(page, o.questions[0] ?? "")).toContainText(
        "다온의 한마디",
      );
      for (const q of o.questions) {
        const t = withoutDates(await textAndLabelsOf(card(page, q)));
        expect(t, `${q} 카드`).not.toMatch(/\d/);
        expect(t).not.toMatch(/개/);
      }
      // 사람 아이콘을 겹쳐 보이지 않는다: 미리보기 사람은 한 명(가장 새 한마디)
      await expect(card(page, o.questions[0] ?? "")).not.toContainText(
        "눈오리",
      );
    });

    test("while_comments_load_the_card_has_no_band_and_the_arriving_preview_pushes_the_next_card_down_by_its_band", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: twoOn(screen, 0),
        noGoto: true,
      });
      const hold = o.comments.holdGet(o.ids[0] ?? "");
      await page.goto(o.path);
      const first = card(page, o.questions[0] ?? "");
      await expect(first).toBeVisible();
      await expect.poll(() => hold.reached()).toBe(true);
      await expectNoBand(first, "불러오는 중");
      const hOf = () =>
        first.evaluate((el) => el.getBoundingClientRect().height);
      const h0 = await hOf();
      const before = await viewportTop(card(page, o.questions[1] ?? ""));
      hold.release();
      await expectBand(first, C_NEW);
      const grow = (await hOf()) - h0;
      const after = await viewportTop(card(page, o.questions[1] ?? ""));
      expect(grow, "띠가 생겨 카드가 커진다").toBeGreaterThanOrEqual(28);
      expect(
        Math.abs(after - before - grow),
        `다음 카드는 띠만큼(${grow}) 밀린다: ${before} → ${after}`,
      ).toBeLessThanOrEqual(1);
    });

    test("tapping_anywhere_on_a_card_opens_that_answer", async ({ page }) => {
      const o = await openList(page, screen, {
        answers: answers(3, [1]),
        comments: twoOn(screen, 1),
      });
      const q = o.questions[1] ?? "";
      await expect(card(page, q)).toContainText(C_NEW);
      // 날짜 줄 왼쪽, 가운데(본문), 띠 왼쪽(미리보기), 띠 오른쪽(›). 다이어리 ⋯(오른쪽 위)는 빼고
      const spots: [number, number][] = [
        [0.1, 0.08],
        [0.5, 0.5],
        [0.2, 0.93],
        [0.92, 0.93],
      ];
      for (const [fx, fy] of spots) {
        await card(page, q).scrollIntoViewIfNeeded();
        const box = await card(page, q).boundingBox();
        if (!box) throw new Error("카드가 보이지 않는다");
        await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
        await expect(onePage(page), `${fx},${fy}`).toBeVisible();
        await expectShown(page, o.questions, q);
        await pageBack(page).click();
        await expect(onePage(page)).toHaveCount(0);
      }
      // 띠 없는 카드의 오른쪽 아래 ›를 눌러도 그 답이 열린다(누르는 면은 카드 전체)
      const bare = o.questions[2] ?? "";
      await expectNoBand(card(page, bare));
      // 좁은 화면(360×740)에서는 scrollIntoViewIfNeeded가 카드 아래 끝을 아래 탭 막대 뒤에 둔다. 가운데로 올린 뒤,
      // 누를 점이 정말 이 카드 위인지(아래 탭·다음 카드가 아닌지) 먼저 본다
      await card(page, bare).evaluate((el) =>
        el.scrollIntoView({ block: "center" }),
      );
      const box = await card(page, bare).boundingBox();
      if (!box) throw new Error("카드가 보이지 않는다");
      const spot = { x: box.x + box.width - 20, y: box.y + box.height - 16 };
      expect(
        await card(page, bare).evaluate(
          (el, p) => el.contains(document.elementFromPoint(p.x, p.y)),
          spot,
        ),
        "오른쪽 아래 › 자리가 화면에 보이고 다른 요소에 덮이지 않았다",
      ).toBe(true);
      await page.mouse.click(spot.x, spot.y);
      await expect(onePage(page), "오른쪽 아래 ›").toBeVisible();
      await expectShown(page, o.questions, bare);
    });

    test("cards_are_flat_paper_with_a_two_pixel_border_and_no_shadow", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      const look = await card(page, o.questions[0] ?? "").evaluate((el) => {
        // 카드 상자: article 자신 또는 article과 같은 크기의 첫 자식
        const r = el.getBoundingClientRect();
        const same = [el, ...Array.from(el.children)].filter((c) => {
          const b = c.getBoundingClientRect();
          return (
            Math.abs(b.width - r.width) <= 1 &&
            Math.abs(b.height - r.height) <= 1
          );
        });
        return same.map((c) => {
          const cs = getComputedStyle(c);
          return { border: cs.borderTopWidth, shadow: cs.boxShadow };
        });
      });
      expect(
        look.some((l) => l.border === "2px" && l.shadow === "none"),
        JSON.stringify(look),
      ).toBe(true);
    });
  });
}
