// #714 1차 묶음 인수 테스트 손잡이. 구현 코드를 보지 않고 쓴다(README "테스트 방식과 가정").
// - 연출 장면의 사람·"나" 표는 aria-hidden이라 이름으로 찾지 못한다. 그래서 README "구현이 맞춰야 할 공개 이름"의 표시 속성으로
//   층을 하나씩 숨겨 찍은 화면 사진의 차이로 "그려진 픽셀"을 잰다. 요소 상자가 아니라 그린 그림을 잰다(칸 반올림이 드러난다).
// - 불러오기 점은 "aria-hidden 안의 정사각 상자 셋, 같은 크기·같은 색, 한 줄"로 찾는다(../yard-loading과 같은 가정, 크기는 묻지 않는다).
// - 요청 붙잡기는 가짜 API 위에 page.route를 하나 더 얹고, 놓으면 route.fallback()으로 가짜 API에 넘긴다.
import { expect, type Locator, type Page, type Route } from "@playwright/test";

// ---------------------------------------------------------------- 정한 문구

/** 공개일 4단계 안내 둘째 줄(docs/content/reveal-light-copy-714.md "정함", 12-22 대표) */
export const ASK_LINE = "내 불빛을 톡 눌러서 트리에 불을 켜요";
/** 앞 판 둘째 줄의 낱말(대표 12-22 "이런거 말고 다른 워딩") */
export const OLD_ASK_WORDS = ["기다려도", "괜찮아요", "누르면 돼요"] as const;
/** 화면 읽기에 읽히는 불러오기 글(flows 0-17 "화면 읽기에는 '불러오는 중'") */
export const LOADING_SPOKEN = /불러오는\s*중/;
/** 보이면 안 되는 불러오기 글(0-17 "보이는 글이 없다") */
export const LOADING_SEEN = /불러오/;
/** 기념품 카드 알림 줄(앞 판 #691, 12-22 #714에서 뺌) */
export const OLD_NOTICE = "방 안에 놓여 있어요";

/** 앞뒤·사이 공백을 모두 뺀 글(두 줄로 꺾여도 같은 글로 본다) */
export const squash = (s: string) => s.replace(/\s+/g, "");

// ---------------------------------------------------------------- 연출 층 표시(README 공개 이름)

/** 연출 "나" 표(A1 발밑 금빛 고리). 이 속성이 있는 요소를 숨기면 "나" 표만 화면에서 없어진다 */
export const ME_MARK = "[data-reveal-me-mark]";
/** 연출의 내 사람 그림(사람 그림만. 손의 불빛·빛 번짐·"나" 표는 넣지 않는다) */
export const ME_FIGURE = '[data-reveal-figure="me"]';
/** 연출의 다른 사람 그림 모두(사람 그림만) */
export const OTHER_FIGURES = '[data-reveal-figure="other"]';

export interface Clip {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 장면 group 상자를 뷰포트 안으로 자른 것(CSS px, 정수) */
export async function sceneClip(scene: Locator): Promise<Clip> {
  const b = await scene.boundingBox();
  if (!b) throw new Error("장면 상자가 없다");
  const page = scene.page();
  const vp = page.viewportSize();
  if (!vp) throw new Error("뷰포트를 모름");
  const x = Math.max(0, Math.floor(b.x));
  const y = Math.max(0, Math.floor(b.y));
  const right = Math.min(vp.width, Math.ceil(b.x + b.width));
  const bottom = Math.min(vp.height, Math.ceil(b.y + b.height));
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * hide의 셀렉터를 모두 숨긴(visibility hidden + opacity 0) 화면을 기기 픽셀로 찍어 페이지 안 저장소에 name으로 둔다.
 * 페이지 시계를 멈춘 채 찍는다(requestAnimationFrame으로 그리는 장면이 서 있다). CSS 애니메이션은 찍는 동안 멈춘다.
 */
export async function shootLayers(
  page: Page,
  clip: Clip,
  name: string,
  hide: readonly string[],
): Promise<void> {
  await page.evaluate((sel) => {
    let s = document.getElementById("td714-hide");
    if (!s) {
      s = document.createElement("style");
      s.id = "td714-hide";
      document.head.appendChild(s);
    }
    s.textContent =
      sel.length === 0
        ? ""
        : `${sel.join(",")}{visibility:hidden !important;opacity:0 !important}`;
  }, hide);
  const png = await page.screenshot({
    clip,
    scale: "device",
    animations: "disabled",
    caret: "hide",
  });
  await page.evaluate(
    async ({ b64, name }) => {
      const w = window as unknown as {
        __td714?: Record<
          string,
          { w: number; h: number; d: Uint8ClampedArray }
        >;
      };
      w.__td714 ??= {};
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(
        new Blob([bytes], { type: "image/png" }),
      );
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2d 문맥 없음");
      ctx.drawImage(bmp, 0, 0);
      w.__td714[name] = {
        w: bmp.width,
        h: bmp.height,
        d: ctx.getImageData(0, 0, bmp.width, bmp.height).data,
      };
      document.getElementById("td714-hide")?.remove();
    },
    { b64: png.toString("base64"), name },
  );
}

/** 사진 둘의 차이 덩어리(기기 픽셀). 덩어리는 빈 열(gap 기기 px 이상)로 나뉜 가로 무리다 */
export interface Blob {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  count: number;
}

export interface Diff {
  /** 다른 픽셀 수 */
  count: number;
  /** 전체 상자(없으면 null) */
  box: Blob | null;
  /** 가로로 나뉜 덩어리(왼쪽부터) */
  blobs: Blob[];
}

/** 사진 a와 b에서 채널 차이가 tol보다 큰 픽셀 */
export async function diffOf(
  page: Page,
  a: string,
  b: string,
  gap: number,
  tol = 6,
): Promise<Diff> {
  return page.evaluate(
    ({ a, b, gap, tol }) => {
      const w = window as unknown as {
        __td714: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
      };
      const A = w.__td714[a];
      const B = w.__td714[b];
      if (!A || !B) throw new Error("사진 없음");
      if (A.w !== B.w || A.h !== B.h) throw new Error("사진 크기가 다르다");
      const colMin = new Array<number>(A.w).fill(Infinity);
      const colMax = new Array<number>(A.w).fill(-Infinity);
      const colN = new Array<number>(A.w).fill(0);
      let count = 0;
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
          colN[x] = (colN[x] ?? 0) + 1;
          colMin[x] = Math.min(colMin[x] ?? Infinity, y);
          colMax[x] = Math.max(colMax[x] ?? -Infinity, y);
        }
      }
      const blobs: {
        x0: number;
        x1: number;
        y0: number;
        y1: number;
        count: number;
      }[] = [];
      let cur: (typeof blobs)[number] | null = null;
      let empty = 0;
      for (let x = 0; x < A.w; x += 1) {
        const n = colN[x] ?? 0;
        if (n === 0) {
          empty += 1;
          if (cur && empty >= gap) {
            blobs.push(cur);
            cur = null;
          }
          continue;
        }
        empty = 0;
        const y0 = colMin[x] ?? 0;
        const y1 = colMax[x] ?? 0;
        if (!cur) cur = { x0: x, x1: x, y0, y1, count: n };
        else {
          cur.x1 = x;
          cur.y0 = Math.min(cur.y0, y0);
          cur.y1 = Math.max(cur.y1, y1);
          cur.count += n;
        }
      }
      if (cur) blobs.push(cur);
      const box =
        blobs.length === 0
          ? null
          : {
              x0: Math.min(...blobs.map((q) => q.x0)),
              x1: Math.max(...blobs.map((q) => q.x1)),
              y0: Math.min(...blobs.map((q) => q.y0)),
              y1: Math.max(...blobs.map((q) => q.y1)),
              count,
            };
      return { count, box, blobs };
    },
    { a, b, gap, tol },
  );
}

/** (a1 ≠ b1)이면서 (a2 ≠ b2)인 픽셀 수: 두 층의 그린 픽셀이 겹친 곳 */
export async function overlapOf(
  page: Page,
  a1: string,
  b1: string,
  a2: string,
  b2: string,
  tol = 6,
): Promise<number> {
  return page.evaluate(
    ({ a1, b1, a2, b2, tol }) => {
      const w = window as unknown as {
        __td714: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
      };
      const [P, Q, R, S] = [a1, b1, a2, b2].map((k) => w.__td714[k]);
      if (!P || !Q || !R || !S) throw new Error("사진 없음");
      const differs = (
        X: { d: Uint8ClampedArray },
        Y: { d: Uint8ClampedArray },
        i: number,
      ) =>
        Math.max(
          Math.abs((X.d[i] ?? 0) - (Y.d[i] ?? 0)),
          Math.abs((X.d[i + 1] ?? 0) - (Y.d[i + 1] ?? 0)),
          Math.abs((X.d[i + 2] ?? 0) - (Y.d[i + 2] ?? 0)),
        ) > tol;
      let n = 0;
      for (let i = 0; i < P.d.length; i += 4)
        if (differs(P, Q, i) && differs(R, S, i)) n += 1;
      return n;
    },
    { a1, b1, a2, b2, tol },
  );
}

/** CSS px 상자(뷰포트 기준). 기기 픽셀 덩어리를 dpr로 나누고 clip을 더한다. x1·y1은 끝 픽셀의 오른쪽·아래 끝 */
export interface CssBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
}

export function toCss(b: Blob, clip: Clip, dpr: number): CssBox {
  const left = clip.x + b.x0 / dpr;
  const right = clip.x + (b.x1 + 1) / dpr;
  const top = clip.y + b.y0 / dpr;
  const bottom = clip.y + (b.y1 + 1) / dpr;
  return {
    left,
    right,
    top,
    bottom,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
  };
}

const fmt = (n: number) => n.toFixed(2);
export const fmtBox = (b: CssBox) =>
  `x ${fmt(b.left)}–${fmt(b.right)} (가운데 ${fmt(b.cx)}), y ${fmt(b.top)}–${fmt(b.bottom)}`;

/** 연출 층 셋(나 표·내 사람·다른 사람)을 각각 그린 픽셀로 잰 값 */
export interface RevealLayers {
  clip: Clip;
  dpr: number;
  /** 각 층의 표시 속성 요소 수 */
  counts: { mark: number; me: number; others: number };
  mark: Diff;
  me: Diff;
  others: Diff;
  /** "나" 표 픽셀 ∩ 다른 사람 픽셀 */
  markOnOthers: number;
}

/**
 * 지금 장면(멈춘 시계)을 층별로 찍어 잰다. 바탕 = 셋 다 숨김. 각 층 = 그 층만 보이고 둘은 숨김.
 * 그래서 층끼리 가려도(앞뒤 순서) 각 층의 전체 그림을 잰다.
 */
export async function measureRevealLayers(
  page: Page,
  scene: Locator,
): Promise<RevealLayers> {
  const clip = await sceneClip(scene);
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  const counts = {
    mark: await page.locator(ME_MARK).count(),
    me: await page.locator(ME_FIGURE).count(),
    others: await page.locator(OTHER_FIGURES).count(),
  };
  const all = [ME_MARK, ME_FIGURE, OTHER_FIGURES];
  await shootLayers(page, clip, "base", all);
  await shootLayers(page, clip, "mark", [ME_FIGURE, OTHER_FIGURES]);
  await shootLayers(page, clip, "me", [ME_MARK, OTHER_FIGURES]);
  await shootLayers(page, clip, "others", [ME_MARK, ME_FIGURE]);
  // 덩어리를 가르는 빈 열: 2 CSS px
  const gap = Math.max(2, Math.round(2 * dpr));
  return {
    clip,
    dpr,
    counts,
    mark: await diffOf(page, "mark", "base", gap),
    me: await diffOf(page, "me", "base", gap),
    others: await diffOf(page, "others", "base", gap),
    markOnOthers: await overlapOf(page, "mark", "base", "others", "base"),
  };
}

// ---------------------------------------------------------------- 불러오기 점

export interface DotGroup {
  /** 점 셋의 상자를 모두 품은 상자(CSS px, 뷰포트 기준) */
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
  size: number;
  ariaHidden: boolean;
}

/**
 * 보이는 불러오기 점 묶음들: aria-hidden 안, 한 변 3–16px 정사각(±0.6), 배경색이 투명 아님, 보임(visibility·opacity 곱 > 0.05).
 * 같은 크기·같은 배경색이고 세로 자리가 16px 안인 점 셋을 한 묶음으로 본다. 가정: 점 하나가 요소 하나다.
 */
export async function loadingDotGroups(page: Page): Promise<DotGroup[]> {
  return page.evaluate(() => {
    const norm = (c: string) => c.replace(/\s+/g, "").toLowerCase();
    const transparent = (c: string) =>
      c === "transparent" || /rgba\([^)]*,0\)$/.test(norm(c));
    const shown = (el: Element) => {
      const cs = getComputedStyle(el);
      if (cs.visibility !== "visible" || cs.display === "none") return false;
      let o = 1;
      for (let n: Element | null = el; n; n = n.parentElement)
        o *= Number.parseFloat(getComputedStyle(n).opacity || "1");
      return o > 0.05;
    };
    type Dot = { el: Element; r: DOMRect; bg: string; size: number };
    const dots: Dot[] = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.closest('[aria-hidden="true"]') === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 3 || r.width > 16 || Math.abs(r.width - r.height) > 0.6)
        continue;
      const bg = getComputedStyle(el).backgroundColor;
      if (transparent(bg)) continue;
      if (!shown(el)) continue;
      dots.push({ el, r, bg: norm(bg), size: Math.round(r.width * 2) / 2 });
    }
    const leaves = dots.filter(
      (d) => !dots.some((o) => o !== d && d.el.contains(o.el)),
    );
    const groups: Dot[][] = [];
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
    return groups
      .filter((g) => g.length === 3)
      .map((g) => {
        const left = Math.min(...g.map((d) => d.r.left));
        const right = Math.max(...g.map((d) => d.r.right));
        const top = Math.min(...g.map((d) => d.r.top));
        const bottom = Math.max(...g.map((d) => d.r.bottom));
        return {
          left,
          right,
          top,
          bottom,
          cx: (left + right) / 2,
          cy: (top + bottom) / 2,
          size: g[0]?.size ?? 0,
          ariaHidden: true,
        };
      });
  });
}

/** 뷰포트 가운데(CSS px) */
export async function viewportCenter(
  page: Page,
): Promise<{ x: number; y: number }> {
  return page.evaluate(() => ({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  }));
}

/**
 * 보이는 요소 중 자기 글(자식 요소 글 빼고)에 re가 있고, 2×2px보다 크고 잘리지 않은 것의 글.
 * 화면 읽기용 숨긴 글(1px 상자·clip)은 세지 않는다.
 */
export async function visibleTextsMatching(
  page: Page,
  re: RegExp,
): Promise<string[]> {
  return page.evaluate(
    ({ src, flags }) => {
      const want = new RegExp(src, flags);
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("body *")) {
        const own = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? "")
          .join("")
          .trim();
        if (!own || !want.test(own)) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 2 || r.height <= 2) continue;
        let hidden = false;
        let o = 1;
        for (let n: HTMLElement | null = el; n; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (cs.display === "none" || cs.visibility === "hidden")
            hidden = true;
          o *= Number.parseFloat(cs.opacity || "1");
          if (
            (cs.clip && cs.clip !== "auto" && /rect\(0/.test(cs.clip)) ||
            /inset\(50%|inset\(100%/.test(cs.clipPath)
          )
            hidden = true;
        }
        if (hidden || o <= 0.05) continue;
        if (
          r.bottom <= 0 ||
          r.top >= innerHeight ||
          r.right <= 0 ||
          r.left >= innerWidth
        )
          continue;
        out.push(own);
      }
      return out;
    },
    { src: re.source, flags: re.flags },
  );
}

/** 화면 읽기 트리(aria snapshot)에 re가 있다 */
export async function spokenHas(page: Page, re: RegExp): Promise<boolean> {
  const snap = await page.locator("body").ariaSnapshot();
  return re.test(snap);
}

// ---------------------------------------------------------------- 요청 붙잡기

/** 가짜 API가 가로채는 주소(다른 폴더의 fake-api.ts와 같은 규칙) */
export const API_ORIGIN = new URL(
  process.env.VITE_API_BASE_URL ?? "https://api.retro.dogu.im",
).origin;

export interface Hold {
  /** 붙잡힌 요청 수 */
  held: () => number;
  /** 붙잡은 요청을 모두 가짜 API로 넘기고, 이 뒤의 요청은 붙잡지 않는다 */
  release: () => Promise<void>;
}

/**
 * 가짜 API 주소의 요청 가운데 경로가 match에 맞는 것을 붙잡는다. 가짜 API(page.route·context.route)를 깐 뒤에 부른다.
 * 놓으면 route.fallback()으로 가짜 API가 답한다.
 */
export async function holdApi(
  page: Page,
  match: (path: string, method: string) => boolean,
): Promise<Hold> {
  const waiting: Route[] = [];
  let open = false;
  const handler = async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (open || !match(url.pathname, req.method())) {
      await route.fallback();
      return;
    }
    waiting.push(route);
  };
  await page.route(`${API_ORIGIN}/**`, handler);
  return {
    held: () => waiting.length,
    release: async () => {
      open = true;
      const all = waiting.splice(0, waiting.length);
      for (const r of all) await r.fallback().catch(() => undefined);
    },
  };
}

/** 붙잡힌 요청이 생길 때까지 */
export async function expectHeld(h: Hold, what: string): Promise<void> {
  await expect
    .poll(() => h.held(), { message: `${what} 요청을 붙잡았다` })
    .toBeGreaterThan(0);
}
