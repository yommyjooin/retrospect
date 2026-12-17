// 넓은 화면 가운데 한 칸(이슈 #457) 인수 테스트의 잣대. 명세: docs/design/system.md "10-1. 넓은 화면: 가운데 한 칸".
// 셀렉터는 역할·접근 이름·글만 쓴다. 구현의 클래스·토큰 이름(--col-w 등)은 보지 않는다. 화면에 놓인 상자만 잰다.
import { expect, type Locator, type Page } from "@playwright/test";

/** 확인 기준 표의 허용 오차(±1px) */
export const TOL = 1;

export interface Column {
  /** 칸 왼쪽 끝(CSS px) */
  x: number;
  /** 칸 너비(CSS px, 좌우 여백 포함) */
  width: number;
}

/**
 * 10-1 "칸 너비" 표: W < 900이면 min(W, 440), W ≥ 900이면 480. 칸은 가로 가운데.
 * W ≤ 440이면 x 0, 그 위는 (W − 칸) / 2.
 */
export function columnFor(viewportWidth: number): Column {
  const width = viewportWidth >= 900 ? 480 : Math.min(viewportWidth, 440);
  return { x: (viewportWidth - width) / 2, width };
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function boxOf(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  if (!b) throw new Error("요소 상자가 없다(보이지 않는다)");
  return b;
}

export async function viewportWidth(page: Page): Promise<number> {
  return page.evaluate(() => window.innerWidth);
}

/** 상자가 칸과 같다: x = 칸 x, 너비 = 칸 너비(±1px). 탭 막대·시트·장면 상자 */
export async function expectSpansColumn(
  l: Locator,
  what: string,
): Promise<void> {
  const page = l.page();
  const col = columnFor(await viewportWidth(page));
  await expect
    .poll(
      async () => {
        const b = await boxOf(l);
        return Math.abs(b.x - col.x) <= TOL &&
          Math.abs(b.width - col.width) <= TOL
          ? "ok"
          : `${what}: x ${b.x.toFixed(1)} 너비 ${b.width.toFixed(1)} / 칸 x ${col.x} 너비 ${col.width}`;
      },
      { timeout: 3_000 },
    )
    .toBe("ok");
}

/** 상자가 칸 안: x ≥ 칸 x, 오른쪽 끝 ≤ 칸 오른쪽 끝(±1px). 오류 카드·토스트 */
export async function expectInsideColumn(
  l: Locator,
  what: string,
): Promise<void> {
  const page = l.page();
  const col = columnFor(await viewportWidth(page));
  await expect
    .poll(
      async () => {
        const b = await boxOf(l);
        return b.x >= col.x - TOL && b.x + b.width <= col.x + col.width + TOL
          ? "ok"
          : `${what}: x ${b.x.toFixed(1)}~${(b.x + b.width).toFixed(1)} / 칸 ${col.x}~${col.x + col.width}`;
      },
      { timeout: 3_000 },
    )
    .toBe("ok");
}

/** 문서 가로 스크롤이 없다: scrollWidth = 창 너비 */
export async function expectNoSideScroll(page: Page): Promise<void> {
  const w = await viewportWidth(page);
  const sw = await page.evaluate(() =>
    Math.max(
      document.documentElement.scrollWidth,
      document.body ? document.body.scrollWidth : 0,
    ),
  );
  expect(sw, `문서 scrollWidth ${sw} / 창 ${w}`).toBe(w);
}

/**
 * 화면에 그려진 내용 중 칸 밖으로 나간 것(설명 문장 목록). 빈 목록이면 모두 칸 안이다.
 * 내용 = 글자(글 노드의 줄 상자), 버튼·링크·입력칸·그림(img, svg, canvas)·role=button/link/img.
 * 바탕을 칠하는 감싸개(html, body, 화면 래퍼)는 내용이 아니라 보지 않는다(칸 밖 바탕은 이어 칠해도 된다, 10-1 "칸 밖").
 * 빼는 것: 1px 이하 상자(화면 낭독 전용), visibility hidden·display none, 잘라 내는 조상(overflow) 밖으로 잘린 부분.
 * `except`에 준 요소와 그 자손은 보지 않는다(시트 가림막처럼 창 전체가 맞는 것).
 */
export async function contentOutsideColumn(
  page: Page,
  except: Locator[] = [],
): Promise<string[]> {
  const col = columnFor(await viewportWidth(page));
  const skip = await Promise.all(except.map((l) => l.elementHandles())).then(
    (hs) => hs.flat(),
  );
  return page.evaluate(
    ({ col, tol, skip }) => {
      const out: string[] = [];
      const skipEls = skip as unknown as Element[];
      const skipped = (el: Element | null) =>
        !!el && skipEls.some((s) => s === el || s.contains(el));
      const hidden = (el: Element) => {
        for (let e: Element | null = el; e; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (
            cs.display === "none" ||
            cs.visibility === "hidden" ||
            cs.visibility === "collapse"
          )
            return true;
          if (Number(cs.opacity) === 0) return true;
        }
        return false;
      };
      /** 조상의 overflow 자르기를 적용한 가로 범위. 다 잘리면 null. 글은 담은 요소 자신의 overflow에도 잘린다(inclusive) */
      const clipX = (
        el: Element,
        left: number,
        right: number,
        inclusive: boolean,
      ): [number, number] | null => {
        let l = left;
        let r = right;
        for (
          let e = inclusive ? el : el.parentElement;
          e && e !== document.documentElement;
          e = e.parentElement
        ) {
          const cs = getComputedStyle(e);
          if (
            cs.overflowX !== "visible" ||
            cs.overflow === "hidden" ||
            cs.overflow === "clip"
          ) {
            const b = e.getBoundingClientRect();
            l = Math.max(l, b.left);
            r = Math.min(r, b.right);
            if (r - l <= 1) return null;
          }
        }
        return [l, r];
      };
      const describe = (el: Element) => {
        const name =
          el.getAttribute("aria-label") ||
          (el as HTMLElement).innerText?.trim().slice(0, 24) ||
          el.getAttribute("role") ||
          "";
        return `<${el.tagName.toLowerCase()}${name ? ` "${name}"` : ""}>`;
      };
      const check = (
        el: Element,
        rect: DOMRect,
        what: string,
        inclusive = false,
      ) => {
        if (rect.width <= 1 || rect.height <= 1) return;
        const clipped = clipX(el, rect.left, rect.right, inclusive);
        if (!clipped) return;
        const [l, r] = clipped;
        if (l < col.x - tol || r > col.x + col.width + tol) {
          out.push(`${what} x ${l.toFixed(1)}~${r.toFixed(1)}`);
        }
      };
      const sel =
        "button, a[href], input, textarea, select, img, svg, canvas, [role=button], [role=link], [role=img]";
      for (const el of Array.from(document.body.querySelectorAll(sel))) {
        if (skipped(el) || hidden(el)) continue;
        if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
        check(el, el.getBoundingClientRect(), describe(el));
      }
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
      );
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent ?? "";
        const parent = n.parentElement;
        if (!parent || text.trim() === "") continue;
        if (
          ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)
        )
          continue;
        if (skipped(parent) || hidden(parent)) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of Array.from(range.getClientRects())) {
          check(parent, r, `글 "${text.trim().slice(0, 24)}"`, true);
        }
      }
      return out;
    },
    { col, tol: TOL, skip: skip as unknown as never[] },
  );
}

/** 화면의 내용이 모두 칸 안이고 가로 스크롤이 없다 */
export async function expectAllContentInColumn(
  page: Page,
  except: Locator[] = [],
): Promise<void> {
  await expect
    .poll(() => contentOutsideColumn(page, except), { timeout: 3_000 })
    .toEqual([]);
  await expectNoSideScroll(page);
}

/** 아래 탭 막대: "다이어리"·"더보기"를 담은 navigation(또는 tablist). #489 아지트 탭이 켜져도(탭 넷) 같은 막대다 */
export const tabBar = (p: Page) =>
  p
    .getByRole("navigation")
    .or(p.getByRole("tablist"))
    .filter({ hasText: "더보기" })
    .filter({ hasText: "다이어리" });

/**
 * 탭 막대 바탕이 칸 밖으로 나가지 않는다: 칸 왼쪽 밖(막대 높이 가운데)을 가리키면 막대도, 막대만 감싼 띠(창 높이 절반보다 낮은 조상)도 아니다.
 * 칸이 창과 같으면(W ≤ 440) 볼 칸 밖이 없어 null.
 */
export async function tabBarBandOutsideColumn(
  page: Page,
): Promise<string | null> {
  const col = columnFor(await viewportWidth(page));
  if (col.x < 12) return null;
  const bar = await boxOf(tabBar(page));
  const handle = await tabBar(page).elementHandle();
  return page.evaluate(
    ({ px, py, bar }) => {
      const hit = document.elementFromPoint(px, py);
      if (!hit) return null;
      const barEl = bar as unknown as Element;
      if (barEl === hit || barEl.contains(hit))
        return `칸 밖 (${px}, ${py})이 탭 막대 안이다`;
      for (
        let e: Element | null = hit;
        e && e !== document.body;
        e = e.parentElement
      ) {
        if (
          e.contains(barEl) &&
          e.getBoundingClientRect().height < window.innerHeight / 2
        ) {
          return `칸 밖 (${px}, ${py})이 탭 막대를 감싼 띠 <${e.tagName.toLowerCase()}> 안이다`;
        }
      }
      return null;
    },
    {
      px: Math.round(col.x / 2),
      py: Math.round(bar.y + bar.height / 2),
      bar: handle as unknown as never,
    },
  );
}

/**
 * 화면에 보이는 canvas 상자들(마당 장면). 크기가 1px 넘는 것만.
 */
export async function canvasBoxes(page: Page): Promise<Box[]> {
  return page.locator("canvas").evaluateAll((els) =>
    els
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 1 && r.height > 1)
      .map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height })),
  );
}

/** 가장 넓은 canvas = 장면 상자 그림(web-client-scene.md: 캔버스 = 장면 상자 × dpr) */
export async function sceneBox(page: Page): Promise<Box> {
  let boxes: Box[] = [];
  await expect
    .poll(async () => (boxes = await canvasBoxes(page)).length, {
      timeout: 5_000,
    })
    .toBeGreaterThan(0);
  return boxes.reduce((a, b) => (b.width > a.width ? b : a));
}

/** 장면 상자가 칸과 같다(x = 칸 x, 너비 = 칸 너비) */
export async function expectSceneSpansColumn(page: Page): Promise<void> {
  const col = columnFor(await viewportWidth(page));
  await expect
    .poll(
      async () => {
        const b = await sceneBox(page);
        return Math.abs(b.x - col.x) <= TOL &&
          Math.abs(b.width - col.width) <= TOL
          ? "ok"
          : `장면 상자 x ${b.x.toFixed(1)} 너비 ${b.width.toFixed(1)} / 칸 x ${col.x} 너비 ${col.width}`;
      },
      { timeout: 5_000 },
    )
    .toBe("ok");
}

export interface TreeMark {
  /** 장면 canvas 픽셀 너비(기기 픽셀) */
  canvasPixelWidth: number;
  /** canvas 상자 왼쪽 끝에서 별 가로 가운데까지(CSS px) */
  starCenterFromLeft: number;
  /** 별 위끝에서 트리 잎 아래끝까지(CSS px) */
  treeHeight: number;
}

/**
 * 가장 넓은 canvas의 그림에서 트리를 잰다(트리 = 장면 가운데 세로 띠의 별(밝은 노랑) 아래로 이어지는 초록 잎).
 * 색 기준은 flow-14/yard-geometry.ts와 같다(밤 테마). 못 찾으면 이유 문장.
 */
export async function measureTree(page: Page): Promise<TreeMark | string> {
  return page.locator("canvas").evaluateAll((els) => {
    const cs = els
      .map((el) => el as HTMLCanvasElement)
      .filter((c) => c.getBoundingClientRect().width > 1)
      .sort(
        (a, b) =>
          b.getBoundingClientRect().width - a.getBoundingClientRect().width,
      );
    const c = cs[0];
    if (!c) return "canvas가 없다";
    const ctx = c.getContext("2d");
    if (!ctx) return "canvas 2d 맥락을 얻지 못했다";
    const box = c.getBoundingClientRect();
    const W = c.width;
    const H = c.height;
    if (W === 0 || H === 0) return `canvas 크기가 0이다: ${W}x${H}`;
    const sx = W / box.width;
    const sy = H / box.height;
    const d = ctx.getImageData(0, 0, W, H).data;
    const px = (x: number, y: number) => {
      const i = (y * W + x) * 4;
      return [d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0] as const;
    };
    const yellow = (r: number, g: number, b: number) =>
      r > 200 && g > 170 && b < 120;
    const green = (r: number, g: number, b: number) => g > r + 25 && g > b + 5;
    // 별: 가운데 절반 폭 안에서 가장 위의 노랑 픽셀 줄
    const x0 = Math.floor(W / 4);
    const x1 = Math.ceil((W * 3) / 4);
    let starTop = -1;
    let starXs: number[] = [];
    for (let y = 0; y < H && starTop < 0; y++) {
      const xs: number[] = [];
      for (let x = x0; x < x1; x++) {
        const [r, g, b] = px(x, y);
        if (yellow(r, g, b)) xs.push(x);
      }
      if (xs.length >= 2) {
        starTop = y;
        starXs = xs;
      }
    }
    if (starTop < 0) return "별(노랑)을 찾지 못했다";
    // 별 가로 가운데: 별 위끝에서 3줄 내려가며 모은 노랑 픽셀의 가운데
    for (
      let y = starTop + 1;
      y < Math.min(H, starTop + Math.round(6 * sy));
      y++
    ) {
      for (let x = x0; x < x1; x++) {
        const [r, g, b] = px(x, y);
        if (yellow(r, g, b)) starXs.push(x);
      }
    }
    const cx = Math.round((Math.min(...starXs) + Math.max(...starXs)) / 2);
    // 잎: 별 가운데 세로 띠(±3 CSS px)에서 별 아래 처음 나오는 초록 줄부터 초록이 끊기지 않는 마지막 줄
    const half = Math.max(1, Math.round(3 * sx));
    const rowGreen = (y: number) => {
      let n = 0;
      for (
        let x = Math.max(0, cx - half);
        x <= Math.min(W - 1, cx + half);
        x++
      ) {
        const [r, g, b] = px(x, y);
        if (green(r, g, b)) n++;
      }
      return n > 0;
    };
    let y = starTop;
    while (y < H && !rowGreen(y)) y++;
    if (y >= H) return "별 아래 초록 잎을 찾지 못했다";
    let gap = 0;
    let last = y;
    const maxGap = Math.round(12 * sy);
    for (; y < H; y++) {
      if (rowGreen(y)) {
        last = y;
        gap = 0;
      } else if (++gap > maxGap) break;
    }
    return {
      canvasPixelWidth: W,
      starCenterFromLeft: cx / sx,
      treeHeight: (last - starTop) / sy,
    };
  });
}
