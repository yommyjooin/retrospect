// 둘러보기 말풍선 안 버튼(이슈 #476) 인수 테스트의 잣대. 명세: docs/design/system.md 5-1 "말풍선 안 버튼".
// 버튼은 역할·접근 이름으로 찾는다(../yard-tour/helpers.ts 그대로). 구현의 클래스 이름(.go, .skip, .foot)은 보지 않는다.
// "보이는 모양" = 버튼 요소와 그 자손 중 무언가를 칠하는 상자(바탕색, 테두리, 그림자)를 합친 상자. 글자만 있으면 없음(null).
// "말풍선" = 버튼의 조상 중 가장 가까운, 무언가를 칠하는 요소(종이색 바탕·2px 먹 테두리 상자).
import type { Locator } from "@playwright/test";

export const TOL = 1;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ButtonGeometry {
  /** 버튼 요소 상자 = 누르는 영역 */
  element: Rect;
  /** 보이는 모양(칠한 상자들의 합). 글자 버튼이면 null */
  painted: Rect | null;
  /** 칠한 상자 중 테두리를 가진 것의 수 */
  borderedCount: number;
  /** 글을 직접 담은 요소의 계산된 글자 값 */
  text: {
    fontSize: number;
    fontWeight: number;
    color: string;
    /** 글 요소부터 버튼까지 text-decoration-line에 underline이 있는가 */
    underlined: boolean;
  };
  /** 실제 글자(버튼 안 글 노드들을 Range로 잰 상자의 합) */
  glyphs: Rect;
  /** 말풍선 상자(테두리 포함)와 테두리 안쪽 상자 */
  bubble: Rect;
  bubbleInner: Rect;
  /** 말풍선 안쪽 여백까지 뺀 글 칸(글 왼쪽 선 ~ 글 오른쪽 선). 5-1 "안쪽 폭" */
  bubbleContent: Rect;
}

/** 버튼 요소 하나를 잰다 */
export async function buttonGeometry(button: Locator): Promise<ButtonGeometry> {
  return button.evaluate((btn) => {
    const toRect = (r: {
      left: number;
      top: number;
      right: number;
      bottom: number;
    }) => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.right - r.left,
      height: r.bottom - r.top,
    });
    const alpha = (c: string) => {
      if (c === "transparent") return 0;
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m || !m[1]) return 1;
      const parts = m[1].split(/[\s,/]+/).filter(Boolean);
      return parts.length >= 4 ? Number(parts[3]) : 1;
    };
    const borders = (cs: CSSStyleDeclaration) =>
      (["Top", "Right", "Bottom", "Left"] as const).some(
        (s) =>
          parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) >
            0 &&
          cs.getPropertyValue(`border-${s.toLowerCase()}-style`) !== "none" &&
          alpha(cs.getPropertyValue(`border-${s.toLowerCase()}-color`)) > 0,
      );
    const paints = (el: Element) => {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility !== "visible") return false;
      return (
        alpha(cs.backgroundColor) > 0 ||
        cs.backgroundImage !== "none" ||
        borders(cs) ||
        cs.boxShadow !== "none"
      );
    };
    const els = [btn, ...Array.from(btn.querySelectorAll("*"))].filter(
      (e) => !(e instanceof SVGElement && e.ownerSVGElement),
    );
    let painted: ReturnType<typeof toRect> | null = null;
    let borderedCount = 0;
    for (const e of els) {
      if (!paints(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (borders(getComputedStyle(e))) borderedCount += 1;
      painted = painted
        ? toRect({
            left: Math.min(painted.left, r.left),
            top: Math.min(painted.top, r.top),
            right: Math.max(painted.right, r.right),
            bottom: Math.max(painted.bottom, r.bottom),
          })
        : toRect(r);
    }
    // 글을 직접 담은 요소: 비어 있지 않은 글 노드의 부모 중 첫째
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
    let textEl: Element = btn;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if ((n.textContent ?? "").trim() && n.parentElement) {
        textEl = n.parentElement;
        break;
      }
    }
    // 실제 글자 상자: 비어 있지 않은 글 노드마다 Range를 만들어 잰 상자를 합친다(요소 상자가 아니다)
    let glyphs: ReturnType<typeof toRect> | null = null;
    const gw = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
    for (let n = gw.nextNode(); n; n = gw.nextNode()) {
      if (!(n.textContent ?? "").trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width <= 0 || r.height <= 0) continue;
        glyphs = glyphs
          ? toRect({
              left: Math.min(glyphs.left, r.left),
              top: Math.min(glyphs.top, r.top),
              right: Math.max(glyphs.right, r.right),
              bottom: Math.max(glyphs.bottom, r.bottom),
            })
          : toRect(r);
      }
    }
    if (!glyphs) throw new Error("버튼에 보이는 글자가 없다");
    const tcs = getComputedStyle(textEl);
    let underlined = false;
    for (let e: Element | null = textEl; e; e = e.parentElement) {
      if (
        getComputedStyle(e).textDecorationLine.split(/\s+/).includes("underline")
      )
        underlined = true;
      if (e === btn) break;
    }
    let bubbleEl: Element | null = btn.parentElement;
    while (bubbleEl && !paints(bubbleEl)) bubbleEl = bubbleEl.parentElement;
    if (!bubbleEl) throw new Error("버튼을 감싼 말풍선(칠한 조상)이 없다");
    const br = bubbleEl.getBoundingClientRect();
    const bcs = getComputedStyle(bubbleEl);
    const w = (s: string) => parseFloat(bcs.getPropertyValue(`border-${s}-width`)) || 0;
    const pad = (s: string) => parseFloat(bcs.getPropertyValue(`padding-${s}`)) || 0;
    return {
      element: toRect(btn.getBoundingClientRect()),
      painted,
      borderedCount,
      text: {
        fontSize: parseFloat(tcs.fontSize),
        fontWeight: Number(tcs.fontWeight),
        color: tcs.color,
        underlined,
      },
      glyphs,
      bubble: toRect(br),
      bubbleInner: toRect({
        left: br.left + w("left"),
        top: br.top + w("top"),
        right: br.right - w("right"),
        bottom: br.bottom - w("bottom"),
      }),
      bubbleContent: toRect({
        left: br.left + w("left") + pad("left"),
        top: br.top + w("top") + pad("top"),
        right: br.right - w("right") - pad("right"),
        bottom: br.bottom - w("bottom") - pad("bottom"),
      }),
    };
  });
}

export const centerY = (r: Rect) => r.top + r.height / 2;
export const centerX = (r: Rect) => r.left + r.width / 2;

export function fmt(r: Rect | null): string {
  if (!r) return "없음";
  return `(${r.left.toFixed(1)}, ${r.top.toFixed(1)}) ${r.width.toFixed(1)}×${r.height.toFixed(1)}`;
}

/** 4절 "말풍선 안" 확인: 바깥 상자 r이 안쪽 상자 inner 안에 든다(±1px). 넘친 변을 문장으로 */
export function outside(r: Rect, inner: Rect): string[] {
  const out: string[] = [];
  if (r.left < inner.left - TOL) out.push(`왼쪽 ${r.left.toFixed(1)} < ${inner.left.toFixed(1)}`);
  if (r.right > inner.right + TOL) out.push(`오른쪽 ${r.right.toFixed(1)} > ${inner.right.toFixed(1)}`);
  if (r.top < inner.top - TOL) out.push(`위 ${r.top.toFixed(1)} < ${inner.top.toFixed(1)}`);
  if (r.bottom > inner.bottom + TOL) out.push(`아래 ${r.bottom.toFixed(1)} > ${inner.bottom.toFixed(1)}`);
  return out;
}

/** 상자를 사방으로 d만큼 넓힌다(포커스 점선 "바깥 5" 등) */
export function grow(r: Rect, d: number): Rect {
  return {
    left: r.left - d,
    top: r.top - d,
    right: r.right + d,
    bottom: r.bottom + d,
    width: r.width + 2 * d,
    height: r.height + 2 * d,
  };
}

/** 두 상자가 넓이를 가지고 겹치는가(변이 닿기만 하면 겹침이 아니다) */
export function overlaps(a: Rect, b: Rect): boolean {
  const EPS = 0.01;
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > EPS &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > EPS
  );
}

export interface FocusRing {
  /** 버튼 요소가 :focus-visible인가(키보드 포커스 표시가 켜졌는가) */
  focusVisible: boolean;
  /** 버튼이 문서의 포커스(activeElement)인가 */
  focused: boolean;
  /** 버튼과 자손 중 outline을 그리는 요소들. rect는 outline 바깥 끝(요소 상자 + offset + 폭) */
  outlines: {
    rect: Rect;
    style: string;
    width: number;
    offset: number;
    color: string;
  }[];
}

/** 포커스된 버튼의 포커스 점선(outline)을 잰다 */
export async function focusRing(button: Locator): Promise<FocusRing> {
  return button.evaluate((btn) => {
    const outlines: FocusRing["outlines"] = [];
    for (const e of [btn, ...Array.from(btn.querySelectorAll("*"))]) {
      const cs = getComputedStyle(e);
      const width = parseFloat(cs.outlineWidth) || 0;
      if (cs.outlineStyle === "none" || width <= 0) continue;
      const offset = parseFloat(cs.outlineOffset) || 0;
      const r = e.getBoundingClientRect();
      const d = offset + width;
      outlines.push({
        rect: {
          left: r.left - d,
          top: r.top - d,
          right: r.right + d,
          bottom: r.bottom + d,
          width: r.width + 2 * d,
          height: r.height + 2 * d,
        },
        style: cs.outlineStyle,
        width,
        offset,
        color: cs.outlineColor,
      });
    }
    return {
      focusVisible: btn.matches(":focus-visible"),
      focused: document.activeElement === btn,
      outlines,
    };
  });
}
