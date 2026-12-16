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
  /** 말풍선 상자(테두리 포함)와 테두리 안쪽 상자 */
  bubble: Rect;
  bubbleInner: Rect;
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
      bubble: toRect(br),
      bubbleInner: toRect({
        left: br.left + w("left"),
        top: br.top + w("top"),
        right: br.right - w("right"),
        bottom: br.bottom - w("bottom"),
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
