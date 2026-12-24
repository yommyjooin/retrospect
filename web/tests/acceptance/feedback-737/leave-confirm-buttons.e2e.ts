// #737 F5: 나가기 확인 시트의 단추 "이어서 하기"(머무는 쪽, 주, 처음 포커스) / "나가기"(나가는 쪽, 보조). 머리 닫기 × 없음.
// 바꿔 남기기 확인 시트는 같은 키라 "저장" / "이어서 하기"(머리 닫기 ×는 이 판에서 그대로).
// 명세: docs/design/flows/03-answer.md "고치기에서 나가기" 표(버튼·머리 닫기 ×·포커스), "나가기 확인 시트의 단추와 닫기 × (12-24 #737 F5)"
// (시험할 문장, 절대 일어나지 않는다), "바꿔 남기기 확인 시트" 버튼 줄, requirements/my-answer-read-edit.md 51–61줄·104–110줄.
// 문구: docs/content/737f-season-manage-copy.md B 안 1(PM 판단 12-24).
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import { openSheet, openYard, paper } from "../flow-02/helpers";
import {
  alreadyLink,
  appendText,
  answerWrites,
  browserBack,
  closeEdit,
  expectChanged,
  expectReadMode,
  expectTempRow,
  makeTempSaved,
  mineRow,
  saveIn,
  tapToEdit,
  tempLoad,
  writer,
} from "../my-answer/helpers";
import {
  DISCARD_TITLE,
  KEEP,
  LEAVE,
  OLD_KEEP,
  OLD_LEAVE,
  discardSheet,
  keepIn,
  leaveIn,
  replaceSheet,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BASE = "뜨개질로 만든 목도리를 선물한 날";
const TAIL = " 그리고 털장갑";

async function openChangedEdit(page: Page) {
  const api = await installBeforeApi(page, {
    mine: [{ question: 0, body: BASE }],
  });
  await openYard(page);
  await openSheet(page);
  await mineRow(page, q(0)).click();
  await expectReadMode(page, BASE);
  await tapToEdit(page);
  await appendText(page, TAIL);
  await expectChanged(page, `${BASE}${TAIL}`);
  return api;
}

async function openDiscard(page: Page) {
  const api = await openChangedEdit(page);
  await closeEdit(page).click();
  await expect(discardSheet(page)).toBeVisible();
  return api;
}

test.describe("leave confirmation buttons (F5)", () => {
  // 시험할 문장(F5 절): 단추 "이어서 하기" 1, "나가기" 1, 이름 "닫기" 0, 옛 글자 0, 처음 포커스 "이어서 하기"
  test("the_sheet_has_keep_going_and_leave_buttons_and_no_close_button", async ({
    page,
  }) => {
    await openDiscard(page);
    const sheet = discardSheet(page);
    await expect(keepIn(sheet), `"${KEEP}" 1개`).toHaveCount(1);
    await expect(leaveIn(sheet), `"${LEAVE}" 1개`).toHaveCount(1);
    await expect(
      sheet.getByRole("button", { name: "닫기", exact: true }),
      "머리 닫기 × 없음",
    ).toHaveCount(0);
    await expect(sheet.getByRole("button"), "단추는 둘뿐").toHaveCount(2);
    await expect(
      page.getByText(OLD_KEEP),
      `"${OLD_KEEP}" 글자 없음`,
    ).toHaveCount(0);
    await expect(
      page.getByText(OLD_LEAVE),
      `"${OLD_LEAVE}" 글자 없음`,
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: OLD_KEEP })).toHaveCount(0);
    await expect(page.getByRole("button", { name: OLD_LEAVE })).toHaveCount(0);
  });

  test("focus_starts_on_keep_going", async ({ page }) => {
    await openDiscard(page);
    await expect(
      keepIn(discardSheet(page)),
      `처음 포커스 "${KEEP}"`,
    ).toBeFocused();
  });

  test("the_stay_and_leave_buttons_have_different_names", async ({ page }) => {
    await openDiscard(page);
    const sheet = discardSheet(page);
    const names = await sheet
      .getByRole("button")
      .evaluateAll((els) =>
        els.map((e) =>
          (e.getAttribute("aria-label") ?? e.textContent ?? "").trim(),
        ),
      );
    expect(new Set(names).size, "머무는 쪽과 나가는 쪽 이름이 다르다").toBe(
      names.length,
    );
  });

  test("leave_button_is_not_filled_red", async ({ page }) => {
    // 절대 일어나지 않는다: 나가는 쪽 단추가 위험 색(꽉 찬 빨강)이다
    await openDiscard(page);
    const bg = await leaveIn(discardSheet(page)).evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(bg);
    const [r, g, b, a] = m
      ? [
          Number(m[1]),
          Number(m[2]),
          Number(m[3]),
          m[4] === undefined ? 1 : Number(m[4]),
        ]
      : [0, 0, 0, 0];
    const filledRed = a > 0.5 && r > 150 && r - Math.max(g, b) > 80;
    expect(filledRed, `"${LEAVE}" 바탕 ${bg}`).toBe(false);
  });

  test("escape_closes_only_the_sheet_and_keeps_the_text_in_edit_mode", async ({
    page,
  }) => {
    const api = await openDiscard(page);
    await page.keyboard.press("Escape");
    await expect(discardSheet(page), "Esc → 확인 시트 0").toHaveCount(0);
    await expect(writer(page), "글쓰기 열림").toBeVisible();
    await expect(paper(page), "글 그대로").toHaveValue(`${BASE}${TAIL}`);
    await expect(paper(page), "입력칸에 포커스").toBeFocused();
    await expect(saveIn(page)).toBeVisible();
    expect(answerWrites(api)).toHaveLength(0);
  });

  for (const how of ["keep_button", "browser_back"] as const) {
    test(`${how}_closes_only_the_sheet_and_keeps_the_text_with_focus_in_the_field`, async ({
      page,
    }) => {
      const api = await openDiscard(page);
      if (how === "keep_button") await keepIn(discardSheet(page)).click();
      else await browserBack(page);
      await expect(discardSheet(page)).toHaveCount(0);
      await expect(writer(page)).toBeVisible();
      await expect(paper(page)).toHaveValue(`${BASE}${TAIL}`);
      await expect(paper(page)).toBeFocused();
      await expect(closeEdit(page)).toBeVisible();
      expect(answerWrites(api)).toHaveLength(0);
    });
  }

  test("leave_returns_to_read_mode_with_the_server_body_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openDiscard(page);
    await leaveIn(discardSheet(page)).click();
    await expect(discardSheet(page)).toHaveCount(0);
    await expectReadMode(page, BASE);
    expect(answerWrites(api), "서버에 아무것도 보내지 않는다").toHaveLength(0);
  });

  test("the_sheet_title_and_sub_line_stay_the_same", async ({ page }) => {
    // 제목·설명(discardTitle, discardSub)은 그대로(문구 B절)
    await openDiscard(page);
    await expect(discardSheet(page)).toHaveAccessibleName(DISCARD_TITLE);
    await expect(discardSheet(page)).toContainText(
      "지금 고친 내용은 사라져요. 전에 남긴 답은 바뀌지 않아요.",
    );
  });
});

test.describe("replace confirmation shares the keep-going name (F5)", () => {
  const EXISTING = "다른 기기에서 먼저 남긴 목도리 이야기";
  const WRITTEN = "이 기기에서 방금 쓴 털장갑 이야기";

  async function openReplace(page: Page) {
    const api = await makeTempSaved(page, {
      written: WRITTEN,
      existing: EXISTING,
    });
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    await tempLoad(page).click();
    await expectChanged(page, WRITTEN);
    await saveIn(page).click();
    await expect(replaceSheet(page)).toBeVisible();
    return api;
  }

  test("replace_sheet_buttons_are_save_and_keep_going_with_focus_on_keep_going", async ({
    page,
  }) => {
    const api = await openReplace(page);
    const sheet = replaceSheet(page);
    await expect(
      sheet.getByRole("button", { name: "저장", exact: true }),
    ).toHaveCount(1);
    await expect(keepIn(sheet)).toHaveCount(1);
    await expect(keepIn(sheet), `처음 포커스 "${KEEP}"`).toBeFocused();
    await expect(page.getByText(OLD_KEEP)).toHaveCount(0);
    await keepIn(sheet).click();
    await expect(replaceSheet(page)).toHaveCount(0);
    await expect(paper(page)).toHaveValue(WRITTEN);
    expect(answerWrites(api).filter((c) => c.method === "PATCH")).toHaveLength(
      0,
    );
  });
});
