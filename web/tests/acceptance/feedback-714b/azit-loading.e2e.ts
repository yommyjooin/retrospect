// #714 1b R1: 내 아지트(/azit)와 남의 아지트(/azit/{닉네임}) 방 불러오기도 1차 묶음의 불러오기 점 부품과 같은 모양·자리.
// 대표 원문(12-22 밤): "아지트에서 불러오기 로딩도 좀 더 아랫쪽으로 내리고 불러오기 글자 없애고 로딩 아이콘만 /
// 지금 시즌에서 로딩이랑 다이어리/아지트 에서 로딩이랑 다른 모양인데, 이것도 맞출 예정인가?"
// PM 규칙 R1(12-22): 점 묶음 가운데가 뷰포트 가운데와 8px 이하, 보이는 글 없음, 화면 읽기 "불러오는 중".
//   로그인 뒤 모든 화면(시즌 탭, 다이어리, 아지트, 더보기, 프로필 수정)이 같은 점 모양·자리.
// 재는 법은 ../feedback-714/loading-center.e2e.ts(0-17)와 같다: 자리는 움직임 줄이기에서, 보통 움직임에서는 가로만.
// 페이지 기다림 = GET /auth/me 붙잡음, 목록 기다림 = 그 방의 요청(내 아지트 GET /me/azit, 남의 아지트 GET /azits/{닉네임}) 붙잡음.
// "같은 모양"(크기·색·움직임)은 ../yard-loading/small-dots.e2e.ts가 시즌 탭 점과 비교한다.
import { expect, test, type Page } from "@playwright/test";
import { OWNER, VISITOR, installApi, received } from "../azit-tab/fake-api";
import {
  AZIT_PATH,
  SHELF_KEY,
  itemOf,
  seedDeviceKeys,
} from "../azit-tab/helpers";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import {
  LOADING_SEEN,
  LOADING_SPOKEN,
  expectHeld,
  holdApi,
  loadingDotGroups,
  spokenHas,
  viewportCenter,
  visibleTextsMatching,
  type DotGroup,
  type Hold,
} from "../feedback-714/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CENTER_TOL = 8;
const NO_JUMP = 2;
const KEEPSAKE = 2025;

type Wait = "page" | "list";

interface Room {
  id: "my_azit" | "visited_azit";
  install: (page: Page) => Promise<string>;
  list: (path: string, method: string) => boolean;
}

const isAuth = (p: string, m: string) => m === "GET" && p === "/auth/me";

const ROOMS: readonly Room[] = [
  {
    id: "my_azit",
    install: async (page) => {
      await useNormalBubbleEdition(page.context());
      await installApi(page, { keepsakes: [received(KEEPSAKE)] });
      await seedDeviceKeys(page, [SHELF_KEY]);
      return AZIT_PATH;
    },
    list: (p, m) => m === "GET" && p === "/me/azit",
  },
  {
    id: "visited_azit",
    install: async (page) => {
      await useNormalBubbleEdition(page.context());
      const api = await installApi(page, { keepsakes: [received(KEEPSAKE)] });
      // 남(가람)이 털실의 방을 본다(../azit-tab README "GET /azits/털실(보는 사람을 VISITOR로 바꿈)")
      api.viewer = VISITOR;
      await seedDeviceKeys(page, [SHELF_KEY]);
      return `${AZIT_PATH}/${encodeURIComponent(OWNER)}`;
    },
    list: (p, m) => m === "GET" && p.startsWith("/azits/"),
  },
];

async function oneDotGroup(page: Page, why: string): Promise<DotGroup> {
  let found: DotGroup[] = [];
  await expect
    .poll(
      async () => {
        found = await loadingDotGroups(page);
        return found.length;
      },
      { message: `${why}: 불러오기 점 묶음 하나` },
    )
    .toBe(1);
  const g = found[0];
  if (!g) throw new Error("점 묶음이 없다");
  return g;
}

async function openInWait(
  page: Page,
  r: Room,
  wait: Wait,
): Promise<{ auth: Hold | null; list: Hold | null }> {
  const path = await r.install(page);
  const auth = wait === "page" ? await holdApi(page, isAuth) : null;
  const list = wait === "list" ? await holdApi(page, r.list) : null;
  await page.goto(path);
  if (auth) await expectHeld(auth, "세션 확인");
  if (list) await expectHeld(list, "방");
  return { auth, list };
}

async function expectCenteredNoTextSpoken(
  page: Page,
  why: string,
  axes: "both" | "x" = "both",
): Promise<DotGroup> {
  const g = await oneDotGroup(page, why);
  const c = await viewportCenter(page);
  const at = `${why}: 점 묶음 가운데 (${g.cx.toFixed(1)}, ${g.cy.toFixed(1)}), 뷰포트 가운데 (${c.x}, ${c.y})`;
  expect(Math.abs(g.cx - c.x), `가로. ${at}`).toBeLessThanOrEqual(CENTER_TOL);
  if (axes === "both")
    expect(Math.abs(g.cy - c.y), `세로. ${at}`).toBeLessThanOrEqual(CENTER_TOL);
  expect(
    await visibleTextsMatching(page, LOADING_SEEN),
    `${why}: 보이는 불러오기 글이 없다`,
  ).toEqual([]);
  expect(
    await spokenHas(page, LOADING_SPOKEN),
    `${why}: 화면 읽기에는 "불러오는 중"`,
  ).toBe(true);
  return g;
}

test.describe("azit room loading dots sit at the viewport center with no visible text (reduced motion)", () => {
  test.use({ reducedMotion: "reduce" });

  for (const r of ROOMS) {
    for (const wait of ["page", "list"] as const) {
      test(`${r.id}_${wait}_wait_shows_dots_at_the_viewport_center_without_visible_text_but_spoken`, async ({
        page,
      }) => {
        await openInWait(page, r, wait);
        await expectCenteredNoTextSpoken(page, `${r.id} ${wait}`);
      });
    }

    test(`${r.id}_dots_do_not_move_from_page_wait_to_list_wait`, async ({
      page,
    }) => {
      const path = await r.install(page);
      const auth = await holdApi(page, isAuth);
      const list = await holdApi(page, r.list);
      await page.goto(path);
      await expectHeld(auth, "세션 확인");
      const a = await expectCenteredNoTextSpoken(page, `${r.id} 페이지 기다림`);
      await auth.release();
      await expectHeld(list, "방");
      const b = await expectCenteredNoTextSpoken(page, `${r.id} 목록 기다림`);
      expect(
        Math.hypot(a.cx - b.cx, a.cy - b.cy),
        `점이 옮겨 가지 않는다: (${a.cx.toFixed(1)}, ${a.cy.toFixed(1)}) → (${b.cx.toFixed(1)}, ${b.cy.toFixed(1)})`,
      ).toBeLessThanOrEqual(NO_JUMP);
      await list.release();
    });

    test(`${r.id}_dots_go_and_no_loading_text_shows_once_the_room_arrives`, async ({
      page,
    }) => {
      const { list } = await openInWait(page, r, "list");
      await expectCenteredNoTextSpoken(page, `${r.id} 목록 기다림`);
      await list?.release();
      await expect(
        itemOf(page, KEEPSAKE)
          .or(page.getByRole("img", { name: "2025 크리스마스 트리" }))
          .first(),
      ).toBeVisible();
      await expect
        .poll(async () => (await loadingDotGroups(page)).length, {
          message: "방이 오면 점이 없다",
        })
        .toBe(0);
      await expect
        .poll(() => spokenHas(page, LOADING_SPOKEN), {
          message: "불러오는 중이 끝났다",
        })
        .toBe(false);
      expect(await visibleTextsMatching(page, LOADING_SEEN)).toEqual([]);
    });
  }
});

test.describe("azit room loading dots at the center on a wide screen (1280)", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  test.beforeEach(() => {
    test.skip(
      test.info().project.name !== "chromium-390",
      "화면 크기를 직접 정한 묶음은 chromium-390 프로젝트에서 한 번만 돈다",
    );
  });
  for (const r of ROOMS) {
    test(`${r.id}_list_wait_dots_are_at_the_viewport_center_at_1280`, async ({
      page,
    }) => {
      await openInWait(page, r, "list");
      await expectCenteredNoTextSpoken(page, `${r.id} 1280`);
    });
  }
});

test.describe("azit room loading dots with motion (점이 튀어 가로만 잰다)", () => {
  for (const r of ROOMS) {
    test(`${r.id}_list_wait_dots_are_horizontally_centered_while_hopping`, async ({
      page,
    }) => {
      await openInWait(page, r, "list");
      await expectCenteredNoTextSpoken(page, `${r.id} 보통 움직임`, "x");
    });
  }
});
