// #714 2차 20: 읽기 시트 [함께한 사람]은 사람 수와 상관없이 모두 접혀 열리고, 접힌 사람 줄 아래에 그 사람의 첫 답 첫 줄이 보인다.
// 명세: docs/design/flows/07-after-reveal.md "[함께한 사람] 칸: 사람 아래 답 목록 (12-16 #460)" 표 "처음"·"접힌 줄 미리보기 (12-22 #714)"·
// "답 줄 순서", 16-owner-decisions "[함께한 사람] 처음 펼침(#714)", 시안 azit-714-r5.md 5절(R4-A).
// 미리보기의 자리: 그 사람 줄의 위 끝부터 다음 사람 줄의 위 끝(마지막 사람은 시트 아래 끝) 사이에 보이는 글. 펼치면 사람 줄과 펼친 목록 사이.
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  ME,
  OWNER,
  QUESTIONS,
  installApi,
  standardSeeds,
  type Seed,
} from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard,
  personRow,
  personRows,
  readSheet,
  unfoldPerson,
} from "../flow-03/helpers";
import { exactPersonRow, toPeopleTab } from "../read-sheet-people/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function openPeople(page: Page): Promise<void> {
  await openYard(page);
  await openReadSheet(page);
  await toPeopleTab(page);
}

/**
 * 이 사람 줄의 자리(줄 위 끝 ~ 다음 사람 줄 위 끝, 또는 until 요소의 위 끝)에 정말 보이는 글 조각들.
 * 사람 줄 버튼 안이든 밖이든 그 자리에 그려진 글이면 든다.
 */
async function textsInRowSlot(
  page: Page,
  nickname: string,
  untilTop?: number,
): Promise<string[]> {
  const rows = personRows(page);
  const n = await rows.count();
  const tops: number[] = [];
  for (let i = 0; i < n; i += 1)
    tops.push((await rows.nth(i).boundingBox())?.y ?? 0);
  const me = await personRow(page, nickname).boundingBox();
  if (!me) throw new Error(`${nickname} 줄이 없다`);
  const sheet = await readSheet(page).boundingBox();
  const next = tops.filter((t) => t > me.y + 1).sort((a, b) => a - b)[0];
  const bottom =
    untilTop ??
    next ??
    (sheet ? sheet.y + sheet.height : Number.POSITIVE_INFINITY);
  return readSheet(page).evaluate(
    (root, [top, end]) => {
      const out: string[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        const s = (t.textContent ?? "").replace(/\s+/g, " ").trim();
        const el = t.parentElement;
        if (!s || !el) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none") continue;
        if (
          el.closest('[hidden], [aria-hidden="true"][style*="display: none"]')
        )
          continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        const r = range.getBoundingClientRect();
        if (r.width <= 2 || r.height <= 2) continue;
        const mid = r.top + r.height / 2;
        if (mid >= top && mid < end) out.push(s);
      }
      return out;
    },
    [me.y, bottom] as [number, number],
  );
}

/** 글 조각 중 하나가 line의 머리(넘치면 "…"로 줄인 것 포함, 여섯 글자 이상)인가 */
function hasPreviewOf(texts: string[], line: string): boolean {
  return texts.some((t) => {
    const head = t.replace(/…$/, "").trim();
    return head.length >= Math.min(6, line.length) && line.startsWith(head);
  });
}

interface PreviewInfo {
  found: boolean;
  ariaHidden: boolean;
  lines: number;
  cut: boolean;
  text: string;
}

/** 읽기 시트 안에서 line의 머리(6글자 이상, "…" 허용)를 그린 글 요소를 찾아 모양을 잰다 */
async function previewInfo(page: Page, line: string): Promise<PreviewInfo> {
  return readSheet(page).evaluate((root, want) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const raw = (t.textContent ?? "").replace(/\s+/g, " ").trim();
      const head = raw.replace(/…$/, "").trim();
      const el = t.parentElement;
      if (
        !el ||
        head.length < Math.min(6, want.length) ||
        !want.startsWith(head)
      )
        continue;
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
      const r = el.getBoundingClientRect();
      return {
        found: true,
        ariaHidden: !!el.closest('[aria-hidden="true"]'),
        lines: Math.round(r.height / lh),
        cut:
          raw.endsWith("…") ||
          (cs.textOverflow === "ellipsis" &&
            el.scrollWidth > el.clientWidth + 1),
        text: raw,
      };
    }
    return { found: false, ariaHidden: false, lines: 0, cut: false, text: "" };
  }, line);
}

test.describe("people tab starts folded (20)", () => {
  test("with_only_two_people_every_person_row_still_starts_folded", async ({
    page,
  }) => {
    // 시안 r2 R4-C "줄 3개 이하 모두 펼침"을 쓰지 않는다(12-22 밤 대표 "모두 접힘")
    await installApi(page, {
      owner: null,
      seeds: [
        { by: ME, q: 0, body: BODY.meQ0, at: "2026-12-02T01:00:00Z" },
        { by: "하늘", q: 0, body: BODY.skyQ0, at: "2026-12-01T14:59:59Z" },
      ],
    });
    await openPeople(page);
    await expect(personRows(page)).toHaveCount(2);
    for (const name of [ME, "하늘"])
      await expect(personRow(page, name)).toHaveAttribute(
        "aria-expanded",
        "false",
      );
  });

  test("with_three_people_every_person_row_still_starts_folded", async ({
    page,
  }) => {
    await installApi(page, {
      seeds: [
        { by: ME, q: 0, body: BODY.meQ0, at: "2026-12-02T01:00:00Z" },
        { by: "하늘", q: 0, body: BODY.skyQ0, at: "2026-12-01T14:59:59Z" },
      ],
    });
    await openPeople(page);
    await expect(personRows(page)).toHaveCount(3);
    for (const name of [ME, "하늘", OWNER])
      await expect(personRow(page, name)).toHaveAttribute(
        "aria-expanded",
        "false",
      );
  });
});

test.describe("folded person row preview (20)", () => {
  test("a_folded_row_shows_the_first_line_of_that_persons_first_answer", async ({
    page,
  }) => {
    // 하늘: 질문 0(skyQ0) → 질문 2(skyQ2). 첫 답 = 질문 0의 답
    await installApi(page);
    await openPeople(page);
    const texts = await textsInRowSlot(page, "하늘");
    expect(
      hasPreviewOf(texts, BODY.skyQ0),
      `하늘 줄 자리: ${JSON.stringify(texts)}`,
    ).toBe(true);
    expect(hasPreviewOf(texts, BODY.skyQ2), "둘째 답은 미리보기가 아니다").toBe(
      false,
    );
  });

  test("the_preview_has_no_question_text_and_no_stamp_number", async ({
    page,
  }) => {
    await installApi(page);
    await openPeople(page);
    for (const name of [ME, "가람", "하늘", "눈오리", "다온"]) {
      const texts = await textsInRowSlot(page, name);
      for (const x of QUESTIONS)
        expect(texts.join(" "), `${name}: 질문 글 없음`).not.toContain(x.text);
      expect(
        texts.filter((t) => /^[0-9０-９]+$/.test(t)),
        `${name}: 우표 번호 없음`,
      ).toEqual([]);
    }
  });

  test("the_first_answer_follows_the_question_order_not_the_order_it_was_written", async ({
    page,
  }) => {
    // 다온이 공개일 질문 → 질문 2 → 질문 1 → 질문 0 순으로 썼다. 첫 답 = 질문 0의 답(답 줄 순서: 공개 전 질문 → 공개일 질문)
    const q0Body = "다온이 늦게 남긴 웃음 이야기";
    const seeds: Seed[] = [
      ...standardSeeds().filter((s) => s.by !== "다온"),
      {
        by: "다온",
        q: "reveal",
        body: "다온이 공개일에 남긴 마음",
        at: "2026-12-25T10:30:00Z",
      },
      {
        by: "다온",
        q: 2,
        body: "다온은 바느질을 배우고 싶어요",
        at: "2026-12-26T01:00:00Z",
      },
      { by: "다온", q: 1, body: BODY.daonQ1, at: "2026-12-26T01:30:00Z" },
      { by: "다온", q: 0, body: q0Body, at: "2026-12-26T02:00:00Z" },
    ];
    await installApi(page, { seeds });
    await openPeople(page);
    const texts = await textsInRowSlot(page, "다온");
    expect(hasPreviewOf(texts, q0Body), JSON.stringify(texts)).toBe(true);
    for (const other of [
      "다온이 공개일에 남긴 마음",
      "다온은 바느질을 배우고 싶어요",
      BODY.daonQ1,
    ]) {
      expect(hasPreviewOf(texts, other), other).toBe(false);
    }
  });

  test("a_multi_line_first_answer_previews_only_its_first_line", async ({
    page,
  }) => {
    const seeds: Seed[] = standardSeeds().map((s) =>
      s.by === "가람" && s.q === 0
        ? { ...s, body: "첫 줄은 어묵탕 이야기\n둘째 줄은 비밀 이야기" }
        : s,
    );
    await installApi(page, { seeds });
    await openPeople(page);
    const texts = await textsInRowSlot(page, "가람");
    expect(
      hasPreviewOf(texts, "첫 줄은 어묵탕 이야기"),
      JSON.stringify(texts),
    ).toBe(true);
    expect(texts.join(" "), "둘째 줄은 미리보기에 없다").not.toContain(
      "둘째 줄",
    );
  });

  test("an_answerless_owners_row_has_no_preview_line_and_no_placeholder", async ({
    page,
  }) => {
    await installApi(page);
    await openPeople(page);
    // 줄 자리에 닉네임 말고 다른 글(미리보기·"아직 답이 없어요" 같은 자리 채움)이 없다.
    // 줄 안에 따로 붙은 짧은 표(예: 주인 표시)는 이 명세가 정하지 않아, 답·빈 상태로 읽히는 글만 막는다
    const texts = await textsInRowSlot(page, OWNER);
    const extra = texts
      .map((t) => t.replace(OWNER, "").trim())
      .filter((t) => t.length > 0);
    expect(
      extra.filter((t) => /답|아직|없|…/.test(t) || t.length >= 6),
      `솔방울 줄 자리: ${JSON.stringify(texts)}`,
    ).toEqual([]);
  });

  test("unfolding_a_person_removes_the_preview_line_above_the_list", async ({
    page,
  }) => {
    await installApi(page);
    await openPeople(page);
    expect(hasPreviewOf(await textsInRowSlot(page, "하늘"), BODY.skyQ0)).toBe(
      true,
    );
    const panel = await unfoldPerson(page, "하늘");
    const panelTop = (await panel.boundingBox())?.y ?? 0;
    const between = await textsInRowSlot(page, "하늘", panelTop);
    expect(
      hasPreviewOf(between, BODY.skyQ0),
      `펼친 뒤 줄 자리: ${JSON.stringify(between)}`,
    ).toBe(false);
  });

  test("my_row_previews_my_first_answer_even_when_it_is_private_on_my_screen", async ({
    page,
  }) => {
    // 내 질문 0 답을 나만 보는 답으로(질문 1은 보이는 답이라 나는 함께한 사람)
    const seeds = standardSeeds().map((s) =>
      s.by === ME && s.q === 0 ? { ...s, private: true } : s,
    );
    await installApi(page, { seeds });
    await openPeople(page);
    const texts = await textsInRowSlot(page, ME);
    expect(hasPreviewOf(texts, BODY.meQ0), JSON.stringify(texts)).toBe(true);
  });

  test("the_preview_is_aria_hidden_and_the_person_row_name_stays_nickname_and_answer_list", async ({
    page,
  }) => {
    // PM 판단 12-23: 미리보기는 보이는 글이되 aria-hidden. 사람 줄 접근 이름은 지금 그대로("{닉네임}[(나)], 답 목록")
    await installApi(page);
    await openPeople(page);
    const info = await previewInfo(page, BODY.skyQ0);
    expect(info.found, "하늘 미리보기가 그려져 있다").toBe(true);
    expect(info.ariaHidden, "미리보기는 aria-hidden").toBe(true);
    await expect(exactPersonRow(page, "하늘")).toBeVisible();
    await expect(exactPersonRow(page, ME, true)).toBeVisible();
    const snapshot = await readSheet(page).ariaSnapshot();
    expect(snapshot, "접근성 트리에 미리보기 글이 없다").not.toContain(
      BODY.skyQ0.slice(0, 6),
    );
  });

  test("a_long_first_line_is_cut_to_one_line_with_an_ellipsis", async ({
    page,
  }) => {
    // PM 판단 12-23: 첫 줄 = 본문의 첫 줄바꿈까지. 그 줄을 한 줄 말줄임으로
    const longLine =
      "어묵탕을 끓이다가 창밖에 눈이 내려서 한참 동안 냄비 앞에 서서 눈송이를 세었고 그러다 국물이 다 졸아 버렸다";
    const seeds: Seed[] = standardSeeds().map((x) =>
      x.by === "가람" && x.q === 0
        ? { ...x, body: `${longLine}\n둘째 줄 비밀` }
        : x,
    );
    await installApi(page, { seeds });
    await openPeople(page);
    const info = await previewInfo(page, longLine);
    expect(info.found, "가람 미리보기가 그려져 있다").toBe(true);
    expect(info.lines, `한 줄: ${JSON.stringify(info)}`).toBe(1);
    expect(info.cut, `말줄임: ${JSON.stringify(info)}`).toBe(true);
    expect(info.text).not.toContain("둘째 줄");
  });

  test("the_preview_line_carries_no_counts", async ({ page }) => {
    await installApi(page);
    await openPeople(page);
    for (const name of [ME, "가람", "하늘", "눈오리", "다온", OWNER]) {
      const t = (await textsInRowSlot(page, name)).join(" ");
      expect(t, `${name}: 숫자 없음`).not.toMatch(/[0-9０-９]/);
    }
  });
});
