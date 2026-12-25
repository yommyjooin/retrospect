// 12-22 #691 아지트 인수 테스트의 손잡이: 안내 말풍선 한 번 재생, 쓰기 안내 숨김, 기념품 카드 누름, 엽서 이름 줄과 우표.
// 새 가짜 API를 만들지 않는다: 내 아지트·남의 아지트는 ../azit-bubble/world.ts(→ ../azit-tab/fake-api.ts, ../azit-visit/fake-api.ts)를 쓴다.
// 셀렉터는 역할·접근 가능한 이름·글·계산된 스타일만 쓴다(README "구현이 맞춰야 할 공개 이름"). 구현 코드를 보지 않았다.
import { expect, type Locator, type Page } from "@playwright/test";
import { keepsakeName, NAME_TABLE } from "../azit-tab/helpers";
import { STEP_MS } from "../azit-bubble/copy";
import { expectStays, shownTexts } from "../azit-bubble/world";

// ----- 쓰기 안내 숨김(flows 11 "쓰기 안내 숨김 (12-22 #691)") -----

/** 기기 키 하나. 값은 아무거나(있으면 숨김 있음) */
export const HINT_KEY = "seen:azit-bubble-hint";

/**
 * 페이지보다 먼저, 이 테스트에서 처음 연 문서에서만 쓰기 안내 숨김 키를 적는다(value가 null이면 지운다).
 * ../azit-tab/helpers.ts seedDeviceKeys와 표시가 겹치지 않게 따로 표시한다. 새로고침 뒤에는 다시 하지 않는다.
 */
export async function seedHintKey(
  page: Page,
  value: string | null,
): Promise<void> {
  await page.addInitScript(
    ([k, v]) => {
      try {
        if (sessionStorage.getItem("test:azit-691-hint-seeded") !== null)
          return;
        sessionStorage.setItem("test:azit-691-hint-seeded", "1");
        if (v === null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      } catch {
        // 막힌 저장소
      }
    },
    [HINT_KEY, value] as const,
  );
}

/** 쓰기 안내 숨김 키만 적지 못하게 한다(setItem이 QuotaExceededError). 다른 키는 그대로 적힌다 */
export async function blockHintKeyWrite(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    const descriptor = Object.getOwnPropertyDescriptor(
      Storage.prototype,
      "setItem",
    );
    const original = descriptor?.value as (
      this: Storage,
      key: string,
      value: string,
    ) => void;
    Storage.prototype.setItem = function setItem(
      this: Storage,
      k: string,
      v: string,
    ) {
      if (k === key)
        throw new DOMException("blocked by test", "QuotaExceededError");
      original.call(this, k, v);
    };
  }, HINT_KEY);
}

export const hintValue = (page: Page) =>
  page.evaluate((k) => localStorage.getItem(k), HINT_KEY);

// ----- 기념품 카드 누름(flows 11 "기념품 카드 누름 (12-22 #691)") -----

/** 알림 줄(임시 문구, content-writer) */
export const NOTICE = "방 안에 놓여 있어요";
/** 받은 기념품 카드 단추 이름(임시 문구) */
export const cardName = (name: string) => `${name}, 방에서 보기`;
/** 받은 기념품 카드 단추 */
export const receivedCard = (p: Page, year: number, objectType = "tree") =>
  p.getByRole("button", {
    name: cardName(keepsakeName(year, objectType)),
    exact: true,
  });
/** "…, 방에서 보기" 단추 모두 */
export const anyCard = (p: Page) =>
  p.getByRole("button", { name: /, 방에서 보기$/ });
/** 보이는 알림 줄 */
export const notice = (scope: Page | Locator) =>
  scope.getByText(NOTICE, { exact: true });
/** 알림 줄은 2초(planner 판단 화면 상수) */
export const NOTICE_MS = 2_000;

/** 요소와 그 자손 중 가장 위의 윗변(그림 안 g·path에 건 변형도 잡는다) */
export async function artTop(l: Locator): Promise<number | null> {
  if ((await l.count()) === 0) return null;
  return l.first().evaluate((el) => {
    const all = [el, ...Array.from(el.querySelectorAll("*"))];
    const tops = all
      .map((n) => n.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => r.top);
    return tops.length === 0 ? null : Math.min(...tops);
  });
}

/**
 * 실제 시간 ms 동안, 브라우저가 화면을 그릴 때마다 요소(와 자손) 윗변을 재서 최대 - 최소를 돌려준다.
 * 시험 쪽에서 evaluate를 되풀이하면 느린 러너에서 잰 횟수가 줄어 튐을 놓친다(CI #708). 그래서 브라우저 안에서 잰다.
 * 페이지 시계(page.clock)는 setTimeout·requestAnimationFrame·Date를 가짜로 바꾸고 멈출 수 있다. 그래서 시험이 만든
 * 보이지 않는 짧은 Web Animation(element.animate, 실제 시간인 document.timeline으로 돈다)이 끝날 때마다를 그리기 신호로 쓴다.
 * 앱 CSS의 움직임 줄이기 규칙(animation !important 등)은 element.animate에 닿지 않는다.
 * 이름이 name인 그림(role=img 또는 img)이 없으면 null. 그리기가 3번보다 적으면 잴 수 없었다고 보고 실패한다.
 */
export async function rangeOverFrames(
  page: Page,
  name: string,
  ms: number,
): Promise<number | null> {
  const r = await page.evaluate(
    async ([nm, dur]) => {
      // 누르면 화면이 그림 요소를 새로 그릴 수 있다. 그리기마다 접근 이름(aria-label·alt)으로 다시 찾는다
      const find = () =>
        Array.from(
          document.querySelectorAll<Element>("[aria-label], img[alt]"),
        ).find(
          (e) =>
            (e.getAttribute("aria-label") ?? e.getAttribute("alt")) === nm &&
            (e.getAttribute("role") === "img" || e.tagName === "IMG"),
        ) ?? null;
      const top = () => {
        const el = find();
        if (!el) return NaN;
        const all = [el, ...Array.from(el.querySelectorAll("*"))];
        const tops = all
          .map((n) => n.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.height > 0)
          .map((b) => b.top);
        return tops.length === 0 ? NaN : Math.min(...tops);
      };
      if (!find()) return null;
      const probe = document.createElement("div");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText =
        "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;";
      document.body.appendChild(probe);
      const now = () => Number(document.timeline.currentTime ?? 0);
      const start = now();
      const ys: number[] = [top()];
      let frames = 0;
      // 타임라인이 서 있으면(가짜·멈춤) 그리기 수로 끝낸다: 한 번에 최소 16ms
      while (now() - start < dur && frames * 16 < dur * 4) {
        await probe.animate(
          [{ transform: "translateX(0)" }, { transform: "translateX(1px)" }],
          { duration: 16 },
        ).finished;
        frames += 1;
        ys.push(top());
      }
      probe.remove();
      return { ys };
    },
    [name, ms] as const,
  );
  if (r === null) return null;
  const ys = r.ys.filter((y) => Number.isFinite(y));
  expect(ys.length, "그리기마다 잰 횟수").toBeGreaterThanOrEqual(3);
  return Math.max(...ys) - Math.min(...ys);
}

/** 문서의 스크롤 자리 모두(창 + 스크롤된 요소) */
export async function scrollState(page: Page): Promise<string> {
  return page.evaluate(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("*")).filter(
      (e) => e.scrollTop > 0 || e.scrollLeft > 0,
    );
    return JSON.stringify([
      window.scrollX,
      window.scrollY,
      ...els.map((e) => [e.scrollLeft, e.scrollTop]),
    ]);
  });
}

// ----- 엽서 이름 줄과 우표(flows 11 "기념품 이름 줄과 우표 (12-22 #691)") -----

/** 오브제 시작 번호(flows 11 "우표 색" ②). 트리 0, 케이크 8(화분 4는 object_type 값이 계약에 없어 쓰지 않는다) */
export const POSTAGE_START: Readonly<Record<string, number>> = {
  tree: 0,
  cake: 8,
};

/** 우표 색 번호: 이름 표의 색 칸(0–11 정수)이 있으면 그것, 아니면 (시작 번호 + (해 − 2026)) mod 12(음수면 12를 더함) */
export function postageIndex(year: number, objectType = "tree"): number {
  const row = NAME_TABLE.find(
    (r) => r.objectType === objectType && r.year === year,
  );
  if (
    row &&
    row.postage !== null &&
    Number.isInteger(row.postage) &&
    row.postage >= 0 &&
    row.postage <= 11
  )
    return row.postage;
  const start = POSTAGE_START[objectType];
  if (start === undefined)
    throw new Error(`시작 번호가 없는 오브제 ${objectType}`);
  return (((start + (year - 2026)) % 12) + 12) % 12;
}

/** CSS 변수 색을 계산된 rgb 글로(변수가 없으면 null) */
export async function tokenColor(
  page: Page,
  token: string,
): Promise<string | null> {
  return page.evaluate((t) => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = `var(${t})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue(t)
      .trim();
    return raw === "" ? null : c;
  }, token);
}

export interface StampParts {
  /** 우표 면: 계산된 배경(또는 SVG fill)이 face 색인 요소 상자. 없으면 null */
  face: { x: number; y: number; width: number; height: number } | null;
  /** 면이 aria-hidden 안에 있다 */
  faceHidden: boolean;
  /** 소인: 글이 정확히 해 네 자리인 요소들 */
  postmarks: {
    box: { x: number; y: number; width: number; height: number };
    hidden: boolean;
    fontPx: number;
  }[];
  /** 우표 그림 후보: 면 안의 svg·img·canvas 중 가장 큰 것(면을 품은 것은 뺀다) */
  art: { x: number; y: number; width: number; height: number } | null;
  /** aria-hidden 부분의 글 모두 */
  hiddenText: string;
  /** blur 필터가 걸린 요소들: 상자, 면을 품는지, 소인·이름 줄을 품는지 */
  blurred: {
    box: { x: number; y: number; width: number; height: number };
    holdsFace: boolean;
    holdsText: boolean;
  }[];
}

/** 카드(항목) 안 우표 칸의 부분들. faceRgb는 tokenColor로 얻은 우표 면 색 */
export async function stampParts(
  item: Locator,
  faceRgb: string | null,
  year: number,
  name: string,
): Promise<StampParts> {
  return item.evaluate(
    (root, [rgb, y, nm]) => {
      const box = (e: Element) => {
        const r = e.getBoundingClientRect();
        return { x: r.left, y: r.top, width: r.width, height: r.height };
      };
      const all = [root, ...Array.from(root.querySelectorAll("*"))];
      const hiddenOf = (e: Element) =>
        e.closest('[aria-hidden="true"]') !== null;
      const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
      const faceEl =
        rgb === null
          ? null
          : (all.find((e) => {
              const cs = getComputedStyle(e);
              const r = e.getBoundingClientRect();
              return (
                r.width > 0 &&
                r.height > 0 &&
                (cs.backgroundColor === rgb ||
                  (e instanceof SVGElement && cs.fill === rgb))
              );
            }) ?? null);
      const postmarkEls = all.filter(
        (e) =>
          norm(e.textContent) === String(y) &&
          !Array.from(e.children).some(
            (c) => norm(c.textContent) === String(y),
          ),
      );
      const nameEls = all.filter((e) => norm(e.textContent) === nm);
      let art: { x: number; y: number; width: number; height: number } | null =
        null;
      if (faceEl) {
        const f = faceEl.getBoundingClientRect();
        const cands = all.filter(
          (e) =>
            ["svg", "img", "canvas"].includes(e.tagName.toLowerCase()) &&
            !e.contains(faceEl) &&
            !postmarkEls.some((p) => e.contains(p) || p.contains(e)),
        );
        let best = 0;
        for (const c of cands) {
          const r = c.getBoundingClientRect();
          const inside =
            r.left >= f.left - 1 &&
            r.top >= f.top - 1 &&
            r.right <= f.right + 1 &&
            r.bottom <= f.bottom + 1;
          if (!inside || r.width * r.height <= best) continue;
          best = r.width * r.height;
          art = box(c);
        }
      }
      const hiddenRoots = all.filter(
        (e) => e.getAttribute("aria-hidden") === "true",
      );
      const hiddenText = norm(
        hiddenRoots
          .filter((e) => !hiddenRoots.some((o) => o !== e && o.contains(e)))
          .map((e) => e.textContent)
          .join(" "),
      );
      const blurred = all
        .filter((e) => getComputedStyle(e).filter.includes("blur"))
        .map((e) => ({
          box: box(e),
          holdsFace: faceEl !== null && e.contains(faceEl),
          holdsText: [...postmarkEls, ...nameEls].some((t) => e.contains(t)),
        }));
      return {
        face: faceEl ? box(faceEl) : null,
        faceHidden: faceEl ? hiddenOf(faceEl) : false,
        postmarks: postmarkEls.map((e) => ({
          box: box(e),
          hidden: hiddenOf(e),
          fontPx: parseFloat(getComputedStyle(e).fontSize),
        })),
        art,
        hiddenText,
        blurred,
      };
    },
    [faceRgb, year, name] as const,
  );
}

/**
 * 화면 읽기가 읽는 글의 근사(그 요소 안): aria-hidden·display none·visibility hidden 밖에서, aria-label이 있는 요소는 그 이름만 읽고
 * 안을 읽지 않는다. 그 밖은 글 마디를 문서 차례로 잇는다(../azit-bubble/world.ts spokenText를 요소 하나로 좁힌 것)
 */
export async function spokenIn(l: Locator): Promise<string> {
  return l.evaluate((root) => {
    const parts: string[] = [];
    const visit = (n: Node) => {
      if (n.nodeType === Node.TEXT_NODE) {
        const t = (n.textContent ?? "").trim();
        if (t) parts.push(t);
        return;
      }
      if (!(n instanceof Element)) return;
      if (["SCRIPT", "STYLE", "TEMPLATE"].includes(n.tagName)) return;
      if (n.getAttribute("aria-hidden") === "true") return;
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden") return;
      const label = n.getAttribute("aria-label");
      if (label !== null && label.trim() !== "") {
        parts.push(label.trim());
        return;
      }
      for (const c of Array.from(n.childNodes)) visit(c);
    };
    visit(root);
    return parts.join(" ");
  });
}

// ----- 말풍선 글 가운데 정렬(flows 11 "말풍선(내 아지트)" 글 정렬) -----

/**
 * 보이는 말풍선 글이 몸통 안 가로·세로 가운데인지. 몸통 = 글을 품은 가장 가까운 조상 중 배경(투명 아님) 또는 테두리가 있는 것.
 * 줄마다 가로 가운데 차이, 줄 묶음의 세로 가운데 차이가 tol(px) 안이면 'ok'
 */
export async function centerProblem(
  page: Page,
  text: string,
  tol = 2.5,
): Promise<string> {
  // 글꼴이 늦게 바뀌면(WebKit) 글 자리가 한 프레임 옮겨 간다. 글꼴 준비를 기다리고, 150ms 사이로 두 번 잰 자리가 같을 때 잰다
  // (azit-bubble/buttons.e2e.ts settledBoxOf와 같은 방식). 화면이 말풍선을 늦게 보이게 해서 감출 일이 아니다.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  let [shown] = await shownTexts(page, [text]);
  if (!shown) return `"${text}"가 보이지 않는다`;
  for (let i = 0; ; i += 1) {
    await page.waitForTimeout(150);
    const [now] = await shownTexts(page, [text]);
    if (!now) return `"${text}"가 보이지 않는다`;
    const still =
      Math.abs(now.box.x - shown.box.x) < 0.5 &&
      Math.abs(now.box.y - shown.box.y) < 0.5;
    shown = now;
    if (still) break;
    if (i >= 20) return `"${text}" 자리가 3초 안에 멈추지 않는다`;
  }
  return page.evaluate(
    ([t, tl, sx, sy]) => {
      const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
      const els = Array.from(
        document.querySelectorAll<HTMLElement>("body *"),
      ).filter(
        (el) =>
          norm(el.textContent) === t &&
          !Array.from(el.children).some((c) => norm(c.textContent) === t),
      );
      const el = els.find((e) => {
        const r = e.getBoundingClientRect();
        return Math.abs(r.left - sx) < 1 && Math.abs(r.top - sy) < 1;
      });
      if (!el) return "보이는 글 요소를 다시 찾지 못했다";
      let body: HTMLElement | null = el;
      const painted = (e: HTMLElement) => {
        const cs = getComputedStyle(e);
        const bg = cs.backgroundColor;
        const alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(bg);
        const hasBg =
          bg !== "transparent" && !(alpha && Number(alpha[1]) === 0);
        const hasBorder =
          parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none";
        return hasBg || hasBorder;
      };
      while (body && !painted(body)) body = body.parentElement;
      if (!body || body === document.body)
        return "말풍선 몸통(배경·테두리가 있는 조상)이 없다";
      const b = body.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = Array.from(range.getClientRects()).filter(
        (r) => r.width > 0 && r.height > 0,
      );
      if (lines.length === 0) return "글 줄 상자가 없다";
      const out: string[] = [];
      const bx = b.left + b.width / 2;
      for (const [i, r] of lines.entries()) {
        const d = r.left + r.width / 2 - bx;
        if (Math.abs(d) > tl)
          out.push(`${i + 1}째 줄 가로 가운데 차이 ${d.toFixed(1)}px`);
      }
      const top = Math.min(...lines.map((r) => r.top));
      const bottom = Math.max(...lines.map((r) => r.bottom));
      const dy = (top + bottom) / 2 - (b.top + b.height / 2);
      if (Math.abs(dy) > tl) out.push(`세로 가운데 차이 ${dy.toFixed(1)}px`);
      return out.length === 0 ? "ok" : out.join(", ");
    },
    [text, tol, shown.box.x, shown.box.y] as const,
  );
}

// ----- 도구 알약(system.md 5-1, flows 11 "말풍선 단추 자리" 크기 줄) -----

/** 단추 안(자신 포함)에서 배경 또는 테두리가 보이는 요소 중 가장 넓은 것의 높이(보이는 면). 없으면 null */
export async function visibleFaceHeight(
  button: Locator,
): Promise<number | null> {
  return button.evaluate((btn) => {
    const painted = (e: Element) => {
      const cs = getComputedStyle(e);
      const bg = cs.backgroundColor;
      const alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(bg);
      const hasBg = bg !== "transparent" && !(alpha && Number(alpha[1]) === 0);
      const hasBorder =
        parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none";
      return hasBg || hasBorder;
    };
    let best: DOMRect | null = null;
    for (const e of [btn, ...Array.from(btn.querySelectorAll("*"))]) {
      if (e instanceof SVGElement && e !== btn) continue;
      if (!painted(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (!best || r.width * r.height > best.width * best.height) best = r;
    }
    return best ? best.height : null;
  });
}

/** 단추와 그 자손(::before·::after 포함)의 그림자(box-shadow·drop-shadow) */
export async function shadowsIn(button: Locator): Promise<string[]> {
  return button.evaluate((btn) => {
    const out: string[] = [];
    for (const e of [btn, ...Array.from(btn.querySelectorAll("*"))]) {
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(e, pseudo);
        if (cs.boxShadow && cs.boxShadow !== "none")
          out.push(`${e.tagName}${pseudo ?? ""} box-shadow ${cs.boxShadow}`);
        if (cs.filter.includes("drop-shadow"))
          out.push(`${e.tagName}${pseudo ?? ""} filter ${cs.filter}`);
      }
    }
    return out;
  });
}

// ----- 시간 -----

export const sleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));

/** 테스트 쪽 실제 시각이 at(Date.now() 값)이 될 때까지 */
export async function waitRealUntil(at: number): Promise<void> {
  const d = at - Date.now();
  if (d > 0) await sleep(d);
}

export interface Snapshot {
  /** 잰 동안 보인 글(바뀌었으면 여럿) */
  texts: string[];
  /** 처음 잰 상자 */
  x: number;
  y: number;
  /** 잰 동안 세로 자리의 최대 - 최소 */
  range: number;
}

/** 실제 시간 ms 동안 보이는 말풍선 글과 자리를 잰다 */
export async function snapshot(
  page: Page,
  cands: readonly string[],
  ms = 400,
): Promise<Snapshot> {
  const texts = new Set<string>();
  const ys: number[] = [];
  let first: { x: number; y: number } | null = null;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const shown = await shownTexts(page, cands);
    for (const s of shown) texts.add(s.text);
    const one = shown[0];
    if (one) {
      ys.push(one.box.y);
      if (!first) first = { x: one.box.x, y: one.box.y };
    }
    await sleep(40);
  }
  return {
    texts: [...texts].sort(),
    x: first?.x ?? Number.NaN,
    y: first?.y ?? Number.NaN,
    range: ys.length === 0 ? Number.NaN : Math.max(...ys) - Math.min(...ys),
  };
}

/**
 * 멈춘 페이지 시계를 4초씩 `steps`번 넘기며, 넘길 때마다 같은 글이 서 있는지 본다.
 * 두 글이 4초마다 끝없이 돌면 8초 뒤에는 다시 첫 글이다. 한 번에 8초를 넘기면 도는 것을 놓치므로 한 칸씩 본다.
 * 처음 한 칸은 0.4초를 더 넘긴다(첫 4초 타이머와 시계를 멈춘 때의 차이).
 */
export async function staysEachStep(
  page: Page,
  cands: readonly string[],
  expected: string | null,
  why: string,
  steps = 2,
): Promise<void> {
  for (let i = 1; i <= steps; i += 1) {
    await page.clock.runFor(i === 1 ? STEP_MS + 400 : STEP_MS);
    await expectStays(page, cands, expected, `${why} ${i * 4}초 뒤`, 300);
  }
}

/**
 * 글이 처음 "보이게 된" 때를 페이지 시계(Date.now)로 적어 둔다. 브라우저 안에서 도는 함수다(watchAppearance·watchAppearanceFromStart).
 * 보임 조건은 shownTexts(azit-bubble/world.ts)와 같다: 상자 8px 이상, 창 안, 조상에 visibility hidden·display none 없음,
 * 조상까지 곱한 opacity 0.5 이상, 가운데 점을 그 글이 맞음. DOM에 들어온 때가 아니다(숨겼다가 보이면 보인 때).
 * opacity transition은 DOM 바뀜이 없어 MutationObserver로 못 잡는다. 그래서 그리기마다 본다.
 * 그리기 신호는 시험이 만든 16ms element.animate의 끝이다(실제 시간 document.timeline: page.clock이 rAF를 가짜로 바꿔도 돈다).
 * 시험 쪽에서 보임을 늦게 알아채도(느린 러너) 기준점은 브라우저가 적은 그때다(CI #708, QA 4차).
 */
function appearanceWatcher(t: string): void {
  const w = window as unknown as Record<string, number | undefined>;
  const key = `__test691_appear_${t}`;
  w[key] = undefined;
  const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
  const visible = () => {
    const els = Array.from(
      document.querySelectorAll<HTMLElement>("body *"),
    ).filter(
      (el) =>
        norm(el.textContent) === t &&
        !Array.from(el.children).some((c) => norm(c.textContent) === t),
    );
    return els.some((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return false;
      if (
        r.bottom <= 0 ||
        r.right <= 0 ||
        r.top >= innerHeight ||
        r.left >= innerWidth
      )
        return false;
      let opacity = 1;
      for (let n: HTMLElement | null = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.visibility === "hidden" || cs.display === "none") return false;
        opacity *= Number(cs.opacity);
      }
      if (opacity < 0.5) return false;
      const touched = [
        el,
        ...Array.from(el.querySelectorAll<HTMLElement>("*")),
      ];
      const saved = touched.map((n) => n.style.pointerEvents);
      for (const n of touched) n.style.pointerEvents = "auto";
      const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const hit = document.elementFromPoint(x, y);
      touched.forEach((n, i) => (n.style.pointerEvents = saved[i] ?? ""));
      return hit !== null && (hit === el || el.contains(hit));
    });
  };
  const begin = () => {
    if (visible()) {
      w[key] = Date.now();
      return;
    }
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText =
      "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;";
    document.body.appendChild(probe);
    const now = () => Number(document.timeline.currentTime ?? 0);
    const start = now();
    void (async () => {
      // 30초(실제 시간)까지 그리기마다 본다
      for (
        let frames = 0;
        now() - start < 30_000 && frames < 30_000 / 4;
        frames += 1
      ) {
        await probe.animate(
          [{ transform: "translateX(0)" }, { transform: "translateX(1px)" }],
          { duration: 16 },
        ).finished;
        if (visible()) {
          w[key] = Date.now();
          break;
        }
      }
      probe.remove();
    })();
  };
  // 페이지보다 먼저 돌 때(addInitScript)는 body가 아직 없다
  if (document.body) begin();
  else document.addEventListener("DOMContentLoaded", begin, { once: true });
}

/** 지금 열린 문서에서 글이 보이게 된 때를 적기 시작한다. 나타나기 전에 부른다(명세 "0초 = 나타난 때" = 보인 때) */
export async function watchAppearance(page: Page, text: string): Promise<void> {
  await page.evaluate(appearanceWatcher, text);
}

/**
 * 페이지를 열기 전에 부른다. 이 페이지가 여는 문서마다 처음부터 글이 보이게 된 때를 적는다.
 * 시험이 첫 글을 본 뒤 시계를 멈추기까지의 실제 시간(느린 러너에서 0.4초를 넘었다, PR #720 CI WebKit)에 기대지 않고,
 * 나타난 때부터 가짜 시계로 잰다(runFromAppearance).
 */
export async function watchAppearanceFromStart(
  page: Page,
  text: string,
): Promise<void> {
  await page.addInitScript(appearanceWatcher, text);
}

/** watchAppearance가 적은 때부터 지금(페이지 시계)까지 ms. 아직 나타나지 않았으면 null */
export async function sinceAppearance(
  page: Page,
  text: string,
): Promise<number | null> {
  return page.evaluate((t) => {
    const at = (window as unknown as Record<string, number | undefined>)[
      `__test691_appear_${t}`
    ];
    return at === undefined ? null : Date.now() - at;
  }, text);
}

/**
 * 시계를 멈춘 뒤 부른다. 페이지 시계를 글이 나타난 때부터 at ms인 자리까지 넘긴다.
 * 멈추기 전에 이미 at을 지났으면(시험이 너무 늦게 멈춤) 판정할 수 없어 실패한다.
 */
export async function runFromAppearance(
  page: Page,
  text: string,
  at: number,
): Promise<void> {
  await expect
    .poll(() => sinceAppearance(page, text), {
      message: `"${text}"가 보인 때를 브라우저가 적었다`,
    })
    .not.toBeNull();
  const since = await sinceAppearance(page, text);
  if (since === null) throw new Error("나타난 때를 적지 못했다");
  expect(since, `시계를 멈춘 때가 나타난 뒤 ${at}ms 안`).toBeLessThan(at);
  await page.clock.runFor(at - since);
}
