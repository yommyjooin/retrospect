// #714 1b R4: 목록 캐시와 내가 바꾼 시즌. "시즌을 만들거나 지우거나 이름을 바꾼 뒤 돌아오면 바뀐 값이 보인다."
// 근거: PM 규칙 R4(12-22). 시험 문장(test-designer, README "모호한 점"): 앱 안에서 시즌 탭으로 돌아왔을 때 다시 받는 응답을 붙잡아 두어도
//   - 이름을 바꾼 시즌의 옛 이름은 시즌 탭에 한 프레임도 나오지 않는다(캐시를 비우거나 새 값으로 고쳐 둔다).
//   - 지운 시즌은 시즌 탭에 한 프레임도 나오지 않는다.
//   - 만든 시즌이 빠진 목록(앞 목록 그대로)이 한 프레임도 나오지 않는다.
//   응답을 놓으면 바뀐 값이 보인다.
// 길(대표 실기기와 같게 앱 안에서만 오간다): 시즌 탭 → 카드 → 마당 → "관리" → 고치기·지우기, 시즌 탭 "새 시즌 만들기" → 네 단계 → 마당.
// 가짜 API는 흐름 04(../flow-04/fake-api.ts: GET /seasons, PATCH·DELETE /seasons/{id}, POST /seasons)를 고치지 않고 쓴다.
import { expect, test, type Page } from "@playwright/test";
import { NEW_CODE, installApi, type FakeApi } from "../flow-04/fake-api";
import {
  STEP1,
  STEP2,
  STEP3,
  createButton,
  deleteSeason,
  dialog,
  inviteSheet,
  linkCard,
  manageButton,
  manageRow,
  next,
  seasonNameField,
  setCard,
  stepHeading,
} from "../flow-04/helpers";
import { newSeason } from "../flow-14/helpers";
import { backArrow } from "../diary/helpers";
import {
  fmtFrames,
  onListScreen,
  readFrames,
  seasonCard,
  startFrames,
} from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OLD = "털실네 겨울 산책";
const OTHER = "솔방울 책 모임";
const RENAMED = "털실네 눈 오는 산책";
const MADE = "우리 새해 모임";
const SEASONS_PATH = "/seasons";

const yardBack = (p: Page) =>
  p
    .getByRole("button", { name: "시즌 목록으로", exact: true })
    .or(p.getByRole("link", { name: "시즌 목록으로", exact: true }));

/** 이 계정의 시즌 둘(둘 다 주인, 남의 답 없음 → 지우기 됨) */
async function openSeasonTab(page: Page): Promise<FakeApi> {
  const api = await installApi(page, {
    loggedIn: true,
    seasons: [
      { title: OLD, code: "7K3M-Q9TD" },
      { title: OTHER, code: "R8VT-6KZM" },
    ],
  });
  await page.goto(SEASONS_PATH);
  await expect(seasonCard(page, OLD)).toBeVisible();
  await expect(seasonCard(page, OTHER)).toBeVisible();
  return api;
}

/** 다음부터 오는 GET /seasons를 문을 열 때까지 붙잡는다(응답은 요청이 온 때 만든다) */
function holdSeasons(api: FakeApi): { held: () => number; open: () => void } {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((r) => {
    open = r;
  });
  let held = 0;
  api.on("GET /seasons", async (call, a) => {
    const reply = a.defaultReply(call);
    held += 1;
    await wait;
    return reply;
  });
  return { held: () => held, open: () => open() };
}

/** 시즌 탭 카드 → 마당 → 관리 */
async function toManage(page: Page): Promise<void> {
  await seasonCard(page, OLD).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/i/7K3M-Q9TD");
  await manageButton(page).click();
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
}

const onSeasonTab = async (page: Page) =>
  onListScreen(await readFrames(page), SEASONS_PATH);

test.describe("coming back to the season tab after changing a season (R4)", () => {
  test("after_renaming_a_season_the_old_name_never_shows_on_the_season_tab", async ({
    page,
  }) => {
    const api = await openSeasonTab(page);
    await toManage(page);
    await manageRow(page, "시즌 이름").click();
    const sheet = dialog(page);
    await sheet.getByRole("textbox").fill(RENAMED);
    await sheet.getByRole("button", { name: "저장", exact: true }).click();
    await expect.poll(() => api.callsTo("PATCH /seasons/{id}").length).toBe(1);
    await expect(sheet).toHaveCount(0);
    const h = holdSeasons(api);
    await startFrames(page, [OLD, RENAMED, OTHER]);
    // 관리 ← → 마당 → "시즌 목록으로" → 시즌 탭
    await (await backArrow(page)).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/i/7K3M-Q9TD");
    await yardBack(page).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(SEASONS_PATH);
    await expect
      .poll(() => h.held(), { message: "돌아와서 다시 부름" })
      .toBeGreaterThan(0);
    const frames = await onSeasonTab(page);
    expect(
      frames.filter((f) => f.has.includes(OLD)),
      `옛 이름이 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    h.open();
    await expect(seasonCard(page, RENAMED), "바뀐 이름").toBeVisible();
    await expect(seasonCard(page, OLD)).toHaveCount(0);
    expect(
      (await onSeasonTab(page)).filter((f) => f.has.includes(OLD)),
    ).toEqual([]);
  });

  test("after_deleting_a_season_it_never_shows_on_the_season_tab", async ({
    page,
  }) => {
    const api = await openSeasonTab(page);
    await toManage(page);
    await deleteSeason(page).click();
    const h = holdSeasons(api);
    await startFrames(page, [OLD, OTHER]);
    await dialog(page)
      .getByRole("button", { name: "지우기", exact: true })
      .click();
    await expect.poll(() => api.callsTo("DELETE /seasons/{id}").length).toBe(1);
    // 10-C: 지우기 → 시즌 탭
    await expect.poll(() => new URL(page.url()).pathname).toBe(SEASONS_PATH);
    await expect
      .poll(() => h.held(), { message: "지운 뒤 다시 부름" })
      .toBeGreaterThan(0);
    const frames = await onSeasonTab(page);
    expect(
      frames.filter((f) => f.has.includes(OLD)),
      `지운 시즌이 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    h.open();
    await expect(seasonCard(page, OTHER)).toBeVisible();
    await expect(seasonCard(page, OLD), "지운 시즌 없음").toHaveCount(0);
    expect(
      (await onSeasonTab(page)).filter((f) => f.has.includes(OLD)),
    ).toEqual([]);
  });

  test("after_making_a_season_the_list_without_it_never_shows_on_the_season_tab", async ({
    page,
  }) => {
    const api = await openSeasonTab(page);
    // 앱 안에서 만들기: 시즌 탭 "새 시즌 만들기" → 1–4단계 → 시즌 만들기 → 마당(초대 시트)
    await newSeason(page).click();
    await expect(stepHeading(page, STEP1)).toBeVisible();
    await setCard(page, "연말 회고").click();
    await next(page).click();
    await expect(stepHeading(page, STEP2)).toBeVisible();
    await next(page).click();
    await expect(stepHeading(page, STEP3)).toBeVisible();
    await seasonNameField(page).fill(MADE);
    await next(page).click();
    await expect(linkCard(page)).toBeVisible();
    await createButton(page).click();
    await expect
      .poll(() => new URL(page.url()).pathname)
      .toBe(`/i/${NEW_CODE}`);
    await expect(inviteSheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(inviteSheet(page)).toHaveCount(0);
    const h = holdSeasons(api);
    await startFrames(page, [OLD, OTHER, MADE]);
    await yardBack(page).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(SEASONS_PATH);
    await expect
      .poll(() => h.held(), { message: "돌아와서 다시 부름" })
      .toBeGreaterThan(0);
    const frames = await onSeasonTab(page);
    expect(
      frames.filter((f) => f.has.includes(OLD) && !f.has.includes(MADE)),
      `만든 시즌이 빠진 앞 목록이 나온 프레임: ${fmtFrames(frames)}`,
    ).toEqual([]);
    h.open();
    await expect(seasonCard(page, MADE), "만든 시즌").toBeVisible();
    await expect(seasonCard(page, OLD)).toBeVisible();
  });
});
