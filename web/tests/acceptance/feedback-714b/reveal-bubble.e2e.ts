// #714 1b R3: 공개 후 마당에서 트리 → 읽기 시트 → 바깥을 눌러 닫으면 "공개일 질문이 열렸어요" 말풍선이 나타나지 않는다(한 프레임도).
// 대표 원문(12-22 밤): "시즌>시즌하나선택>트리클릭>바깥클릭해서 다시마당으로 가면 1초정도 말풍선에 "공개일 질문이 열렸어요~~" 이거 뜨는데
// 이거 버그임. 이렇게 되면 안됨."
// PM 규칙 R3(12-22): 시즌 탭 → 시즌 → 마당 길과 바로 /i/{code} 길 둘 다. 그 말풍선이 원래 뜨는 때는 그대로 뜬다(기존 시험).
// 감시: 시트를 연 뒤 페이지 안에 MutationObserver를 심어 문서 어디에든 그 글이 생기면 적는다. 닫은 뒤의 시간은 페이지 시계로만 민다
// (실제 시간으로 기다리지 않는다). 공개일 질문 말풍선은 흐름 07 "공개일 질문 말풍선"(시안 2-7)의 글이다(../flow-03/helpers RQ_BUBBLE).
// README "모호한 점" 1: 흐름 07 "공개 후 처음 읽기 시트를 닫을 때 한 번"과 부딪힌다.
import { expect, test, type Page } from "@playwright/test";
import {
  CODE,
  DEFAULT_TITLE,
  REVEAL_AT,
  installApi,
  type FakeApi,
} from "../flow-03/fake-api";
import {
  YARD_PATH,
  openReadSheet,
  readSheet,
  readTree,
} from "../flow-03/helpers";
import { freezeClock } from "../yard-loading/helpers";
import { seasonCard } from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 말풍선 첫 줄(정한 문구, flows 7 Q7-2) */
const RQ_LINE = "공개일 질문이 열렸어요";
/** 닫은 뒤 페이지 시계로 지켜보는 시간(첫 진입 안내 2.5초·말풍선이 뜨는 지연보다 넉넉히) */
const WATCH_MS = 6_000;
const STEP = 100;

/** 지금부터 문서에 RQ_LINE이 생기면 적는다(이미 심었으면 그대로 이어 적는다) */
async function watchBubble(page: Page): Promise<void> {
  await page.evaluate((line) => {
    const w = window as unknown as { __rq714?: string[] };
    if (w.__rq714) return;
    w.__rq714 = [];
    const look = () => {
      const t = document.body?.textContent ?? "";
      if (t.includes(line)) w.__rq714?.push(location.pathname);
    };
    look();
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, RQ_LINE);
}

const bubbleSeen = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __rq714?: string[] }).__rq714 ?? [],
  );

/** 읽기 시트 바깥(시트 위 왼쪽 가장자리의 하늘)을 누른다 */
async function tapOutsideSheet(page: Page): Promise<void> {
  const box = await readSheet(page).boundingBox();
  if (!box) throw new Error("읽기 시트 상자가 없다");
  const y = Math.max(80, box.y - 40);
  await page.mouse.click(12, y);
}

/** 바깥을 눌러 닫고, 페이지 시계를 밀어 닫힘과 그 뒤 WATCH_MS를 지난다 */
async function closeByOutsideAndWatch(page: Page): Promise<void> {
  await watchBubble(page);
  await freezeClock(page);
  await tapOutsideSheet(page);
  let moved = 0;
  while (
    (await readSheet(page).count()) > 0 &&
    (await readSheet(page).isVisible()) &&
    moved < 5_000
  ) {
    await page.clock.runFor(STEP);
    moved += STEP;
  }
  await expect(readSheet(page), "바깥을 누르면 읽기 시트가 닫힌다").toBeHidden({
    timeout: 1,
  });
  for (let t = 0; t < WATCH_MS; t += STEP) await page.clock.runFor(STEP);
  await expect(readTree(page), "마당에 돌아왔다").toBeVisible();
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

test.describe("closing the read sheet by tapping outside shows no reveal question bubble (R3)", () => {
  test("from_the_season_tab_closing_the_read_sheet_by_tapping_outside_never_shows_the_reveal_question_bubble", async ({
    page,
  }) => {
    const api = await installApi(page);
    addSeasonList(api);
    await page.goto("/seasons");
    await seasonCard(page, DEFAULT_TITLE).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(YARD_PATH);
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await closeByOutsideAndWatch(page);
    expect(
      await bubbleSeen(page),
      `"${RQ_LINE}"이 문서에 생긴 적 없음`,
    ).toEqual([]);
  });

  test("on_the_yard_address_closing_the_read_sheet_by_tapping_outside_never_shows_the_reveal_question_bubble", async ({
    page,
  }) => {
    await installApi(page);
    await page.goto(YARD_PATH);
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await closeByOutsideAndWatch(page);
    expect(
      await bubbleSeen(page),
      `"${RQ_LINE}"이 문서에 생긴 적 없음`,
    ).toEqual([]);
  });

  test("going_back_to_the_season_tab_and_into_the_yard_again_then_closing_by_tapping_outside_shows_no_bubble_either", async ({
    page,
  }) => {
    // 대표 길을 두 번: 시즌 탭 → 마당 → 트리 → 바깥 → ← 시즌 탭 → 같은 마당 → 트리 → 바깥
    const api = await installApi(page);
    addSeasonList(api);
    await page.goto("/seasons");
    await seasonCard(page, DEFAULT_TITLE).click();
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await watchBubble(page);
    await tapOutsideSheet(page);
    await expect(readSheet(page)).toBeHidden();
    await page
      .getByRole("button", { name: "시즌 목록으로", exact: true })
      .click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/seasons");
    await seasonCard(page, DEFAULT_TITLE).click();
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await closeByOutsideAndWatch(page);
    expect(
      await bubbleSeen(page),
      `"${RQ_LINE}"이 문서에 생긴 적 없음`,
    ).toEqual([]);
  });
});
