// 12-22 #691 기념품 이름 줄과 우표(엽서 카드): 이름 표("2026 회고 트리", 색 0번), 표에 없으면 "{해} {오브제 기본 이름}", 화면 읽기는 이름 한 번,
// 소인은 해 네 자리만 담고 aria-hidden, 우표 색 = 색 칸 또는 공식 (시작 번호 + (해 − 2026)) mod 12, 그림은 우표 가운데, 곧 올 기념품은 그림만 흐림,
// 이름 줄은 한 줄 + 말줄임.
// 명세: docs/design/flows/11-azit-diary.md "기념품 이름 줄과 우표 (12-22 #691)"(이름 표, 항목 표, 이름 표에 없을 때, 경계), 기념품 목록의 항목 "글" 줄,
// docs/design/system.md 7-1(토큰 --postage-N-face·--postage-N-art, --postmark), requirements/azit.md 12-22 줄. 대표 원문 flows 16-B "기념품 이름 (#691)"·"우표 색 (#691)".
// 가짜 API = ../azit-tab/fake-api.ts(지금 = 서울 2026-12-20 낮). 2027 기념품은 가짜 응답으로 만든다(계약상 곧 올 기념품의 해 = 공개일의 서울 해).
import { expect, test, type Page } from "@playwright/test";
import { received, upcoming, type MyKeepsake } from "../azit-tab/fake-api";
import {
  COPY,
  itemOf,
  keepsakeName,
  openAzit,
  readableTextOf,
  waitRoom,
} from "../azit-tab/helpers";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import { postageIndex, spokenIn, stampParts, tokenColor } from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(async ({ context }) => {
  await useNormalBubbleEdition(context);
});

const XMAS = "2026-12-25T19:00:00+09:00";
/** 서울 2027-01-01 00:00 공개(기념품 해 2027, 이름 표에 없음) */
const NEW_YEAR = "2026-12-31T15:00:00Z";

/** 정한 이름(이 파일에서는 helpers keepsakeName을 거치지 않고 글자로 적는다) */
const TREE_2026 = "2026 회고 트리";
const TREE_2027 = "2027 크리스마스 트리";
const TREE_2025 = "2025 크리스마스 트리";

async function openWith(page: Page, keepsakes: MyKeepsake[]): Promise<void> {
  await openAzit(page, { keepsakes });
  await waitRoom(page);
  await expect(page.getByRole("listitem").first()).toBeVisible();
}

const yearCount = (s: string, year: number) =>
  (s.match(new RegExp(`(?<!\\d)${year}(?!\\d)`, "g")) ?? []).length;

// ---------------------------------------------------------------------------------------------------------------
test.describe("keepsake name line (12-22 #691)", () => {
  test("received_tree_2026_card_name_line_is_2026_reminiscence_tree_from_the_name_table", async ({
    page,
  }) => {
    await openWith(page, [received(2026)]);
    const item = itemOf(page, 2026);
    await expect(item.getByText(TREE_2026, { exact: true })).toBeVisible();
    expect(
      await readableTextOf(item),
      "읽히는 글은 이름뿐(받은 기념품은 줄 없음)",
    ).toBe(TREE_2026);
  });

  test("upcoming_tree_2026_card_shows_the_same_name_and_the_reveal_day_line", async ({
    page,
  }) => {
    await openWith(page, [upcoming(XMAS)]);
    const item = itemOf(page, 2026);
    await expect(item.getByText(TREE_2026, { exact: true })).toBeVisible();
    const text = await readableTextOf(item);
    expect(text.startsWith(TREE_2026), text).toBe(true);
    expect(text).toContain(COPY.upcomingLine("12월 25일"));
  });

  for (const [id, keepsake, name, year] of [
    ["upcoming-2027", upcoming(NEW_YEAR), TREE_2027, 2027],
    ["received-2027", received(2027), TREE_2027, 2027],
    ["received-2025", received(2025), TREE_2025, 2025],
  ] as const) {
    test(`a_year_missing_from_the_name_table_shows_year_and_default_object_name_${id}`, async ({
      page,
    }) => {
      // 이름 표에 없는 (오브제, 해): "{해} {오브제 기본 이름}"(트리 = "크리스마스 트리"). 대표가 짓지 않은 이름을 지어내지 않는다
      await openWith(page, [keepsake]);
      const item = itemOf(page, year);
      await expect(item.getByText(name, { exact: true })).toBeVisible();
      expect(await readableTextOf(item)).not.toContain("회고");
    });
  }

  test("two_years_of_the_tree_are_told_apart_by_their_name_lines", async ({
    page,
  }) => {
    await openWith(page, [upcoming(NEW_YEAR), received(2026), received(2025)]);
    for (const [y, n] of [
      [2027, TREE_2027],
      [2026, TREE_2026],
      [2025, TREE_2025],
    ] as const) {
      await expect(itemOf(page, y).getByText(n, { exact: true })).toHaveCount(
        1,
      );
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("screen reading of the postcard (12-22 #691)", () => {
  test("received_card_reads_the_name_once_and_the_year_only_once", async ({
    page,
  }) => {
    await openWith(page, [received(2026)]);
    const item = itemOf(page, 2026);
    const spoken = await spokenIn(item);
    expect(spoken).toContain(TREE_2026);
    expect(yearCount(spoken, 2026), `해를 두 번 읽지 않는다: ${spoken}`).toBe(
      1,
    );
  });

  test("upcoming_card_reads_the_name_once_then_the_reveal_day_line", async ({
    page,
  }) => {
    await openWith(page, [upcoming(XMAS)]);
    const spoken = (await spokenIn(itemOf(page, 2026))).replace(/\s+/g, " ");
    expect(yearCount(spoken, 2026), `해를 두 번 읽지 않는다: ${spoken}`).toBe(
      1,
    );
    const at = spoken.indexOf(TREE_2026);
    expect(at, "이름을 읽는다").toBeGreaterThanOrEqual(0);
    expect(
      spoken.indexOf(COPY.upcomingLine("12월 25일")),
      "이어서 공개일 줄",
    ).toBeGreaterThan(at);
  });

  for (const [id, keepsake, year] of [
    ["received-2026", received(2026), 2026],
    ["upcoming-2026", upcoming(XMAS), 2026],
    ["received-2025", received(2025), 2025],
  ] as const) {
    test(`postmark_holds_only_the_four_digit_year_is_aria_hidden_and_at_least_13px_${id}`, async ({
      page,
    }) => {
      await openWith(page, [keepsake]);
      const item = itemOf(page, year);
      const parts = await stampParts(item, null, year, keepsakeName(year));
      expect(
        parts.postmarks.length,
        "소인 글(해 네 자리)이 보인다",
      ).toBeGreaterThanOrEqual(1);
      for (const p of parts.postmarks) {
        expect(p.hidden, "소인은 aria-hidden").toBe(true);
        expect(p.fontPx, "소인 글자 13px 이상").toBeGreaterThanOrEqual(13);
      }
      expect(
        parts.hiddenText.replace(/\s+/g, ""),
        "숨은 부분의 글은 해뿐(찍은 날·차례 없음)",
      ).toBe(String(year));
    });
  }
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("postage stamp colors and layout (12-22 #691, system.md 7-1)", () => {
  test("postage_tokens_for_all_twelve_colors_and_the_postmark_exist", async ({
    page,
  }) => {
    await openWith(page, [received(2026)]);
    for (let n = 0; n < 12; n += 1) {
      expect(
        await tokenColor(page, `--postage-${n}-face`),
        `--postage-${n}-face`,
      ).not.toBeNull();
      expect(
        await tokenColor(page, `--postage-${n}-art`),
        `--postage-${n}-art`,
      ).not.toBeNull();
    }
    expect(await tokenColor(page, "--postmark")).not.toBeNull();
  });

  // 색 번호: 이름 표 색 칸(2026 트리 = 0) 또는 공식 (시작 번호 + (해 − 2026)) mod 12, 시작 번호 트리 0·케이크 8
  const CASES: [string, MyKeepsake, number, string, number][] = [
    ["tree-2026-table-color-0", received(2026), 2026, "tree", 0],
    ["tree-2027-formula-1", upcoming(NEW_YEAR), 2027, "tree", 1],
    [
      "tree-2025-formula-negative-wraps-to-11",
      received(2025),
      2025,
      "tree",
      11,
    ],
    ["tree-2038-thirteenth-year-wraps-to-0", received(2038), 2038, "tree", 0],
    ["cake-2026-formula-8", received(2026, null, "cake"), 2026, "cake", 8],
    ["cake-2025-formula-7", received(2025, null, "cake"), 2025, "cake", 7],
  ];
  for (const [id, keepsake, year, obj, expected] of CASES) {
    test(`stamp_face_uses_the_postage_color_of_the_table_or_the_formula_${id}`, async ({
      page,
    }) => {
      expect(postageIndex(year, obj), "시험의 공식 셈").toBe(expected);
      await openWith(page, [keepsake]);
      const item = itemOf(page, year, obj);
      await expect(item).toBeVisible();
      const face = await tokenColor(page, `--postage-${expected}-face`);
      expect(face, `--postage-${expected}-face`).not.toBeNull();
      const parts = await stampParts(item, face, year, keepsakeName(year, obj));
      expect(
        parts.face,
        `우표 면이 --postage-${expected}-face 색이다`,
      ).not.toBeNull();
    });
  }

  test("tree_and_cake_of_the_same_year_get_different_stamp_colors_without_a_chosen_color", async ({
    page,
  }) => {
    await openWith(page, [received(2025), received(2025, null, "cake")]);
    const tree = await tokenColor(
      page,
      `--postage-${postageIndex(2025, "tree")}-face`,
    );
    const cake = await tokenColor(
      page,
      `--postage-${postageIndex(2025, "cake")}-face`,
    );
    expect(tree).not.toBe(cake);
    expect(
      (
        await stampParts(
          itemOf(page, 2025, "tree"),
          tree,
          2025,
          keepsakeName(2025),
        )
      ).face,
    ).not.toBeNull();
    expect(
      (
        await stampParts(
          itemOf(page, 2025, "cake"),
          cake,
          2025,
          keepsakeName(2025, "cake"),
        )
      ).face,
    ).not.toBeNull();
  });

  for (const [id, keepsake, year] of [
    ["received", received(2026), 2026],
    ["upcoming", upcoming(XMAS), 2026],
  ] as const) {
    test(`stamp_sits_left_of_the_name_line_with_the_picture_centered_and_the_postmark_bottom_right_${id}`, async ({
      page,
    }) => {
      await openWith(page, [keepsake]);
      const item = itemOf(page, year);
      const face = await tokenColor(
        page,
        `--postage-${postageIndex(year)}-face`,
      );
      const parts = await stampParts(item, face, year, TREE_2026);
      const f = parts.face;
      if (!f) throw new Error("우표 면이 없다");
      expect(parts.faceHidden, "우표 그림 칸은 aria-hidden").toBe(true);
      const nameBox = await item
        .getByText(TREE_2026, { exact: true })
        .boundingBox();
      if (!nameBox) throw new Error("이름 줄이 없다");
      expect(f.x + f.width, "우표 칸은 이름 줄 왼쪽").toBeLessThanOrEqual(
        nameBox.x + 1,
      );
      const art = parts.art;
      expect(art, "우표 안 그림(svg·img·canvas)").not.toBeNull();
      if (art) {
        expect(
          Math.abs(art.x + art.width / 2 - (f.x + f.width / 2)),
          "그림 가로 가운데",
        ).toBeLessThanOrEqual(2);
        expect(
          Math.abs(art.y + art.height / 2 - (f.y + f.height / 2)),
          "그림 세로 가운데",
        ).toBeLessThanOrEqual(2);
      }
      const pm = parts.postmarks[0];
      expect(pm, "소인").toBeTruthy();
      if (pm) {
        const cx = pm.box.x + pm.box.width / 2;
        const cy = pm.box.y + pm.box.height / 2;
        expect(cx, "소인은 우표 오른쪽 절반").toBeGreaterThanOrEqual(
          f.x + f.width / 2,
        );
        expect(cy, "소인은 우표 아래쪽 절반").toBeGreaterThanOrEqual(
          f.y + f.height / 2,
        );
        expect(
          pm.box.x + pm.box.width,
          "소인이 우표 칸 밖으로 나가지 않는다(테두리 여유 8)",
        ).toBeLessThanOrEqual(f.x + f.width + 8);
        expect(pm.box.y + pm.box.height).toBeLessThanOrEqual(
          f.y + f.height + 8,
        );
      }
    });
  }

  test("upcoming_card_blurs_only_the_picture_and_keeps_the_face_postmark_and_name_sharp", async ({
    page,
  }) => {
    await openWith(page, [upcoming(XMAS)]);
    const item = itemOf(page, 2026);
    const face = await tokenColor(page, `--postage-${postageIndex(2026)}-face`);
    const parts = await stampParts(item, face, 2026, TREE_2026);
    const f = parts.face;
    if (!f) throw new Error("우표 면이 없다");
    expect(parts.blurred.length, "흐린 그림이 있다").toBeGreaterThanOrEqual(1);
    for (const b of parts.blurred) {
      expect(b.holdsFace, "우표 면은 흐리지 않는다").toBe(false);
      expect(b.holdsText, "소인·이름 줄은 흐리지 않는다").toBe(false);
      const cx = b.box.x + b.box.width / 2;
      const cy = b.box.y + b.box.height / 2;
      expect(
        cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height,
        "흐린 것은 우표 면 안의 그림",
      ).toBe(true);
    }
  });

  test("received_card_has_no_blur", async ({ page }) => {
    await openWith(page, [received(2026)]);
    const parts = await stampParts(itemOf(page, 2026), null, 2026, TREE_2026);
    expect(parts.blurred).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
for (const [id, viewport] of [
  ["w360", { width: 360, height: 740 }],
  ["w390", { width: 390, height: 844 }],
  ["w1280", { width: 1280, height: 800 }],
] as const) {
  test.describe(`name line is one line with an ellipsis ${id}`, () => {
    test.use({ viewport });

    test(`name_line_is_one_line_and_ends_with_an_ellipsis_when_it_overflows_${id}`, async ({
      page,
    }) => {
      await openWith(page, [upcoming(XMAS), received(2025)]);
      for (const [y, n] of [
        [2026, TREE_2026],
        [2025, TREE_2025],
      ] as const) {
        const line = itemOf(page, y).getByText(n, { exact: true });
        await expect(line).toBeVisible();
        const style = await line.evaluate((el) => {
          const cs = getComputedStyle(el);
          const range = document.createRange();
          range.selectNodeContents(el);
          const tops = new Set(
            Array.from(range.getClientRects())
              .filter((r) => r.width > 0)
              .map((r) => Math.round(r.top)),
          );
          return {
            ws: cs.whiteSpace,
            to: cs.textOverflow,
            ox: cs.overflowX,
            lines: tops.size,
          };
        });
        expect(style.lines, `${n}: 한 줄`).toBe(1);
        expect(["nowrap", "pre"], `${n}: 줄을 바꾸지 않는다`).toContain(
          style.ws,
        );
        expect(style.to, `${n}: 넘치면 말줄임(…)`).toBe("ellipsis");
        expect(["hidden", "clip"], `${n}: 넘친 글을 자른다`).toContain(
          style.ox,
        );
      }
    });
  });
}
