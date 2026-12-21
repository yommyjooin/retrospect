// 한 장 화면의 한마디 최소 확인(#590 2). 두 화면 공통(남의 아지트는 방문자, 다이어리는 답 주인).
// 앞 판 ../azit-hanmadi의 view·write·failure·principles(#568에서 test.skip, 목록 article 안 한마디를 보던 것)를 대신한다.
// 같은 부품(CardComments)의 자세한 규칙은 ../hanmadi(넘겨보기)가 본다. 여기서는 한 장 화면에서 따로 봐야 하는 것만 본다:
// 한마디 줄의 모양, 방문자에게 숨기기 없음, 입력 줄 200자·붙여 넣기·빈 칸, 끊긴 뒤 한 번만 씀, Retry-After 초를 보이지 않음, 48px·13px·axe.
// 명세: docs/design/flows/07-after-reveal.md "쓰는 곳과 보이는 것"(한마디 한 줄의 모양: 쓴 사람 얼굴·닉네임 + 글 + 날짜(0-16 규칙, 쓴 시각 기준),
// 내가 쓴 한마디 "(나)"·"지우기"·숨기기 없음, 내 답에 달린 남의 한마디 "숨기기"), "화면 상태"(비었거나 공백만 → "쓰기"를 누를 수 없다,
// 200자 → 더 입력되지 않는다, 요청 수 429 → 숫자·남은 초 없음, Retry-After는 화면에 쓰지 않는다), "경계 상황"(끊긴 뒤 "쓰기"를 다시 누름),
// "한마디 요청 결과"(POST 끊김 → 입력 줄 위 오류 줄, 쓴 글 남음, 다시 누르면 다시 보낸다), "권한"(숨기기는 답 주인만).
// 11-azit-diary.md "시즌 안 화면 공통" "한 장 화면"(한마디: 7절 표를 그대로, 그 답 = 지금 보이는 장, 입력 줄: 1–200자·429·쓰기 실패는 7절 그대로),
// "목록 카드" "개수"(한마디 수를 어디에도 보이지 않는다). 원칙: web-client-rules.md 1-3(48px·13px·대비).
import { createRequire } from "node:module";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { findSmallText, findSmallTouchTargets } from "../../e2e/principles";
import { RATE_LIMITED_HINT } from "../hanmadi/helpers";
import { GET_COMMENTS, ME, POST_COMMENT, type ScreenId } from "./fake";
import {
  C_MINE,
  C_NEW,
  C_OLD,
  WROTE_TOAST,
  answers,
  commentAt,
  commentDay,
  meMark,
  onePage,
  openCard,
  openList,
  pageInput,
  pageItems,
  pageList,
  pageSend,
  toast,
  twoOn,
  withoutDates,
  textAndLabelsOf,
} from "./helpers";

const require = createRequire(import.meta.url);
const AXE = require.resolve("axe-core/axe.min.js");

// axe를 넣으려면 CSP를 건너야 한다(../ui/sheet.e2e.ts와 같다)
test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR", bypassCSP: true });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];
const COMMENT_MAX = 200;
const DRAFT = "끊긴 뒤 다시 보낸 한마디";
const FACE = 'svg, img, canvas, [role="img"]';

/** 한 장 안 axe 위반(규칙 이름 + 요소 앞부분). 규칙은 이 화면에 걸리는 것만 고른다 */
async function axeViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const w = window as unknown as {
      axe: {
        run: (
          c: unknown,
          o: unknown,
        ) => Promise<{
          violations: { id: string; nodes: { html: string }[] }[];
        }>;
      };
    };
    const root = Array.from(
      document.querySelectorAll('[role="dialog"][aria-modal="true"]'),
    ).at(-1);
    const res = await w.axe.run(root ?? document.body, {
      runOnly: {
        type: "rule",
        values: [
          "color-contrast",
          "button-name",
          "label",
          "list",
          "listitem",
          "aria-allowed-attr",
          "aria-required-attr",
          "aria-valid-attr",
          "aria-valid-attr-value",
          "nested-interactive",
        ],
      },
      resultTypes: ["violations"],
    });
    return res.violations.flatMap((v) =>
      v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 80)}`),
    );
  });
}

/** 48px·13px·16px(입력칸)·axe를 한 번에 */
async function expectPrinciples(page: Page, what: string): Promise<void> {
  await page.waitForTimeout(400);
  expect(await findSmallTouchTargets(page), `${what}: 48px 미만`).toEqual([]);
  expect(
    await findSmallText(page),
    `${what}: 13px 미만 글자·16px 미만 입력칸`,
  ).toEqual([]);
  expect(await axeViolations(page), `${what}: axe`).toEqual([]);
}

for (const screen of SCREENS) {
  test.describe(`comments on ${screen} one page`, () => {
    test("each_comment_line_shows_the_writers_face_nickname_body_and_seoul_date", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
      });
      await openCard(page, o.questions[0] ?? "");
      await expect(pageItems(page)).toHaveCount(2);
      const lines = [
        { by: "눈오리", body: C_NEW },
        { by: "하늘", body: C_OLD },
      ];
      for (const [i, l] of lines.entries()) {
        const item = pageItems(page).nth(i);
        await expect(item).toContainText(l.by);
        await expect(item).toContainText(l.body);
        await expect(item, "서울 날짜(0-16 규칙, 올해면 연도 없음)").toContainText(
          commentDay(screen),
        );
        expect(
          await item.locator(FACE).count(),
          `줄 ${i}에 쓴 사람 얼굴`,
        ).toBeGreaterThan(0);
      }
    });

    test("a_comment_line_keeps_twelve_pixels_between_the_face_and_the_text_and_the_input_and_send_are_pills", async ({
      page,
    }) => {
      // 12-21 대표 #644 4번 "4-fix": 한마디 줄 얼굴–글 사이 12px(--sp-3), 입력칸·쓰기 버튼은 알약(--r-pill). 앞 판은 토큰이 정의되지 않아 0으로 그려졌다
      const o = await openList(page, screen, {
        answers: answers(1),
        comments: twoOn(screen, 0),
      });
      await openCard(page, o.questions[0] ?? "");
      await expect(pageItems(page)).toHaveCount(2);
      for (const [i, by] of ["눈오리", "하늘"].entries()) {
        const gap = await pageItems(page)
          .nth(i)
          .evaluate(
            (li, [face, name]) => {
              const svg = li.querySelector(face);
              if (!svg) return null;
              // 얼굴 칸: 얼굴 그림을 품은, 글을 품지 않은 가장 큰 조상(줄 안)
              let f: Element = svg;
              while (f.parentElement && f.parentElement !== li && !(f.parentElement.textContent ?? "").includes(name))
                f = f.parentElement;
              // 닉네임 글의 왼쪽 끝(글 범위로 잰다)
              const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
              for (let t = walker.nextNode(); t; t = walker.nextNode()) {
                if (!(t.textContent ?? "").includes(name)) continue;
                const r = document.createRange();
                r.selectNodeContents(t);
                return r.getBoundingClientRect().left - f.getBoundingClientRect().right;
              }
              return null;
            },
            [FACE, by] as const,
          );
        expect(gap, `줄 ${i}: 얼굴 오른쪽 끝 → 닉네임 왼쪽 끝`).not.toBeNull();
        expect(Math.abs((gap ?? 0) - 12), `줄 ${i}: 얼굴–글 ${gap}px`).toBeLessThanOrEqual(1);
      }
      // 알약: 그 요소나 48px 이하 높이의 가까운 조상(감싼 칸) 하나가 둥글기 ≥ 높이의 반
      const pill = (l: Locator) =>
        l.evaluate((el) => {
          const seen: string[] = [];
          for (let n: Element | null = el, k = 0; n && k < 3; n = n.parentElement, k += 1) {
            const r = n.getBoundingClientRect();
            if (r.height > 64) break;
            const rad = parseFloat(getComputedStyle(n).borderTopLeftRadius);
            seen.push(`${n.tagName.toLowerCase()} ${Math.round(r.height)}h r${rad}`);
            if (rad >= r.height / 2 - 1) return "pill";
          }
          return seen.join(" / ");
        });
      expect(await pill(pageInput(page, o)), "입력칸").toBe("pill");
      expect(await pill(pageSend(page)), "쓰기 버튼").toBe("pill");
    });

    test("a_comment_written_late_at_night_utc_shows_the_seoul_date", async ({
      page,
    }) => {
      // UTC로는 전날 15:30, 서울로는 다음 날 00:30. 화면 날짜는 서울 기준
      const at =
        screen === "azit"
          ? "2026-12-25T15:30:00Z" // 서울 12-26 00:30
          : "2026-12-04T15:30:00Z"; // 서울 12-05 00:30
      const o = await openList(page, screen, {
        answers: answers(1),
        comments: [{ on: 0, by: "하늘", body: C_OLD, at }],
      });
      await openCard(page, o.questions[0] ?? "");
      await expect(pageItems(page)).toHaveCount(1);
      await expect(pageItems(page).first()).toContainText(commentDay(screen));
    });

    for (const [id, blank] of [
      ["empty", ""],
      ["spaces", "     "],
      ["tab_and_spaces", " \t  "],
      ["ideographic_space", "　　"],
    ] as const) {
      test(`send_cannot_be_pressed_when_the_input_is_${id}`, async ({
        page,
      }) => {
        const o = await openList(page, screen, { answers: answers(2) });
        await openCard(page, o.questions[0] ?? "");
        await pageInput(page, o).fill(blank);
        await expect(pageSend(page)).toBeDisabled();
        await pageSend(page).click({ force: true });
        await pageInput(page, o).press("Enter");
        await page.waitForTimeout(500);
        expect(o.comments.callsTo(POST_COMMENT)).toHaveLength(0);
      });
    }

    test("typing_more_than_200_characters_stops_at_200_and_sends_exactly_200", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).click();
      await page.keyboard.type("눈".repeat(COMMENT_MAX + 5));
      await expect(pageInput(page, o)).toHaveValue("눈".repeat(COMMENT_MAX));
      await pageSend(page).click();
      await expect(toast(page, WROTE_TOAST)).toBeVisible();
      const posts = o.comments.callsTo(POST_COMMENT);
      expect(posts).toHaveLength(1);
      expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe(
        "눈".repeat(COMMENT_MAX),
      );
    });

    test("pasting_201_characters_keeps_at_most_200", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).click();
      await page.keyboard.insertText("별".repeat(COMMENT_MAX + 1));
      expect(
        [...(await pageInput(page, o).inputValue())].length,
      ).toBeLessThanOrEqual(COMMENT_MAX);
    });

    test("pressing_send_again_after_a_dropped_connection_writes_the_comment_once", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      let n = 0;
      o.comments.on(POST_COMMENT, () =>
        n++ === 0 ? { status: 0, abort: true } : undefined,
      );
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT);
      await pageSend(page).click();
      await expect(
        onePage(page).getByRole("alert").filter({ hasText: /\S/ }).first(),
      ).toBeVisible();
      await expect(pageInput(page, o)).toHaveValue(DRAFT);
      await expect(pageSend(page)).toBeEnabled();
      await pageSend(page).click();
      await expect(toast(page, WROTE_TOAST)).toBeVisible();
      await expect(pageItems(page).first()).toContainText(DRAFT);
      await expect(pageInput(page, o)).toHaveValue("");
      await page.waitForTimeout(500);
      expect(o.comments.callsTo(POST_COMMENT)).toHaveLength(2);
      expect(o.comments.comments.filter((c) => c.body === DRAFT)).toHaveLength(
        1,
      );
      await expect(pageItems(page).filter({ hasText: DRAFT })).toHaveCount(1);
    });

    test("retry_after_seconds_are_never_shown_after_too_many_requests", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      o.comments.on(POST_COMMENT, () => ({
        status: 429,
        body: { error: "too_many_requests" },
        headers: { "retry-after": "37" },
      }));
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill("너무 빨리 쓴 한마디");
      await pageSend(page).click();
      await expect(
        onePage(page).getByRole("status").filter({ hasText: /\S/ }).first(),
      ).toBeVisible();
      await page.waitForTimeout(1_500);
      const all = await page.evaluate(() => document.body.innerText);
      expect(all).not.toContain("37");
      expect(withoutDates(await textAndLabelsOf(onePage(page)))).not.toMatch(
        /\d/,
      );
    });

    test("a_page_with_comments_and_the_input_meets_touch_text_and_axe_rules", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: [
          ...twoOn(screen, 0),
          { on: 0, by: ME, body: C_MINE, at: commentAt(screen, 2) },
        ],
      });
      await openCard(page, o.questions[0] ?? "");
      await expect(pageItems(page)).toHaveCount(3);
      await expectPrinciples(page, "한마디가 있는 한 장");
      // 한마디 셋: 날짜를 뺀 글·라벨에 숫자(개수)가 없다
      expect(withoutDates(await textAndLabelsOf(onePage(page)))).not.toMatch(
        /\d/,
      );
    });

    test("a_page_whose_comments_failed_to_load_meets_touch_text_and_axe_rules", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        noGoto: true,
      });
      o.comments.on(GET_COMMENTS, () => ({
        status: 503,
        body: { error: "service_unavailable" },
      }));
      await page.goto(o.path);
      await openCard(page, o.questions[0] ?? "");
      await expect(
        onePage(page).getByRole("button", { name: "다시 시도하기", exact: true }),
      ).toBeVisible();
      await expectPrinciples(page, "한마디 불러오기 실패 한 장");
    });

    test("a_page_with_a_write_error_line_meets_touch_text_and_axe_rules", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      o.comments.on(POST_COMMENT, () => ({
        status: 503,
        body: { error: "service_unavailable" },
      }));
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill("보내지 못한 한마디");
      await pageSend(page).click();
      await expect(
        onePage(page).getByRole("alert").filter({ hasText: /\S/ }).first(),
      ).toBeVisible();
      await expectPrinciples(page, "한마디 쓰기 실패 한 장");
    });

    test("a_page_with_the_wait_line_after_too_many_requests_meets_touch_text_and_axe_rules", async ({
      page,
    }) => {
      // #614 완료 기준: 429 기다림 줄("잠시 뒤에 다시 써 주세요.", role=status)도 어두운 바탕 위에서 대비 AA
      const o = await openList(page, screen, { answers: answers(2) });
      o.comments.on(POST_COMMENT, () => ({
        status: 429,
        body: { error: "too_many_requests" },
        headers: { "retry-after": "37" },
      }));
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill("너무 빨리 쓴 한마디");
      await pageSend(page).click();
      await expect(
        onePage(page).getByRole("status").filter({ hasText: RATE_LIMITED_HINT }).first(),
      ).toBeVisible();
      await expectPrinciples(page, "한마디 요청 수 기다림 줄 한 장");
    });
  });
}

test.describe("a visitor on someone else's one page", () => {
  test("a_visitor_sees_no_hide_controls_and_my_own_comment_has_only_delete", async ({
    page,
  }) => {
    // 남의 아지트: 나(털실)는 답 주인(가람)이 아니다. 숨기기·"숨긴 한마디 보기"·"다시 보이기"는 답 주인에게만 있다.
    // 답 주인이 숨긴 내 한마디도 나에게는 그대로 보이고(계약 is_hidden은 나에게 null), "숨"이라는 표시가 없다.
    const o = await openList(page, "azit", {
      answers: answers(2),
      comments: [
        ...twoOn("azit", 0),
        { on: 0, by: ME, body: C_MINE, at: commentAt("azit", 2), hidden: true },
      ],
    });
    await openCard(page, o.questions[0] ?? "");
    await expect(pageItems(page)).toHaveCount(3);
    await expect(
      onePage(page).getByRole("button", { name: /숨기기|숨긴 한마디 보기|다시 보이기/ }),
    ).toHaveCount(0);
    const mine = pageItems(page).filter({ hasText: C_MINE });
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText(meMark(ME));
    await expect(mine.getByRole("button", { name: /지우기/ })).toHaveCount(1);
    await expect(mine).not.toContainText("숨");
    for (const other of [C_NEW, C_OLD]) {
      const line = pageItems(page).filter({ hasText: other });
      await expect(line.getByRole("button")).toHaveCount(0);
      await expect(line).not.toContainText(/\(나\)/);
    }
    await expect(pageList(page)).toBeVisible();
  });
});
