// 픽셀 아이콘 한 벌을 재는 손잡이(이슈 #233). 명세: design/current/season-head-icons.md 5절 원본(C-198a, D-198a A),
// 그림자 D-198b 가, system.md 4·7절. 구현 파일이 아니라 그려진 결과(계산된 스타일·칸마다 칠해졌는지)를 잰다.
// 그래서 <path>든 <rect>든 같은 칸을 칠하면 같다고 본다.
import { expect, type Locator, type Page } from "@playwright/test";

export type Glyph = "back" | "share" | "close";
/** 장면 위 머리(흰 아이콘 + 먹 그림자) / 종이 위(먹 아이콘, 그림자 없음) */
export type Surface = "scene" | "paper";

/** 5절 칸 그림. K = 칠함, 위에서 아래로 */
export const GLYPHS: Record<Glyph, string[]> = {
  back: [
    "...K...",
    "..K....",
    ".K.....",
    "KKKKKKK",
    ".K.....",
    "..K....",
    "...K...",
  ],
  share: [
    "...K...",
    "..KKK..",
    ".K.K.K.",
    "...K...",
    "K..K..K",
    "K.....K",
    "KKKKKKK",
  ],
  close: [
    "K.....K",
    ".K...K.",
    "..K.K..",
    "...K...",
    "..K.K..",
    ".K...K.",
    "K.....K",
  ],
};

export const WHITE = "rgb(255, 255, 255)";
/** --ink가 정의되지 않았을 때 쓰는 명세 값(a4-base.css #141414) */
export const INK_SPEC = "rgb(20, 20, 20)";

export interface Shadow {
  color: string;
  x: number;
  y: number;
  blur: number;
}

export interface IconReport {
  /** 버튼의 aria-label 속성 */
  ariaLabel: string | null;
  /** 버튼 안 보이는 글(aria-label 말고) */
  visibleText: string;
  left: number;
  controlW: number;
  controlH: number;
  svgCount: number;
  viewBox: string | null;
  svgW: number;
  svgH: number;
  ariaHidden: string | null;
  /** 그림 가운데와 버튼 가운데의 거리(px) */
  offCenter: number;
  /** 아이콘(svg)의 계산된 color */
  color: string;
  /** 이 자리에서 var(--ink)가 풀린 색 */
  ink: string;
  shapeCount: number;
  /** 모양마다 계산된 fill / stroke / shape-rendering */
  fills: string[];
  strokes: string[];
  shapeRendering: string[];
  /** svg부터 버튼까지(버튼 포함) 계산된 filter 값 */
  filters: string[];
  /** 7×7 칸마다 칠해졌는지 */
  bitmap: string[];
}

const PROBE_ATTR = "data-td-pixel-probe";

/**
 * 표시한 컨트롤(PROBE_ATTR) 또는 머리(위 56px) 안의 아이콘만 있는 컨트롤을 잰다.
 * 아이콘만 있는 컨트롤 = svg가 있고, 눈에 보이는 글이 없는 button·a·[role=button].
 */
async function scan(
  page: Page,
  mode: "probe" | "header",
): Promise<IconReport[]> {
  return page.evaluate(
    ({ mode, attr }) => {
      const SENTINEL = "rgb(1, 2, 3)";
      const visibleTextOf = (el: Element): string => {
        let out = "";
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const t = n.textContent?.trim() ?? "";
          const parent = n.parentElement;
          if (!t || !parent) continue;
          const r = parent.getBoundingClientRect();
          if (
            r.width > 1 &&
            r.height > 1 &&
            getComputedStyle(parent).visibility !== "hidden"
          )
            out += t;
        }
        return out;
      };
      const shown = (el: Element): boolean => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return (
          r.width > 0 &&
          r.height > 0 &&
          cs.visibility !== "hidden" &&
          cs.display !== "none"
        );
      };
      let controls: Element[];
      if (mode === "probe") {
        controls = [...document.querySelectorAll(`[${attr}]`)];
      } else {
        window.scrollTo(0, 0);
        controls = [
          ...document.querySelectorAll("button, a, [role=button]"),
        ].filter((el) => {
          if (
            !shown(el) ||
            el.closest("[aria-hidden=true]") ||
            el.closest("[inert]")
          )
            return false;
          if (!el.querySelector("svg")) return false;
          if (visibleTextOf(el) !== "") return false;
          const r = el.getBoundingClientRect();
          return r.top < 56 && r.bottom > 0;
        });
      }
      const out = controls.map((control) => {
        const cr = control.getBoundingClientRect();
        const svgs = [...control.querySelectorAll("svg")].filter(shown);
        const svg: SVGSVGElement | undefined = svgs[0];
        const probe = document.createElement("span");
        probe.style.color = `var(--ink, ${SENTINEL})`;
        (control.parentElement ?? document.body).appendChild(probe);
        const inkResolved = getComputedStyle(probe).color;
        probe.remove();
        const ink = inkResolved === SENTINEL ? "undefined --ink" : inkResolved;
        const filters: string[] = [];
        for (
          let el: Element | null = svg ?? control;
          el;
          el = el.parentElement
        ) {
          filters.push(getComputedStyle(el).filter);
          if (el === control) break;
        }
        const base = {
          ariaLabel: control.getAttribute("aria-label"),
          visibleText: visibleTextOf(control),
          left: cr.left,
          controlW: cr.width,
          controlH: cr.height,
          svgCount: svgs.length,
          ink,
          filters,
        };
        if (!svg) {
          return {
            ...base,
            viewBox: null,
            svgW: 0,
            svgH: 0,
            ariaHidden: null,
            offCenter: 999,
            color: "",
            shapeCount: 0,
            fills: [],
            strokes: [],
            shapeRendering: [],
            bitmap: [],
          };
        }
        const sr = svg.getBoundingClientRect();
        const shapes = [
          ...svg.querySelectorAll<SVGGeometryElement>(
            "path, rect, polygon, polyline, circle, ellipse, line",
          ),
        ].filter((s) => getComputedStyle(s).display !== "none");
        const filled = shapes.filter(
          (s) => getComputedStyle(s).fill !== "none",
        );
        const bitmap: string[] = [];
        for (let y = 0; y < 7; y++) {
          let row = "";
          for (let x = 0; x < 7; x++) {
            const px = sr.left + ((x + 0.5) * sr.width) / 7;
            const py = sr.top + ((y + 0.5) * sr.height) / 7;
            const hit = filled.some((s) => {
              const m = s.getScreenCTM();
              if (!m) return false;
              const local = new DOMPoint(px, py).matrixTransform(m.inverse());
              return s.isPointInFill(local);
            });
            row += hit ? "K" : ".";
          }
          bitmap.push(row);
        }
        return {
          ...base,
          viewBox: (svg.getAttribute("viewBox") ?? "")
            .trim()
            .split(/[\s,]+/)
            .join(" "),
          svgW: sr.width,
          svgH: sr.height,
          ariaHidden: svg.getAttribute("aria-hidden"),
          offCenter: Math.max(
            Math.abs(sr.left + sr.width / 2 - (cr.left + cr.width / 2)),
            Math.abs(sr.top + sr.height / 2 - (cr.top + cr.height / 2)),
          ),
          color: getComputedStyle(svg).color,
          shapeCount: shapes.length,
          fills: shapes.map((s) => getComputedStyle(s).fill),
          strokes: shapes.map((s) => getComputedStyle(s).stroke),
          shapeRendering: shapes.map((s) =>
            getComputedStyle(s).shapeRendering.toLowerCase(),
          ),
          bitmap,
        };
      });
      return out.sort((a, b) => a.left - b.left);
    },
    { mode, attr: PROBE_ATTR },
  );
}

/** 컨트롤 하나(버튼·링크)를 잰다 */
export async function inspectIcon(control: Locator): Promise<IconReport> {
  await expect(control).toBeVisible();
  await control.evaluate((el, attr) => el.setAttribute(attr, ""), PROBE_ATTR);
  const [report] = await scan(control.page(), "probe");
  await control.evaluate((el, attr) => el.removeAttribute(attr), PROBE_ATTR);
  if (!report) throw new Error("컨트롤을 찾지 못했다");
  return report;
}

/** 머리(화면 위 56px) 안의 아이콘만 있는 컨트롤을 왼쪽부터 */
export function headerIcons(page: Page): Promise<IconReport[]> {
  return scan(page, "header");
}

/** computed filter 값에서 drop-shadow들을 꺼낸다. Chromium 꼴: drop-shadow(rgb(20, 20, 20) 2px 2px 0px) */
export function dropShadows(filters: string[]): Shadow[] {
  const out: Shadow[] = [];
  for (const f of filters) {
    for (const m of f.matchAll(/drop-shadow\(((?:[^()]|\([^()]*\))*)\)/g)) {
      const inner = m[1] ?? "";
      const color = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(inner)?.[1] ?? "";
      const nums = [...inner.replace(color, "").matchAll(/(-?[\d.]+)px/g)].map(
        (n) => Number(n[1]),
      );
      out.push({
        color,
        x: nums[0] ?? NaN,
        y: nums[1] ?? NaN,
        blur: nums[2] ?? 0,
      });
    }
  }
  return out;
}

const inkOf = (r: IconReport) =>
  r.ink === "undefined --ink" ? INK_SPEC : r.ink;

/**
 * 5절 원본 규칙을 모두 본다: 7×7칸 그림, viewBox 0 0 7 7, 21×21, crispEdges, fill = currentColor, 선 없음,
 * aria-hidden, 48×48 버튼 가운데, 이름은 aria-label. 색·그림자는 면(surface)에 따라.
 */
export function expectPixelIcon(
  r: IconReport,
  glyph: Glyph,
  surface: Surface,
  where: string,
): void {
  const at = `${where}`;
  expect(r.ariaLabel?.trim() ?? "", `${at}: 버튼 이름은 aria-label`).not.toBe(
    "",
  );
  expect(r.visibleText, `${at}: 아이콘 버튼에 보이는 글이 없다`).toBe("");
  expect(Math.round(r.controlW), `${at}: 버튼 폭 48`).toBe(48);
  expect(Math.round(r.controlH), `${at}: 버튼 높이 48`).toBe(48);
  expect(r.svgCount, `${at}: 그림은 svg 하나`).toBe(1);
  expect(r.viewBox, `${at}: viewBox`).toBe("0 0 7 7");
  expect(
    Math.abs(r.svgW - 21),
    `${at}: 그림 폭 21 (지금 ${r.svgW})`,
  ).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs(r.svgH - 21),
    `${at}: 그림 높이 21 (지금 ${r.svgH})`,
  ).toBeLessThanOrEqual(0.5);
  expect(r.ariaHidden, `${at}: svg aria-hidden`).toBe("true");
  expect(r.offCenter, `${at}: 그림이 버튼 가운데`).toBeLessThanOrEqual(1);
  expect(r.shapeCount, `${at}: 칠할 모양이 있다`).toBeGreaterThan(0);
  expect(r.shapeRendering, `${at}: shape-rendering crispEdges`).toEqual(
    r.shapeRendering.map(() => "crispedges"),
  );
  expect(r.fills, `${at}: fill = currentColor`).toEqual(
    r.fills.map(() => r.color),
  );
  expect(r.strokes, `${at}: 선(stroke) 없음`).toEqual(
    r.strokes.map(() => "none"),
  );
  expect(r.bitmap, `${at}: 칸 그림 ${glyph}`).toEqual(GLYPHS[glyph]);
  const shadows = dropShadows(r.filters);
  if (surface === "scene") {
    expect(r.color, `${at}: 장면 위 머리 아이콘은 흰색`).toBe(WHITE);
    expect(
      shadows,
      `${at}: 그림자 drop-shadow(2px 2px 0 var(--ink)) 하나`,
    ).toEqual([{ color: inkOf(r), x: 2, y: 2, blur: 0 }]);
  } else {
    expect(r.color, `${at}: 종이 위 아이콘은 var(--ink)`).toBe(inkOf(r));
    expect(shadows, `${at}: 종이 위에는 그림자 없음`).toEqual([]);
  }
}

/**
 * 인증번호 단계 머리 ←(#290 시안 design/current/otp-header-back-1214.md "머리 ← 부품"). 로그인 시트와 계정 삭제 인증번호 화면이
 * 같은 부품이다("다른 값은 없다"). 두 화면에 이 검사를 똑같이 걸어 모양·크기·위치가 같은지 본다. 색은 면마다 달라(시트 --ink,
 * 테마 바탕 --tx) 보지 않는다.
 * - 그림: PixelIcon back 7×7, viewBox 0 0 7 7, 21×21, fill = currentColor, 선 없음, aria-hidden, 그림자 없음
 * - 누르는 영역: 48×48 이상, 그림이 가운데
 * - 위치: 제목 위 줄, 왼쪽. 버튼을 -12px 당겨 그림 왼쪽이 제목 글 왼쪽(안쪽 여백선)에 선다(48 안 21 그림이면 1.5px 안쪽)
 */
export async function expectOtpHeadBack(
  control: Locator,
  title: Locator,
  where: string,
): Promise<void> {
  const r = await inspectIcon(control);
  expect(r.visibleText, `${where}: 보이는 글 없음`).toBe("");
  expect(r.svgCount, `${where}: 그림은 svg 하나`).toBe(1);
  expect(r.bitmap, `${where}: 칸 그림 back`).toEqual(GLYPHS.back);
  expect(r.viewBox, `${where}: viewBox`).toBe("0 0 7 7");
  expect(
    Math.abs(r.svgW - 21),
    `${where}: 그림 폭 21 (지금 ${r.svgW})`,
  ).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs(r.svgH - 21),
    `${where}: 그림 높이 21 (지금 ${r.svgH})`,
  ).toBeLessThanOrEqual(0.5);
  expect(r.controlW, `${where}: 누르는 폭 48 이상`).toBeGreaterThanOrEqual(
    47.5,
  );
  expect(r.controlH, `${where}: 누르는 높이 48 이상`).toBeGreaterThanOrEqual(
    47.5,
  );
  expect(r.offCenter, `${where}: 그림이 버튼 가운데`).toBeLessThanOrEqual(1);
  expect(r.ariaHidden, `${where}: svg aria-hidden`).toBe("true");
  expect(r.fills, `${where}: fill = currentColor`).toEqual(
    r.fills.map(() => r.color),
  );
  expect(r.strokes, `${where}: 선 없음`).toEqual(r.strokes.map(() => "none"));
  expect(dropShadows(r.filters), `${where}: 그림자 없음`).toEqual([]);
  const svgBox = await control.locator("svg").first().boundingBox();
  const btnBox = await control.boundingBox();
  const titleBox = await title.boundingBox();
  expect(
    svgBox && btnBox && titleBox,
    `${where}: 상자를 잴 수 있다`,
  ).toBeTruthy();
  if (!svgBox || !btnBox || !titleBox) return;
  expect(
    btnBox.y + btnBox.height,
    `${where}: ← 줄은 제목 위`,
  ).toBeLessThanOrEqual(titleBox.y + 1);
  expect(
    Math.abs(svgBox.x - titleBox.x),
    `${where}: 그림 왼쪽(${svgBox.x})이 제목 왼쪽(${titleBox.x})에 선다`,
  ).toBeLessThanOrEqual(2.5);
}
