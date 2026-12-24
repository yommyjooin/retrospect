// #714 1b R3: 공개 후 마당의 "공개일 질문이 열렸어요" 말풍선은 없다. 읽기 시트를 어떤 방법으로 닫아도 한 프레임도 나오지 않는다.
// 대표 원문(12-22 밤): "시즌>시즌하나선택>트리클릭>바깥클릭해서 다시마당으로 가면 1초정도 말풍선에 "공개일 질문이 열렸어요~~" 이거 뜨는데
// 이거 버그임. 이렇게 되면 안됨." 12-23: "그 말풍선은 공개 후 읽기 시트를 닫을 때 보여주는 흐름이 이상한 것 같아. 이 흐름으로 유지할거라면
// 없애는게 낫고 아니면 로직 수정" → PM 12-23: 말풍선을 없앤다. 닫는 방법 넷(바깥 누름, "닫기" 단추, Esc, 기기 뒤로) 모두.
// 공개일 질문은 읽기 시트 맨 아래에 그대로 있다. 길은 시즌 탭 → 시즌 → 마당과 바로 /i/{code} 둘.
// 바로 /i/{code}로 연 문서에서 기기 뒤로는 앱 밖으로 나가므로 그 길은 시즌 탭 길에서만 본다.
// 감시는 ./bubble-watch.ts(MutationObserver, 멈춘 시계). flow-03/yard.e2e.ts "reveal question bubble (2-7)" 세 시험도 이 규칙으로 바꿨다.
import { expect, test, type Page } from "@playwright/test";
import {
  CODE,
  DEFAULT_TITLE,
  REVEAL_AT,
  REVEAL_QUESTION,
  installApi,
  type FakeApi,
} from "../flow-03/fake-api";
import {
  YARD_PATH,
  openReadSheet,
  readSheet,
  readTree,
} from "../flow-03/helpers";
import { expectNoBubble, watchBubble, watchOnYard } from "./bubble-watch";
import { outsidePoint } from "./outside";
import { seasonCard } from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

type How =
  "tapping_outside" | "the_close_button" | "escape" | "the_device_back";
const HOWS: readonly How[] = [
  "tapping_outside",
  "the_close_button",
  "escape",
  "the_device_back",
];

/** 읽기 시트를 how로 닫는다(시계는 흐르는 채로, 닫힘은 조건으로 기다린다) */
async function closeSheet(page: Page, how: How): Promise<void> {
  if (how === "tapping_outside") {
    const at = await outsidePoint(page, readSheet(page));
    await page.mouse.click(at.x, at.y);
  } else if (how === "the_close_button") {
    await readSheet(page)
      .getByRole("button", { name: "닫기", exact: true })
      .click();
  } else if (how === "escape") {
    await page.keyboard.press("Escape");
  } else {
    await page.goBack();
  }
  await expect(readSheet(page), "읽기 시트가 닫힌다").toBeHidden();
}

/** 시즌 탭에서 그 시즌 카드를 눌러 마당에 선다 */
async function intoYardFromSeasonTab(page: Page): Promise<void> {
  await seasonCard(page, DEFAULT_TITLE).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(YARD_PATH);
  await expect(readTree(page)).toBeVisible();
}

/** 닫은 뒤 마당에 있지 않으면(기기 뒤로가 시즌 탭으로 갔으면) 같은 마당으로 다시 들어간다 */
async function backOnYard(page: Page): Promise<void> {
  if (new URL(page.url()).pathname !== YARD_PATH) {
    await expect.poll(() => new URL(page.url()).pathname).toBe("/seasons");
    await intoYardFromSeasonTab(page);
  }
}

function addSeasonList(api: FakeApi): void {
  api.on("GET /seasons", () => ({
    status: 200,
    body: {
      seasons: [
        {
          invite_code: CODE,
          title: DEFAULT_TITLE,
          object_type: "tree",
          reveal_at: REVEAL_AT,
          stage: "revealed",
          closed: false,
          is_owner: false,
        },
      ],
      next_cursor: null,
    },
  }));
}

test.describe("closing the read sheet never shows the reveal question bubble (R3)", () => {
  for (const how of HOWS) {
    test(`from_the_season_tab_closing_the_read_sheet_by_${how}_never_shows_the_reveal_question_bubble`, async ({
      page,
    }) => {
      const api = await installApi(page);
      addSeasonList(api);
      await page.goto("/seasons");
      await intoYardFromSeasonTab(page);
      await openReadSheet(page);
      await watchBubble(page);
      await closeSheet(page, how);
      await backOnYard(page);
      await watchOnYard(page);
      await expectNoBubble(page);
    });

    if (how === "the_device_back") continue;
    test(`on_the_yard_address_closing_the_read_sheet_by_${how}_never_shows_the_reveal_question_bubble`, async ({
      page,
    }) => {
      await installApi(page);
      await page.goto(YARD_PATH);
      await expect(readTree(page)).toBeVisible();
      await openReadSheet(page);
      await watchBubble(page);
      await closeSheet(page, how);
      await watchOnYard(page);
      await expectNoBubble(page);
    });
  }

  test("going_back_to_the_season_tab_and_into_the_yard_again_then_closing_by_tapping_outside_shows_no_bubble_either", async ({
    page,
  }) => {
    // 대표 길을 두 번: 시즌 탭 → 마당 → 트리 → 바깥 → ← 시즌 탭 → 같은 마당 → 트리 → 바깥
    const api = await installApi(page);
    addSeasonList(api);
    await page.goto("/seasons");
    await intoYardFromSeasonTab(page);
    await openReadSheet(page);
    await watchBubble(page);
    await closeSheet(page, "tapping_outside");
    await page
      .getByRole("button", { name: "시즌 목록으로", exact: true })
      .click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/seasons");
    await intoYardFromSeasonTab(page);
    await openReadSheet(page);
    await closeSheet(page, "tapping_outside");
    await watchOnYard(page);
    await expectNoBubble(page);
  });

  test("the_reveal_question_stays_at_the_bottom_of_the_read_sheet_after_closing_and_opening_again", async ({
    page,
  }) => {
    // 말풍선이 없어도 공개일 질문은 읽기 시트 맨 아래에 그대로 있다(flows 07 시안 2-7 "맨 아래")
    await installApi(page);
    await page.goto(YARD_PATH);
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await closeSheet(page, "the_close_button");
    await openReadSheet(page);
    const tag = readSheet(page).getByText("공개일 질문", { exact: true });
    await expect(tag, "공개일 질문 줄").toBeVisible();
    // 12-24 #737 Q7-737g: "공개일 질문"은 묶음 머리글이고 공개일 질문 카드가 그 아래다(07 "공개일 질문" 묶음)
    await expect(
      readSheet(page).getByText(REVEAL_QUESTION.text, { exact: true }),
    ).toBeVisible();
    const last = await readSheet(page).evaluate((sheet) => {
      const tagEl = Array.from(sheet.querySelectorAll("*")).find(
        (e) =>
          e.childElementCount === 0 && e.textContent?.trim() === "공개일 질문",
      );
      if (!tagEl) return null;
      const tagTop = tagEl.getBoundingClientRect().top;
      // 공개일 질문 표시 아래의 질문 줄(물음표로 끝나는 글)
      return Array.from(sheet.querySelectorAll("*"))
        .filter(
          (e) =>
            e.childElementCount === 0 && /\?\s*$/.test(e.textContent ?? ""),
        )
        .filter((e) => e.getBoundingClientRect().top > tagTop)
        .map((e) => e.textContent?.trim() ?? "");
    });
    expect(last, "머리글 아래에는 공개일 질문 하나뿐이다").toEqual([
      REVEAL_QUESTION.text,
    ]);
  });
});
