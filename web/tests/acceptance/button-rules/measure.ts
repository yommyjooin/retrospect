// 12-22 대표 버튼·그림자·시트 규칙(#691 조각 A)을 화면에서 재는 잣대. 명세: docs/design/system.md 3절 "모양: 모서리, 테두리, 그림자",
// 5-1 "버튼 단계", 6절 "시트", 6-0 "⋯ 메뉴". 구현의 클래스·토큰 이름은 보지 않는다. 화면에 그려진 값(computed style, 상자)만 잰다.
// 면(종이 / 장면·테마 바탕)은 단추 밖 조상 중 처음 만나는 불투명한 바탕색의 밝기로 가른다(README "면 판정").
import { expect, type Locator, type Page } from "@playwright/test";

/** 시험이 누르는 것으로 보는 요소(README "누르는 것"). input은 뺀다 */
export const PRESSABLE =
  "button, a[href], [role=button], [role=link], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=menuitem], [role=option]";
/** 눌림 2px의 허용 오차 */
export const PRESS_TOL = 0.6;

export type Surface = "paper" | "dark";

export interface Face {
  bg: string;
  borderTop: number;
  top: number;
  height: number;
  width: number;
}

export interface Control {
  /** 문서 안 차례(같은 화면에서 다시 찾을 때 쓴다) */
  index: number;
  /** 사람이 읽는 이름(태그·역할 + 접근 이름 근사) */
  name: string;
  /** 접근 이름 근사(aria-label, 아니면 글) */
  label: string;
  /** disabled 또는 aria-disabled="true" */
  disabled: boolean;
  /** 자기·::before·::after·안쪽(다른 누르는 것 밖)에서 찾은 그림자 */
  shadows: string[];
  /** 그림자 중 3절 두 단계(없음, `0 2px 0 #141414`)가 아닌 것 */
  badShadows: string[];
  /** 보이는 면(테두리나 불투명 바탕을 그린 요소: 자기, 또는 단추를 거의 덮는 안쪽 요소). 없으면 null(글자·아이콘만) */
  face: Face | null;
  /** 강조 버튼: 면 바탕이 `--cta`(5-2 #F5C842 / #FF8A1F) */
  strong: boolean;
  surface: Surface;
  /** 면을 정한 바탕색(실패 글에 쓴다) */
  surfaceBg: string;
  /** role="dialog"·"alertdialog"(시트·창) 안 */
  inDialog: boolean;
  /** 가운데 점을 누르면 이 요소가 받는다(덮이지 않았다) */
  hitAtCenter: boolean;
  /** 공개 후 마당의 우체통 단추(`data-yard-letter`, #871) */
  mailbox: boolean;
}

interface Probe {
  collect(): Control[];
  faceNow(
    index: number,
  ): { top: number; shadows: string[]; x: number; y: number } | null;
  floatBox(el: Element): { box: string; shadows: string[] };
  isTwoPx(one: string): boolean;
}

/**
 * 브라우저 안 잣대를 window.__brProbe에 둔다(화면을 옮기면 다시 둔다). 값:
 * - 3절 `--shadow` = `0 2px 0 var(--ink)`, `--ink` #141414(1-4). 5-2 `--cta` #F5C842(초록 테마), #FF8A1F(남색 테마).
 * - 면: 바탕 상대 휘도 0.35 이상 = 종이, 미만 = 장면·테마 바탕.
 */
async function ensureProbe(page: Page): Promise<void> {
  await page.evaluate((sel) => {
    const w = window as unknown as { __brProbe?: unknown };
    if (w.__brProbe) return;
    const INK = [20, 20, 20];
    const CTA = [
      [245, 200, 66],
      [255, 138, 31],
    ];
    const rgba = (c: string): [number, number, number, number] | null => {
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m || m[1] === undefined) return null;
      const p = m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
      return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 1];
    };
    const opaque = (c: string) => (rgba(c)?.[3] ?? 0) >= 0.5;
    const near = (a: number[], b: number[]) =>
      Math.abs((a[0] ?? 0) - (b[0] ?? 0)) <= 3 &&
      Math.abs((a[1] ?? 0) - (b[1] ?? 0)) <= 3 &&
      Math.abs((a[2] ?? 0) - (b[2] ?? 0)) <= 3;
    const lum = (c: number[]) => {
      const ch = c.slice(0, 3).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return (
        0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0)
      );
    };
    const splitTop = (s: string) =>
      s.split(/,(?![^(]*\))/).map((x) => x.trim());
    const lengths = (s: string) =>
      s
        .replace(/rgba?\([^)]*\)/g, " ")
        .match(/-?[\d.]+px/g)
        ?.map((x) => parseFloat(x)) ?? [];
    const isTwoPx = (one: string) => {
      if (/inset/.test(one)) return false;
      const col = rgba(one);
      if (!col || !near(col, INK) || col[3] < 0.99) return false;
      const l = lengths(one);
      return (
        l.length >= 3 &&
        l[0] === 0 &&
        l[1] === 2 &&
        l[2] === 0 &&
        (l[3] ?? 0) === 0
      );
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      return el.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      });
    };
    const controls = () =>
      Array.from(document.querySelectorAll(sel)).filter(
        (el) => !(el instanceof HTMLInputElement),
      );
    const ownTree = (root: Element): Element[] => {
      const out: Element[] = [root];
      const walk = (n: Element, depth: number) => {
        if (depth > 6) return;
        for (const c of Array.from(n.children)) {
          if (c.matches(sel)) continue;
          out.push(c);
          walk(c, depth + 1);
        }
      };
      walk(root, 0);
      return out;
    };
    /** "box-shadow …" / "drop-shadow …" 한 개씩 */
    /**
     * 떨어지는 그림자가 아닌 고리: 가로·세로 오프셋 0, 번짐 0(퍼짐만). 3절 단계는 모두 아래로 떨어지는 값(`0 2px 0`, 끌 때 `0 8px 0`)이라
     * 퍼짐만 있는 box-shadow는 테두리 고리로 보고 그림자로 세지 않는다(예: 읽기 시트 접힌 줄의 "나" 금 칸 고리,
     * flows/07-after-reveal.md "내 얼굴 | 금 칸 고리(칸 2px)"). README "규칙 밖"
     */
    const isRing = (one: string) => {
      const l = lengths(one);
      return l[0] === 0 && l[1] === 0 && (l[2] ?? 0) === 0;
    };
    const shadowsOf = (el: Element): string[] => {
      const found: string[] = [];
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        if (pseudo && (cs.content === "none" || cs.content === "normal"))
          continue;
        if (cs.display === "none") continue;
        if (cs.boxShadow && cs.boxShadow !== "none")
          for (const one of splitTop(cs.boxShadow))
            if (!isRing(one)) found.push(`box-shadow ${one}`);
        const re = /drop-shadow\(((?:[^()]|\([^()]*\))*)\)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(cs.filter)) !== null)
          found.push(`drop-shadow ${m[1] ?? ""}`);
      }
      return found;
    };
    const drawsFace = (el: Element) => {
      const cs = getComputedStyle(el);
      const bw = parseFloat(cs.borderTopWidth) || 0;
      return (
        (bw >= 1 &&
          cs.borderTopStyle !== "none" &&
          opaque(cs.borderTopColor)) ||
        opaque(cs.backgroundColor)
      );
    };
    /** 보이는 면: 자기, 아니면 단추 상자를 거의 덮는 안쪽 요소(보이는 36 / 누르는 48 알약의 span). 줄 안 작은 칩은 면이 아니다 */
    const faceOf = (el: Element, tree: Element[]) => {
      const own = el.getBoundingClientRect();
      return tree.find((n) => {
        if (!drawsFace(n)) return false;
        if (n === el) return true;
        const r = n.getBoundingClientRect();
        return (
          r.height >= 16 &&
          r.width >= own.width * 0.7 &&
          r.height >= own.height * 0.6
        );
      });
    };
    const shadowsIn = (tree: Element[]) => {
      // 면 없는 단추(아이콘·글자)의 drop-shadow는 글리프 그림자로 보고 세지 않는다(README "모호한 점"). box-shadow는 센다
      const faceless = !tree.some(drawsFace);
      return tree
        .flatMap(shadowsOf)
        .filter((s) => !(faceless && s.startsWith("drop-shadow ")));
    };
    const probe: Probe = {
      collect: () => {
        const out: Control[] = [];
        controls().forEach((el, index) => {
          if (!visible(el)) return;
          const tree = ownTree(el);
          const shadows = shadowsIn(tree);
          const badShadows = shadows.filter(
            (s) => !isTwoPx(s.replace(/^(box|drop)-shadow /, "")),
          );
          const f = faceOf(el, tree);
          let face: Face | null = null;
          let strong = false;
          if (f) {
            const cs = getComputedStyle(f);
            const r = f.getBoundingClientRect();
            face = {
              bg: cs.backgroundColor,
              borderTop: parseFloat(cs.borderTopWidth) || 0,
              top: r.top,
              height: r.height,
              width: r.width,
            };
            const bg = rgba(cs.backgroundColor);
            strong =
              bg !== null && bg[3] >= 0.99 && CTA.some((c) => near(bg, c));
          }
          let surfaceBg = "";
          for (let n = el.parentElement; n; n = n.parentElement) {
            const c = getComputedStyle(n).backgroundColor;
            if (opaque(c)) {
              surfaceBg = c;
              break;
            }
          }
          if (!surfaceBg)
            surfaceBg = getComputedStyle(
              document.documentElement,
            ).backgroundColor;
          const sc = rgba(surfaceBg);
          const surface: Surface =
            sc !== null && sc[3] >= 0.5 && lum(sc) >= 0.35 ? "paper" : "dark";
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const inView =
            cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight;
          const hit = inView ? document.elementFromPoint(cx, cy) : null;
          const role = el.getAttribute("role");
          const label =
            el.getAttribute("aria-label") ??
            (el.textContent ?? "").replace(/\s+/g, " ").trim();
          out.push({
            index,
            name: `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ""} "${label.slice(0, 40)}"`,
            label,
            disabled:
              el.matches(":disabled") ||
              el.getAttribute("aria-disabled") === "true",
            shadows,
            badShadows,
            face,
            strong,
            surface,
            surfaceBg,
            inDialog: el.closest("[role=dialog], [role=alertdialog]") !== null,
            hitAtCenter: hit !== null && (el === hit || el.contains(hit)),
            mailbox: el.matches("[data-yard-letter]"),
          });
        });
        return out;
      },
      faceNow: (index: number) => {
        const el = controls()[index];
        if (!el) return null;
        const tree = ownTree(el);
        const f = faceOf(el, tree) ?? el;
        const r = el.getBoundingClientRect();
        return {
          top: f.getBoundingClientRect().top,
          shadows: shadowsIn(tree),
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
        };
      },
      floatBox: (start: Element) => {
        for (
          let n: Element | null = start, i = 0;
          n && i <= 5;
          i += 1, n = n.parentElement
        ) {
          const cs = getComputedStyle(n);
          if (!opaque(cs.backgroundColor)) continue;
          return {
            box: `${n.tagName.toLowerCase()} ${cs.backgroundColor}`,
            shadows: shadowsOf(n),
          };
        }
        return { box: "불투명 상자를 찾지 못함", shadows: [] };
      },
      isTwoPx,
    };
    w.__brProbe = probe;
  }, PRESSABLE);
}

export async function collectControls(page: Page): Promise<Control[]> {
  await ensureProbe(page);
  return page.evaluate(() =>
    (window as unknown as { __brProbe: Probe }).__brProbe.collect(),
  );
}

/** 화면이 멈출 때까지(누르는 것의 그림자·면 자리가 두 번 연속 같을 때까지) 모은다 */
export async function settledControls(page: Page): Promise<Control[]> {
  // 손가락이 머문 자리의 :hover가 섞이지 않게 왼쪽 위 끝으로 뺀다
  await page.mouse.move(0, 0);
  let prev = "";
  let last: Control[] = [];
  await expect
    .poll(
      async () => {
        last = await collectControls(page);
        const key = JSON.stringify(
          last.map((c) => [c.name, c.shadows, c.face?.top, c.surface]),
        );
        const same = key === prev;
        prev = key;
        return same;
      },
      { timeout: 8_000, intervals: [150, 250, 400] },
    )
    .toBe(true);
  return last;
}

const list = (xs: string[]) =>
  xs.length ? `\n  - ${xs.join("\n  - ")}` : " 없음";

/** 3절: 그림자는 두 단계뿐이다(없음, 또는 `0 2px 0 var(--ink)`) */
export function twoStepViolations(cs: Control[]): string[] {
  return cs
    .filter((c) => c.badShadows.length > 0)
    .map((c) => `${c.name}: ${c.badShadows.join(" / ")}`);
}

/** 알약·칩(보이는 36 이하): 5-1 "머리 알약 … 그림자 없음", 3절 표 "칩·세그먼트 … 도구 알약 없음". 면 높이 40 이하 */
const isPill = (c: Control) => c.face !== null && c.face.height <= 40;

/**
 * 3절 "버튼 그림자는 면이 정한다": 장면·테마 바탕 위 강조 버튼만 `--shadow` 하나.
 * 그 밖(종이 위 강조 버튼, 보조 버튼, 카드, 칩, 세그먼트, 알약, 아이콘)은 그림자 없음.
 */
export function surfaceViolations(cs: Control[]): string[] {
  const out: string[] = [];
  for (const c of cs) {
    const wantsShadow = c.strong && c.surface === "dark" && !isPill(c);
    if (wantsShadow) {
      if (c.shadows.length !== 1)
        out.push(
          `${c.name}: 장면·테마 바탕(${c.surfaceBg}) 위 강조 버튼인데 그림자가 ${c.shadows.length}개${list(c.shadows)}`,
        );
    } else if (c.shadows.length > 0) {
      const what = c.strong
        ? isPill(c)
          ? "알약·칩(보이는 높이 40 이하)"
          : `종이(${c.surfaceBg}) 위 강조 버튼`
        : c.face
          ? `강조가 아닌 것(보조 버튼·카드·칩 등, 면 ${c.surface})`
          : "면 없는 단추";
      out.push(`${c.name}: ${what}인데 그림자${list(c.shadows)}`);
    }
  }
  return out;
}

export function expectNone(violations: string[], what: string): void {
  expect(violations, `${what}${list(violations)}`).toEqual([]);
}

/** 빈 화면을 통과시키지 않게: 누르는 것을 하나 이상 찾았다 */
export function expectSome(cs: Control[], what: string): void {
  expect(cs.length, `${what}: 누르는 것을 하나도 찾지 못했다`).toBeGreaterThan(
    0,
  );
}

/** 누를 것: 1.5px 이상 테두리 면이 있고 덮이지 않은 것. 같은 모양(면 바탕·테두리·높이·면·그림자 수)은 하나만 */
export function pressTargets(cs: Control[]): Control[] {
  const seen = new Set<string>();
  const out: Control[] = [];
  for (const c of cs) {
    if (!c.face || c.face.borderTop < 1.5 || !c.hitAtCenter || c.disabled)
      continue;
    const key = `${c.face.bg}|${c.face.borderTop}|${Math.round(c.face.height)}|${c.surface}|${c.shadows.length}|${c.strong}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

async function faceNow(page: Page, index: number) {
  await ensureProbe(page);
  return page.evaluate(
    (i) => (window as unknown as { __brProbe: Probe }).__brProbe.faceNow(i),
    index,
  );
}

/**
 * 3절 "누르면 2px 내려앉고 그림자는 0": 가운데를 눌러 둔 채(손을 떼기 전) 면 위끝이 2px 내려가고 그림자가 하나도 없는지 본다.
 * 누름이 동작을 일으키지 않게 이 동안 click을 창 맨 앞(capture)에서 막는다. 누른 뒤 주소·열린 창 수가 바뀌면 시험 결함으로 멈춘다.
 */
export async function pressViolations(
  page: Page,
  targets: Control[],
): Promise<string[]> {
  const out: string[] = [];
  const state = () =>
    page.evaluate(
      () =>
        `${location.pathname}${location.search}|${document.querySelectorAll("[role=dialog]").length}`,
    );
  const before = await state();
  for (const c of targets) {
    const rest = await faceNow(page, c.index);
    if (!rest) {
      out.push(`${c.name}: 다시 찾지 못함`);
      continue;
    }
    await page.evaluate(() => {
      const stop = (e: Event) => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      (window as unknown as { __brStop?: (e: Event) => void }).__brStop = stop;
      window.addEventListener("click", stop, { capture: true });
    });
    await page.mouse.move(rest.x, rest.y);
    await page.mouse.down();
    let dy = NaN;
    let shadows: string[] = [];
    try {
      await expect
        .poll(
          async () => {
            const now = await faceNow(page, c.index);
            dy = (now?.top ?? NaN) - rest.top;
            shadows = now?.shadows ?? [];
            return Math.abs(dy - 2) <= PRESS_TOL && shadows.length === 0;
          },
          { timeout: 1_500, intervals: [50, 100, 150] },
        )
        .toBe(true);
    } catch {
      out.push(
        `${c.name}: 누르는 동안 ${dy.toFixed(2)}px 내려감(기준 2), 그림자${list(shadows)}`,
      );
    }
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await page.evaluate(() => {
      const w = window as unknown as { __brStop?: (e: Event) => void };
      if (w.__brStop)
        window.removeEventListener("click", w.__brStop, { capture: true });
    });
    const after = await state();
    if (after !== before)
      throw new Error(
        `누름 시험이 화면을 바꿨다(${c.name}): ${before} → ${after}. 시험 결함이다`,
      );
  }
  return out;
}

/**
 * 3절 (a) 떠 있는 것(⋯ 메뉴, 확인창, 팝오버, 토스트, 말풍선, 넘겨보기 종이)의 그림자는 `--shadow` 하나.
 * 상자 = target 자기 또는 가까운 조상 5단계 중 처음 불투명 바탕인 요소.
 */
export async function expectFloatingShadow(
  target: Locator,
  what: string,
): Promise<void> {
  await expect(target).toBeVisible();
  const page = target.page();
  let last = { box: "", shadows: [] as string[] };
  let ok = false;
  try {
    await expect
      .poll(
        async () => {
          await ensureProbe(page);
          const r = await target.evaluate((el) => {
            const p = (window as unknown as { __brProbe: Probe }).__brProbe;
            const b = p.floatBox(el);
            const one = (b.shadows[0] ?? "").replace(/^(box|drop)-shadow /, "");
            return { ...b, ok: b.shadows.length === 1 && p.isTwoPx(one) };
          });
          last = { box: r.box, shadows: r.shadows };
          return r.ok;
        },
        { timeout: 3_000 },
      )
      .toBe(true);
    ok = true;
  } catch {
    // ok는 false 그대로. 아래 expect가 잰 값을 적어 실패한다
  }
  expect(
    ok,
    `${what}: 떠 있는 상자의 그림자는 0 2px 0 #141414 하나여야 한다. 상자 ${last.box}, 그림자${list(last.shadows)}`,
  ).toBe(true);
}

/**
 * 공개 후 마당의 우체통(#871)이 가질 수 있는 접근 이름 셋. 우체통은 그림이고 그 말은 말풍선이라 버튼의 면이 아니다
 * (PM 판단 2027-01-02, system.md 3절 그림자 표 (a)). 이름이 이 셋과 꼭 같고 우체통 표시가 있는 단추만 뺀다.
 * 읽기 시트에도 "공개일 질문"인 누르는 것이 있어 이름만으로는 빼지 않는다.
 * 말의 그림자는 floating.e2e.ts, 48px과 눌린 모양은 ../yard-letter가 본다
 */
const MAILBOX_LABELS: readonly string[] = [
  "공개일 질문",
  "새 질문이 있어요. 공개일 질문 열어보기",
  "공개일 질문. 내 답 보기",
];

/**
 * 장면 안 그림(얼굴 장식 구슬 등)은 3절 규칙 밖이다(시안 `design/explorations/1222-buttons/rules.md` 3-1 "그림이라 규칙 밖").
 * 화면 표가 그 화면의 그림 단추 이름을 정규식으로 준다(README "장면 안 그림").
 */
export function withoutDrawings(
  cs: Control[],
  drawings: RegExp | undefined,
): Control[] {
  const buttons = cs.filter(
    (c) => !(c.mailbox && MAILBOX_LABELS.includes(c.label)),
  );
  return drawings ? buttons.filter((c) => !drawings.test(c.label)) : buttons;
}
