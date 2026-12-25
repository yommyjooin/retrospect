// #714 2차 11·14: 아지트 조회가 404면 그 주소에서 "아직 못 보는 아지트"(G1 닫힌 문 + 창 불빛 + 팻말 + 카드 한 줄 + "돌아가기").
// 명세: docs/design/flows/11-azit-diary.md "아직 못 보는 아지트 (12-22 #714, 방문 불가 화면을 바꿈)" 표(언제·네 경우·모양·문 열림 연출·
// 글·닉네임·누를 것·움직임 줄이기), 공통 규칙 "공개 전에 '아직 못 보는 아지트'를 봄 → 공개 뒤 다시 엶", "O가 닉네임을 바꿈",
// "서버와 숨기는 것" 방문 불가 구별, contracts/azits.md "방문 불가 (404)". 시안 design/explorations/1222-714/azit-714-r2.md R6.
// 대표 원문(12-22 밤): G1 + 팻말, 문 열림 연출은 "각 사람의 아지트에 들어갈 떄마다 보이면 좀 지겨울 것 같은데.." → 없음.
// 글은 content-writer가 정하는 중이다: 카드 한 줄의 글은 보지 않고, 구조와 "네 경우가 같다"만 본다.
import { expect, test, type Page } from "@playwright/test";
import { installApi } from "../azit-visit/fake-api";
import {
  CODE_XMAS,
  O,
  STRANGER,
  T_XMAS,
  backArrow,
  keepsakeIn,
  roomPath,
  seasonPath,
  seasonRow,
  tryAgain,
  world,
} from "../azit-visit/helpers";
import { installHanmadi } from "../hanmadi/helpers";
import { DEFAULT_TITLE, q } from "../flow-03/fake-api";
import { YARD_PATH } from "../flow-03/helpers";
import { flipScreen, openQuestionFlip } from "../flow-03-flip/helpers";
import {
  controlsOutsideTabs,
  decodedPath,
  dumpDeviceStorage,
  goBackControl,
  lockedHeading,
  reallyShownTexts,
  routeAzits,
  waitAzitLink,
  withoutNickname,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NOT_FOUND = { status: 404, body: { error: "not_found" } } as const;

/** 아직 못 보는 아지트가 다 그려질 때까지("돌아가기"가 보임) */
async function waitLocked(page: Page): Promise<void> {
  await expect(goBackControl(page)).toBeVisible();
}

/**
 * 뒤로 간 곳이 그려져 잠긴 화면이 사라질 때까지. 주소는 화면보다 먼저 바뀐다: 주소만 보고 곧바로 앞으로 가면
 * 앱이 뒤로 간 곳을 그리기 전이라 잠긴 화면을 떠난 적이 없고, 다시 엶이 아니다(#734).
 */
async function leftLockedTo(page: Page, path: string): Promise<void> {
  await expect.poll(() => decodedPath(page)).toBe(path);
  await expect(
    goBackControl(page),
    "뒤로 간 곳이 그려져 잠긴 화면이 없다",
  ).toHaveCount(0);
}

interface Shape {
  texts: string;
  aria: string;
  controls: string;
}

/** 화면 모양: 정말 보이는 글, body aria 스냅샷, 아래 탭 밖 단추·링크. 닉네임은 {N}으로 */
async function shapeOf(page: Page, nickname: string): Promise<Shape> {
  await waitLocked(page);
  await expect(lockedHeading(page, nickname)).toHaveCount(1);
  return {
    texts: withoutNickname(
      (await reallyShownTexts(page)).join(" | "),
      nickname,
    ),
    aria: withoutNickname(await page.locator("body").ariaSnapshot(), nickname),
    controls: withoutNickname(
      (await controlsOutsideTabs(page)).join(" | "),
      nickname,
    ),
  };
}

test.describe("four not-visible cases are one screen (11)", () => {
  test("unknown_nickname_no_joint_season_old_nickname_and_season_address_show_the_same_screen", async ({
    page,
  }) => {
    const api = await installApi(page, { loggedIn: true, ...world() });
    // 1 없는 닉네임
    await page.goto(roomPath("없는이름"));
    const unknown = await shapeOf(page, "없는이름");
    // 2 있는 계정, 함께한 시즌 없음
    await page.goto(roomPath(STRANGER));
    expect(await shapeOf(page, STRANGER), "함께한 시즌 없음").toEqual(unknown);
    // 3 옛 닉네임: 가람이 그사이 닉네임을 바꿈 → 서버 404
    api.on("GET /azits/{nickname}", () => ({ ...NOT_FOUND }));
    await page.goto(roomPath(O));
    expect(await shapeOf(page, O), "옛 닉네임").toEqual(unknown);
    // 4 시즌 안 주소의 아지트 조회 404
    await page.goto(seasonPath(O, CODE_XMAS));
    expect(await shapeOf(page, O), "시즌 안 주소").toEqual(unknown);
  });

  test("the_sign_shows_the_nickname_from_the_address_even_for_an_unknown_nickname", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true, ...world() });
    for (const nickname of ["없는이름", STRANGER]) {
      await page.goto(roomPath(nickname));
      await waitLocked(page);
      expect(
        await reallyShownTexts(page, { skipHeadings: true }),
        `${nickname}: 팻말`,
      ).toContain(nickname);
    }
  });

  test("the_nickname_shows_only_on_the_sign_and_the_head_title_not_again_on_the_card", async ({
    page,
  }) => {
    // 팻말(닉네임 그대로)과 보이는 머리 글 "{닉네임}의 아지트"(PM 판단 12-23)뿐. 카드 한 줄에는 닉네임이 없다
    await installApi(page, { loggedIn: true, ...world() });
    await page.goto(roomPath(STRANGER));
    await waitLocked(page);
    await expect(lockedHeading(page, STRANGER)).toBeVisible();
    const shown = await reallyShownTexts(page, { skipHeadings: true });
    expect(
      shown.filter((t) => t.includes(STRANGER)),
      `머리 글 밖: ${JSON.stringify(shown)}`,
    ).toEqual([STRANGER]);
  });

  test("the_visible_head_title_is_nickname_s_azit", async ({ page }) => {
    // PM 판단 12-23: "{닉네임}의 아지트"는 보이는 머리 글(heading)
    await installApi(page, { loggedIn: true, ...world() });
    await page.goto(roomPath(STRANGER));
    await waitLocked(page);
    await expect(lockedHeading(page, STRANGER)).toHaveCount(1);
    await expect(lockedHeading(page, STRANGER)).toBeVisible();
    const box = await lockedHeading(page, STRANGER).boundingBox();
    expect(box?.width ?? 0, "1px 숨김 글이 아니다").toBeGreaterThan(20);
  });

  test("the_screen_has_no_keepsakes_no_season_list_and_no_try_again", async ({
    page,
  }) => {
    // 귤껍질은 가짜 서버에 기념품이 있지만 404라 받은 값이 없다
    await installApi(page, { loggedIn: true, ...world() });
    await page.goto(roomPath(STRANGER));
    await waitLocked(page);
    await expect(keepsakeIn(page, 2026)).toHaveCount(0);
    await expect(seasonRow(page, T_XMAS)).toHaveCount(0);
    await expect(tryAgain(page), "실패가 아니다: 다시 시도 없음").toHaveCount(
      0,
    );
    await expect(
      page.getByRole("img", { name: new RegExp(STRANGER) }),
    ).toHaveCount(0);
  });

  test("the_screen_has_a_back_arrow_and_only_the_two_ways_back_to_press", async ({
    page,
  }) => {
    // 누를 것: 카드의 "돌아가기"와 머리 ←. 문·팻말·창은 눌리지 않는다
    await installApi(page, { loggedIn: true, ...world() });
    await page.goto(roomPath(STRANGER));
    await waitLocked(page);
    await expect(await backArrow(page)).toBeVisible();
    const controls = await controlsOutsideTabs(page);
    expect(controls, JSON.stringify(controls)).toHaveLength(2);
  });

  test("with_reduced_motion_nothing_on_the_screen_keeps_moving", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installApi(page, { loggedIn: true, ...world() });
    await page.goto(roomPath(STRANGER));
    await waitLocked(page);
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              document.getAnimations().filter((a) => a.playState === "running")
                .length,
          ),
        { message: "움직임 줄이기: 창 불빛도 정지 그림" },
      )
      .toBe(0);
  });
});

test.describe("going back from the not-visible azit (11)", () => {
  test("go_back_and_the_back_arrow_both_return_to_the_flip_i_came_from", async ({
    page,
  }) => {
    // 넘겨보기 쓴 사람 → /azit/가람(404) → "돌아가기" → 마당 주소. 다시 가서 ← → 같은 곳
    await installHanmadi(page);
    await routeAzits(page, () => "locked");
    await openQuestionFlip(page, q(0), "가람");
    await (await waitAzitLink(flipScreen(page), "가람")).click();
    await expect.poll(() => decodedPath(page)).toBe("/azit/가람");
    await waitLocked(page);
    await goBackControl(page).click();
    await leftLockedTo(page, YARD_PATH);
    const afterGoBack = decodedPath(page);
    await page.goForward();
    await expect.poll(() => decodedPath(page)).toBe("/azit/가람");
    await waitLocked(page);
    await (await backArrow(page)).click();
    await leftLockedTo(page, afterGoBack);
  });

  test("the_screen_reached_from_a_flip_card_shows_no_face_or_bubble_known_from_that_card", async ({
    page,
  }) => {
    // 화면이 앞 화면에서 받은 얼굴을 다시 그리지 않는다: 주소로 바로 연 없는 이름의 화면과 같다
    await installHanmadi(page);
    await routeAzits(page, () => "locked");
    await openQuestionFlip(page, q(0), "가람");
    await (await waitAzitLink(flipScreen(page), "가람")).click();
    await expect.poll(() => decodedPath(page)).toBe("/azit/가람");
    const fromFlip = await shapeOf(page, "가람");
    await page.goto(roomPath("없는이름"));
    const direct = await shapeOf(page, "없는이름");
    expect(fromFlip.texts).toBe(direct.texts);
    expect(fromFlip.controls).toBe(direct.controls);
  });
});

test.describe("seen before reveal, opened after reveal (14)", () => {
  test("the_same_address_opens_the_room_once_the_server_allows_it_with_no_door_animation", async ({
    page,
  }) => {
    let revealed = false;
    const api = await installApi(page, { loggedIn: true, ...world() });
    api.on("GET /azits/{nickname}", () =>
      revealed ? undefined : { ...NOT_FOUND },
    );
    await page.goto(roomPath(O));
    await waitLocked(page);
    revealed = true;
    await page.goto(roomPath(O));
    await expect(seasonRow(page, T_XMAS)).toBeVisible();
    await expect(goBackControl(page)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "건너뛰기" }),
      "문 열림 연출 없음",
    ).toHaveCount(0);
  });

  test("seeing_the_not_visible_azit_leaves_nothing_about_it_on_the_device", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true, ...world() });
    await page.goto(roomPath(STRANGER));
    await waitLocked(page);
    expect(
      await dumpDeviceStorage(page),
      "기기에 기억한 것이 없다(늘 서버 판정)",
    ).not.toContain(STRANGER);
  });

  test("the_same_link_inside_the_app_asks_the_server_again_and_opens_the_room", async ({
    page,
  }) => {
    // 앱 안에서 같은 링크로 다시 가면 앞의 404를 쓰지 않고 서버에 다시 묻는다
    let open = false;
    await installHanmadi(page);
    const asked = await routeAzits(page, () => (open ? "room" : "locked"));
    await openQuestionFlip(page, q(0), "가람");
    await (await waitAzitLink(flipScreen(page), "가람")).click();
    await waitLocked(page);
    await page.goBack();
    await leftLockedTo(page, YARD_PATH);
    open = true;
    const before = asked.length;
    await page.goForward();
    await expect.poll(() => decodedPath(page)).toBe("/azit/가람");
    await expect
      .poll(() => asked.length, "다시 물었다")
      .toBeGreaterThan(before);
    await expect(seasonRow(page, DEFAULT_TITLE), "방이 열린다").toBeVisible();
    await expect(goBackControl(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "건너뛰기" })).toHaveCount(0);
  });
});
