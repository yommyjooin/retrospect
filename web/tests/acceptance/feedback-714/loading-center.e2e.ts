// #714 3: 불러오기 점 자리(docs/design/flows/00-common-states.md "0-17. 불러오기 표시 자리 (12-22 #714)", 14-season-list.md "목록 받는 중",
// 11-azit-diary.md 다이어리 "불러오는 중").
// 대표 원문(12-22): "시즌/다이어리 불러오기 할 때 로딩은 화면의 가운데로 옮겨주고, 다이어리 불러오기 할 때 불러오기 글 없애줘"
// PM 판단(12-22, Q0-714f B): 더보기·프로필 수정·남의 아지트 시즌 안(띠 아래 본문)도 같은 부품, 같은 자리.
// 시험 문장:
//   - 불러오기 점 묶음의 가운데가 뷰포트의 가로·세로 가운데에 있다(각 차이 8px 이하). 아래 탭이 있어도 뷰포트로 잰다. 1280도 같다.
//   - 보이는 글이 없다(점만). 화면 읽기에는 "불러오는 중"을 읽는다.
//   - 페이지 기다림 → 목록 기다림에서 점이 옮겨 가지 않는다(가운데 차이 2px 이하).
// 점 자리는 움직임 줄이기에서 잰다(점이 제자리에서 밝기만 바뀐다, system.md 7-1). 보통 움직임에서는 가로만 잰다(점이 위아래로 튄다).
// 페이지 기다림 = 세션 확인(GET /auth/me)을 붙잡음, 목록 기다림 = 그 화면의 목록 요청을 붙잡음(README "테스트 방식과 가정").
import { expect, test, type Page } from "@playwright/test";
import {
  DAY,
  codeOf,
  installApi as installSeasons,
  seasonIn,
} from "../flow-14/fake-api";
import { card as seasonCard, newSeason } from "../flow-14/helpers";
import { installApi as installDiary } from "../diary/fake-api";
import { DIARY_PATH, yearEnd } from "../diary/helpers";
import { openScreen } from "../season-view/fake";
import { answers } from "../season-view/helpers";
import { installMoreApi, MORE_PATH } from "../more-logout/helpers";
import { installProfileApi } from "../face-change/fake-api";
import { PROFILE_PATH } from "../face-change/helpers";
import {
  LOADING_SEEN,
  LOADING_SPOKEN,
  dotFrames,
  expectHeld,
  finiteAnimationsDone,
  holdApi,
  loadingDotGroups,
  spokenHas,
  startDotFrames,
  stopDotFrames,
  viewportCenter,
  visibleTextsMatching,
  type DotGroup,
  type Hold,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 0-17 "각 차이 8px 이하" */
const CENTER_TOL = 8;
/** 0-17 "두 기다림의 점 묶음 가운데 차이 2px 이하" */
const NO_JUMP = 2;

type Wait = "page" | "list";

interface Screen {
  id: string;
  waits: readonly Wait[];
  /** 가짜 API를 깔고 연 주소를 돌려준다(아직 열지 않는다) */
  install: (page: Page) => Promise<string>;
  /** 목록 기다림을 만드는 요청 경로 */
  list?: (path: string, method: string) => boolean;
}

const isAuth = (p: string, m: string) => m === "GET" && p === "/auth/me";

const SEASON = () => seasonIn("겨울 산책", codeOf(0), 2 * DAY, false);

const SCREENS: readonly Screen[] = [
  {
    id: "season_tab",
    waits: ["page", "list"],
    install: async (page) => {
      await installSeasons(page, { pages: [[SEASON()]] });
      return "/seasons";
    },
    list: (p, m) => m === "GET" && p === "/seasons",
  },
  {
    id: "diary",
    waits: ["page", "list"],
    install: async (page) => {
      await installDiary(page, { seasons: [yearEnd()] });
      return DIARY_PATH;
    },
    list: (p, m) => m === "GET" && p.startsWith("/me/diary"),
  },
  {
    id: "diary_season_page",
    waits: ["page", "list"],
    install: async (page) => {
      const o = await openScreen(page, "diary", {
        answers: answers(2),
        noGoto: true,
      });
      return o.path;
    },
    list: (p, m) => m === "GET" && p.startsWith("/me/diary"),
  },
  {
    id: "more",
    waits: ["page"],
    install: async (page) => {
      await installMoreApi(page);
      return MORE_PATH;
    },
  },
  {
    id: "profile_edit",
    waits: ["page", "list"],
    install: async (page) => {
      await installProfileApi(page);
      return PROFILE_PATH;
    },
    list: (p, m) => m === "GET" && p === "/me/profile",
  },
  {
    id: "visited_azit_season_page",
    waits: ["page", "list"],
    install: async (page) => {
      const o = await openScreen(page, "azit", {
        answers: answers(2),
        noGoto: true,
      });
      return o.path;
    },
    list: (p, m) =>
      m === "GET" && (p.startsWith("/azits/") || p.startsWith("/invites/")),
  },
];

/** 점 묶음이 꼭 하나 보일 때까지 기다려 그 묶음을 돌려준다(점이 늦게 나타나는 화면도 기다린다) */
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

/** 화면을 그 기다림에 세운다. 붙잡은 것들을 돌려준다 */
async function openInWait(
  page: Page,
  s: Screen,
  wait: Wait,
): Promise<{ auth: Hold | null; list: Hold | null }> {
  const path = await s.install(page);
  const auth = wait === "page" ? await holdApi(page, isAuth) : null;
  const list = wait === "list" && s.list ? await holdApi(page, s.list) : null;
  await page.goto(path);
  if (auth) await expectHeld(auth, "세션 확인");
  if (list) await expectHeld(list, "목록");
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

test.describe("loading dots sit at the viewport center with no visible text (reduced motion)", () => {
  test.use({ reducedMotion: "reduce" });

  for (const s of SCREENS) {
    for (const wait of s.waits) {
      test(`${s.id}_${wait}_wait_shows_dots_at_the_viewport_center_without_visible_text_but_spoken`, async ({
        page,
      }) => {
        await openInWait(page, s, wait);
        await expectCenteredNoTextSpoken(page, `${s.id} ${wait}`);
      });
    }
  }

  for (const s of SCREENS.filter((x) => x.waits.length === 2)) {
    test(`${s.id}_dots_do_not_move_from_page_wait_to_list_wait`, async ({
      page,
    }) => {
      const path = await s.install(page);
      const auth = await holdApi(page, isAuth);
      const list = s.list ? await holdApi(page, s.list) : null;
      if (!list) throw new Error("목록 요청이 없다");
      await page.goto(path);
      await expectHeld(auth, "세션 확인");
      const a = await expectCenteredNoTextSpoken(page, `${s.id} 페이지 기다림`);
      await auth.release();
      await expectHeld(list, "목록");
      const b = await expectCenteredNoTextSpoken(page, `${s.id} 목록 기다림`);
      expect(
        Math.hypot(a.cx - b.cx, a.cy - b.cy),
        `점이 옮겨 가지 않는다: (${a.cx.toFixed(1)}, ${a.cy.toFixed(1)}) → (${b.cx.toFixed(1)}, ${b.cy.toFixed(1)})`,
      ).toBeLessThanOrEqual(NO_JUMP);
      await list.release();
    });
  }

  test("season_tab_list_wait_keeps_the_head_buttons_and_the_dots_go_when_the_list_arrives", async ({
    page,
  }) => {
    const s = SCREENS[0] as Screen;
    const { list } = await openInWait(page, s, "list");
    await expectCenteredNoTextSpoken(page, "시즌 탭 목록 기다림");
    await expect(newSeason(page), "머리 버튼은 그대로").toBeVisible();
    await list?.release();
    await expect(seasonCard(page, SEASON())).toBeVisible();
    await expect
      .poll(async () => (await loadingDotGroups(page)).length, {
        message: "목록이 오면 점이 없다",
      })
      .toBe(0);
  });

  test("diary_list_wait_dots_go_and_no_loading_text_ever_shows_until_the_list_arrives", async ({
    page,
  }) => {
    const s = SCREENS[1] as Screen;
    const { list } = await openInWait(page, s, "list");
    await expectCenteredNoTextSpoken(page, "다이어리 목록 기다림");
    await list?.release();
    await expect
      .poll(async () => (await loadingDotGroups(page)).length, {
        message: "목록이 오면 점이 없다",
      })
      .toBe(0);
    expect(await visibleTextsMatching(page, LOADING_SEEN)).toEqual([]);
  });
});

test.describe("loading dots at the center on a wide screen (1280, 가운데 칸 = 뷰포트 가운데)", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  test.beforeEach(() => {
    test.skip(
      test.info().project.name !== "chromium-390",
      "화면 크기를 직접 정한 묶음은 chromium-390 프로젝트에서 한 번만 돈다",
    );
  });
  for (const s of [SCREENS[0], SCREENS[1]] as Screen[]) {
    test(`${s.id}_list_wait_dots_are_at_the_viewport_center_at_1280`, async ({
      page,
    }) => {
      await openInWait(page, s, "list");
      await expectCenteredNoTextSpoken(page, `${s.id} 1280`);
    });
  }
});

test.describe("loading dots at the center with motion (점이 튀어 가로만 잰다)", () => {
  for (const s of [SCREENS[0], SCREENS[1]] as Screen[]) {
    test(`${s.id}_list_wait_dots_are_horizontally_centered_while_hopping`, async ({
      page,
    }) => {
      await openInWait(page, s, "list");
      await expectCenteredNoTextSpoken(page, `${s.id} 보통 움직임`, "x");
    });
  }
});

// ---------------------------------------------------------------- 점이 나타나는 때(0-17 "지금 값 그대로")
// 0-17 "점이 나타나는 때: 지금 값 그대로(시즌 탭은 곧바로, 다이어리는 지금 지연)". 값은 PM 12-23(QA M7):
// 시즌 탭 0, 다이어리 페이지 기다림 1000ms, 다이어리 목록 기다림 400ms.
// 지연은 JS 타이머일 수도, CSS 애니메이션 지연일 수도 있다. 둘 다 시험이 정한 시각에 세운다(실제 시간으로 기다리지 않는다):
// - JS 타이머: 페이지 시계를 열기 전에 멈추고, 정한 만큼만 민다.
// - CSS 애니메이션: 그 시각에 document.getAnimations()를 모두 멈추고 currentTime을 그 시각으로 둔다.
//   기다림에 들어선 뒤의 애니메이션은 모두 기다림이 시작될 때 시작했다고 본다(점은 기다림과 함께 그려진다).
// 점은 DOM 요소라 그렇게 세운 바로 뒤에 센다(그리기를 기다리지 않는다).

/** 페이지를 열기 전에 시계를 깔고 멈춘다 */
async function freezeBeforeOpen(page: Page): Promise<void> {
  await page.clock.install();
  for (let attempt = 1; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now()).catch(() => Date.now());
    try {
      await page.clock.pauseAt(now + 50);
      return;
    } catch (e) {
      if (attempt >= 8 || !/to the past/i.test(String(e))) throw e;
    }
  }
}

/** 기다림이 시작된 뒤 ms가 지난 모습으로 세운다: 페이지 시계를 그 시각까지 밀고, 애니메이션을 모두 그 시각에 멈춘다 */
async function standAt(
  page: Page,
  at: { now: number },
  ms: number,
): Promise<void> {
  if (ms > at.now) await page.clock.runFor(ms - at.now);
  at.now = ms;
  await page.evaluate((t) => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = t;
    }
  }, ms);
}

const dotCount = async (page: Page) => (await loadingDotGroups(page)).length;

test.describe("when the loading dots appear does not change (0-17, page clock and paused animations)", () => {
  test.use({ reducedMotion: "reduce" });

  for (const wait of ["page", "list"] as const) {
    test(`season_tab_${wait}_wait_shows_dots_at_once_without_moving_the_clock`, async ({
      page,
    }) => {
      await freezeBeforeOpen(page);
      await openInWait(page, SCREENS[0] as Screen, wait);
      const at = { now: 0 };
      // 화면이 기다림에 섰다는 조건: 화면 읽기에 "불러오는 중"
      await expect.poll(() => spokenHas(page, LOADING_SPOKEN)).toBe(true);
      await standAt(page, at, 0);
      expect(await dotCount(page), "시즌 탭 점은 곧바로(0ms)").toBe(1);
    });
  }

  const DELAYS = [
    { wait: "page", ms: 1000 },
    { wait: "list", ms: 400 },
  ] as const;
  for (const d of DELAYS) {
    test(`diary_${d.wait}_wait_shows_no_dots_before_${d.ms}ms_and_shows_them_at_${d.ms}ms`, async ({
      page,
    }) => {
      await freezeBeforeOpen(page);
      await openInWait(page, SCREENS[1] as Screen, d.wait);
      const at = { now: 0 };
      await expect.poll(() => spokenHas(page, LOADING_SPOKEN)).toBe(true);
      await standAt(page, at, 0);
      expect(await dotCount(page), "0ms: 점 없음").toBe(0);
      await standAt(page, at, d.ms - 1);
      expect(await dotCount(page), `${d.ms - 1}ms: 점 없음`).toBe(0);
      await standAt(page, at, d.ms);
      // 타이머가 점을 새로 그렸으면 그 애니메이션도 이 시각에 세운다
      await standAt(page, at, d.ms);
      expect(await dotCount(page), `${d.ms}ms: 점 묶음 하나`).toBe(1);
      await expectCenteredNoTextSpoken(page, `diary ${d.wait} ${d.ms}ms`);
    });
  }
});

// ---------------------------------------------------------------- 페이지 → 목록 기다림에서 점이 끊기지 않는다
// PM 명세 문장(12-23, planner가 0-17에 옮김): "페이지 기다림의 점이 이미 보인 뒤 목록 기다림으로 넘어가면
// 점이 한 프레임도 사라지지 않는다(다이어리, 다이어리 시즌 안, 프로필 수정, 시즌 탭)."
// 방법: 페이지 기다림의 점이 보인 뒤 매 프레임(requestAnimationFrame, 그리기 바로 앞) 보이는 점 묶음 수를 센다.
// 세션 확인을 놓고 → 목록이 붙잡히고 → 끝이 있는 애니메이션(목록 기다림 점의 나타남 지연 등)이 모두 끝날 때까지 센 뒤 그친다.
// 그 동안 점 묶음 0개인 프레임이 없어야 한다. 시계는 멈추지 않는다(프레임이 흘러야 센다). 기다림은 모두 조건이다.

const HANDOFF = ["diary", "diary_season_page", "profile_edit", "season_tab"];

test.describe("dots never vanish for a frame from page wait to list wait (0-17, PM 12-23)", () => {
  test.use({ reducedMotion: "reduce" });

  for (const id of HANDOFF) {
    test(`${id}_dots_stay_on_every_frame_from_page_wait_to_list_wait`, async ({
      page,
    }) => {
      const s = SCREENS.find((x) => x.id === id);
      if (!s?.list) throw new Error(`화면 ${id}`);
      const path = await s.install(page);
      const auth = await holdApi(page, isAuth);
      const list = await holdApi(page, s.list);
      await page.goto(path);
      await expectHeld(auth, "세션 확인");
      // 페이지 기다림의 점이 이미 보인다(나타남 지연이 끝났다)
      await oneDotGroup(page, `${id} 페이지 기다림`);
      await startDotFrames(page);
      await expect
        .poll(async () => (await dotFrames(page)).length, {
          message: "기록이 돈다",
        })
        .toBeGreaterThan(0);
      await auth.release();
      await expectHeld(list, "목록");
      await expect
        .poll(() => finiteAnimationsDone(page), {
          message: "목록 기다림 점의 나타남(끝이 있는 애니메이션)이 끝났다",
        })
        .toBe(true);
      await oneDotGroup(page, `${id} 목록 기다림`);
      const frames = await stopDotFrames(page);
      const gaps = frames.flatMap((n, i) => (n === 0 ? [i] : []));
      expect(
        gaps,
        `점 묶음 0개인 프레임(전체 ${frames.length}프레임 중 번호): ${gaps.slice(0, 20).join(", ")}`,
      ).toEqual([]);
      await list.release();
    });
  }
});
