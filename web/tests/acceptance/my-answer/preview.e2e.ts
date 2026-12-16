// #479: 질문 목록의 내 답 미리보기.
// 명세: docs/design/flows/02-yard-before.md "내 답 미리보기"(질문 아래 내 답 두 줄 + "…", 줄바꿈은 빈칸 하나, 나만 보는 답은 앞에 회색
// "나만 보는 답", 날짜·글자 수·개수 없음, 닫힌 시즌도, 서버가 준 내 답만·기기의 쓰던 글은 쓰지 않음), "내 답 미리보기 × 경계"
// (고쳐 남김·다시 남기기 뒤 바로 바뀜, 로그인 전·내 답 없음 → 없음), 07-after-reveal.md "읽기 시트 [질문] × 내 답이 있는 질문 줄(접힘)"
// (펼치면 숨김), "열린 시즌 × '내 답' 칩의 접근 이름"(미리보기는 aria-describedby, 나만 보는 답이면 앞에 "나만 보는 답, "),
// 요구사항 my-answer-read-edit.md "내 답 미리보기", 원칙(AGENTS.md: 공개일 전 남의 답은 서버가 내려주지 않는다, 화면도 그리지 않는다).
// 모양 design/current/my-answer-479.md 3절. 문구 docs/content/my-answer-read-edit-copy.md 6·8b.
// 테스트하지 않는 것: "…"의 모양(README "모호한 점"), 혼자 시즌.
import { expect, test, type Page } from "@playwright/test";
import fc from "fast-check";
import {
  installApi as installBeforeApi,
  newId,
  q,
  type AnswerItem,
  type MineSeed,
} from "../flow-02/fake-api";
import { openSheet, openYard, questionSheet } from "../flow-02/helpers";
import { SAVED_ICON } from "../flow-01/fake-api";
import {
  installApi as installAfterApi,
  BODY,
  ME,
  SEEN_AT,
  q as qAfter,
  seedsWithoutMe,
  standardSeeds,
} from "../flow-03/fake-api";
import {
  foldRow,
  openReadSheet,
  openYard as openRevealedYard,
  outsiderTree,
  readSheet,
} from "../flow-03/helpers";
import { installBefore } from "../closed-season/helpers";
import {
  PRIVATE_MARK,
  appendText,
  closeEdit,
  closeRead,
  collapse,
  comesBefore,
  discardConfirm,
  editButton,
  expectReadMode,
  leaveAgainIn,
  leaveIn,
  mineChip,
  mineRow,
  newRow,
  previewOf,
  privateMineChip,
  privateMineRow,
  rowTextAround,
  toastExactly,
  visibleLineCount,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];
/** 여러 줄, 두 줄을 넘는 긴 글(숫자 없음) */
const LONG_MULTILINE = [
  "첫째 줄은 아침에 뜨개바늘을 꺼낸 이야기",
  "둘째 줄은 털실 가게 사장님과 나눈 긴 수다",
  "셋째 줄은 목도리를 받은 친구가 웃던 얼굴",
  "넷째 줄은 남은 털실로 작은 장갑을 뜬 저녁",
  "다섯째 줄은 다음 겨울에 뜨고 싶은 담요 이야기",
].join("\n");

async function openBeforeSheet(page: Page, mine: MineSeed[] = TWO_VISIBLE) {
  const api = await installBeforeApi(page, { mine });
  await openYard(page);
  await openSheet(page);
  return api;
}

test.describe("my answer preview in the question sheet before reveal (02 내 답 미리보기)", () => {
  test("each_answered_question_row_shows_a_preview_of_my_server_body", async ({
    page,
  }) => {
    await openBeforeSheet(page);
    for (const [x, body] of [
      [q(0), MY_Q0],
      [q(1), MY_Q1],
    ] as const) {
      const pv = previewOf(questionSheet(page), body);
      await expect(pv, `${x.text}의 미리보기`).toBeVisible();
      expect(
        await comesBefore(
          questionSheet(page).getByText(x.text, { exact: true }).first(),
          pv,
        ),
        "질문 아래",
      ).toBe(true);
    }
    await expect(
      newRow(page, q(2)),
      '내 답 없는 줄은 "쓰기" 그대로',
    ).toBeVisible();
  });

  test("my_answer_row_is_described_by_its_preview_and_the_preview_is_not_in_the_row_name", async ({
    page,
  }) => {
    await openBeforeSheet(page);
    await expect(
      mineRow(page, q(0)),
      '이름은 "{질문}, 내 답 보기" 그대로(미리보기 글 없음)',
    ).toBeVisible();
    await expect(mineRow(page, q(0))).toHaveAccessibleDescription(
      new RegExp(collapse(MY_Q0).split(" ")[0] ?? ""),
    );
    await expect(mineRow(page, q(0))).not.toHaveAccessibleDescription(
      new RegExp(PRIVATE_MARK),
    );
  });

  test("preview_shows_line_breaks_as_single_spaces_and_at_most_two_lines", async ({
    page,
  }) => {
    await openBeforeSheet(page, [
      { question: 0, body: LONG_MULTILINE },
      { question: 1, body: MY_Q1 },
    ]);
    const pv = previewOf(questionSheet(page), LONG_MULTILINE);
    await expect(pv).toBeVisible();
    await pv.scrollIntoViewIfNeeded();
    const text = await pv.innerText();
    expect(text, "줄바꿈이 보이지 않는다").not.toContain("\n");
    expect(collapse(text)).toContain(
      "첫째 줄은 아침에 뜨개바늘을 꺼낸 이야기 둘째 줄은",
    );
    const lines = await visibleLineCount(pv);
    expect(lines, "보이는 줄은 두 줄까지").toBeLessThanOrEqual(2);
    expect(lines).toBeGreaterThanOrEqual(1);
  });

  test("a_short_answer_preview_is_one_line", async ({ page }) => {
    await openBeforeSheet(page, [
      { question: 0, body: "눈" },
      { question: 1, body: MY_Q1 },
    ]);
    const pv = questionSheet(page).getByText(/^\s*눈\s*$/);
    await expect(pv).toBeVisible();
    expect(await visibleLineCount(pv)).toBe(1);
  });

  test("preview_row_has_no_dates_counts_or_lengths", async ({ page }) => {
    await openBeforeSheet(page);
    for (const [x, body] of [
      [q(0), MY_Q0],
      [q(1), MY_Q1],
    ] as const) {
      const row = await rowTextAround(
        previewOf(questionSheet(page), body),
        x.text,
      );
      expect(row, "질문 줄을 찾았다").toContain(x.text);
      expect(row, "숫자(날짜·글자 수·개수) 없음").not.toMatch(/[0-9０-９]/);
      expect(row).not.toMatch(/글자|개의 답|월\s|일 전|어제|오늘/);
    }
  });

  test("private_answer_preview_starts_with_the_private_mark", async ({
    page,
  }) => {
    await openBeforeSheet(page, [
      { question: 0, body: MY_Q0, is_private: true },
      { question: 1, body: MY_Q1 },
    ]);
    const row = privateMineRow(page, q(0));
    await expect(row).toBeVisible();
    await expect(
      row,
      '미리보기 설명 앞에 "나만 보는 답"',
    ).toHaveAccessibleDescription(new RegExp(`^\\s*${PRIVATE_MARK}\\s*[,·]`));
    const privateText = await rowTextAround(
      previewOf(questionSheet(page), MY_Q0),
      q(0).text,
    );
    const at = privateText.indexOf(PRIVATE_MARK);
    expect(at, "나만 보는 답 표시가 보인다").toBeGreaterThanOrEqual(0);
    expect(at, "미리보기 앞").toBeLessThan(
      privateText.indexOf(MY_Q0.slice(0, 6)),
    );
    const visibleText = await rowTextAround(
      previewOf(questionSheet(page), MY_Q1),
      q(1).text,
    );
    expect(visibleText, "보이는 답에는 표시 없음").not.toContain(PRIVATE_MARK);
    const all = await questionSheet(page).innerText();
    expect(
      all.split(PRIVATE_MARK).length - 1,
      "시트 안 표시는 나만 보는 답 하나에만",
    ).toBe(1);
  });

  test("preview_is_updated_right_after_edit_and_leave", async ({ page }) => {
    const api = await openBeforeSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await editButton(page).click();
    await appendText(page, " 그리고 털모자");
    await leaveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await openSheet(page);
    await expect(
      previewOf(questionSheet(page), `${MY_Q0} 그리고 털모자`),
    ).toBeVisible();
    await expect(questionSheet(page)).toContainText("그리고 털모자");
    expect(api.mine.find((a) => a.question_id === q(0).id)?.body).toBe(
      `${MY_Q0} 그리고 털모자`,
    );
  });

  test("leaving_a_private_answer_again_removes_the_private_mark_from_its_preview", async ({
    page,
  }) => {
    await openBeforeSheet(page, [
      { question: 0, body: MY_Q0, is_private: true },
      { question: 1, body: MY_Q1 },
    ]);
    await privateMineRow(page, q(0)).click();
    await leaveAgainIn(page).click();
    await expect(toastExactly(page, "다시 남겼어요")).toBeVisible();
    await openSheet(page);
    await expect(mineRow(page, q(0))).toBeVisible();
    await expect(previewOf(questionSheet(page), MY_Q0)).toBeVisible();
    expect(await questionSheet(page).innerText()).not.toContain(PRIVATE_MARK);
  });

  test("preview_shows_the_server_body_not_a_stopped_edit", async ({ page }) => {
    await openBeforeSheet(page);
    await mineRow(page, q(0)).click();
    await editButton(page).click();
    await appendText(page, " 남기지 않은 글");
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expectReadMode(page, MY_Q0);
    await closeRead(page).click();
    await expect(writer(page)).toHaveCount(0);
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await expect(previewOf(questionSheet(page), MY_Q0)).toBeVisible();
    expect(await questionSheet(page).innerText()).not.toContain(
      "남기지 않은 글",
    );
  });

  test("others_answer_bodies_never_appear_in_previews_before_reveal_even_if_the_server_sends_them", async ({
    page,
  }) => {
    // 원칙: 공개일 전 남의 답 본문은 어디에도 없다. 계약을 어긴 서버가 남의 행을 줘도 그리지 않는다(web-client-parts.md 2-7)
    const leaked: AnswerItem = {
      id: newId(),
      question_id: q(2).id,
      author_nickname: "몽글",
      author_icon: SAVED_ICON,
      created_at: new Date().toISOString(),
      body: "몽글만 아는 공개 전 비밀",
      is_mine: false,
      is_private: false,
    };
    await installBeforeApi(page, {
      mine: TWO_VISIBLE,
      others: ["몽글"],
      contractBreakingOthers: [leaked],
    });
    await openYard(page);
    await openSheet(page);
    await expect(previewOf(questionSheet(page), MY_Q0)).toBeVisible();
    const dom = await page.evaluate(() => document.documentElement.outerHTML);
    expect(dom).not.toContain("몽글만 아는 공개 전 비밀");
    await expect(
      newRow(page, q(2)),
      '남의 답이 있는 질문도 내게는 "쓰기"',
    ).toBeVisible();
  });

  test("no_preview_for_a_guest_before_login", async ({ page }) => {
    await installBeforeApi(page, { loggedIn: false, mine: [] });
    await openYard(page);
    await openSheet(page);
    await expect(newRow(page, q(0))).toBeVisible();
    await expect(questionSheet(page).getByText(PRIVATE_MARK)).toHaveCount(0);
    await expect(
      questionSheet(page).getByRole("button", { name: /내 답 보기$/ }),
    ).toHaveCount(0);
  });

  test("closed_season_rows_keep_the_preview", async ({ page }) => {
    await installBefore(page, { closed: true, mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await expect(mineRow(page, q(0))).toBeVisible();
    await expect(previewOf(questionSheet(page), MY_Q0)).toBeVisible();
    await expect(previewOf(questionSheet(page), MY_Q1)).toBeVisible();
  });

  test("property_preview_never_shows_a_line_break_or_more_than_two_lines", async ({
    page,
  }) => {
    // 성질: 어떤 본문(줄바꿈·빈칸이 섞인 글)이든 미리보기는 줄바꿈 없이 두 줄까지다
    const api = await openBeforeSheet(page);
    const word = fc.constantFrom(
      "눈",
      "털실",
      "목도리",
      "귤",
      "겨울 산책",
      "snow",
      "따뜻한 차",
    );
    const sep = fc.constantFrom(" ", "\n", "\n\n", "  ");
    const body = fc
      .array(fc.tuple(word, sep), { minLength: 1, maxLength: 40 })
      .map((parts) =>
        parts
          .map(([w, s]) => `${w}${s}`)
          .join("")
          .trim(),
      );
    await fc.assert(
      fc.asyncProperty(body, async (b) => {
        const mine = api.mine.find((a) => a.question_id === q(0).id);
        if (!mine) throw new Error("내 답이 없다");
        mine.body = b;
        await page.reload();
        await openSheet(page);
        const pv = previewOf(questionSheet(page), b);
        await expect(pv.first()).toBeVisible();
        expect(await pv.first().innerText()).not.toContain("\n");
        expect(await visibleLineCount(pv.first())).toBeLessThanOrEqual(2);
      }),
      { numRuns: 4 },
    );
  });
});

test.describe("my answer preview in the read sheet after reveal (07 읽기 시트 [질문] 접힌 줄)", () => {
  test("collapsed_row_shows_my_preview_and_unfolding_hides_it", async ({
    page,
  }) => {
    await installAfterApi(page, {
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    await openRevealedYard(page);
    await openReadSheet(page);
    await expect(mineChip(page, qAfter(0))).toBeVisible();
    const pv = previewOf(readSheet(page), BODY.meQ0);
    await expect(pv.first(), "접힌 줄에 내 답 미리보기").toBeVisible();
    await expect(mineChip(page, qAfter(0))).toHaveAccessibleDescription(
      new RegExp(BODY.meQ0.slice(0, 5)),
    );
    const handle = await pv.first().elementHandle();
    if (!handle) throw new Error("미리보기 요소가 없다");
    await foldRow(page, qAfter(0)).click();
    await expect(foldRow(page, qAfter(0))).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect
      .poll(() => handle.isVisible(), { message: "펼치면 미리보기를 숨긴다" })
      .toBe(false);
    await foldRow(page, qAfter(0)).click();
    await expect(foldRow(page, qAfter(0))).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(
      previewOf(readSheet(page), BODY.meQ0).first(),
      "접으면 다시 보인다",
    ).toBeVisible();
  });

  test("read_sheet_preview_row_has_no_dates_or_counts", async ({ page }) => {
    await installAfterApi(page, {
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    await openRevealedYard(page);
    await openReadSheet(page);
    const row = await rowTextAround(
      previewOf(readSheet(page), BODY.meQ1).first(),
      qAfter(1).text,
    );
    expect(row).toContain(qAfter(1).text);
    expect(row).not.toMatch(/[0-9０-９]/);
  });

  test("private_only_person_read_sheet_preview_has_the_private_mark", async ({
    page,
  }) => {
    const seeds = [
      ...seedsWithoutMe(),
      {
        by: ME,
        q: 0,
        body: BODY.meQ0,
        at: "2026-12-02T01:00:00Z",
        private: true,
      },
    ];
    await installAfterApi(page, { seeds, revealSeenAt: null });
    await openRevealedYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await expect(privateMineChip(page, qAfter(0))).toBeVisible();
    await expect(privateMineChip(page, qAfter(0))).toHaveAccessibleDescription(
      new RegExp(`^\\s*${PRIVATE_MARK}\\s*[,·]`),
    );
    const row = await rowTextAround(
      previewOf(readSheet(page), BODY.meQ0).first(),
      qAfter(0).text,
    );
    expect(row.indexOf(PRIVATE_MARK)).toBeGreaterThanOrEqual(0);
    expect(row.indexOf(PRIVATE_MARK)).toBeLessThan(
      row.indexOf(BODY.meQ0.slice(0, 5)),
    );
  });
});
