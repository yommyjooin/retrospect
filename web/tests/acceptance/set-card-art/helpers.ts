// 시즌 만들기 1단계 질문 세트 카드 그림(이슈 #464) 인수 테스트의 잣대.
// 명세: docs/design/system.md 7절 "질문 세트 카드 그림", design/current/small-ui-1216.md 3절(그림 넷, 카드 구조 표),
// 그림 데이터 design/current/question-set-art-464.json(28 × 16칸, 칸 4px, palette, arts).
// 카드는 ../flow-04/helpers.ts의 setCard(role=radio, 이름이 카드 이름으로 시작)로 찾는다. 구현의 클래스 이름(.tset, .face)은 보지 않는다.
// 카드 안에서 찾는 것(README "정한 것"):
// - 카드 뿌리: radio에서 위로, 네 카드 이름 중 하나만 담은 가장 큰 조상.
// - 그림: 카드 뿌리 안의 보이는 svg·img·canvas(svg 안의 svg는 빼고) 중 가장 넓은 것.
// - 그림 테두리 상자: 그림 자신이 네 변 모두 테두리를 가지면 그림, 아니면 카드 이름 글을 담지 않은 가장 가까운 조상 중 네 변 테두리를 가진 것.
// - 그림 면: 테두리 상자의 조상 중 카드 이름 글을 담지 않고 아래 테두리가 있는 가장 가까운 것.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";

export const TOL = 1;

export interface ArtData {
  cellPx: number;
  cols: number;
  rows: number;
  palette: Record<string, string>;
  arts: Record<string, string[]>;
}

export const ART: ArtData = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL(
        "../../../../design/current/question-set-art-464.json",
        import.meta.url,
      ),
    ),
    "utf8",
  ),
) as ArtData;

/** 카드 이름(flows 10 순서)과 그림 데이터 키(small-ui-1216.md 3절 표) */
export const CARDS = [
  { name: "연말 회고", key: "year_end", id: "year_end" },
  { name: "n일 챌린지", key: "n_day_challenge", id: "n_day_challenge" },
  { name: "관계 회고", key: "relationship", id: "relationship" },
  { name: "직접 짓기", key: "custom", id: "custom" },
] as const;
export const CARD_NAMES = CARDS.map((c) => c.name);

export interface R {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface CardArt {
  /** 카드 뿌리 안 그림 후보(svg·img·canvas) 수 */
  pictureCount: number;
  /** 그림 요소의 내용 상자(테두리·안쪽 여백 뺀 것) */
  content: R;
  /** 그림 테두리 상자(테두리 포함). 없으면 null */
  frame: R | null;
  frameBorder: { widths: number[]; color: string } | null;
  /** 그림 면(아래 테두리 포함). 없으면 null */
  face: R | null;
  faceBottom: { width: number; color: string } | null;
  /** 카드 상자(카드 이름을 담고 네 변 테두리를 가진 가장 작은 요소. 없으면 카드 뿌리) */
  card: R;
  /** 카드 이름 글 줄 상자 */
  nameText: R | null;
  /** 그림이나 조상이 aria-hidden="true"이거나 role=presentation/none, img면 alt="" */
  hiddenFromReaders: boolean;
  /** 그림부터 카드 뿌리까지 곱한 opacity */
  opacity: number;
  /** 그림 위에 겹친 다른 요소(체크, 도장)의 상자 */
  overlays: R[];
}

export async function inspectCard(radio: Locator, names: readonly string[] = CARD_NAMES): Promise<CardArt> {
  return radio.evaluate((radioEl, names) => {
    const toR = (r: { left: number; top: number; right: number; bottom: number }) => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.right - r.left,
      height: r.bottom - r.top,
    });
    const namesIn = (el: Element) => names.filter((n) => (el.textContent ?? "").includes(n)).length;
    const myName = names.find((n) => (radioEl.textContent ?? "").includes(n) || (radioEl.getAttribute("aria-label") ?? "").startsWith(n));
    let root: Element = radioEl;
    while (root.parentElement && root.parentElement !== document.body && namesIn(root.parentElement) <= 1) {
      root = root.parentElement;
    }
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === "none" || cs.visibility === "hidden") return false;
      }
      return true;
    };
    const pics = Array.from(root.querySelectorAll("svg, img, canvas"))
      .filter((e) => !(e.tagName.toLowerCase() === "svg" && e.parentElement?.closest("svg")))
      .filter((e) => !(e instanceof SVGElement && e.ownerSVGElement))
      .filter(shown);
    const area = (e: Element) => {
      const r = e.getBoundingClientRect();
      return r.width * r.height;
    };
    const pic = pics.sort((a, b) => area(b) - area(a))[0];
    const bw = (cs: CSSStyleDeclaration, side: string) => parseFloat(cs.getPropertyValue(`border-${side}-width`)) || 0;
    const hasStyle = (cs: CSSStyleDeclaration, side: string) => cs.getPropertyValue(`border-${side}-style`) !== "none";
    const allBorders = (el: Element) => {
      const cs = getComputedStyle(el);
      return ["top", "right", "bottom", "left"].every((s) => bw(cs, s) > 0 && hasStyle(cs, s));
    };
    const hasName = (el: Element) => !!myName && (el.textContent ?? "").includes(myName);
    // 카드 상자
    let cardEl: Element = root;
    {
      const cands = [root, ...Array.from(root.querySelectorAll("*"))].filter(
        (e) => hasName(e) && allBorders(e) && (!pic || e.contains(pic)),
      );
      const smallest = cands.sort((a, b) => area(a) - area(b))[0];
      if (smallest) cardEl = smallest;
    }
    // 이름 글 줄
    let nameText: ReturnType<typeof toR> | null = null;
    if (myName) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent ?? "";
        const i = t.indexOf(myName);
        if (i < 0) continue;
        const range = document.createRange();
        range.setStart(n, i);
        range.setEnd(n, i + myName.length);
        nameText = toR(range.getBoundingClientRect());
        break;
      }
    }
    if (!pic) {
      const c = toR(cardEl.getBoundingClientRect());
      return {
        pictureCount: 0,
        content: c,
        frame: null,
        frameBorder: null,
        face: null,
        faceBottom: null,
        card: c,
        nameText,
        hiddenFromReaders: false,
        opacity: 1,
        overlays: [],
      };
    }
    const pcs = getComputedStyle(pic);
    const pr = pic.getBoundingClientRect();
    const content = toR({
      left: pr.left + bw(pcs, "left") + (parseFloat(pcs.paddingLeft) || 0),
      top: pr.top + bw(pcs, "top") + (parseFloat(pcs.paddingTop) || 0),
      right: pr.right - bw(pcs, "right") - (parseFloat(pcs.paddingRight) || 0),
      bottom: pr.bottom - bw(pcs, "bottom") - (parseFloat(pcs.paddingBottom) || 0),
    });
    let frameEl: Element | null = null;
    for (let e: Element | null = pic; e && e !== cardEl && root.contains(e); e = e.parentElement) {
      if (hasName(e)) break;
      if (allBorders(e)) {
        frameEl = e;
        break;
      }
    }
    let faceEl: Element | null = null;
    for (let e: Element | null = (frameEl ?? pic).parentElement; e && e !== cardEl && root.contains(e); e = e.parentElement) {
      if (hasName(e)) break;
      const cs = getComputedStyle(e);
      if (bw(cs, "bottom") > 0 && hasStyle(cs, "bottom")) {
        faceEl = e;
        break;
      }
    }
    let hidden = false;
    for (let e: Element | null = pic; e; e = e.parentElement) {
      if (e.getAttribute("aria-hidden") === "true") hidden = true;
      if (e === root) break;
    }
    const role = pic.getAttribute("role");
    if (role === "presentation" || role === "none") hidden = true;
    if (pic.tagName.toLowerCase() === "img" && pic.getAttribute("alt") === "" && !pic.getAttribute("aria-label")) hidden = true;
    let opacity = 1;
    for (let e: Element | null = pic; e; e = e.parentElement) {
      opacity *= Number(getComputedStyle(e).opacity);
      if (e === root) break;
    }
    // 그림 위 겹친 요소: 카드 뿌리 안, 그림의 조상도 자손도 아닌, 보이는 요소(opacity 0 빼고) 중 그림 상자와 겹치는 것
    const overlays: ReturnType<typeof toR>[] = [];
    for (const e of Array.from(root.querySelectorAll("*"))) {
      if (e === pic || e.contains(pic) || pic.contains(e)) continue;
      if (e instanceof SVGElement && e.ownerSVGElement) continue;
      if (!shown(e)) continue;
      let op = 1;
      for (let x: Element | null = e; x && x !== root; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
      if (op === 0) continue;
      const ecs = getComputedStyle(e);
      const paintsBox =
        !/^(transparent|rgba\(\d+,\s*\d+,\s*\d+,\s*0\))$/.test(ecs.backgroundColor) ||
        ecs.backgroundImage !== "none" ||
        ["top", "right", "bottom", "left"].some((s) => bw(ecs, s) > 0 && hasStyle(ecs, s)) ||
        ecs.boxShadow !== "none";
      const ownText = Array.from(e.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim());
      const drawing = ["svg", "img", "canvas"].includes(e.tagName.toLowerCase());
      if (!paintsBox && !ownText && !drawing) continue;
      const r = e.getBoundingClientRect();
      if (r.right <= pr.left || r.left >= pr.right || r.bottom <= pr.top || r.top >= pr.bottom) continue;
      overlays.push(toR(r));
    }
    const fcs = frameEl ? getComputedStyle(frameEl) : null;
    const facecs = faceEl ? getComputedStyle(faceEl) : null;
    return {
      pictureCount: pics.length,
      content,
      frame: frameEl ? toR(frameEl.getBoundingClientRect()) : null,
      frameBorder: fcs
        ? { widths: ["top", "right", "bottom", "left"].map((s) => bw(fcs, s)), color: fcs.borderTopColor }
        : null,
      face: faceEl ? toR(faceEl.getBoundingClientRect()) : null,
      faceBottom: facecs ? { width: bw(facecs, "bottom"), color: facecs.borderBottomColor } : null,
      card: toR(cardEl.getBoundingClientRect()),
      nameText,
      hiddenFromReaders: hidden,
      opacity,
      overlays,
    };
  }, names);
}

export function fmt(r: R | null): string {
  if (!r) return "없음";
  return `(${r.left.toFixed(1)}, ${r.top.toFixed(1)}) ${r.width.toFixed(1)}×${r.height.toFixed(1)}`;
}

/** 화면을 찍어 CSS 좌표 점들의 색 [r, g, b]를 읽는다(기기 배율을 따른다) */
export async function sampleColors(page: Page, points: { x: number; y: number }[]): Promise<[number, number, number][]> {
  const png = await page.screenshot({ animations: "disabled" });
  return page.evaluate(
    async ({ b64, points }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("canvas 2d 맥락이 없다");
      ctx.drawImage(img, 0, 0);
      const s = img.width / window.innerWidth;
      return points.map((p) => {
        const d = ctx.getImageData(Math.floor(p.x * s), Math.floor(p.y * s), 1, 1).data;
        return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0] as [number, number, number];
      });
    },
    { b64: png.toString("base64"), points },
  );
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`색이 아니다: ${hex}`);
  return [parseInt(m[1] ?? "0", 16), parseInt(m[2] ?? "0", 16), parseInt(m[3] ?? "0", 16)];
}

export const dist = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0))));

export interface CellSample {
  row: number;
  col: number;
  letter: string;
  rgb: [number, number, number];
}

/** 그림 내용 상자의 칸마다 가운데 점 색. 겹친 요소(체크·도장) 아래 칸은 뺀다 */
export async function sampleCells(page: Page, art: CardArt, key: string): Promise<{ cells: CellSample[]; skipped: number }> {
  const rows = ART.arts[key];
  if (!rows) throw new Error(`그림 데이터에 ${key}가 없다`);
  const cw = art.content.width / ART.cols;
  const ch = art.content.height / ART.rows;
  const pts: { x: number; y: number; row: number; col: number; letter: string }[] = [];
  let skipped = 0;
  for (let r = 0; r < ART.rows; r++) {
    for (let c = 0; c < ART.cols; c++) {
      const x = art.content.left + (c + 0.5) * cw;
      const y = art.content.top + (r + 0.5) * ch;
      const pad = 2;
      if (art.overlays.some((o) => x >= o.left - pad && x <= o.right + pad && y >= o.top - pad && y <= o.bottom + pad)) {
        skipped += 1;
        continue;
      }
      pts.push({ x, y, row: r, col: c, letter: rows[r]?.[c] ?? "?" });
    }
  }
  const colors = await sampleColors(page, pts);
  return {
    cells: pts.map((p, i) => ({ row: p.row, col: p.col, letter: p.letter, rgb: colors[i] ?? [0, 0, 0] })),
    skipped,
  };
}
