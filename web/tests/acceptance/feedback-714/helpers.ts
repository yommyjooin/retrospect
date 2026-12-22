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

/**
 * 사진 쌍마다 채널 차이가 tol보다 큰 픽셀 중, **모든 쌍에서** 다른 픽셀만 센다.
 * 같은 장면을 두 번 찍은 쌍을 주면 한 번만 생긴 래스터 잡음(흐림 그림자를 다시 그릴 때 등)이 빠진다.
 * minBlob 기기 픽셀보다 적은 덩어리도 잡음으로 버린다(count·box는 남은 덩어리로 낸다).
 */
export async function diffOf(
  page: Page,
  pairs: readonly (readonly [string, string])[],
  gap: number,
  minBlob = 0,
  tol = 6,
): Promise<Diff> {
  return page.evaluate(
    ({
      pairs,
      gap,
      minBlob,
      tol,
    }: {
      pairs: [string, string][];
      gap: number;
      minBlob: number;
      tol: number;
    }) => {
      const w = window as unknown as {
        __td714: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
      };
      const shots = pairs.map(([a, b]) => {
        const A = w.__td714[a];
        const B = w.__td714[b];
        if (!A || !B) throw new Error(`사진 없음: ${a}, ${b}`);
        if (A.w !== B.w || A.h !== B.h) throw new Error("사진 크기가 다르다");
        return [A, B] as const;
      });
      const first = shots[0];
      if (!first) throw new Error("쌍이 없다");
      const W = first[0].w;
      const H = first[0].h;
      const differs = (
        A: { d: Uint8ClampedArray },
        B: { d: Uint8ClampedArray },
        i: number,
      ) =>
        Math.max(
          Math.abs((A.d[i] ?? 0) - (B.d[i] ?? 0)),
          Math.abs((A.d[i + 1] ?? 0) - (B.d[i + 1] ?? 0)),
          Math.abs((A.d[i + 2] ?? 0) - (B.d[i + 2] ?? 0)),
        ) > tol;
      const colMin = new Array<number>(W).fill(Infinity);
      const colMax = new Array<number>(W).fill(-Infinity);
      const colN = new Array<number>(W).fill(0);
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          const i = (y * W + x) * 4;
          if (!shots.every(([A, B]) => differs(A, B, i))) continue;
          colN[x] = (colN[x] ?? 0) + 1;
          colMin[x] = Math.min(colMin[x] ?? Infinity, y);
          colMax[x] = Math.max(colMax[x] ?? -Infinity, y);
        }
      }
      const all: {
        x0: number;
        x1: number;
        y0: number;
        y1: number;
        count: number;
      }[] = [];
      let cur: (typeof all)[number] | null = null;
      let empty = 0;
      for (let x = 0; x < W; x += 1) {
        const n = colN[x] ?? 0;
        if (n === 0) {
          empty += 1;
          if (cur && empty >= gap) {
            all.push(cur);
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
      if (cur) all.push(cur);
      const blobs = all.filter((q) => q.count >= minBlob);
      const count = blobs.reduce((n, q) => n + q.count, 0);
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
    {
      pairs: pairs.map((q): [string, string] => [q[0], q[1]]),
      gap,
      minBlob,
      tol,
    },
  );
}

/** 두 층 픽셀이 겹친 수: pairs1의 모든 쌍에서 다르고 pairs2의 모든 쌍에서도 다른 픽셀 */
export async function overlapOf(
  page: Page,
  pairs1: readonly (readonly [string, string])[],
  pairs2: readonly (readonly [string, string])[],
  tol = 6,
): Promise<number> {
  return page.evaluate(
    ({
      pairs1,
      pairs2,
      tol,
    }: {
      pairs1: [string, string][];
      pairs2: [string, string][];
      tol: number;
    }) => {
      const w = window as unknown as {
        __td714: Record<string, { w: number; h: number; d: Uint8ClampedArray }>;
      };
      const get = (k: string) => {
        const v = w.__td714[k];
        if (!v) throw new Error(`사진 없음: ${k}`);
        return v;
      };
      const p1 = pairs1.map(([a, b]) => [get(a), get(b)] as const);
      const p2 = pairs2.map(([a, b]) => [get(a), get(b)] as const);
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
      const len = p1[0]?.[0].d.length ?? 0;
      let n = 0;
      for (let i = 0; i < len; i += 4)
        if (
          p1.every(([X, Y]) => differs(X, Y, i)) &&
          p2.every(([X, Y]) => differs(X, Y, i))
        )
          n += 1;
      return n;
    },
    {
      pairs1: pairs1.map((q): [string, string] => [q[0], q[1]]),
      pairs2: pairs2.map((q): [string, string] => [q[0], q[1]]),
      tol,
    },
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
  /** 잡음으로 버리는 덩어리 크기 한도(기기 픽셀 수, 2×2 CSS px). 이보다 적은 겹침은 잡음이다 */
  noise: number;
}

/**
 * 지금 장면(멈춘 시계)을 층별로 찍어 잰다. 바탕 = 셋 다 숨김. 각 층 = 그 층만 보이고 둘은 숨김.
 * 그래서 층끼리 가려도(앞뒤 순서) 각 층의 전체 그림을 잰다.
 *
 * 잡음 견디기(QA 12-23: 손의 불빛 흐림 그림자는 어느 층에도 없어서, 층 표시를 바꿔 다시 그릴 때 몇 픽셀이 흔들렸다):
 * - 모든 사진을 두 번(차례를 바꿔) 찍는다. 층 픽셀 = 두 번 모두 그 바탕 사진과 다른 픽셀.
 *   한 번만 생긴 잡음은 빠진다. 층이 정말 그린 픽셀은 두 번 다 다르다.
 * - 그래도 남은 작은 덩어리(2×2 CSS px보다 적은 기기 픽셀)는 버린다. 사람·고리는 이보다 훨씬 크다.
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
  const plan: [string, string[]][] = [
    ["base", all],
    ["mark", [ME_FIGURE, OTHER_FIGURES]],
    ["me", [ME_MARK, OTHER_FIGURES]],
    ["others", [ME_MARK, ME_FIGURE]],
  ];
  for (const [name, hide] of plan)
    await shootLayers(page, clip, `${name}1`, hide);
  for (const [name, hide] of [...plan].reverse())
    await shootLayers(page, clip, `${name}2`, hide);
  // 덩어리를 가르는 빈 열: 2 CSS px
  const gap = Math.max(2, Math.round(2 * dpr));
  const minBlob = Math.ceil(4 * dpr * dpr);
  const pairs = (n: string) =>
    [
      [`${n}1`, "base1"],
      [`${n}2`, "base2"],
    ] as const;
  return {
    clip,
    dpr,
    counts,
    mark: await diffOf(page, pairs("mark"), gap, minBlob),
    me: await diffOf(page, pairs("me"), gap, minBlob),
    others: await diffOf(page, pairs("others"), gap, minBlob),
    markOnOthers: await overlapOf(page, pairs("mark"), pairs("others")),
    noise: minBlob,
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
  return (await page.evaluate(dotScan, "groups" as const)) ?? [];
}

/**
 * 페이지 안에서 도는 점 찾기. "groups"면 지금 점 묶음을 돌려준다.
 * "record"면 매 프레임(requestAnimationFrame) 보이는 점 묶음 수를 window.__td714frames에 쌓기 시작한다. "stop"이면 그친다.
 * 한 함수로 두는 까닭: page.evaluate는 함수 글만 보내므로 기록기 안에서 같은 찾기를 다시 쓸 수 있어야 한다.
 */
function dotScan(mode: "groups" | "record" | "stop"): DotGroup[] | null {
  const w = window as unknown as {
    __td714frames?: number[];
    __td714rec?: boolean;
  };
  const find = (): DotGroup[] => {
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
  };
  if (mode === "groups") return find();
  if (mode === "stop") {
    w.__td714rec = false;
    return null;
  }
  w.__td714frames = [];
  w.__td714rec = true;
  const tick = () => {
    if (!w.__td714rec) return;
    w.__td714frames?.push(find().length);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return null;
}

/** 매 프레임 보이는 점 묶음 수 기록을 시작한다 */
export async function startDotFrames(page: Page): Promise<void> {
  await page.evaluate(dotScan, "record" as const);
}

/** 지금까지 쌓인 프레임별 점 묶음 수 */
export async function dotFrames(page: Page): Promise<number[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __td714frames?: number[] }).__td714frames ?? [],
  );
}

/** 기록을 그치고 프레임별 점 묶음 수를 돌려준다 */
export async function stopDotFrames(page: Page): Promise<number[]> {
  await page.evaluate(dotScan, "stop" as const);
  return dotFrames(page);
}

/** 끝이 있는 애니메이션(지연·나타남)이 모두 끝났다. 끝없이 도는 애니메이션(점 튐 등)은 세지 않는다 */
export async function finiteAnimationsDone(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.effect?.getComputedTiming().iterations === Infinity ||
          a.playState === "finished" ||
          a.playState === "idle",
      ),
  );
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
