// 아지트 방 불러오기 점(#691 → 12-22 #714 1b R1). 앞 판(#691)은 내 아지트 방의 "불러오는 중…" 글 줄 옆 작은 점(6px, 글자 색)이었다.
// 12-22 밤 대표 원문: "아지트에서 불러오기 로딩도 좀 더 아랫쪽으로 내리고 불러오기 글자 없애고 로딩 아이콘만 /
// 지금 시즌에서 로딩이랑 다이어리/아지트 에서 로딩이랑 다른 모양인데, 이것도 맞출 예정인가?"
// PM 규칙 R1(12-22): 내 아지트·남의 아지트 방 불러오기도 1차 묶음(#714, flows 0-17)의 불러오기 점 부품과 같은 모양.
//   로그인 뒤 모든 화면이 같은 점 모양·자리.
// 이 파일은 "같은 모양"을 본다: 아지트 방의 점이 시즌 탭 목록 기다림의 점과 크기·색·움직임(애니메이션 길이·반복·늦춤)이 같다.
// 자리·보이는 글 없음·화면 읽기는 ../feedback-714b/azit-loading.e2e.ts가 본다.
// 앞 판 두 시험(my_azit_loading_line_has_three_small_pixel_dots_that_hop_one_after_another,
// with_reduced_motion_my_azit_small_dots_stay_put_and_light_up_one_at_a_time)은 이 규칙이 덮어 지웠다(README).
import { expect, test, type Page } from "@playwright/test";
import {
  OWNER,
  VISITOR,
  installApi as installAzit,
  received,
} from "../azit-tab/fake-api";
import {
  AZIT_PATH,
  AZIT_TAB_ON,
  SHELF_KEY,
  seedDeviceKeys,
} from "../azit-tab/helpers";
import { installApi as installSeasons } from "../flow-14/fake-api";
import { expectHeld, holdApi } from "../feedback-714/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

interface DotLook {
  size: number;
  bg: string;
  /** 점마다 걸린 애니메이션의 "길이|반복|늦춤" (왼쪽 점부터) */
  motion: string[];
}

/**
 * 보이는 불러오기 점 묶음 하나(aria-hidden 안 정사각 셋, 같은 크기·색·부모)의 모양. 없거나 둘 이상이면 null.
 * 찾는 규칙은 ../feedback-714/helpers loadingDotGroups와 같다.
 */
async function dotLook(page: Page): Promise<DotLook | null> {
  return page.evaluate(() => {
    const norm = (c: string) => c.replace(/\s+/g, "").toLowerCase();
    const transparent = (c: string) =>
      c === "transparent" || /rgba\([^)]*,0\)$/.test(norm(c));
    type D = { el: Element; r: DOMRect; bg: string; size: number };
    const dots: D[] = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.closest('[aria-hidden="true"]') === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 3 || r.width > 16 || Math.abs(r.width - r.height) > 0.6)
        continue;
      const cs = getComputedStyle(el);
      if (
        transparent(cs.backgroundColor) ||
        cs.visibility !== "visible" ||
        cs.display === "none"
      )
        continue;
      dots.push({
        el,
        r,
        bg: norm(cs.backgroundColor),
        size: Math.round(r.width * 2) / 2,
      });
    }
    const leaves = dots.filter(
      (d) => !dots.some((o) => o !== d && d.el.contains(o.el)),
    );
    const groups: D[][] = [];
    for (const d of leaves) {
      const g = groups.find(
        (q) =>
          q[0] !== undefined &&
          q[0].bg === d.bg &&
          Math.abs(q[0].size - d.size) <= 0.6 &&
          Math.abs(q[0].r.top - d.r.top) <= 16 &&
          d.el.parentElement === q[0].el.parentElement,
      );
      if (g) g.push(d);
      else groups.push([d]);
    }
    const three = groups.filter((g) => g.length === 3);
    if (three.length !== 1) return null;
    const g = (three[0] ?? []).sort((a, b) => a.r.left - b.r.left);
    const motion = g.map((d) =>
      d.el
        .getAnimations({ subtree: true })
        .map((a) => {
          const t = a.effect?.getTiming();
          return `${String(t?.duration)}|${String(t?.iterations)}|${String(t?.delay)}`;
        })
        .sort()
        .join(","),
    );
    return { size: g[0]?.size ?? 0, bg: g[0]?.bg ?? "", motion };
  });
}

async function lookWhileHeld(page: Page, why: string): Promise<DotLook> {
  let look: DotLook | null = null;
  await expect
    .poll(
      async () => {
        look = await dotLook(page);
        return look !== null;
      },
      { message: `${why} 불러오기 점` },
    )
    .toBe(true);
  if (!look) throw new Error(`${why} 점이 없다`);
  return look;
}

/** 시즌 탭 목록 기다림의 점 모양(1차 묶음 부품의 기준) */
async function seasonTabLook(page: Page): Promise<DotLook> {
  await installSeasons(page, { pages: [[]] });
  const h = await holdApi(page, (p, m) => m === "GET" && p === "/seasons");
  await page.goto("/seasons");
  await expectHeld(h, "GET /seasons");
  const look = await lookWhileHeld(page, "시즌 탭");
  await h.release();
  return look;
}

/** 아지트 방(내 방 / 남의 방)의 방 요청을 붙잡고 점 모양을 잰다 */
async function azitLook(page: Page, visited: boolean): Promise<DotLook> {
  const api = await installAzit(page, { keepsakes: [received(2025)] });
  if (visited) api.viewer = VISITOR;
  await seedDeviceKeys(page, [SHELF_KEY]);
  const h = await holdApi(
    page,
    (p, m) =>
      m === "GET" && (visited ? p.startsWith("/azits/") : p === "/me/azit"),
  );
  await page.goto(
    visited ? `${AZIT_PATH}/${encodeURIComponent(OWNER)}` : AZIT_PATH,
  );
  await expectHeld(h, "방");
  const look = await lookWhileHeld(page, "아지트 방");
  await h.release();
  return look;
}

for (const motion of ["normal", "reduced"] as const) {
  test.describe(`azit room loading dots are the season tab dots (${motion} motion)`, () => {
    test.use({
      reducedMotion: motion === "reduced" ? "reduce" : "no-preference",
    });
    for (const visited of [false, true]) {
      const id = visited ? "visited_azit" : "my_azit";
      const prefix = motion === "reduced" ? "with_reduced_motion_" : "";
      test(`${prefix}${id}_loading_dots_have_the_same_size_color_and_motion_as_the_season_tab_dots`, async ({
        page,
        context,
      }) => {
        test.skip(
          !AZIT_TAB_ON,
          "AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다",
        );
        const base = await seasonTabLook(page);
        const other = await context.newPage();
        const azit = await azitLook(other, visited);
        expect(azit.size, "점 크기가 같다").toBe(base.size);
        expect(azit.bg, "점 색이 같다").toBe(base.bg);
        expect(azit.motion, "점 움직임(길이·반복·늦춤)이 같다").toEqual(
          base.motion,
        );
      });
    }
  });
}
