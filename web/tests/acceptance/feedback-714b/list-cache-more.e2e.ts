// #714 1b R4: 목록 다시 보기 표(docs/design/flows/00-common-states.md "목록 다시 보기 (12-23 #714)")의 남은 줄.
// - "이 탭에서 바꾼 뒤 | 옛 값이 보이지 않는다 … 다음에 오면 기다림 또는 새 값" × "바꾼 뒤에 드는 일"의
//   닉네임·얼굴 바꾸기(내 아지트 머리 닉네임·방 얼굴), 초대 코드로 들어가기, 답 받기 멈추기·답 다시 받기(시즌 탭).
// - "다이어리 여러 쪽 | 받은 쪽까지 다시 보인다. 다시 받기는 첫 쪽부터".
// 방식: 돌아올 때 다시 받는 응답을 붙잡아 두고(응답은 요청이 온 때 만든다), 프레임 감시(./world startFrames)로 옛 값이 한 프레임도
// 나오지 않았는지 본다. 앱이 다시 받지 않고 새 값으로 고쳐 두었다면 그것도 맞다("비우거나 새 값으로 바꾼다").
// 그래서 "돌아왔다"는 "붙잡힌 요청이 생김 또는 새 값이 보임" 중 먼저 오는 것으로 본다. 시간으로 기다리지 않는다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  installProfileApi,
  OLD_ICON,
  ME,
  type FakeApi as ProfileApi,
  type Icon,
} from "../face-change/fake-api";
import {
  COPY as PROFILE_COPY,
  backButton as profileBack,
  confirmFace,
  hairPixels,
  profileLink,
  sendNickname,
  startFaceChoosing,
  statusWith,
  waitProfileReady,
} from "../face-change/helpers";
import {
  SHELF_KEY,
  myIcon,
  seedDeviceKeys,
  tabLink,
  waitRoom,
} from "../azit-tab/helpers";
import {
  installApi as installSeasons,
  type FakeApi,
} from "../flow-04/fake-api";
import {
  closeSeason,
  dialog,
  manageButton,
  reopenSeason,
} from "../flow-04/helpers";
import {
  codeField,
  enterButton,
  seasonTabCodeButton,
} from "../flow-01c/helpers";
import { toItem } from "../flow-14/fake-api";
import {
  CLOSED_TAG,
  T_BOOK,
  T_SOLO,
  T_YEAR_END,
  backArrow,
  book,
  cover,
  solo,
  yearEnd,
} from "../diary/helpers";
import {
  fmtFrames,
  goTab,
  installWorld,
  readFrames,
  seasonCard,
  startFrames,
  twoFrames,
  SEASON_A,
  onListScreen,
} from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const pathOf = (p: Page) => decodeURIComponent(new URL(p.url()).pathname);

/** 테스트가 열 때까지 닫힌 문. 문이 닫힌 동안 온 요청 수를 센다 */
interface Gate {
  closed: boolean;
  held: number;
  wait: Promise<void>;
  open: () => void;
}
function newGate(): Gate {
  let release: () => void = () => undefined;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  const g: Gate = {
    closed: false,
    held: 0,
    wait,
    open: () => {
      g.closed = false;
      release();
    },
  };
  return g;
}

/** 돌아온 뒤: 붙잡힌 요청이 생기거나(비운 뒤 다시 받음) 새 값이 보일 때까지(새 값으로 고쳐 둠) */
async function arrived(page: Page, g: Gate, fresh: Locator): Promise<void> {
  await expect
    .poll(async () => g.held > 0 || (await fresh.first().isVisible()), {
      message: "다시 받는 요청 또는 새 값",
    })
    .toBe(true);
  await twoFrames(page);
}

// ---------------------------------------------------------------- 닉네임·얼굴 바꾸기 → 내 아지트

const NEW_NICK = "보리";
const AZIT = "/azit";

/** 프로필 가짜 API + GET /me/azit(그때 닉네임·얼굴). 내 아지트를 열고 방과 지금 닉네임이 보일 때까지 */
async function openMyAzit(page: Page): Promise<{ api: ProfileApi; g: Gate }> {
  const api = await installProfileApi(page);
  const g = newGate();
  api.on("GET /me/azit", async (_c, a) => {
    const reply = {
      status: 200,
      body: { nickname: a.nickname, icon: a.icon, keepsakes: [], bubbles: [] },
    };
    if (g.closed) {
      g.held += 1;
      await g.wait;
    }
    return reply;
  });
  await seedDeviceKeys(page, [SHELF_KEY]);
  await page.goto(AZIT);
  await waitRoom(page);
  await expect(page.getByText(ME, { exact: true })).toBeVisible();
  return { api, g };
}

/** 아지트 → 더보기 → 프로필 수정 */
async function toProfile(page: Page): Promise<void> {
  await tabLink(page, "더보기").click();
  await profileLink(page, ME).click();
  await waitProfileReady(page);
}

/** 프로필 수정 ← → 더보기 → 아지트 탭(문서를 다시 열지 않는다) */
async function backToAzit(page: Page): Promise<void> {
  await profileBack(page).click();
  await expect(tabLink(page, "아지트")).toBeVisible();
  await tabLink(page, "아지트").click();
  await expect.poll(() => pathOf(page)).toBe(AZIT);
}

const onAzit = async (page: Page) => onListScreen(await readFrames(page), AZIT);

test.describe("after changing the nickname or face the my azit shows no old value (00 list again)", () => {
  test("after_changing_the_nickname_the_my_azit_head_never_shows_the_old_nickname", async ({
    page,
  }) => {
    const { g } = await openMyAzit(page);
    await toProfile(page);
    await sendNickname(page, NEW_NICK);
    await expect(
      statusWith(page, PROFILE_COPY.toastNicknameChanged),
    ).toBeVisible();
    g.closed = true;
    await startFrames(page, [ME, NEW_NICK]);
    await backToAzit(page);
    await arrived(page, g, page.getByText(NEW_NICK, { exact: true }));
    const frames = await onAzit(page);
    expect(
      frames.filter((f) => f.has.includes(ME)),
      `옛 닉네임이 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    g.open();
    await expect(
      page.getByText(NEW_NICK, { exact: true }),
      "새 닉네임",
    ).toBeVisible();
    await twoFrames(page);
    expect((await onAzit(page)).filter((f) => f.has.includes(ME))).toEqual([]);
  });

  test("after_changing_the_face_the_my_azit_room_never_draws_the_old_face", async ({
    page,
  }) => {
    const { api, g } = await openMyAzit(page);
    await expect(myIcon(page)).toBeVisible();
    await expect
      .poll(() => hairPixels(page, myIcon(page), OLD_ICON), {
        message: "바꾸기 전 방 얼굴은 옛 얼굴(시험 전제)",
      })
      .toBeGreaterThan(8);
    await toProfile(page);
    await startFaceChoosing(page);
    await confirmFace(page);
    await expect(statusWith(page, PROFILE_COPY.toastFaceChanged)).toBeVisible();
    const now = api.icon as Icon;
    expect(now.hair_color, "새 얼굴은 머리색이 다르다(시험 전제)").not.toBe(
      OLD_ICON.hair_color,
    );
    g.closed = true;
    await backToAzit(page);
    // 붙잡힌 동안: 방 얼굴이 없거나(기다림) 새 얼굴이다. 옛 얼굴 머리색은 한 점도 없다
    await arrived(page, g, myIcon(page));
    if ((await myIcon(page).count()) > 0) {
      expect(
        await hairPixels(page, myIcon(page), OLD_ICON),
        "다시 받기 전 방 얼굴에 옛 얼굴 머리색",
      ).toBe(0);
    }
    g.open();
    await expect(myIcon(page)).toBeVisible();
    await expect
      .poll(() => hairPixels(page, myIcon(page), now), {
        message: "새 얼굴의 머리색",
      })
      .toBeGreaterThan(8);
    expect(await hairPixels(page, myIcon(page), OLD_ICON)).toBe(0);
  });
});

// ---------------------------------------------------------------- 초대 코드로 들어가기·닫기·답 다시 받기 → 시즌 탭

const OLD = "털실네 겨울 산책";
const OLD_CODE = "7K3M-Q9TD";
const JOINED = "솔방울 책 모임";
const JOIN_CODE = "R8VT-6KZM";
const SEASONS = "/seasons";

const yardBack = (p: Page) =>
  p
    .getByRole("button", { name: "시즌 목록으로", exact: true })
    .or(p.getByRole("link", { name: "시즌 목록으로", exact: true }));
const closedTag = (p: Page) => p.getByText(CLOSED_TAG, { exact: true });

/**
 * 흐름 04 가짜 API(내 시즌 OLD, 남의 답 있음). joinable이면 남의 시즌 JOINED가 코드로 열리고,
 * 그 코드로 GET /invites/{code}를 부른 뒤부터 GET /seasons에 함께한 시즌으로 든다(서버 값이 바뀜).
 * GET /seasons는 문 g가 닫힌 동안 붙잡는다.
 */
async function openSeasonTab(
  page: Page,
  o: { closed?: boolean; joinable?: boolean },
): Promise<{ api: FakeApi; g: Gate }> {
  const api = await installSeasons(page, {
    loggedIn: true,
    seasons: [
      {
        title: OLD,
        code: OLD_CODE,
        others: ["귤껍질"],
        ...(o.closed ? { closed: true } : {}),
      },
      ...(o.joinable
        ? [{ title: JOINED, code: JOIN_CODE, foreign: true }]
        : []),
    ],
  });
  const g = newGate();
  const strip = (s: string) => decodeURIComponent(s).replace(/-/g, "");
  api.on("GET /seasons", async (call, a) => {
    const reply = a.defaultReply(call);
    const joined = a
      .callsTo("GET /invites/{code}")
      .some((c) => strip(c.path).endsWith(strip(JOIN_CODE)));
    if (joined && reply.status === 200) {
      const body = reply.body as { seasons: unknown[] };
      body.seasons.push(
        toItem({
          title: JOINED,
          code: JOIN_CODE,
          revealAt: "2026-12-31T19:00:00+09:00",
          stage: "before_reveal",
          owner: false,
        }),
      );
    }
    if (g.closed) {
      g.held += 1;
      await g.wait;
    }
    return reply;
  });
  await page.goto(SEASONS);
  await expect(seasonCard(page, OLD)).toBeVisible();
  return { api, g };
}

/** 시즌 탭 카드 → 마당 → 관리 */
async function toManage(page: Page): Promise<void> {
  await seasonCard(page, OLD).click();
  await expect.poll(() => pathOf(page)).toBe(`/i/${OLD_CODE}`);
  await manageButton(page).click();
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
}

const onSeasonTab = async (page: Page) =>
  onListScreen(await readFrames(page), SEASONS);

test.describe("after entering by code or closing or reopening the season tab shows no old value (00 list again)", () => {
  test("after_entering_a_season_by_invite_code_the_season_tab_never_shows_the_list_from_before", async ({
    page,
  }) => {
    const { g } = await openSeasonTab(page, { joinable: true });
    await expect(seasonCard(page, JOINED)).toHaveCount(0);
    await seasonTabCodeButton(page).click();
    await codeField(page).pressSequentially(JOIN_CODE.replace("-", ""));
    await enterButton(page).click();
    await expect.poll(() => pathOf(page)).toMatch(/^\/i\//);
    await expect(yardBack(page)).toBeVisible();
    g.closed = true;
    await startFrames(page, [OLD, JOINED]);
    await yardBack(page).click();
    await expect.poll(() => pathOf(page)).toBe(SEASONS);
    await arrived(page, g, seasonCard(page, JOINED));
    const frames = await onSeasonTab(page);
    expect(
      frames.filter((f) => f.has.includes(OLD) && !f.has.includes(JOINED)),
      `들어간 시즌이 빠진 앞 목록이 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    g.open();
    await expect(seasonCard(page, JOINED), "들어간 시즌").toBeVisible();
    await expect(seasonCard(page, OLD)).toBeVisible();
  });

  test("after_closing_a_season_the_season_tab_never_shows_it_without_the_closed_tag", async ({
    page,
  }) => {
    const { api, g } = await openSeasonTab(page, {});
    await expect(closedTag(page)).toHaveCount(0);
    await toManage(page);
    await closeSeason(page).click();
    await dialog(page)
      .getByRole("button", { name: "답 받기 멈추기", exact: true }) // 12-24 #737: 앞 판 "시즌 닫기"
      .click();
    await expect
      .poll(() => api.callsTo("POST /seasons/{id}/close").length)
      .toBe(1);
    // 닫기 → 마당(흐름 04 manage.e2e.ts close_confirm 줄)
    await expect.poll(() => pathOf(page)).toBe(`/i/${OLD_CODE}`);
    await expect(yardBack(page)).toBeVisible();
    g.closed = true;
    await startFrames(page, [OLD, CLOSED_TAG]);
    await yardBack(page).click();
    await expect.poll(() => pathOf(page)).toBe(SEASONS);
    await arrived(page, g, closedTag(page));
    const frames = await onSeasonTab(page);
    expect(
      frames.filter((f) => f.has.includes(OLD) && !f.has.includes(CLOSED_TAG)),
      `닫기 전 카드(답 받기 멈춤 없음)가 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    g.open();
    await expect(seasonCard(page, OLD)).toBeVisible();
    await expect(closedTag(page), "답 받기 멈춤").toBeVisible();
  });

  test("after_reopening_a_season_the_season_tab_never_shows_it_with_the_closed_tag", async ({
    page,
  }) => {
    const { api, g } = await openSeasonTab(page, { closed: true });
    await expect(closedTag(page)).toBeVisible();
    await toManage(page);
    await reopenSeason(page).click();
    // 답 다시 받기는 확인 시트가 있을 수도 없을 수도 있다(흐름 04 manage.e2e.ts reopen 줄과 같은 읽기)
    const confirm = dialog(page).getByRole("button", {
      name: "답 다시 받기", // 12-24 #737: 앞 판 "다시 열기"
      exact: true,
    });
    await expect
      .poll(
        async () =>
          api.callsTo("POST /seasons/{id}/reopen").length > 0 ||
          (await confirm.isVisible()),
      )
      .toBe(true);
    if (api.callsTo("POST /seasons/{id}/reopen").length === 0)
      await confirm.click();
    await expect
      .poll(() => api.callsTo("POST /seasons/{id}/reopen").length)
      .toBe(1);
    // 끝난 곳: 관리(닫기 버튼으로 바뀜) 또는 마당
    await expect(closeSeason(page).or(yardBack(page)).first()).toBeVisible();
    if (pathOf(page) !== `/i/${OLD_CODE}`) {
      await (await backArrow(page)).click();
      await expect.poll(() => pathOf(page)).toBe(`/i/${OLD_CODE}`);
    }
    await expect(yardBack(page)).toBeVisible();
    g.closed = true;
    await startFrames(page, [OLD, CLOSED_TAG]);
    await yardBack(page).click();
    await expect.poll(() => pathOf(page)).toBe(SEASONS);
    await arrived(page, g, seasonCard(page, OLD));
    const frames = await onSeasonTab(page);
    expect(
      frames.filter((f) => f.has.includes(CLOSED_TAG)),
      `답 다시 받기 전 카드(답 받기 멈춤)가 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    g.open();
    await expect(seasonCard(page, OLD)).toBeVisible();
    await twoFrames(page);
    await expect(closedTag(page), "닫힘 없음").toHaveCount(0);
  });
});

// ---------------------------------------------------------------- 다이어리 여러 쪽

test.describe("diary with several pages comes back up to the pages received and refetches from the first page (00 list again)", () => {
  test("coming_back_to_the_diary_shows_every_page_received_and_the_refetch_starts_from_the_first_page", async ({
    page,
  }) => {
    // A의 다이어리 셋을 두 개씩 나눠 준다: 1쪽 연말 회고·혼자 노트, 2쪽 독서 모임(커서 "c-2")
    const w = await installWorld(page, undefined, {
      diary: [yearEnd(), solo(), book()],
      diaryPage: 2,
    });
    await page.goto("/diary");
    await expect(cover(page, T_YEAR_END)).toBeVisible();
    // 2쪽을 받을 때까지 아래로 내린다
    await expect
      .poll(
        async () => {
          await page.evaluate(() =>
            window.scrollTo(0, document.documentElement.scrollHeight),
          );
          await page.mouse.wheel(0, 4000);
          return cover(page, T_BOOK).count();
        },
        { message: "2쪽(독서 모임)을 받음" },
      )
      .toBe(1);
    const first = w.api
      .callsTo("GET /me/diary")
      .map((c) => c.query.get("cursor"));
    expect(first, "처음: 1쪽, 2쪽").toEqual([null, "c-2"]);
    await goTab(page, "시즌", "/seasons");
    await expect(seasonCard(page, SEASON_A.title)).toBeVisible();

    const each = w.holdEach("GET /me/diary");
    const before = w.api.callsTo("GET /me/diary").length;
    await startFrames(page, [T_YEAR_END, T_SOLO, T_BOOK]);
    await goTab(page, "다이어리", "/diary");
    // 받은 쪽까지 다시 보인다: 붙잡힌 동안에도 2쪽 시즌이 있다
    await expect(cover(page, T_BOOK), "2쪽 시즌이 다시 보인다").toHaveCount(1);
    await expect(cover(page, T_YEAR_END)).toHaveCount(1);
    await expect
      .poll(() => each.held(), { message: "뒤에서 다시 받음" })
      .toBeGreaterThan(0);
    await twoFrames(page);
    const again = w.api
      .callsTo("GET /me/diary")
      .slice(before)
      .map((c) => c.query.get("cursor"));
    expect(again[0], "다시 받기는 첫 쪽부터(커서 없음)").toBeNull();
    const frames = onListScreen(await readFrames(page), "/diary");
    expect(
      frames.filter((f) => f.dots > 0),
      `기다림 점이 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    expect(
      frames.filter(
        (f) => f.has.includes(T_YEAR_END) && !f.has.includes(T_BOOK),
      ),
      `1쪽만 보인 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    // 놓은 뒤: 같은 시즌이 두 번 나오지 않는다(시즌 id로 겹친 묶음 없애기, contracts/diary.md).
    // 첫 쪽을 다시 받은 뒤 2쪽을 그대로 두는지·다시 받는지는 정하지 않았다(README "모호한 점"). 그래서 2쪽 시즌은 "많아야 하나"만 본다
    each.stop();
    for (let i = 0; i < each.held(); i += 1) each.release(i);
    await expect.poll(() => each.sent(0)).toBe(true);
    await twoFrames(page);
    await expect(cover(page, T_YEAR_END)).toHaveCount(1);
    await expect(cover(page, T_SOLO)).toHaveCount(1);
    expect(await cover(page, T_BOOK).count()).toBeLessThanOrEqual(1);
  });
});
