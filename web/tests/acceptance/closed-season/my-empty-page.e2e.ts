// 닫힌 시즌 × 공개 후 × 답 없는 시즌 주인의 내 사람별 넘겨보기 빈 장(이슈 #427). 12-16 #460 뒤 마당에서 들어올 때만.
// 명세: docs/design/flows/07-after-reveal.md "누르는 곳 → 결과" 표 "[함께한 사람] 내 줄 × 내 답 없음 × 닫힌 시즌(답 없는 시즌 주인, #427)":
// 사람별 넘겨보기의 빈 장은 "아직 남겨 둔 답이 없어요" + 주 버튼 하나(남의 빈 장과 같다: 읽기 시트에서 왔으면 "목록으로 돌아가기",
// 마당에서 왔으면 "트리로 돌아가기"). "질문을 골라 지금 남겨도 바로 함께 읽어요."와 [질문 보고 쓰기]는 없다. 그 자리에 문장은 두지 않는다
// (문장 없음, content-writer 12-16). 제목과 주 버튼만 남는다.
// 반례: 같은 표 "[함께한 사람] 내 줄 × 내 답 없음"(열린 시즌) — 빈 장에 문장과 [질문 보고 쓰기]가 그대로 있다.
// 마당 얼굴에서 들어가는 길: flows 0-5로는 답 없는 주인에게 얼굴 장식이 없다. ../flow-03-flip/flip-write-and-failure.e2e.ts와 같이
// 명단을 덮어 내 장식을 둔다(flow-03-flip README 모호한 점 17).
// 범위 밖: 보는 사이 시즌이 닫혀 [질문 보고 쓰기]가 남아 있던 경우(같은 줄, 409 season_closed).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ME, ROSTER_OTHERS, seedsWithoutMe } from "../flow-03/fake-api";
import { NO_SHARED_ANSWER, peopleTab, readSheet, readTree } from "../flow-03/helpers";
import {
  EMPTY_MINE_LINE,
  WRITE_FROM_EMPTY,
  flipBack,
  flipScreen,
  openPersonFlipFromSheet,
  openPersonFlipFromYard,
  toListButton,
  toTreeButton,
} from "../flow-03-flip/helpers";
import { installAfter } from "./helpers";
import { expectReallyVisible } from "../visible";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

type From = "sheet" | "yard";
// 12-16 #460: 읽기 시트 [함께한 사람] 내 줄은 넘겨보기를 열지 않고 그 줄 아래에 빈 줄을 펼친다(07 "[함께한 사람] 칸").
// 그래서 이 빈 장에 닿는 길은 마당뿐이다. 시트 쪽(펼친 빈 줄, 닫힌 시즌은 한 줄만)은 ../read-sheet-people/unfold.e2e.ts가 본다.
const FROMS: readonly From[] = ["yard"];

/** 답 없는 시즌 주인(털실)으로 공개 후 시즌을 깐다. 마당에서 들어가면 명단에 내 얼굴 장식을 둔다 */
async function installOwnerWithoutAnswers(page: Page, closed: boolean, from: From): Promise<void> {
  await installAfter(page, {
    closed,
    viewerIsOwner: true,
    seeds: seedsWithoutMe(),
    ...(from === "yard" ? { roster: [...ROSTER_OTHERS, ME] } : {}),
  });
}

/** [함께한 사람] 내 줄(시트) 또는 내 얼굴 장식 → 이름표(마당)로 내 사람별 넘겨보기를 연다 */
async function openMyPersonFlip(page: Page, from: From): Promise<void> {
  if (from === "sheet") await openPersonFlipFromSheet(page, ME);
  else await openPersonFlipFromYard(page, ME, true);
}

const emptyTitle = (p: Page) => flipScreen(p).getByText(NO_SHARED_ANSWER, { exact: true });
const writeFromEmpty = (p: Page) => p.getByRole("button", { name: WRITE_FROM_EMPTY, exact: true });
/** 들어온 곳에 맞는 돌아가기 버튼과 맞지 않는 버튼 */
const backButtons = (p: Page, from: From): { right: Locator; wrong: Locator } =>
  from === "sheet"
    ? { right: toListButton(p), wrong: toTreeButton(p) }
    : { right: toTreeButton(p), wrong: toListButton(p) };

/** 빈 장 제목이 정말 보인다("없음" 검사만으로 통과하지 않게 먼저 본다) */
async function expectEmptyTitleShown(page: Page): Promise<void> {
  await expect(emptyTitle(page).first(), NO_SHARED_ANSWER).toBeVisible();
  await expectReallyVisible(emptyTitle(page).first());
}

/**
 * 문서 순서로 제목과 주 버튼 사이에 있는 보이는 글(빈칸만 있는 글은 뺀다).
 * "그 자리에 문장은 두지 않는다": 문장 자리(제목 아래, 버튼 위)가 비어 있어야 한다.
 */
async function visibleTextBetween(title: Locator, button: Locator): Promise<string[]> {
  const end = await button.elementHandle();
  return title.evaluate((start, stop) => {
    const out: string[] = [];
    if (!stop) return ["(버튼 없음)"];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let inside = false;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (start.contains(n)) {
        inside = true;
        continue;
      }
      if ((stop as Node).contains(n)) break;
      if (!inside) continue;
      const t = (n.textContent ?? "").trim();
      const el = n.parentElement;
      if (t === "" || !el) continue;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (s.visibility === "hidden" || s.display === "none" || r.width <= 1 || r.height <= 1) continue;
      out.push(t);
    }
    return out;
  }, end);
}

/** 남기기를 권하거나 닫힘을 말하는 글(제목 "아직 남겨 둔 답이 없어요"는 뺀다) */
const LEAVE_OR_CLOSED = /남기|남길|남겨|남겼|쓰기|쓸 수|닫혔|닫힌|닫혀/;

for (const from of FROMS) {
  test.describe(`closed season, answerless owner, my empty page from the ${from} (07 #427)`, () => {
    test(`closed_season_my_empty_page_from_the_${from}_has_no_write_button_and_no_leave_line`, async ({ page }) => {
      await installOwnerWithoutAnswers(page, true, from);
      await openMyPersonFlip(page, from);
      await expectEmptyTitleShown(page);
      await expect(writeFromEmpty(page), "[질문 보고 쓰기] 없음").toHaveCount(0);
      await expect(page.getByText(EMPTY_MINE_LINE), "남기기 권유 문장 없음").toHaveCount(0);
    });

    test(`closed_season_my_empty_page_from_the_${from}_has_exactly_one_back_button_matching_where_it_came_from`, async ({
      page,
    }) => {
      await installOwnerWithoutAnswers(page, true, from);
      await openMyPersonFlip(page, from);
      await expectEmptyTitleShown(page);
      const { right, wrong } = backButtons(page, from);
      await expect(right, "주 버튼").toHaveCount(1);
      await expect(right).toBeVisible();
      await expect(wrong).toHaveCount(0);
      await expect(writeFromEmpty(page)).toHaveCount(0);
    });

    test(`closed_season_my_empty_page_from_the_${from}_shows_only_the_title_and_the_button_with_no_sentence`, async ({
      page,
    }) => {
      // 문장 없음(content-writer 12-16): 제목과 주 버튼 사이에 보이는 글이 없고, 넘겨보기 어디에도 남기기·닫힘을 말하는 글이 없다
      await installOwnerWithoutAnswers(page, true, from);
      await openMyPersonFlip(page, from);
      await expectEmptyTitleShown(page);
      const { right } = backButtons(page, from);
      await expect(right).toBeVisible();
      expect(await visibleTextBetween(emptyTitle(page).first(), right), "제목과 주 버튼 사이의 글").toEqual([]);
      const lines = (await flipScreen(page).innerText())
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l !== "" && l !== NO_SHARED_ANSWER);
      expect(
        lines.filter((l) => LEAVE_OR_CLOSED.test(l)),
        "남기기·닫힘을 말하는 글",
      ).toEqual([]);
    });

    test(`closed_season_my_empty_page_from_the_${from}_back_button_returns_where_it_came_from`, async ({ page }) => {
      await installOwnerWithoutAnswers(page, true, from);
      await openMyPersonFlip(page, from);
      await expectEmptyTitleShown(page);
      await backButtons(page, from).right.click();
      await expect(flipBack(page), "넘겨보기가 닫힌다").toBeHidden();
      if (from === "sheet") {
        await expect(readSheet(page)).toBeVisible();
        await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
      } else {
        await expect(readSheet(page)).toBeHidden();
        await expect(readTree(page)).toBeVisible();
      }
    });

    test(`open_season_my_empty_page_from_the_${from}_still_has_the_leave_line_and_the_write_button`, async ({
      page,
    }) => {
      // 반례: 열린 시즌의 내 빈 장은 그대로(07 "[함께한 사람] 내 줄 × 내 답 없음"). 닫힌 규칙을 모든 시즌에 적용하면 실패한다
      await installOwnerWithoutAnswers(page, false, from);
      await openMyPersonFlip(page, from);
      await expectEmptyTitleShown(page);
      await expect(flipScreen(page).getByText(EMPTY_MINE_LINE, { exact: true })).toBeVisible();
      await expect(writeFromEmpty(page)).toBeVisible();
    });
  });
}
