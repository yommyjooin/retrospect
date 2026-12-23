// #714 1b R5: 기념품 도착 장면(ArrivalScene)의 엽서. 이름 묶음(이름 + 가는 줄 둘)의 세로 가운데가 우표의 세로 가운데와 4px 이하.
// 대표 원문(12-22 밤): "[기념품 도착 엽서 사진] 이것도 정렬 좀 어떻게 해보고"
// PM 규칙 R5(12-22): 이름이 우표 왼쪽 칸 안에서 세로 가운데, 가는 줄 둘이 이름 아래로 이름과 같은 왼쪽 끝(이름 가운데 정렬로 할지는 designer).
//   시험은 "이름 묶음의 세로 가운데 = 우표 세로 가운데(4px 이하)"만 본다.
// 재는 법(README): 우표 = 엽서 안에서 우표 면 색(--postage-{n}-face, 2026 트리 = 0번)의 요소 상자. 엽서 = 이름 요소와 그 우표 면을 함께 품은 가장 작은 조상.
//   이름 묶음 = 엽서 안쪽(테두리·안쪽 여백 뺌)에서 우표 면 왼쪽(2px 띄움) 칸, 우표 위아래로 우표 높이 반만큼 넓힌 띠 안의 "잉크" 픽셀(엽서 바탕과 채널 차 48 넘음) 중
//   이름 가운데를 품은 덩어리(빈 세로줄 6개 넘게 떨어지면 다른 덩어리: 우표 둘레 테두리는 빠진다)의 위·아래 끝.
//   엽서가 기울어 있으면(이름 조상의 transform·rotate) 엽서 안 세로 차로 바꿔 잰다.
//   줄을 DOM·CSS 어느 것으로 그리든 그려진 픽셀로 잰다. 움직임이 끝난 모양을 보려고 움직임 줄이기로 연다(../azit-tab/arrival.e2e.ts와 같음).
// 도착 장면을 세우는 길은 ../azit-tab/arrival.e2e.ts "moment 2"(공개 후 마당을 넘겨보기 없이 처음 나감)와 같다.
import { expect, test, type Page } from "@playwright/test";
import { ME, installApi as installYardApi } from "../flow-03/fake-api";
import { backButton, openYard } from "../flow-03/helpers";
import { MY_ICON, received } from "../azit-tab/fake-api";
import {
  AZIT_TAB_ON,
  COPY,
  SHELF_KEY,
  TOUR_KEYS,
  arrivalTitle,
  keepsakeName,
  placeButton,
  seedDeviceKeys,
} from "../azit-tab/helpers";
import { tokenColor } from "../azit-691/world";

test.use({
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
  reducedMotion: "reduce",
});

/** R5 "4px 이하" */
const TOL = 4;
/** 잉크로 보는 바탕과의 채널 차 */
const INK = 48;

async function openArrival(page: Page): Promise<void> {
  const api = await installYardApi(page, { tourSeen: false });
  await seedDeviceKeys(page, [...TOUR_KEYS, SHELF_KEY], ["seen:keepsake-*"]);
  api.on("GET /me/azit", () => ({
    status: 200,
    body: {
      nickname: ME,
      icon: MY_ICON,
      keepsakes: [received(2026)],
      bubbles: [],
    },
  }));
  await openYard(page);
  await backButton(page).click();
  await expect(arrivalTitle(page)).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: COPY.arrivalArt(keepsakeName(2026)),
      exact: true,
    }),
  ).toBeVisible();
  await expect(placeButton(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

interface Geo {
  stamp: { top: number; bottom: number; left: number; cx: number };
  /** 이름 요소 가운데 가로(뷰포트) */
  nameCx: number;
  /** 엽서가 기운 각(라디안, 이름의 조상 transform·rotate 합) */
  angle: number;
  band: { x: number; y: number; width: number; height: number };
}

/** 엽서·우표·이름 칸 띠(CSS px, 뷰포트 기준) */
async function postcardGeo(
  page: Page,
  name: string,
  face: string,
): Promise<Geo> {
  return page.evaluate(
    ({ nm, rgb }) => {
      const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
      const nameEl = Array.from(
        document.querySelectorAll<HTMLElement>("body *"),
      ).find(
        (e) =>
          norm(e.textContent) === nm &&
          !Array.from(e.children).some((c) => norm(c.textContent) === nm) &&
          e.getBoundingClientRect().width > 0,
      );
      if (!nameEl) throw new Error("엽서 이름 줄이 없다");
      const isFace = (e: Element) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return (
          r.width > 8 &&
          r.height > 8 &&
          (cs.backgroundColor === rgb ||
            (e instanceof SVGElement && cs.fill === rgb))
        );
      };
      let card: HTMLElement | null = nameEl.parentElement;
      let faceEl: Element | null = null;
      while (card && card !== document.body) {
        faceEl = Array.from(card.querySelectorAll("*")).find(isFace) ?? null;
        if (faceEl) break;
        card = card.parentElement;
      }
      if (!card || !faceEl)
        throw new Error("이름과 우표를 함께 품은 엽서가 없다");
      const f = faceEl.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      const cs = getComputedStyle(card);
      const left =
        c.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
      const top =
        c.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop);
      const bottom =
        c.bottom -
        parseFloat(cs.borderBottomWidth) -
        parseFloat(cs.paddingBottom);
      const right = f.left - 2;
      const y0 = Math.max(top, f.top - f.height / 2);
      const y1 = Math.min(bottom, f.bottom + f.height / 2);
      let angle = 0;
      for (
        let e: Element | null = nameEl;
        e && e !== document.documentElement;
        e = e.parentElement
      ) {
        const st = getComputedStyle(e);
        const m = /^matrix\(([^,]+),\s*([^,]+),/.exec(st.transform);
        if (m)
          angle += Math.atan2(parseFloat(m[2] ?? "0"), parseFloat(m[1] ?? "1"));
        const r = /^(-?[\d.]+)deg$/.exec(st.rotate);
        if (r) angle += (parseFloat(r[1] ?? "0") * Math.PI) / 180;
      }
      const n = nameEl.getBoundingClientRect();
      return {
        nameCx: n.left + n.width / 2,
        angle,
        stamp: {
          top: f.top,
          bottom: f.bottom,
          left: f.left,
          cx: f.left + f.width / 2,
        },
        band: {
          x: Math.floor(left),
          y: Math.floor(y0),
          width: Math.floor(right - left),
          height: Math.floor(y1 - y0),
        },
      };
    },
    { nm: name, rgb: face },
  );
}

/**
 * 띠 사진에서 바탕(가장 흔한 색)과 다른 잉크의 상자(띠 기준 CSS px). 잉크 있는 세로줄을 빈 세로줄 6개 이상으로 나눈 덩어리 중
 * 이름 가운데(띠 기준 x = pivot)를 품은 덩어리만 센다(우표 둘레 테두리·톱니는 따로 떨어진 덩어리라 빠진다).
 */
async function inkBox(
  page: Page,
  band: Geo["band"],
  pivot: number,
): Promise<{
  left: number;
  right: number;
  top: number;
  bottom: number;
} | null> {
  const png = await page.screenshot({
    clip: band,
    scale: "css",
    animations: "disabled",
    caret: "hide",
  });
  return page.evaluate(
    async ({ b64, tol, px }) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(
        new Blob([bytes], { type: "image/png" }),
      );
      const cv = document.createElement("canvas");
      cv.width = bmp.width;
      cv.height = bmp.height;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2d 문맥 없음");
      ctx.drawImage(bmp, 0, 0);
      const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
      const counts = new Map<number, number>();
      for (let i = 0; i < d.length; i += 4) {
        const k =
          ((d[i] ?? 0) << 16) | ((d[i + 1] ?? 0) << 8) | (d[i + 2] ?? 0);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      let bg = 0;
      let most = -1;
      for (const [k, n] of counts)
        if (n > most) {
          most = n;
          bg = k;
        }
      const br = (bg >> 16) & 255;
      const bgG = (bg >> 8) & 255;
      const bb = bg & 255;
      const inkAt = (x: number, y: number) => {
        const i = (y * bmp.width + x) * 4;
        return (
          Math.max(
            Math.abs((d[i] ?? 0) - br),
            Math.abs((d[i + 1] ?? 0) - bgG),
            Math.abs((d[i + 2] ?? 0) - bb),
          ) > tol
        );
      };
      const colInk: boolean[] = [];
      for (let x = 0; x < bmp.width; x += 1) {
        let any = false;
        for (let y = 0; y < bmp.height && !any; y += 1) any = inkAt(x, y);
        colInk.push(any);
      }
      const runs: [number, number][] = [];
      let start = -1;
      let last = -1;
      for (let x = 0; x < bmp.width; x += 1) {
        if (!colInk[x]) continue;
        if (start >= 0 && x - last > 6) {
          runs.push([start, last + 1]);
          start = -1;
        }
        if (start < 0) start = x;
        last = x;
      }
      if (start >= 0) runs.push([start, last + 1]);
      const run = runs.find(([a, b]) => a <= px && px <= b);
      if (!run) return null;
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < bmp.height; y += 1) {
        let ink = 0;
        for (let x = run[0]; x < run[1]; x += 1) if (inkAt(x, y)) ink += 1;
        if (ink >= 2) {
          if (top < 0) top = y;
          bottom = y + 1;
        }
      }
      return top < 0 ? null : { left: run[0], right: run[1], top, bottom };
    },
    { b64: png.toString("base64"), tol: INK, px: pivot },
  );
}

for (const [id, vp] of [
  ["w390x844", { width: 390, height: 844 }],
  ["w360x740", { width: 360, height: 740 }],
  ["w320x568", { width: 320, height: 568 }],
] as const) {
  test.describe(`arrival postcard at ${id}`, () => {
    test.use({ viewport: vp });
    test.beforeEach(() => {
      test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책): 도착 장면이 없다");
      test.skip(
        test.info().project.name !== "chromium-390" && id !== "w390x844",
        "화면 크기를 직접 정한 묶음은 chromium-390 프로젝트에서만 돈다(390은 모든 프로젝트)",
      );
    });

    test(`arrival_postcard_name_group_is_vertically_centered_on_the_stamp_within_4px_${id}`, async ({
      page,
    }) => {
      await openArrival(page);
      const face = await tokenColor(page, "--postage-0-face");
      expect(face, "--postage-0-face(2026 트리 우표 색)").not.toBeNull();
      const g = await postcardGeo(page, keepsakeName(2026), face ?? "");
      expect(
        g.band.width,
        "우표 왼쪽 칸이 있다(우표가 이름 오른쪽)",
      ).toBeGreaterThan(16);
      const ink = await inkBox(page, g.band, g.nameCx - g.band.x);
      expect(ink, "이름 칸에 그린 것(이름·줄)이 있다").not.toBeNull();
      const box = ink ?? { left: 0, right: 0, top: 0, bottom: 0 };
      const groupCx = g.band.x + (box.left + box.right) / 2;
      const groupCy = g.band.y + (box.top + box.bottom) / 2;
      const stampCy = (g.stamp.top + g.stamp.bottom) / 2;
      // 엽서가 기울어 있으면 엽서 안 세로로 바꿔 잰다(돌린 상자의 가운데는 돌린 가운데로 간다): 안쪽 dy = -dx·sinθ + dy·cosθ
      const dx = groupCx - g.stamp.cx;
      const dy = groupCy - stampCy;
      const localDy = -dx * Math.sin(g.angle) + dy * Math.cos(g.angle);
      expect(
        Math.abs(localDy),
        `이름 묶음 x ${(g.band.x + box.left).toFixed(0)}–${(g.band.x + box.right).toFixed(0)}, y ${(g.band.y + box.top).toFixed(1)}–${(g.band.y + box.bottom).toFixed(1)} (가운데 ${groupCy.toFixed(1)}), 우표 ${g.stamp.top.toFixed(1)}–${g.stamp.bottom.toFixed(1)} (가운데 ${stampCy.toFixed(1)}), 기운 각 ${((g.angle * 180) / Math.PI).toFixed(2)}도, 엽서 안 세로 차 ${localDy.toFixed(1)}`,
      ).toBeLessThanOrEqual(TOL);
    });
  });
}
