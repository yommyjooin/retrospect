// #714 2차 묶음 손잡이: 얼굴 누르기 → 아지트, 아직 못 보는 아지트, 읽기 시트 [질문] 접힌 줄·펼침, [함께한 사람] 접힌 줄 미리보기.
// 셀렉터는 역할·접근 가능한 이름·명세 문구·README "구현이 맞춰야 할 공개 이름"만 쓴다. 화면 글은 content-writer가 정하는 중이라
// 따옴표로 정해진 글("이 질문에 답 쓰기", "돌아가기", "{질문}, 내 답 있음", "{닉네임}의 아지트")만 본다.
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import {
  API_ORIGIN,
  CODE,
  DEFAULT_TITLE,
  REVEAL_AT,
} from "../flow-03/fake-api";
import { dumpDeviceStorage } from "../flow-01/helpers";

export { dumpDeviceStorage };

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 지금 주소의 경로(URL 디코딩) */
export const decodedPath = (page: Page) =>
  decodeURIComponent(new URL(page.url()).pathname);

/** 아지트 주소(11 "얼굴 누르기 → 아지트" 공통 규칙 "가는 곳"): 남 `/azit/{닉네임}`, 나 `/azit`. 이 폴더에서 닉네임 자리의 "me"는 나 */
export const azitPathOf = (nickname: string) =>
  nickname === "me" ? "/azit" : `/azit/${nickname}`;

// ----- 아지트 링크 -----

interface LinkInfo {
  index: number;
  path: string;
  visible: boolean;
}

/** scope 안 `a[href]`마다 디코딩한 경로와 보임 */
async function linkInfos(scope: Locator): Promise<LinkInfo[]> {
  return scope.locator("a[href]").evaluateAll((els) =>
    els.map((el, index) => {
      const a = el as HTMLAnchorElement;
      const r = a.getBoundingClientRect();
      const cs = getComputedStyle(a);
      const raw = new URL(a.href, location.href).pathname;
      let path: string;
      try {
        path = decodeURIComponent(raw);
      } catch {
        path = raw;
      }
      return {
        index,
        path,
        visible:
          r.width > 0 &&
          r.height > 0 &&
          cs.visibility !== "hidden" &&
          cs.display !== "none" &&
          a.closest("[hidden], [inert]") === null,
      };
    }),
  );
}

/** scope 안 보이는 링크 중 아지트로 가는 것(`/azit`, `/azit/{닉네임}`. 시즌 안 주소 `/azit/{닉네임}/{코드}`는 뺀다)의 경로들 */
export async function visibleAzitPaths(scope: Locator): Promise<string[]> {
  return (await linkInfos(scope))
    .filter((l) => l.visible && /^\/azit(\/[^/]+)?\/?$/.test(l.path))
    .map((l) => l.path.replace(/\/$/, ""));
}

/** scope 안 보이는 링크 중 이 아지트로 가는 것(하나 이상이면 첫 것). 없으면 개수 0인 Locator */
export async function azitLinkIn(
  scope: Locator,
  nickname: string,
): Promise<Locator> {
  const want = azitPathOf(nickname);
  const hit = (await linkInfos(scope)).find(
    (l) => l.visible && l.path.replace(/\/$/, "") === want,
  );
  return hit
    ? scope.locator("a[href]").nth(hit.index)
    : scope.locator("a[href='#never-714']");
}

/** 이 아지트로 가는 보이는 링크가 나타날 때까지 기다리고 그 링크를 준다 */
export async function waitAzitLink(
  scope: Locator,
  nickname: string,
  message = `${azitPathOf(nickname)}로 가는 링크`,
): Promise<Locator> {
  await expect
    .poll(
      async () =>
        (await visibleAzitPaths(scope)).includes(azitPathOf(nickname)),
      {
        message,
      },
    )
    .toBe(true);
  return azitLinkIn(scope, nickname);
}

/** 누르는 영역(11 공통 규칙 "요소": 48×48 이상) */
export async function expectTargetAtLeast(
  loc: Locator,
  w: number,
  h: number,
  what: string,
): Promise<void> {
  const box = await loc.boundingBox();
  expect(box, `${what}: 상자`).not.toBeNull();
  expect(box?.width ?? 0, `${what}: 폭 ${box?.width}`).toBeGreaterThanOrEqual(
    w - 0.5,
  );
  expect(
    box?.height ?? 0,
    `${what}: 높이 ${box?.height}`,
  ).toBeGreaterThanOrEqual(h - 0.5);
}

/**
 * 링크 하나에 얼굴과 닉네임이 묶였다: 링크 글에 닉네임이 있고, 링크 안에 글이 없는 12×12px 이상 그림 요소
 * (img·svg·canvas, 배경을 칠한 칸 묶음 등 얼굴 그림)가 하나 이상 있다. 얼굴을 그리는 방법은 보지 않는다.
 */
export async function expectFaceAndNicknameInOneLink(
  link: Locator,
  nickname: string,
): Promise<void> {
  await expect(link, "링크 글에 닉네임").toContainText(nickname);
  const pictures = await link.evaluate(
    (el) =>
      Array.from(el.querySelectorAll("*")).filter((c) => {
        const r = c.getBoundingClientRect();
        return (
          r.width >= 12 &&
          r.height >= 12 &&
          ((c as HTMLElement).innerText ?? "").trim() === ""
        );
      }).length,
  );
  expect(
    pictures,
    "링크 안에 얼굴 그림(글 없는 12px 이상 요소)",
  ).toBeGreaterThan(0);
}

// ----- 아직 못 보는 아지트(11 "아직 못 보는 아지트") -----

/** 카드의 "돌아가기"(11 "누를 것", 대표 G1). 글이 바뀌면 이 상수 하나를 고친다 */
export const GO_BACK = "돌아가기";
export const goBackControl = (p: Page) =>
  p
    .getByRole("button", { name: GO_BACK, exact: true })
    .or(p.getByRole("link", { name: GO_BACK, exact: true }));
/** 보이는 머리 글 "{닉네임}의 아지트"(11 "닉네임" 줄, PM 판단 12-23 보이는 heading) */
export const lockedHeading = (p: Page, nickname: string) =>
  p.getByRole("heading", { name: `${nickname}의 아지트`, exact: true });

/**
 * 정말 보이는 글 조각들(화면 읽기용 숨긴 글·1px 상자·clip으로 자른 글·뷰포트 밖은 뺀다). 앞뒤 공백을 없앤 글 노드마다 하나.
 */
export async function reallyShownTexts(
  page: Page,
  o: { skipHeadings?: boolean } = {},
): Promise<string[]> {
  return page.evaluate((skipHeadings) => {
    const out: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? "").replace(/\s+/g, " ").trim();
      const el = n.parentElement;
      if (!t || !el) continue;
      if (
        skipHeadings &&
        el.closest("h1, h2, h3, h4, h5, h6, [role='heading']")
      )
        continue;
      let hidden = false;
      for (let a: Element | null = el; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        const r = a.getBoundingClientRect();
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          Number(cs.opacity) === 0 ||
          (cs.clip !== "auto" && cs.clip !== "") ||
          /inset\(\s*50%|inset\(\s*100%/.test(cs.clipPath) ||
          (r.width <= 2 && r.height <= 2 && cs.overflow !== "visible")
        ) {
          hidden = true;
          break;
        }
      }
      if (hidden) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rr = range.getBoundingClientRect();
      if (rr.width <= 2 || rr.height <= 2) continue;
      if (
        rr.bottom < 0 ||
        rr.top > innerHeight ||
        rr.right < 0 ||
        rr.left > innerWidth
      )
        continue;
      out.push(t);
    }
    return out;
  }, o.skipHeadings ?? false);
}

/** 아래 탭(nav·tablist) 밖의 보이는 단추·링크 수 */
export async function controlsOutsideTabs(page: Page): Promise<string[]> {
  return page
    .locator("button, a[href], [role=button], [role=link]")
    .evaluateAll((els) =>
      els
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return (
            r.width > 0 &&
            r.height > 0 &&
            cs.visibility !== "hidden" &&
            el.closest("nav, [role=navigation], [role=tablist], [hidden]") ===
              null
          );
        })
        .map(
          (el) =>
            el.getAttribute("aria-label") ??
            (el as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
        ),
    );
}

/** 글·이름에서 닉네임을 자리표로 바꾼다(네 경우를 견줄 때) */
export const withoutNickname = (s: string, nickname: string) =>
  s.split(nickname).join("{N}");

// ----- 아지트 조회 덮기(흐름 03 가짜 위에) -----

/**
 * GET /azits/{nickname}을 이 파일이 받는다(나중에 건 route가 먼저 받는다, ../azit-visit/slash-nickname.e2e.ts와 같은 방식).
 * decide(닉네임)가 "room"이면 흐름 03 시즌 하나가 함께한 시즌인 200, "locked"면 404 not_found(계약 azits "방문 불가").
 * 받은 닉네임(경로 디코딩)을 돌려준 배열에 모은다.
 */
export async function routeAzits(
  page: Page,
  decide: (nickname: string) => "room" | "locked",
): Promise<string[]> {
  const received: string[] = [];
  await page.route(`${API_ORIGIN}/azits/**`, async (route: Route) => {
    const req = route.request();
    const origin = req.headers()["origin"];
    const headers = {
      "access-control-allow-origin": origin ?? "*",
      ...(origin ? { "access-control-allow-credentials": "true" } : {}),
      "cache-control": "no-store",
    };
    if (req.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          ...headers,
          "access-control-allow-methods": "GET",
          "access-control-allow-headers":
            req.headers()["access-control-request-headers"] ?? "*",
        },
      });
      return;
    }
    const raw = new URL(req.url()).pathname.slice("/azits/".length);
    let nickname = raw;
    try {
      nickname = decodeURIComponent(raw);
    } catch {
      /* 그대로 */
    }
    received.push(nickname);
    const room = decide(nickname) === "room";
    await route.fulfill({
      status: room ? 200 : 404,
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(
        room
          ? {
              nickname,
              icon: {
                skin: 1,
                hair_style: 1,
                hair_color: 1,
                headwear: 1,
                headwear_color: 1,
                accessory: 0,
                accessory_color: 0,
                outfit_color: 1,
                scarf_color: 1,
              },
              keepsakes: [
                {
                  object_type: "tree",
                  year: 2026,
                  state: "received",
                  reveal_at: null,
                },
              ],
              seasons: [
                {
                  title: DEFAULT_TITLE,
                  reveal_at: REVEAL_AT,
                  invite_code: CODE,
                },
              ],
              next_cursor: null,
              bubbles: [],
            }
          : { error: "not_found" },
      ),
    });
  });
  return received;
}

// ----- 읽기 시트 [질문] 얼굴 묶음(README "구현이 맞춰야 할 공개 이름") -----

/** 접힌 줄 안의 얼굴 묶음 */
export const faceStack = (row: Locator) => row.locator("[data-face-stack]");
/** 얼굴 묶음의 얼굴들(나 = data-face="me", 남 = data-face="other") */
export const stackFaces = (row: Locator) =>
  row.locator("[data-face-stack] [data-face]");

export interface StackShape {
  /** 얼굴 수 */
  faces: number;
  /** 얼굴의 data-face 값(앞에서부터) */
  kinds: string[];
  /** 묶음 안 보이는 글(예: "+7"). 없으면 "" */
  badge: string;
  /** 묶음이 aria-hidden 안인가 */
  hidden: boolean;
}

export async function stackShape(row: Locator): Promise<StackShape> {
  const stack = faceStack(row);
  await expect(stack, "얼굴 묶음이 하나").toHaveCount(1);
  return stack.evaluate((el) => {
    const faces = Array.from(el.querySelectorAll("[data-face]"));
    return {
      faces: faces.length,
      kinds: faces.map((f) => f.getAttribute("data-face") ?? ""),
      badge: (el as HTMLElement).innerText.replace(/\s+/g, "").trim(),
      hidden: el.closest('[aria-hidden="true"]') !== null,
    };
  });
}
