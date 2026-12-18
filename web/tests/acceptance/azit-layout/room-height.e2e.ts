// 방 높이 규칙(#543, ❓Q11-543c 정함 B, 12-18 대표 "추천대로"): 방 높이는 화면 폭과 화면 높이(뷰포트)로만 정한다.
// 폭 900 미만: 높이 > 700 → 380, 651–700 → 300, ≤ 650 → 280. 폭 900 이상 → 340(높이 상관없음).
// 한 기기·한 화면 높이 안에서는 시즌(또는 기념품) 0개·1개·여러 개, 불러오는 중, 불러오기 실패와 상관없이 같은 크기.
// 짧은 화면(360×640)에서도 목록 영역만 스크롤된다(문서 높이 = 화면 높이).
// 명세: docs/design/flows/11-azit-diary.md "방 화면 공통 배치" 표 "방 크기 값"·"방 크기와 화면 높이", "방 높이 규칙" 표,
// "화면 폭마다 보여야 하는 것" 표 375(높이 667)·360(높이 640) 줄. 명세 커밋 5ef219d.
// 창 크기는 테스트가 정한다(chromium-390·webkit-390에서 돈다, chromium-360은 건너뜀).
import { expect, test, type Page } from "@playwright/test";
import { AZIT_TAB_ON, openAzit } from "../azit-tab/helpers";
import {
  received,
  upcoming,
  type FakeApi as MyFakeApi,
  type MyKeepsake,
} from "../azit-tab/fake-api";
import {
  installApi,
  type FakeApi as VisitFakeApi,
  type FakeApiOptions,
} from "../azit-visit/fake-api";
import { escapeRe, roomPath } from "../azit-visit/helpers";
import {
  FIXED_VIEWPORT_SKIP,
  boxOf,
  expectDocumentDoesNotScroll,
  expectListAreaBetweenHeaderAndTabs,
  fixedBoxes,
  fixedProblems,
  fmt,
  listScroll,
  myList,
  myRoom,
  near,
  ownerRoom,
  roomColumnFor,
  roomHeightFor,
  sameBox,
  scrollListTo,
  visitList,
  waitFrames,
  type Box,
} from "./helpers";
import { O, T_XMAS, manyWorld, oneWorld, titleOf } from "./visit-world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(() => {
  test.skip(test.info().project.name === "chromium-360", FIXED_VIEWPORT_SKIP);
});

const XMAS = "2026-12-25T19:00:00+09:00";
const BUBBLE = "시즌에 답을 남기면 기념품이 도착해요";
const LOADING = /불러오는 중/;
const RETRY = "다시 시도하기";

/** 곧 올 것 하나 + 받은 것 열둘 = 열세 항목. 어느 화면에서도 넘친다 */
const MANY: MyKeepsake[] = [
  upcoming(XMAS),
  ...Array.from({ length: 12 }, (_, i) => received(2025 - i)),
];

interface Case {
  /** 테스트 이름에 들어가는 ASCII 이름 */
  id: string;
  width: number;
  height: number;
  /** 명세 "방 높이 규칙" 표의 방 높이 */
  room: number;
}

/** 경계와 예. 방 높이 값은 표에서 손으로 옮겼다(roomHeightFor와 따로 맞춰 본다) */
const CASES: readonly Case[] = [
  { id: "390x844", width: 390, height: 844, room: 380 },
  { id: "390x701", width: 390, height: 701, room: 380 },
  { id: "390x700", width: 390, height: 700, room: 300 },
  { id: "375x667", width: 375, height: 667, room: 300 },
  { id: "390x651", width: 390, height: 651, room: 300 },
  { id: "390x650", width: 390, height: 650, room: 280 },
  { id: "360x640", width: 360, height: 640, room: 280 },
  { id: "899x800", width: 899, height: 800, room: 380 },
  { id: "899x640", width: 899, height: 640, room: 280 },
  { id: "900x800", width: 900, height: 800, room: 340 },
  { id: "900x640", width: 900, height: 640, room: 340 },
  { id: "1280x800", width: 1280, height: 800, room: 340 },
  { id: "1280x640", width: 1280, height: 640, room: 340 },
];

test("room_height_table_in_the_helper_matches_every_case_written_from_the_spec", () => {
  for (const c of CASES)
    expect(roomHeightFor(c.width, c.height), c.id).toBe(c.room);
});

/** 방 상자가 그 화면의 방 높이·폭·x인지 */
function roomProblems(b: Box, c: Case, what: string): string[] {
  const out: string[] = [];
  if (!near(b.height, c.room))
    out.push(`${what}: 방 높이 ${b.height.toFixed(1)} / 명세 ${c.room}`);
  const col = roomColumnFor(c.width);
  if (col) {
    if (!near(b.width, col.width))
      out.push(`${what}: 방 폭 ${b.width.toFixed(1)} / 명세 ${col.width}`);
    if (!near(b.x, col.x))
      out.push(`${what}: 방 x ${b.x.toFixed(1)} / 명세 ${col.x}`);
  }
  return out;
}

// ----- 내 아지트 -----

async function waitMine(
  page: Page,
  keepsakes: readonly MyKeepsake[],
): Promise<void> {
  await expect(myRoom(page)).toBeVisible();
  if (keepsakes.length === 0) {
    await expect(page.getByText(BUBBLE, { exact: true })).toBeVisible();
  } else {
    await expect(myList(page).getByRole("listitem")).toHaveCount(
      keepsakes.length,
    );
  }
  await waitFrames(page);
}

async function reopenMine(
  page: Page,
  api: MyFakeApi,
  keepsakes: readonly MyKeepsake[],
): Promise<void> {
  api.keepsakes = keepsakes.map((k) => ({ ...k }));
  await page.goto("/azit");
  await waitMine(page, keepsakes);
}

// ----- 남의 아지트 -----

async function waitVisit(page: Page, firstTitle: string): Promise<void> {
  await expect(
    visitList(page).getByRole("link", {
      name: new RegExp(escapeRe(firstTitle)),
    }),
  ).toBeVisible();
  await expect(ownerRoom(page, O)).toBeVisible();
  await waitFrames(page);
}

async function openVisit(
  page: Page,
  world: FakeApiOptions,
  firstTitle: string,
): Promise<VisitFakeApi> {
  const api = await installApi(page, { loggedIn: true, ...world });
  await page.goto(roomPath(O));
  await waitVisit(page, firstTitle);
  return api;
}

async function reopenVisit(
  page: Page,
  api: VisitFakeApi,
  world: FakeApiOptions,
  firstTitle: string,
): Promise<void> {
  api.setWorld(world.seasons ?? [], world.owners ?? []);
  await page.goto(roomPath(O));
  await waitVisit(page, firstTitle);
}

test.describe("room height follows the screen width and height", () => {
  for (const c of CASES) {
    test(`my_room_is_${c.room}_high_at_${c.id}_with_no_one_and_many_keepsakes_while_loading_and_after_a_failure`, async ({
      page,
    }) => {
      test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다");
      await page.setViewportSize({ width: c.width, height: c.height });
      const api = await openAzit(page, { keepsakes: [] });
      await waitMine(page, []);
      const boxes: [string, Box][] = [
        ["목록 없음", await boxOf(myRoom(page), "목록 없음")],
      ];
      for (const [what, ks] of [
        ["하나", [received(2025)]],
        ["여럿", MANY],
      ] as const) {
        await reopenMine(page, api, ks);
        boxes.push([what, await boxOf(myRoom(page), what)]);
      }

      api.on("GET /me/azit", (_c, a) => ({ ...a.meAzit(), delayMs: 3000 }));
      await page.goto("/azit");
      await expect(page.getByText(LOADING).first()).toBeVisible();
      boxes.push(["불러오는 중", await boxOf(myRoom(page), "불러오는 중")]);

      api.on("GET /me/azit", () => ({
        status: 503,
        body: { error: "unavailable" },
      }));
      await page.goto("/azit");
      await expect(
        page.getByRole("button", { name: RETRY, exact: true }),
      ).toBeVisible();
      boxes.push(["실패", await boxOf(myRoom(page), "실패")]);

      const problems = boxes.flatMap(([what, b]) => roomProblems(b, c, what));
      const [, first] = boxes[0] as [string, Box];
      for (const [what, b] of boxes) {
        if (!sameBox(first, b))
          problems.push(`${what} 상자 ${fmt(b)} / 목록 없음 ${fmt(first)}`);
      }
      expect(problems).toEqual([]);
    });

    test(`someone_elses_room_is_${c.room}_high_at_${c.id}_with_one_and_many_seasons_while_loading_and_after_a_failure`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: c.width, height: c.height });
      const api = await openVisit(page, oneWorld(), T_XMAS);
      const boxes: [string, Box][] = [
        ["시즌 하나", await boxOf(ownerRoom(page, O), "시즌 하나")],
      ];
      await reopenVisit(page, api, manyWorld(8), titleOf(0));
      boxes.push(["시즌 여럿", await boxOf(ownerRoom(page, O), "시즌 여럿")]);

      api.on("GET /azits/{nickname}", (call, a) => ({
        ...a.defaultReply(call),
        delayMs: 3000,
      }));
      await page.goto(roomPath(O));
      await expect(page.getByText(LOADING).first()).toBeVisible();
      boxes.push([
        "불러오는 중",
        await boxOf(ownerRoom(page, O), "불러오는 중"),
      ]);

      api.on("GET /azits/{nickname}", () => ({
        status: 503,
        body: { error: "unavailable" },
      }));
      await page.goto(roomPath(O));
      await expect(
        page.getByRole("button", { name: RETRY, exact: true }),
      ).toBeVisible();
      boxes.push(["실패", await boxOf(ownerRoom(page, O), "실패")]);

      const problems = boxes.flatMap(([what, b]) => roomProblems(b, c, what));
      const [, first] = boxes[0] as [string, Box];
      for (const [what, b] of boxes) {
        if (!sameBox(first, b))
          problems.push(`${what} 상자 ${fmt(b)} / 시즌 하나 ${fmt(first)}`);
      }
      expect(problems).toEqual([]);
    });
  }
});

test.describe("room height changes when the screen height changes", () => {
  test("my_room_follows_the_new_screen_height_without_reopening_the_page", async ({
    page,
  }) => {
    test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책)");
    await page.setViewportSize({ width: 390, height: 844 });
    await openAzit(page, { keepsakes: MANY });
    await waitMine(page, MANY);
    for (const [w, h, room] of [
      [390, 667, 300],
      [360, 640, 280],
      [390, 844, 380],
    ] as const) {
      await page.setViewportSize({ width: w, height: h });
      await expect
        .poll(
          async () =>
            Math.round((await boxOf(myRoom(page), `${w}x${h}`)).height),
          { message: `${w}×${h}` },
        )
        .toBe(room);
      await expectDocumentDoesNotScroll(page, `${w}×${h}로 바꾼 뒤`);
    }
  });
});

test.describe("only the list area scrolls on a short screen 360x640", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
  });

  test("my_keepsake_list_scrolls_alone_and_the_document_stays_the_screen_high_at_360x640", async ({
    page,
  }) => {
    test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책)");
    await openAzit(page, { keepsakes: MANY });
    await waitMine(page, MANY);
    const list = myList(page);
    await expectDocumentDoesNotScroll(page, "360×640 맨 위");
    await expectListAreaBetweenHeaderAndTabs(page, list, myRoom(page));
    const before = await fixedBoxes(page, myRoom(page), list);
    expect(near(before.room.height, 280), `방 높이 ${before.room.height}`).toBe(
      true,
    );
    await scrollListTo(list, "bottom");
    expect(
      (await listScroll(list)).top,
      "목록 영역이 스크롤됐다",
    ).toBeGreaterThan(0);
    expect(
      fixedProblems(before, await fixedBoxes(page, myRoom(page), list)),
    ).toEqual([]);
    await expectDocumentDoesNotScroll(page, "360×640 목록 끝까지 스크롤 뒤");
  });

  test("someone_elses_season_list_scrolls_alone_and_the_document_stays_the_screen_high_at_360x640", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    const list = visitList(page);
    await expectDocumentDoesNotScroll(page, "360×640 맨 위");
    await expectListAreaBetweenHeaderAndTabs(page, list, ownerRoom(page, O));
    const before = await fixedBoxes(page, ownerRoom(page, O), list, O);
    expect(near(before.room.height, 280), `방 높이 ${before.room.height}`).toBe(
      true,
    );
    await scrollListTo(list, "bottom");
    expect(
      (await listScroll(list)).top,
      "목록 영역이 스크롤됐다",
    ).toBeGreaterThan(0);
    expect(
      fixedProblems(
        before,
        await fixedBoxes(page, ownerRoom(page, O), list, O),
      ),
    ).toEqual([]);
    await expectDocumentDoesNotScroll(page, "360×640 목록 끝까지 스크롤 뒤");
  });
});
