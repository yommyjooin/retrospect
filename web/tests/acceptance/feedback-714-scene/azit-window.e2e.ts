// #714 23 (F3): 아지트 방 창밖은 보는 기기의 시각·날짜를 따른다.
// 명세: docs/design/flows/11-azit-diary.md "아지트 방 F2·F3·F4 (12-22 #714)" F3 줄 — 새벽 5–8시, 낮 8–16시, 노을 16–19시, 밤 19–5시
// (경계 시각은 뒤 칸: 8:00은 낮), 눈: 12·1·2월 내림, 3월 가끔, 4–11월 없음. 남의 방도 보는 사람의 기기 시계. 방 불빛은 그대로.
// 열어 둔 채 경계 시각이 지나면 다음 그리기 때 바뀐다. 움직임 줄이기면 눈이 멈춘 그림. 서버 값·저장 없음.
// 시안 design/explorations/1222-714/azit-714-r2.md R5 F3. 구현 코드를 보지 않았다.
// 기기 시각은 page.clock으로 정한다(가짜 API가 깐 시계를 그 시각에 멈춘다). 창은 README 공개 이름 [data-azit-window].
import { expect, test, type Page } from "@playwright/test";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import { O, myIcon, myRoom, ownerRoom, prepareMine, prepareVisit, roomPath } from "../azit-bubble/world";
import { AZIT_WINDOW, hide, only, runUntil, runUntilVisible, shot, viewportClip } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });
test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ context }) => {
  await useNormalBubbleEdition(context);
});

/** 안내 말풍선 한 번 재생이 서는 글(flows 11 "안내 말풍선의 한 번 재생") */
const WRITE_GUIDE = "눌러서 말풍선을 쓸 수 있어요";

const windowEl = (p: Page) => p.locator(AZIT_WINDOW);

/** 내 아지트를 기기 시각 at(서울 오프셋 ISO)에 멈춘 채 연다 */
async function openMineAt(page: Page, at: string): Promise<void> {
  await prepareMine(page, { bubbles: [] });
  await page.clock.pauseAt(new Date(at));
  await page.goto("/azit");
  await runUntilVisible(page, myRoom(page));
}

/**
 * 내 아지트를 기기 시각 at에 고정해 연다(setFixedTime: Date는 at에 서 있고 타이머는 돈다).
 * 경계 1ms 전 시각이 페이지를 그리는 동안 넘어가지 않게 한다.
 */
async function openMineFixed(page: Page, at: string): Promise<void> {
  await prepareMine(page, { bubbles: [] });
  await page.clock.setFixedTime(new Date(at));
  await page.goto("/azit");
  await expect(myRoom(page)).toBeVisible();
}

/** 같은 페이지에서 기기 시각을 at(앞으로만)으로 옮겨 다시 연다 */
async function reopenAt(page: Page, at: string): Promise<void> {
  await page.clock.pauseAt(new Date(at));
  await page.reload();
  await runUntilVisible(page, myRoom(page));
}

async function windowState(page: Page): Promise<{ time: string | null; snow: string | null }> {
  await expect(windowEl(page), `${AZIT_WINDOW} 하나`).toHaveCount(1);
  return {
    time: await windowEl(page).getAttribute("data-time"),
    snow: await windowEl(page).getAttribute("data-snow"),
  };
}

test.describe("time of day by the device clock (F3 시각, 경계는 뒤 칸)", () => {
  for (const c of [
    { id: "0459_59_999-night", at: "2027-01-05T04:59:59.999+09:00", time: "night" },
    { id: "0500-dawn", at: "2027-01-05T05:00:00.000+09:00", time: "dawn" },
    { id: "0759_59_999-dawn", at: "2027-01-05T07:59:59.999+09:00", time: "dawn" },
    { id: "0800-day", at: "2027-01-05T08:00:00.000+09:00", time: "day" },
    { id: "1559_59_999-day", at: "2027-01-05T15:59:59.999+09:00", time: "day" },
    { id: "1600-dusk", at: "2027-01-05T16:00:00.000+09:00", time: "dusk" },
    { id: "1859_59_999-dusk", at: "2027-01-05T18:59:59.999+09:00", time: "dusk" },
    { id: "1900-night", at: "2027-01-05T19:00:00.000+09:00", time: "night" },
  ] as const) {
    test(`my_room_window_shows_${c.id}`, async ({ page }) => {
      await openMineFixed(page, c.at);
      expect((await windowState(page)).time).toBe(c.time);
    });
  }
});

test.describe("snow by the device month (F3 눈)", () => {
  for (const c of [
    { id: "feb28_last_ms-falls", at: "2027-02-28T23:59:59.999+09:00", snow: "falls" },
    { id: "mar1_first_ms-sometimes", at: "2027-03-01T00:00:00.000+09:00", snow: "sometimes" },
    { id: "mar31_last_ms-sometimes", at: "2027-03-31T23:59:59.999+09:00", snow: "sometimes" },
    { id: "apr1_first_ms-none", at: "2027-04-01T00:00:00.000+09:00", snow: "none" },
    { id: "nov30_last_ms-none", at: "2027-11-30T23:59:59.999+09:00", snow: "none" },
    { id: "dec1_first_ms-falls", at: "2027-12-01T00:00:00.000+09:00", snow: "falls" },
  ] as const) {
    test(`my_room_window_snow_${c.id}`, async ({ page }) => {
      await openMineFixed(page, c.at);
      expect((await windowState(page)).snow).toBe(c.snow);
    });
  }
});

test.describe("device time zone, not Seoul (F3 '보는 기기의 시각')", () => {
  test.use({ timezoneId: "America/New_York" });

  test("the_window_follows_the_device_time_zone_for_the_hour", async ({ page }) => {
    // 서울 1월 5일 13시 = 뉴욕 1월 4일 23시 → 밤(서울로 셈하면 낮)
    await openMineFixed(page, "2027-01-05T13:00:00.000+09:00");
    expect((await windowState(page)).time).toBe("night");
  });

  test("the_window_follows_the_device_time_zone_for_the_month", async ({ page }) => {
    // 서울 3월 1일 05시 = 뉴욕 2월 28일 15시 → 눈 내림(서울로 셈하면 3월 가끔)
    await openMineFixed(page, "2027-03-01T05:00:00.000+09:00");
    expect((await windowState(page)).snow).toBe("falls");
  });
});

test.describe("visited room (F3 '남의 방도 보는 사람의 기기 시계')", () => {
  for (const c of [
    { id: "0759_59_999-dawn", at: "2027-01-05T07:59:59.999+09:00", time: "dawn", snow: "falls" },
    { id: "0800-day-april", at: "2027-04-05T08:00:00.000+09:00", time: "day", snow: "none" },
  ] as const) {
    test(`visited_room_window_follows_the_viewer_device_clock_${c.id}`, async ({ page }) => {
      await prepareVisit(page, []);
      await page.clock.setFixedTime(new Date(c.at));
      await page.goto(roomPath(O));
      await expect(ownerRoom(page)).toBeVisible();
      expect(await windowState(page)).toEqual({ time: c.time, snow: c.snow });
    });
  }
});

test.describe("the picture (F3 그림, 방 불빛 그대로)", () => {
  /** 7월(눈 없음) 네 시각대에 다시 열어, 창만 찍은 해시와 창을 뺀 방을 찍은 해시 */
  async function fourBands(page: Page) {
    const times = [
      ["dawn", "2027-07-05T06:00:00.000+09:00"],
      ["day", "2027-07-05T12:00:00.000+09:00"],
      ["dusk", "2027-07-05T17:00:00.000+09:00"],
      ["night", "2027-07-05T22:00:00.000+09:00"],
    ] as const;
    const win: string[] = [];
    const room: string[] = [];
    for (const [i, [band, at]] of times.entries()) {
      // 방 틀은 GET /me/azit 응답보다 먼저 보인다. 응답 전에 시계를 돌리면 사람·안내 말풍선이 없거나 재생이 안 끝난 방이 찍힌다(#734).
      // 응답이 오고 방 안의 내 아이콘이 보인 뒤에 시계를 돌린다
      const loaded = page.waitForResponse(
        (res) => res.request().method() === "GET" && new URL(res.url()).pathname === "/me/azit",
      );
      if (i === 0) await openMineAt(page, at);
      else await reopenAt(page, at);
      await (await loaded).finished();
      await runUntilVisible(page, myIcon(page));
      // 안내 말풍선 한 번 재생(4초)이 끝난 뒤 잰다. 재생은 쓰기 안내에서 선다(#691)
      await page.clock.runFor(6_000);
      await expect(page.getByText(WRITE_GUIDE, { exact: true }), "안내 말풍선이 쓰기 안내에 섰다").toBeVisible();
      expect((await windowState(page)).time).toBe(band);
      const vp = await viewportClip(page);
      const b = await myRoom(page).boundingBox();
      if (!b) throw new Error("방 상자가 없다");
      const clip = {
        x: Math.max(0, Math.floor(b.x)),
        y: Math.max(0, Math.floor(b.y)),
        width: Math.min(vp.width, Math.ceil(b.x + b.width)) - Math.max(0, Math.floor(b.x)),
        height: Math.min(vp.height, Math.ceil(b.y + b.height)) - Math.max(0, Math.floor(b.y)),
      };
      win.push(await shot(page, clip, only(AZIT_WINDOW), { animations: "disabled" }));
      room.push(await shot(page, clip, hide(AZIT_WINDOW), { animations: "disabled" }));
    }
    return { win, room };
  }

  test("the_window_picture_differs_for_dawn_day_dusk_and_night", async ({ page }) => {
    const { win } = await fourBands(page);
    expect(new Set(win).size, "네 시각대의 창 그림이 서로 다르다").toBe(4);
  });

  test("the_room_light_stays_the_same_from_dawn_to_night", async ({ page }) => {
    const { room } = await fourBands(page);
    expect(new Set(room).size, "창을 뺀 방 그림이 네 시각대에 같다").toBe(1);
  });
});

test("crossing_8am_with_the_room_open_turns_the_window_to_day_on_the_next_draw", async ({ page }) => {
  // 7:59:30에 멈춘 시계로 열고(그리는 동안 몇 초가 가도 경계 전), 1초씩 옮긴다. 경계는 30초 뒤
  await openMineAt(page, "2027-01-05T07:59:30.000+09:00");
  expect((await windowState(page)).time).toBe("dawn");
  const moved = await runUntil(page, async () => (await windowEl(page).getAttribute("data-time")) === "day", 92_000, 1_000);
  expect(moved, "경계를 지난 뒤 1분 안의 다음 그리기에 낮").not.toBeNull();
});

test.describe("falling snow and reduced motion (F3 움직임 줄이기)", () => {
  async function windowHashes(page: Page): Promise<string[]> {
    const b = await windowEl(page).boundingBox();
    if (!b) throw new Error("창 상자가 없다");
    const clip = { x: Math.floor(b.x), y: Math.floor(b.y), width: Math.ceil(b.width), height: Math.ceil(b.height) };
    const out: string[] = [];
    for (let i = 0; i < 16; i += 1) {
      out.push(await shot(page, clip, only(AZIT_WINDOW)));
      await page.clock.runFor(200);
    }
    return out;
  }

  test("in_december_the_window_snow_moves", async ({ page }) => {
    await openMineAt(page, "2027-12-10T12:00:00.000+09:00");
    expect((await windowState(page)).snow).toBe("falls");
    expect(new Set(await windowHashes(page)).size, "눈이 내린다(창 그림이 바뀐다)").toBeGreaterThan(1);
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });
    test("with_reduced_motion_the_december_window_is_a_still_picture", async ({ page }) => {
      await openMineAt(page, "2027-12-10T12:00:00.000+09:00");
      expect((await windowState(page)).snow).toBe("falls");
      expect(new Set(await windowHashes(page)).size, "눈이 멈춘 그림").toBe(1);
    });
  });
});
