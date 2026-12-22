// #714 2차 묶음(장면) e2e 손잡이. 구현 코드를 보지 않고 쓴다(README "테스트 방식과 가정").
// - 고리·살아 있는 마당·창밖은 aria-hidden 그림이라 이름으로 찾지 못한다. README "구현이 맞춰야 할 공개 이름"의 표시 속성으로
//   그 층만 보이게(나머지는 visibility: hidden) 찍은 화면 사진을 잰다. 그래서 눈·별 반짝 같은 다른 움직임이 재는 값에 섞이지 않는다.
// - 시간은 페이지 시계(page.clock)로만 옮긴다. 실제 시간을 정해 두고 기다리지 않는다.
import { createHash } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";

// ---------------------------------------------------------------- 공개 이름(README)

/** 내 "나" 표시 고리(트리 공 둘레 칸 고리 + 반짝 점, 31명 이상은 눈길 내 사람 발밑 고리). 끝 장면·공개 후 마당 */
export const ME_RING = "[data-me-ring]";
/** 내 얼굴 공 그림(15명 이하·16–30명). 고리는 넣지 않는다 */
export const ME_BALL = "[data-me-ball]";
/** 살아 있는 마당을 그리는 요소(땅 띠·하늘 띠 캔버스 등) 모두 */
export const LIVING = "[data-living-yard]";
/** 아지트 방 창(창밖 그림). data-time = dawn|day|dusk|night, data-snow = falls|sometimes|none */
export const AZIT_WINDOW = "[data-azit-window]";

/** 마당 멈춤 단추 이름(대표 12-23 "정지" "재생"): 움직일 때 "정지", 멈춘 뒤 "재생". aria-pressed 없음 */
export const PAUSE_NAME = "정지";
export const PLAY_NAME = "재생";
export const pauseButton = (p: Page) =>
  p.getByRole("button", { name: PAUSE_NAME, exact: true });
export const playButton = (p: Page) =>
  p.getByRole("button", { name: PLAY_NAME, exact: true });

/** 반짝 점이 도는 시간(06 "트리 얼굴 공의 '나'" 반짝 점, PM 12-22 Q6-714m A: 8초 → 5초). 시험의 상수 하나 */
export const SPARKLE_MS = 5_000;

/** 화면에 보이는 "나" 글자(정확히 "나") */
export const naLetter = (p: Page) =>
  p.getByText("나", { exact: true }).filter({ visible: true });

// ---------------------------------------------------------------- 층 고르기 CSS

/** 모든 요소를 숨긴다(바탕 = html·body 배경만) */
export const NOTHING = "body *{visibility:hidden !important}";

/** sel(과 자손)만 보이게 한다. minus(와 자손)는 다시 숨긴다 */
export function only(sel: string, minus?: string): string {
  return (
    `${NOTHING}${sel},${sel} *{visibility:visible !important}` +
    (minus ? `${minus},${minus} *{visibility:hidden !important}` : "")
  );
}

/** sel(과 자손)만 숨긴다 */
export function hide(sel: string): string {
  return `${sel},${sel} *{visibility:hidden !important}`;
}

// ---------------------------------------------------------------- 화면 사진

export interface Clip {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function viewportClip(page: Page): Promise<Clip> {
  const vp = page.viewportSize();
  if (!vp) return Promise.reject(new Error("뷰포트를 모름"));
  return Promise.resolve({ x: 0, y: 0, width: vp.width, height: vp.height });
}

/** 상자(CSS px) 둘레에 pad를 더해 뷰포트 안으로 자른 틀 */
export async function clipAround(
  page: Page,
  b: { left: number; top: number; right: number; bottom: number },
  pad: number,
): Promise<Clip> {
  const vp = await viewportClip(page);
  const x = Math.max(0, Math.floor(b.left - pad));
  const y = Math.max(0, Math.floor(b.top - pad));
  const r = Math.min(vp.width, Math.ceil(b.right + pad));
  const btm = Math.min(vp.height, Math.ceil(b.bottom + pad));
  return { x, y, width: r - x, height: btm - y };
}

export interface ShotOptions {
  /** 기기 픽셀(기본) 또는 CSS px */
  scale?: "device" | "css";
  /** 페이지 안에 이름으로 풀어 둔다(픽셀 계산용). 없으면 해시만 */
  keep?: string;
  /** CSS 애니메이션: 기본 allow(움직임이 페이지 시계를 따른다는 가정, README) */
  animations?: "allow" | "disabled";
}

/**
 * css를 잠깐 얹고 틀을 찍는다. 돌려주는 값은 PNG의 sha1(같은 그림 = 같은 해시).
 * keep이 있으면 페이지 안(window.__td714s)에 RGBA로 풀어 둔다.
 */
export async function shot(
  page: Page,
  clip: Clip,
  css: string,
  o: ShotOptions = {},
): Promise<string> {
  await page.evaluate((text) => {
    let s = document.getElementById("td714s-style");
    if (!s) {
      s = document.createElement("style");
      s.id = "td714s-style";
      document.head.appendChild(s);
    }
    s.textContent = text;
  }, css);
  const png = await page.screenshot({
    clip,
    scale: o.scale ?? "device",
    animations: o.animations ?? "allow",
    caret: "hide",
  });
  await page.evaluate(() => document.getElementById("td714s-style")?.remove());
  if (o.keep) {
    await page.evaluate(
      async ({ b64, name }) => {
        const w = window as unknown as {
          __td714s?: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
        };
        w.__td714s ??= {};
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("2d 문맥 없음");
        ctx.drawImage(bmp, 0, 0);
        w.__td714s[name] = { w: bmp.width, h: bmp.height, d: ctx.getImageData(0, 0, bmp.width, bmp.height).data };
      },
      { b64: png.toString("base64"), name: o.keep },
    );
  }
  return createHash("sha1").update(png).digest("hex");
}

/** 기기 픽셀 상자(끝 포함) */
export interface PxBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface Drawn {
  /** 바탕과 다른 픽셀 수 */
  count: number;
  box: PxBox | null;
}

/** 사진 a에서 사진 base와 채널 차이가 tol보다 큰 픽셀(그 층이 그린 픽셀) */
export async function drawnPixels(page: Page, a: string, base: string, tol = 6): Promise<Drawn> {
  return page.evaluate(
    ({ a, base, tol }) => {
      const w = window as unknown as { __td714s: Record<string, { w: number; h: number; d: Uint8ClampedArray }> };
      const A = w.__td714s[a];
      const B = w.__td714s[base];
      if (!A || !B) throw new Error("사진 없음");
      if (A.w !== B.w || A.h !== B.h) throw new Error("사진 크기가 다르다");
      let count = 0;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (let y = 0; y < A.h; y += 1) {
        for (let x = 0; x < A.w; x += 1) {
          const i = (y * A.w + x) * 4;
          const d = Math.max(
            Math.abs((A.d[i] ?? 0) - (B.d[i] ?? 0)),
            Math.abs((A.d[i + 1] ?? 0) - (B.d[i + 1] ?? 0)),
            Math.abs((A.d[i + 2] ?? 0) - (B.d[i + 2] ?? 0)),
          );
          if (d <= tol) continue;
          count += 1;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
      return { count, box: count === 0 ? null : { x0, x1, y0, y1 } };
    },
    { a, base, tol },
  );
}

/**
 * 층만 찍은 사진(isolated, 바탕 base)에서 그 층이 그린 픽셀 가운데, 장면 그대로 찍은 사진(inSitu)에서도 같은 색(채널 차 ≤ tol)인 몫.
 * 다른 그림이 그 층을 덮으면 몫이 준다.
 */
export async function keptShare(page: Page, inSitu: string, isolated: string, base: string, tol = 24): Promise<number> {
  return page.evaluate(
    ({ inSitu, isolated, base, tol }) => {
      const w = window as unknown as { __td714s: Record<string, { w: number; h: number; d: Uint8ClampedArray }> };
      const S = w.__td714s[inSitu];
      const I = w.__td714s[isolated];
      const B = w.__td714s[base];
      if (!S || !I || !B) throw new Error("사진 없음");
      const diff = (X: Uint8ClampedArray, Y: Uint8ClampedArray, i: number) =>
        Math.max(
          Math.abs((X[i] ?? 0) - (Y[i] ?? 0)),
          Math.abs((X[i + 1] ?? 0) - (Y[i + 1] ?? 0)),
          Math.abs((X[i + 2] ?? 0) - (Y[i + 2] ?? 0)),
        );
      let drawn = 0;
      let kept = 0;
      for (let i = 0; i < I.d.length; i += 4) {
        if (diff(I.d, B.d, i) <= 6) continue;
        drawn += 1;
        if (diff(I.d, S.d, i) <= tol) kept += 1;
      }
      return drawn === 0 ? 0 : kept / drawn;
    },
    { inSitu, isolated, base, tol },
  );
}

/** CSS px 상자(뷰포트 기준) */
export interface CssBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
}

export function toCss(b: PxBox, clip: Clip, dpr: number): CssBox {
  const left = clip.x + b.x0 / dpr;
  const right = clip.x + (b.x1 + 1) / dpr;
  const top = clip.y + b.y0 / dpr;
  const bottom = clip.y + (b.y1 + 1) / dpr;
  return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
}

const f2 = (n: number) => n.toFixed(2);
export const fmtBox = (b: CssBox | null) =>
  b ? `x ${f2(b.left)}–${f2(b.right)} (가운데 ${f2(b.cx)}), y ${f2(b.top)}–${f2(b.bottom)} (가운데 ${f2(b.cy)})` : "없음";

// ---------------------------------------------------------------- 고리 재기

export interface RingMeasure {
  dpr: number;
  ringEls: number;
  ballEls: number;
  ring: CssBox | null;
  ringCount: number;
  ball: CssBox | null;
}

/**
 * 지금 화면(멈춘 시계)에서 고리를 그 층만 보이게 찍어 그린 픽셀 상자를 잰다(바탕 = 모두 숨김, 고리 = ME_RING만).
 * 내 공은 ME_BALL 요소의 상자(테두리 상자, 그림자·outline 빼고)다. 공 그림자(아래 2px 등)가 가운데를 옮기지 않게.
 */
export async function measureRing(page: Page, clip?: Clip): Promise<RingMeasure> {
  const c = clip ?? (await viewportClip(page));
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  const ringEls = await page.locator(ME_RING).count();
  const ballEls = await page.locator(ME_BALL).count();
  await shot(page, c, NOTHING, { keep: "rm-base" });
  await shot(page, c, only(ME_RING), { keep: "rm-ring" });
  const ring = await drawnPixels(page, "rm-ring", "rm-base");
  const bb = ballEls > 0 ? await page.locator(ME_BALL).first().boundingBox() : null;
  const ball: CssBox | null = bb
    ? {
        left: bb.x,
        right: bb.x + bb.width,
        top: bb.y,
        bottom: bb.y + bb.height,
        cx: bb.x + bb.width / 2,
        cy: bb.y + bb.height / 2,
      }
    : null;
  return {
    dpr,
    ringEls,
    ballEls,
    ring: ring.box ? toCss(ring.box, c, dpr) : null,
    ringCount: ring.count / (dpr * dpr),
    ball,
  };
}

/** 고리로 보는 최소 넓이(CSS px²). 48px 공 둘레 3px 칸 두 줄이면 수백이다 */
export const RING_MIN_AREA = 80;

/** 고리가 하나 있고(그린 픽셀이 있음, 한 덩어리 크기) "나" 글자가 보이지 않는다. 고리 상자를 돌려준다 */
export async function expectMeRing(page: Page, why = ""): Promise<CssBox> {
  await expect(page.locator(ME_RING).first(), `${ME_RING} 요소 ${why}`).toBeAttached();
  const m = await measureRing(page);
  expect(m.ringCount, `고리 픽셀 넓이 ${why}`).toBeGreaterThanOrEqual(RING_MIN_AREA);
  if (!m.ring) throw new Error(`고리 픽셀이 없다 ${why}`);
  expect(m.ring.right - m.ring.left, `고리 하나(폭) ${why}: ${fmtBox(m.ring)}`).toBeLessThanOrEqual(90);
  expect(m.ring.bottom - m.ring.top, `고리 하나(높이) ${why}: ${fmtBox(m.ring)}`).toBeLessThanOrEqual(90);
  await expect(naLetter(page), `"나" 글자 없음 ${why}`).toHaveCount(0);
  return m.ring;
}

// ---------------------------------------------------------------- 시계

/**
 * 가짜 API가 시계를 깐 뒤(흐르는 시계) 페이지를 열기 전에 부른다: 시계를 at(ms)에 멈춘다.
 * 이 뒤로 시간은 runFor로만 간다.
 */
export async function pauseBeforeOpen(page: Page, at: number): Promise<void> {
  await page.clock.pauseAt(at);
}

/** 멈춘 시계에서 locator가 보일 때까지 16ms씩 옮긴다. 옮긴 ms */
export async function runUntilVisible(page: Page, target: Locator, maxMs = 20_000): Promise<number> {
  let moved = 0;
  while (moved <= maxMs) {
    if (await target.isVisible().catch(() => false)) return moved;
    await page.clock.runFor(16);
    moved += 16;
  }
  await expect(target).toBeVisible({ timeout: 1 });
  return moved;
}

/** 멈춘 시계에서 cond가 참이 될 때까지 step ms씩 옮긴다. 옮긴 ms(못 찾으면 null) */
export async function runUntil(
  page: Page,
  cond: () => Promise<boolean>,
  maxMs: number,
  step = 16,
): Promise<number | null> {
  let moved = 0;
  while (moved <= maxMs) {
    if (await cond()) return moved;
    await page.clock.runFor(step);
    moved += step;
  }
  return null;
}

// ---------------------------------------------------------------- 살아 있는 마당 재기

/** CSS px 상자(뷰포트 기준) 이름표 */
export interface ZoneBox {
  why: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * 금지 구역(flows 07 "금지 구역" 줄)을 화면에서 모은다: 누르는 것(button·link·role=button — 트리, 얼굴 공, 이름표, 31명 이상 눈길 사람·팻말,
 * 머리 단추, 아래 탭), 말풍선(role=status), 머리 띠(header·banner), 아래 탭(nav·navigation), 칩 "공개 완료".
 * 뺌: 살아 있는 마당 안의 것, 마당 멈춤 단추(자리는 designer, 금지 구역 목록에 없다), 뷰포트 넓이의 반을 넘는 상자.
 * 얼굴 공 버튼(이름이 faceNames에 있거나 "(나)"로 끝남)은 둘레 ballPad px를 더한다.
 */
export async function forbiddenZones(
  page: Page,
  faceNames: readonly string[],
  ballPad = 6,
): Promise<ZoneBox[]> {
  return page.evaluate(
    ({ living, faceNames, ballPad, stopNames }) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const shown = (el: Element) => {
        const cs = getComputedStyle(el);
        if (cs.visibility !== "visible" || cs.display === "none") return false;
        const r = el.getBoundingClientRect();
        return r.width >= 1 && r.height >= 1;
      };
      const nameOf = (el: Element) =>
        (el.getAttribute("aria-label") ?? (el.textContent ?? "")).replace(/\s+/g, " ").trim();
      const out: { why: string; left: number; top: number; right: number; bottom: number }[] = [];
      const sel = 'button, a[href], [role="button"], [role="status"], header, [role="banner"], nav, [role="navigation"]';
      const chip = Array.from(document.querySelectorAll<HTMLElement>("body *")).filter(
        (e) => (e.textContent ?? "").trim() === "공개 완료" && ![...e.children].some((c) => (c.textContent ?? "").trim() === "공개 완료"),
      );
      for (const el of [...Array.from(document.querySelectorAll(sel)), ...chip]) {
        if (el.closest(living)) continue;
        if (!shown(el)) continue;
        if (el.matches('[role="status"]') && (el.textContent ?? "").trim() === "") continue;
        const name = nameOf(el);
        if (stopNames.includes(name)) continue;
        const r = el.getBoundingClientRect();
        if (r.width * r.height > (vw * vh) / 2) continue;
        const ball = faceNames.includes(name) || /\(나\)$/.test(name);
        const pad = ball ? ballPad : 0;
        out.push({ why: name.slice(0, 24) || el.tagName, left: r.left - pad, top: r.top - pad, right: r.right + pad, bottom: r.bottom + pad });
      }
      return out;
    },
    { living: LIVING, faceNames: [...faceNames], ballPad, stopNames: [PAUSE_NAME, PLAY_NAME] },
  );
}

/**
 * 사진 name(CSS px 배율, 뷰포트 틀)에서 바탕 base와 다른 픽셀(살아 있는 마당이 그린 픽셀) 가운데 상자들 안에 든 것.
 * 돌려주는 값: 전체 그린 수, 상자 안 수, 처음 걸린 상자 이름.
 */
export async function drawnInside(
  page: Page,
  name: string,
  base: string,
  zones: readonly ZoneBox[],
): Promise<{ drawn: number; inside: number; first: string | null }> {
  return page.evaluate(
    ({ name, base, zones }) => {
      const w = window as unknown as { __td714s: Record<string, { w: number; h: number; d: Uint8ClampedArray }> };
      const A = w.__td714s[name];
      const B = w.__td714s[base];
      if (!A || !B) throw new Error("사진 없음");
      let drawn = 0;
      let inside = 0;
      let first: string | null = null;
      for (let y = 0; y < A.h; y += 1) {
        for (let x = 0; x < A.w; x += 1) {
          const i = (y * A.w + x) * 4;
          const d = Math.max(
            Math.abs((A.d[i] ?? 0) - (B.d[i] ?? 0)),
            Math.abs((A.d[i + 1] ?? 0) - (B.d[i + 1] ?? 0)),
            Math.abs((A.d[i + 2] ?? 0) - (B.d[i + 2] ?? 0)),
          );
          if (d <= 6) continue;
          drawn += 1;
          const cx = x + 0.5;
          const cy = y + 0.5;
          const z = zones.find((q) => cx > q.left && cx < q.right && cy > q.top && cy < q.bottom);
          if (z) {
            inside += 1;
            first ??= `${z.why} @${x},${y}`;
          }
        }
      }
      delete w.__td714s[name];
      return { drawn, inside, first };
    },
    { name, base, zones },
  );
}

/** 사진 name에서 바탕 base와 다른 픽셀 하나(그린 상자 가운데에 가장 가까운 것, CSS px). 없으면 null */
export async function aDrawnPoint(page: Page, name: string, base: string): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ name, base }) => {
      const w = window as unknown as { __td714s: Record<string, { w: number; h: number; d: Uint8ClampedArray }> };
      const A = w.__td714s[name];
      const B = w.__td714s[base];
      if (!A || !B) throw new Error("사진 없음");
      const pts: [number, number][] = [];
      for (let y = 0; y < A.h; y += 1)
        for (let x = 0; x < A.w; x += 1) {
          const i = (y * A.w + x) * 4;
          const d = Math.max(
            Math.abs((A.d[i] ?? 0) - (B.d[i] ?? 0)),
            Math.abs((A.d[i + 1] ?? 0) - (B.d[i + 1] ?? 0)),
            Math.abs((A.d[i + 2] ?? 0) - (B.d[i + 2] ?? 0)),
          );
          if (d > 6) pts.push([x, y]);
        }
      if (pts.length === 0) return null;
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      let best = pts[0] ?? [0, 0];
      for (const p of pts) if (Math.hypot(p[0] - cx, p[1] - cy) < Math.hypot(best[0] - cx, best[1] - cy)) best = p;
      return { x: best[0] + 0.5, y: best[1] + 0.5 };
    },
    { name, base },
  );
}

/** 살아 있는 마당 층만 찍은 해시를 지금부터 until ms까지 step마다. 시계를 그만큼 옮긴다 */
export async function livingHashes(page: Page, clip: Clip, until: number, step = 250): Promise<string[]> {
  const out: string[] = [];
  for (let t = 0; t <= until; t += step) {
    out.push(await shot(page, clip, only(LIVING), { scale: "css" }));
    if (t + step <= until) await page.clock.runFor(step);
  }
  return out;
}

/** 살아 있는 마당 층이 바뀔 때까지 step ms씩 옮긴다(최대 maxMs). 바뀌었으면 옮긴 ms, 아니면 null */
export async function untilLivingChanges(page: Page, clip: Clip, maxMs: number, step = 250): Promise<number | null> {
  const first = await shot(page, clip, only(LIVING), { scale: "css" });
  for (let t = step; t <= maxMs; t += step) {
    await page.clock.runFor(step);
    if ((await shot(page, clip, only(LIVING), { scale: "css" })) !== first) return t;
  }
  return null;
}
