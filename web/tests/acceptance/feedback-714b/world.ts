// #714 1b 묶음 인수 테스트 손잡이. 구현 코드를 보지 않고 쓴다(README "테스트 방식과 가정").
// - 목록 캐시(R4) 세계: 다이어리 가짜 API(../diary/fake-api.ts)에 계정 A·B 바꾸기(../diary/accounts.ts)를 붙이고,
//   시즌 탭 GET /seasons와 내 아지트 GET /me/azit을 계정마다 계약 모양으로 더한다. 세 목록은 테스트가 바꿀 수 있다(서버 값 바뀜).
// - 붙잡기: 응답은 요청이 온 때(그 계정)로 만들고, 테스트가 문을 열 때까지 보내지 않는다(../diary/late-response.e2e.ts와 같은 방식).
// - 프레임 감시: 페이지 안에서 requestAnimationFrame마다(그리고 DOM이 바뀔 때마다) 지금 주소, 보이는 글에 든 표시 글,
//   불러오기 점 묶음 수, 화면 읽기 "불러오는 중"을 적는다. "한 프레임도"는 이 기록으로 본다. 시간으로 기다리지 않는다.
import { expect, type Locator, type Page } from "@playwright/test";
import {
  installApi as installDiary,
  type Call,
  type FakeApi,
  type Reply,
  type SeedSeason,
} from "../diary/fake-api";
import { cover, tabItem, yearEnd, T_YEAR_END } from "../diary/helpers";
import { addAccounts, bDiary, type Accounts } from "../diary/accounts";
import { codeOf, toItem, type SeasonSeed } from "../flow-14/fake-api";
import { MY_ICON, received, type MyKeepsake } from "../azit-tab/fake-api";
import {
  SHELF_KEY,
  itemOf,
  keepsakeName,
  seedDeviceKeys,
} from "../azit-tab/helpers";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import { MORE_PATH, logoutRow } from "../more-logout/helpers";

// ---------------------------------------------------------------- 세계의 값

/** A의 시즌 탭 시즌(공개 전, 남의 시즌) */
export const SEASON_A: SeasonSeed = {
  title: "털실네 겨울 산책",
  code: codeOf(3),
  revealAt: "2026-12-25T19:00:00+09:00",
  stage: "before_reveal",
  owner: false,
};
/** 서버에서 A 시즌 이름이 바뀐 뒤 */
export const SEASON_A_RENAMED = "털실네 눈 오는 산책";
/** A에게 새로 생긴 시즌 */
export const SEASON_A_NEW: SeasonSeed = {
  title: "털실네 새해 모임",
  code: codeOf(5),
  revealAt: "2026-12-31T19:00:00+09:00",
  stage: "before_reveal",
  owner: false,
};
/** B의 시즌 탭 시즌 */
export const SEASON_B: SeasonSeed = {
  title: "솔방울 크리스마스",
  code: codeOf(7),
  revealAt: "2026-12-24T19:00:00+09:00",
  stage: "before_reveal",
  owner: false,
};
/** A의 기념품 해(이름 "2025 크리스마스 트리") / B의 기념품 해(이름 "2023 크리스마스 트리") */
export const KEEPSAKE_A = 2025;
export const KEEPSAKE_B = 2023;
/** 서버에서 A에게 새로 생긴 기념품(이름 "2026 회고 트리") */
export const KEEPSAKE_A_NEW = 2026;

/** A의 목록이 화면에 나왔는지 보는 글: 시즌 이름, 다이어리 시즌 이름, 기념품 이름 */
export const A_MARKS = [SEASON_A.title, T_YEAR_END, keepsakeName(KEEPSAKE_A)];

const B_ICON = { ...MY_ICON, skin: 2, hair_color: 1 };

export type ScreenId = "season_tab" | "diary" | "my_azit";

export interface Screen {
  id: ScreenId;
  /** 아래 탭 이름 */
  tab: string;
  path: string;
  /** 가짜 API 열쇠 */
  key: string;
  /** A의 목록 항목 하나 */
  itemA: (p: Page) => Locator;
  /** 그 항목의 글(프레임 감시용) */
  markA: string;
}

/** 시즌 탭 카드: 접근 이름이 시즌 이름으로 시작하는 링크(칩 글자는 시계에 따라 달라 보지 않는다) */
export const seasonCard = (p: Page, title: string) =>
  p.getByRole("link", {
    name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  });

export const SCREENS: readonly Screen[] = [
  {
    id: "season_tab",
    tab: "시즌",
    path: "/seasons",
    key: "GET /seasons",
    itemA: (p) => seasonCard(p, SEASON_A.title),
    markA: SEASON_A.title,
  },
  {
    id: "diary",
    tab: "다이어리",
    path: "/diary",
    key: "GET /me/diary",
    itemA: (p) => cover(p, T_YEAR_END),
    markA: T_YEAR_END,
  },
  {
    id: "my_azit",
    tab: "아지트",
    path: "/azit",
    key: "GET /me/azit",
    itemA: (p) => itemOf(p, KEEPSAKE_A),
    markA: keepsakeName(KEEPSAKE_A),
  },
];

export const screenOf = (id: ScreenId): Screen => {
  const s = SCREENS.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return s;
};

// ---------------------------------------------------------------- 붙잡기

export interface Hold {
  /** 문이 닫힌 동안 온 요청 수 */
  held: () => number;
  open: () => void;
}

export interface World {
  api: FakeApi;
  acc: Accounts;
  /** 계정마다 시즌 탭 목록(서버 값). 테스트가 바꾼다 */
  seasons: { A: SeasonSeed[]; B: SeasonSeed[] };
  /** 계정마다 기념품(서버 값). 테스트가 바꾼다 */
  keepsakes: { A: MyKeepsake[]; B: MyKeepsake[] };
  /** 다음부터 오는 그 열쇠의 요청을 문을 열 때까지 붙잡는다(응답은 요청이 온 때 그 계정으로 만든다) */
  hold: (key: string) => Hold;
  /** 그 열쇠의 응답을 reply로 바꾼다(null이면 계정별 응답으로 돌아감) */
  fail: (key: string, reply: Reply | null) => void;
  /** hold와 같지만 요청마다 따로 놓는다(i번째로 온 요청, 0부터). 놓는 차례를 테스트가 정한다 */
  holdEach: (key: string) => HoldEach;
}

export interface HoldEach {
  held: () => number;
  /** i번째 요청을 보내고, 그 응답이 브라우저에 갈 때까지(가짜 API가 돌려줄 때까지) 기다리지 않는다 */
  release: (i: number) => void;
  /** i번째 요청의 응답을 가짜 API가 돌려주었다 */
  sent: (i: number) => boolean;
  /** 앞으로 오는 요청은 붙잡지 않는다(붙잡힌 것은 그대로) */
  stop: () => void;
}

/**
 * 다이어리 가짜 API + 계정 A·B + 시즌 탭·내 아지트. 페이지를 열기 전에 부른다.
 * 첫 책장 장면은 본 기기로 둔다(장면이 방을 가리지 않게). 말풍선은 보통 판.
 * shared를 주면 다른 탭과 같은 서버(계정·목록)를 나눈다. 붙잡기는 탭마다 따로다.
 */
export interface WorldOptions {
  /** A의 다이어리 시즌(기본 [yearEnd()]) */
  diary?: SeedSeason[];
  /** 주면 A의 GET /me/diary를 이 수만큼씩 나눠 준다(다음 쪽 커서 "c-{시작 차례}"). 없으면 다이어리 가짜 API 기본(20개, "diary-p…") */
  diaryPage?: number;
}

export async function installWorld(
  page: Page,
  shared?: Pick<World, "acc" | "seasons" | "keepsakes">,
  o: WorldOptions = {},
): Promise<World> {
  await useNormalBubbleEdition(page.context());
  await seedDeviceKeys(page, [SHELF_KEY]);
  const acc: Accounts = shared?.acc ?? { who: "A", bDiaryCalls: 0 };
  const api = await installDiary(page, { seasons: o.diary ?? [yearEnd()] });
  addAccounts(api, acc);
  const seasons = shared?.seasons ?? {
    A: [{ ...SEASON_A }],
    B: [{ ...SEASON_B }],
  };
  const keepsakes = shared?.keepsakes ?? {
    A: [received(KEEPSAKE_A)],
    B: [received(KEEPSAKE_B)],
  };
  const failures = new Map<string, Reply>();
  const eachGates = new Map<
    string,
    { on: boolean; waits: { go: () => void; done: boolean }[] }
  >();
  const gates = new Map<
    string,
    { closed: boolean; count: number; wait: Promise<void>; open: () => void }
  >();
  const sync = () => {
    api.loggedIn = acc.who !== null;
  };
  const unauthorized: Reply = {
    status: 401,
    body: { error: "unauthorized" },
    headers: { "www-authenticate": "Bearer" },
  };
  const compute: Record<string, (call: Call, a: FakeApi) => Reply> = {
    "GET /seasons": () => {
      if (acc.who === null) return unauthorized;
      return {
        status: 200,
        body: {
          seasons: seasons[acc.who].map((s) => toItem(s)),
          next_cursor: null,
        },
      };
    },
    "GET /me/azit": () => {
      if (acc.who === null) return unauthorized;
      return {
        status: 200,
        body: {
          nickname: acc.who === "A" ? "털실" : "솔방울",
          icon: acc.who === "A" ? MY_ICON : B_ICON,
          keepsakes: keepsakes[acc.who].map((k) => ({ ...k })),
          bubbles: [],
        },
      };
    },
    "GET /me/diary": (call, a) => {
      if (acc.who === "B") {
        acc.bDiaryCalls += 1;
        return bDiary.defaultReply(call);
      }
      const size = o.diaryPage;
      if (size === undefined) return a.defaultReply(call);
      const all = a.seasons.map((x) => a.diarySeason(x));
      const cursor = call.query.get("cursor");
      const m = cursor === null ? ["", "0"] : /^c-([0-9]+)$/.exec(cursor);
      if (!m) return { status: 400, body: { error: "invalid_cursor" } };
      const from = Number(m[1]);
      const end = from + size;
      return {
        status: 200,
        body: {
          seasons: all.slice(from, end),
          next_cursor: end < all.length ? `c-${end}` : null,
        },
      };
    },
  };
  for (const [key, fn] of Object.entries(compute)) {
    api.on(key, async (call, a) => {
      sync();
      const reply = failures.get(key) ?? fn(call, a);
      const g = gates.get(key);
      if (g?.closed) {
        g.count += 1;
        await g.wait;
      }
      const e = eachGates.get(key);
      if (e?.on) {
        const slot = { go: () => undefined as void, done: false };
        const wait = new Promise<void>((r) => {
          slot.go = r;
        });
        e.waits.push(slot);
        await wait;
        slot.done = true;
      }
      return reply;
    });
  }
  return {
    api,
    acc,
    seasons,
    keepsakes,
    hold: (key) => {
      let open: () => void = () => undefined;
      const wait = new Promise<void>((r) => {
        open = r;
      });
      const g = { closed: true, count: 0, wait, open: () => undefined as void };
      g.open = () => {
        g.closed = false;
        open();
      };
      gates.set(key, g);
      return { held: () => g.count, open: () => g.open() };
    },
    fail: (key, reply) => {
      if (reply) failures.set(key, reply);
      else failures.delete(key);
    },
    holdEach: (key) => {
      const e = { on: true, waits: [] as { go: () => void; done: boolean }[] };
      eachGates.set(key, e);
      return {
        held: () => e.waits.length,
        release: (i) => {
          const slot = e.waits[i];
          if (!slot) throw new Error(`${key}: ${i}번째 요청이 없다`);
          slot.go();
        },
        sent: (i) => e.waits[i]?.done ?? false,
        stop: () => {
          e.on = false;
        },
      };
    },
  };
}

/**
 * 로그아웃은 아지트 첫 책장 장면 본 키를 지운다(PM 12-22 "아지트 숨김 키는 로그아웃 때 지움"). 다음 계정이 아지트에 오면 책장 장면이 방을 가린다.
 * 이 묶음은 목록을 보므로 로그인 뒤 그 키를 다시 적는다(../azit-tab/helpers seedDeviceKeys와 같은 값 모양).
 */
export async function reseedShelf(page: Page): Promise<void> {
  await page.evaluate(
    ([k, v]) => {
      if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    },
    [
      SHELF_KEY,
      JSON.stringify({ v: 1, seenAt: new Date().toISOString() }),
    ] as const,
  );
}

/** 붙잡힌 요청이 생길 때까지 */
export async function expectHeld(h: Hold, what: string): Promise<void> {
  await expect
    .poll(() => h.held(), { message: `${what} 요청을 붙잡았다` })
    .toBeGreaterThan(0);
}

// ---------------------------------------------------------------- 탭 오가기

/** 아래 탭 하나를 누르고 그 주소가 될 때까지 */
export async function goTab(
  page: Page,
  name: string,
  path: string,
): Promise<void> {
  await tabItem(page, name).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
}

/** 더보기 탭으로 가서 더보기 화면이 준비될 때까지(로그아웃 줄이 보임) */
export async function goMore(page: Page): Promise<void> {
  await goTab(page, "더보기", MORE_PATH);
  await expect(logoutRow(page)).toBeVisible();
}

/** 화면을 처음 열고 A의 목록이 보일 때까지(문서를 새로 연다) */
export async function openFirst(page: Page, s: Screen): Promise<void> {
  await page.goto(s.path);
  await expect(s.itemA(page)).toBeVisible();
}

/** 앱 안에서 세 탭을 모두 한 번 연다(목록을 한 번씩 받는다). 시작은 first 화면 */
export async function visitAll(page: Page, first: Screen): Promise<void> {
  await openFirst(page, first);
  for (const s of SCREENS) {
    if (s.id === first.id) continue;
    await goTab(page, s.tab, s.path);
    await expect(s.itemA(page)).toBeVisible();
  }
}

// ---------------------------------------------------------------- 프레임 감시

export interface Frame {
  path: string;
  /** 보이는 글(innerText)에 든 표시 글 */
  has: string[];
  /** 보이는 불러오기 점 묶음 수(../feedback-714/helpers loadingDotGroups와 같은 찾기) */
  dots: number;
  /** 화면 읽기 "불러오는 중"(숨긴 글, aria-label 포함) */
  spoken: boolean;
  /** 보이는 h1 글(빈칸 하나로 줄임). 어느 화면이 그려져 있는지 가린다 */
  h1: string[];
}

/** 목록 화면의 h1: 탭 제목(tab-title, system.md 4-1)과 내 아지트 머리(azit-layout head-644·677) */
const LIST_H1: Record<string, (h: string) => boolean> = {
  "/seasons": (h) => h === "시즌",
  "/diary": (h) => h === "다이어리",
  "/azit": (h) => h.startsWith("나의 아지트"),
};

/**
 * 그 주소의 목록 화면이 그려진 프레임만. 뒤로 가기(popstate)는 주소를 먼저 바꾸고, 떠나는 화면(시즌 안 화면·마당·프로필 수정, h1 = 그 화면 제목)이
 * 새 화면을 그리기 전 몇 프레임 남는다(#727 CI, CPU 느림). 그 프레임은 목록이 아니라 세지 않는다.
 * 보이는 h1이 없는 프레임은 센다(목록 화면이 아니라고 가릴 근거가 없다).
 */
export const onListScreen = (
  frames: readonly Frame[],
  path: string,
): Frame[] => {
  const ok = LIST_H1[path];
  if (!ok) throw new Error(`목록 화면 h1을 모른다: ${path}`);
  return frames.filter((f) => f.path === path && f.h1.every(ok));
};

/** 지금부터 프레임마다 적는다. 다시 부르면 기록을 비우고 새로 적는다 */
export async function startFrames(
  page: Page,
  marks: readonly string[],
): Promise<void> {
  await page.evaluate((ms) => {
    type F = {
      path: string;
      has: string[];
      dots: number;
      spoken: boolean;
      h1: string[];
    };
    const w = window as unknown as {
      __f714b?: { frames: F[]; stop: () => void };
    };
    w.__f714b?.stop();
    const frames: F[] = [];
    const norm = (c: string) => c.replace(/\s+/g, "").toLowerCase();
    const transparent = (c: string) =>
      c === "transparent" || /rgba\([^)]*,0\)$/.test(norm(c));
    const dotGroups = (): number => {
      type D = { el: Element; r: DOMRect; bg: string; size: number };
      const dots: D[] = [];
      for (const el of document.querySelectorAll(
        '[aria-hidden="true"], [aria-hidden="true"] *',
      )) {
        const r = el.getBoundingClientRect();
        if (r.width < 3 || r.width > 16 || Math.abs(r.width - r.height) > 0.6)
          continue;
        const cs = getComputedStyle(el);
        if (transparent(cs.backgroundColor)) continue;
        if (cs.visibility !== "visible" || cs.display === "none") continue;
        let o = 1;
        for (let n: Element | null = el; n; n = n.parentElement)
          o *= Number.parseFloat(getComputedStyle(n).opacity || "1");
        if (o <= 0.05) continue;
        dots.push({
          el,
          r,
          bg: norm(cs.backgroundColor),
          size: Math.round(r.width * 2) / 2,
        });
      }
      const leaves = dots.filter(
        (d) => !dots.some((o) => o !== d && d.el.contains(o.el)),
      );
      const groups: D[][] = [];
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
      return groups.filter((g) => g.length === 3).length;
    };
    const spoken = () => {
      const all = document.body?.textContent ?? "";
      if (/불러오는\s*중/.test(all)) return true;
      for (const el of document.querySelectorAll("[aria-label]"))
        if (/불러오는\s*중/.test(el.getAttribute("aria-label") ?? ""))
          return true;
      return false;
    };
    const snap = () => {
      const text = document.body?.innerText ?? "";
      frames.push({
        path: location.pathname,
        has: ms.filter((m) => text.includes(m)),
        dots: dotGroups(),
        spoken: spoken(),
        h1: Array.from(document.querySelectorAll("h1"))
          .filter((h) => h.getClientRects().length > 0)
          .map((h) => (h as HTMLElement).innerText.replace(/\s+/g, " ").trim()),
      });
    };
    let on = true;
    const tick = () => {
      if (!on) return;
      snap();
      requestAnimationFrame(tick);
    };
    const mo = new MutationObserver(() => {
      if (on) snap();
    });
    mo.observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    snap();
    requestAnimationFrame(tick);
    w.__f714b = {
      frames,
      stop: () => {
        on = false;
        mo.disconnect();
      },
    };
  }, marks);
}

/** 지금까지 적은 기록(감시는 계속한다) */
export async function readFrames(page: Page): Promise<Frame[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __f714b?: { frames: Frame[] } };
    return (w.__f714b?.frames ?? []).slice();
  });
}

/** 다음 두 프레임이 그려질 때까지(응답을 받은 뒤 화면이 그 응답을 그릴 차례를 준다) */
export async function twoFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
}

export const fmtFrames = (fs: readonly Frame[]) =>
  fs
    .slice(0, 12)
    .map(
      (f) =>
        `${f.path} h1[${f.h1.join("|")}] 점${f.dots}${f.spoken ? " 읽기" : ""} [${f.has.join("|")}]`,
    )
    .join(" / ");
