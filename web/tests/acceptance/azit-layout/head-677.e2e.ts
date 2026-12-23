// 12-22 #677: 내 아지트 머리 닉네임. 한 줄 "나의 아지트 · {닉네임}".
// 명세: docs/design/flows/11-azit-diary.md "방 화면 공통 배치" 표의 "내 아지트 머리 닉네임:" 여섯 줄(모양·글자·긴 닉네임·없는 때·읽기·
// 닉네임을 바꾼 뒤)과 "남의 아지트 머리(12-22 #677)" 줄(명세 커밋 976603b). 대표 12-22 "점 모양: 가운데점 / 닉네임크기: 나의 아지트와 같게 /
// 장식 더하기: 없음". 계약 contracts/azits.md `GET /me/azit` `nickname: str | null`(바뀌지 않음). 머리 높이·제목 자리는 system.md 4-1.
// 셀렉터: h1, 글이 정확히 "·"인 요소(가운뎃점), 글이 닉네임인 요소(닉네임 글). 클래스 이름은 보지 않는다(README "#677 머리 닉네임").
import { expect, test, type Page } from "@playwright/test";
import fc from "fast-check";
import { installApi as installDiaryApi } from "../diary/fake-api";
import {
  addAccounts,
  clearSeen,
  logInAsB,
  logOutFromMore,
  seenTexts,
  textWatch,
  type Accounts,
} from "../diary/accounts";
import { tabItem } from "../diary/helpers";
import {
  installProfileApi,
  type FakeApi as ProfileApi,
} from "../face-change/fake-api";
import {
  backButton,
  profileLink,
  sendNickname,
  statusWith,
  waitProfileReady,
  COPY as PROFILE_COPY,
} from "../face-change/helpers";
import {
  installApi,
  OWNER,
  received,
  type FakeApi,
} from "../azit-tab/fake-api";
import {
  AZIT_PATH,
  AZIT_TAB_ON,
  SHELF_KEY,
  failedLine,
  itemOf,
  placeButton,
  shelfTitle,
  openAzit,
  retryButton,
  roomArt,
  seedDeviceKeys,
  tabLink,
  waitRoom,
} from "../azit-tab/helpers";
import { openVisit, O } from "../azit-bubble/world";
import { LOADING_SPOKEN, spokenHas } from "../feedback-714/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 테스트가 창 크기(390×844, 360×740)를 스스로 정한다. chromium-360 프로젝트에서는 같은 것을 다시 돌리지 않는다 */
const SIZE_SET = () =>
  test.skip(
    test.info().project.name === "chromium-360",
    "창 크기를 테스트가 정한다",
  );
const ON = () => {
  SIZE_SET();
  test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다");
};

const TITLE = "나의 아지트";
/** 가운뎃점 글자(U+00B7). 명세 "가운뎃점 글자 '·'" */
const DOT = "·";
/** 가운뎃점 비슷한 글자. 남의 아지트 머리·없는 때에 하나도 없어야 한다 */
const DOT_LIKE = /[·•∙⋅・･]/;
/** 20자 닉네임(계약 최대 길이). 넓은 한글이라 390에서도 다 들어가지 않는다 */
const LONG = "가나다라마바사아자차카타파하거너더러머버서";
const EMOJI = "🎄털실🎅";
const WIDTHS = [
  { width: 390, height: 844 },
  { width: 360, height: 740 },
] as const;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextFacts {
  box: Box;
  /** 글자 아래선(baseline)의 y */
  baseline: number;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  color: string;
  textShadow: string;
  insideH1: boolean;
  insideHeading: boolean;
  ariaHidden: boolean;
  /** 글이 차지하는 줄 수(글 Range의 상자 위 y가 몇 가지인가) */
  lines: number;
}

interface NickFacts extends TextFacts {
  text: string;
  /** 닉네임 칸(안쪽 글 요소부터 h1·점을 품지 않는 가장 바깥 조상까지) 상자 */
  outer: Box;
  /** 그 사이 요소 중 text-overflow: ellipsis 이면서 넘친(scrollWidth > clientWidth) 것이 있다 */
  cssEllipsisOverflow: boolean;
  /** 글이 "…"로 끝나고 그 앞이 닉네임의 앞부분이다(글자로 줄인 경우) */
  textEllipsis: boolean;
  /** 장식(테두리·바탕색)이 있는 요소 수(닉네임 칸 안·머리까지) */
  framed: number;
}

interface HeadFacts {
  h1Count: number;
  h1Texts: string[];
  h1: (TextFacts & { text: string; truncated: boolean }) | null;
  head: Box | null;
  headText: string;
  /** 머리 안 그림 요소(svg·img·canvas·picture·role=img) 수 */
  graphics: number;
  dots: TextFacts[];
  nick: NickFacts | null;
  onBg: string;
  onBgSub: string;
  docScrollWidth: number;
  innerWidth: number;
}

/**
 * 머리를 잰다. 머리 = h1에서 위로 올라가며 처음으로 화면 폭을 채우는 조상(390·360에서는 칸 = 화면 폭, system.md 10-1).
 * 재는 동안 그 머리에 data-td-head="1"을 단다(아래 headSnapshot이 쓴다).
 */
async function headFacts(
  page: Page,
  nickname: string | null,
): Promise<HeadFacts> {
  // 웹 글꼴(간판체)이 다 받아진 뒤에 잰다. 받기 전 대체 글꼴로 재면 h1 폭이 달라진다
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return page.evaluate(
    ({ nickname, dot }) => {
      const box = (r: DOMRect) => ({
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
      });
      const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
      const h1s = Array.from(document.querySelectorAll("h1"));
      const h1 = h1s[0] ?? null;
      for (const m of Array.from(document.querySelectorAll("[data-td-head]")))
        m.removeAttribute("data-td-head");
      let head: HTMLElement | null = null;
      for (
        let n: HTMLElement | null = h1?.parentElement ?? null;
        n;
        n = n.parentElement
      ) {
        if (n.getBoundingClientRect().width >= innerWidth - 1) {
          head = n;
          break;
        }
      }
      head?.setAttribute("data-td-head", "1");
      const scope: HTMLElement = head ?? document.body;

      const baselineOf = (el: Element): number => {
        const probe = document.createElement("span");
        probe.style.cssText =
          "display:inline-block;width:0;height:0;padding:0;margin:0;border:0;vertical-align:baseline";
        el.appendChild(probe);
        const y = probe.getBoundingClientRect().bottom;
        probe.remove();
        return y;
      };
      const linesOf = (el: Element): number => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = new Set(
          Array.from(range.getClientRects())
            .filter((r) => r.width > 0 && r.height > 0)
            .map((r) => Math.round(r.top)),
        );
        return tops.size;
      };
      const textFacts = (el: Element) => {
        const cs = getComputedStyle(el);
        return {
          box: box(el.getBoundingClientRect()),
          baseline: baselineOf(el),
          fontFamily: cs.fontFamily,
          fontSize: cs.fontSize,
          fontWeight: cs.fontWeight,
          color: cs.color,
          textShadow: cs.textShadow,
          insideH1: el.closest("h1") !== null,
          insideHeading:
            el.closest('h1, h2, h3, h4, h5, h6, [role="heading"]') !== null,
          ariaHidden: el.closest('[aria-hidden="true"]') !== null,
          lines: linesOf(el),
        };
      };
      /** 글이 그대로 want이고 자식 요소 중 같은 글을 품은 것이 없는 가장 안쪽 요소들 */
      const innermost = (want: (t: string) => boolean) =>
        Array.from(scope.querySelectorAll("*")).filter(
          (el) =>
            want(norm(el.textContent)) &&
            !Array.from(el.children).some((c) => want(norm(c.textContent))),
        );
      const color = (v: string) => {
        const probe = document.createElement("span");
        probe.style.color = v;
        scope.appendChild(probe);
        const c = getComputedStyle(probe).color;
        probe.remove();
        return c;
      };
      const defined = (name: string) =>
        getComputedStyle(scope).getPropertyValue(name).trim() !== "";

      const dotEls = innermost((t) => t === dot);
      let nick = null;
      if (nickname !== null) {
        const isNick = (t: string) =>
          t === nickname ||
          (t.endsWith("…") &&
            t.length > 1 &&
            nickname.startsWith(t.slice(0, -1)));
        const el =
          innermost(isNick).find((e) => e.closest("h1") === null) ??
          innermost(isNick)[0];
        if (el) {
          let outer: Element = el;
          let cssEllipsisOverflow = false;
          let framed = 0;
          for (
            let n: Element | null = el;
            n && n !== scope;
            n = n.parentElement
          ) {
            if (h1 && n.contains(h1)) break;
            const cur: Element = n;
            if (dotEls.some((d) => cur !== d && cur.contains(d))) break;
            outer = n;
            const cs = getComputedStyle(n);
            if (cs.textOverflow === "ellipsis" && n.scrollWidth > n.clientWidth)
              cssEllipsisOverflow = true;
            const bordered = ["top", "right", "bottom", "left"].some(
              (side) =>
                parseFloat(cs.getPropertyValue(`border-${side}-width`)) > 0 &&
                cs.getPropertyValue(`border-${side}-style`) !== "none",
            );
            const painted =
              !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) ||
              cs.backgroundImage !== "none";
            if (bordered || painted) framed += 1;
          }
          const text = norm(el.textContent);
          nick = {
            ...textFacts(el),
            text,
            outer: box(outer.getBoundingClientRect()),
            cssEllipsisOverflow,
            textEllipsis: text !== nickname && text.endsWith("…"),
            framed,
          };
        }
      }
      return {
        h1Count: h1s.length,
        h1Texts: h1s.map((h) => norm(h.textContent)),
        h1: h1
          ? {
              ...textFacts(h1),
              text: norm((h1 as HTMLElement).innerText),
              truncated:
                h1.scrollWidth > h1.clientWidth + 1 ||
                getComputedStyle(h1).textOverflow === "ellipsis",
            }
          : null,
        head: head ? box(head.getBoundingClientRect()) : null,
        headText: norm(head?.innerText ?? ""),
        graphics: head
          ? head.querySelectorAll('svg, img, canvas, picture, [role="img"]')
              .length
          : 0,
        dots: dotEls.map(textFacts),
        nick,
        onBg: defined("--on-bg") ? color("var(--on-bg)") : "",
        onBgSub: defined("--on-bg-sub") ? color("var(--on-bg-sub)") : "",
        docScrollWidth: document.documentElement.scrollWidth,
        innerWidth,
      };
    },
    { nickname, dot: DOT },
  );
}

/** 머리(headFacts가 표시한 요소)의 접근성 트리 스냅샷 줄 */
async function headSnapshot(page: Page): Promise<string[]> {
  const snap = await page.locator('[data-td-head="1"]').ariaSnapshot();
  return snap.split("\n").filter((l) => l.trim() !== "");
}

const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;

/** 닉네임이 보이는 머리의 공통 모양(명세 "모양"·"글자"·"읽기"·"긴 닉네임") */
function expectNamedHead(f: HeadFacts, where: string): void {
  expect(
    f.h1Count,
    `${where}: 화면의 h1은 하나 (${f.h1Texts.join(" / ")})`,
  ).toBe(1);
  expect(f.h1?.text, `${where}: h1 글`).toBe(TITLE);
  expect(f.head, `${where}: 머리(화면 폭을 채우는 h1의 조상)`).not.toBeNull();
  const h1 = f.h1!;
  const head = f.head!;
  expect(f.dots.length, `${where}: 머리 안 가운뎃점 글자 요소 수`).toBe(1);
  const dot = f.dots[0]!;
  expect(f.nick, `${where}: 머리 안 닉네임 글`).not.toBeNull();
  const nick = f.nick!;
  // 셋: h1 → 점 → 닉네임, 왼쪽부터 한 줄
  expect(dot.insideH1, `${where}: 점은 h1 밖`).toBe(false);
  expect(nick.insideH1, `${where}: 닉네임은 h1 밖`).toBe(false);
  expect(nick.insideHeading, `${where}: 닉네임은 제목 요소 밖`).toBe(false);
  expect(dot.box.x, `${where}: 점이 h1 오른쪽`).toBeGreaterThanOrEqual(
    h1.box.x + h1.box.width - 0.5,
  );
  expect(nick.outer.x, `${where}: 닉네임이 점 오른쪽`).toBeGreaterThanOrEqual(
    dot.box.x + dot.box.width - 0.5,
  );
  expect(
    near(dot.box.x - (h1.box.x + h1.box.width), 8),
    `${where}: h1과 점 사이 8 (${(dot.box.x - h1.box.x - h1.box.width).toFixed(1)})`,
  ).toBe(true);
  expect(
    near(nick.outer.x - (dot.box.x + dot.box.width), 8),
    `${where}: 점과 닉네임 사이 8 (${(nick.outer.x - dot.box.x - dot.box.width).toFixed(1)})`,
  ).toBe(true);
  expect(
    near(dot.baseline, h1.baseline),
    `${where}: 점 아래선 ${dot.baseline} = h1 ${h1.baseline}`,
  ).toBe(true);
  expect(
    near(nick.baseline, h1.baseline),
    `${where}: 닉네임 아래선 ${nick.baseline} = h1 ${h1.baseline}`,
  ).toBe(true);
  expect(nick.lines, `${where}: 닉네임은 한 줄`).toBe(1);
  expect(h1.lines, `${where}: h1은 한 줄`).toBe(1);
  // 머리 높이 56, 제목 자리 왼쪽 20, 머리 안
  expect(near(head.height, 56, 0.5), `${where}: 머리 높이 ${head.height}`).toBe(
    true,
  );
  expect(
    near(h1.box.x - head.x, 20),
    `${where}: h1 왼쪽 ${h1.box.x - head.x}`,
  ).toBe(true);
  for (const [name, b] of [
    ["h1", h1.box],
    ["점", dot.box],
    ["닉네임", nick.outer],
  ] as const) {
    expect(b.y, `${where}: ${name}이 머리 안(위)`).toBeGreaterThanOrEqual(
      head.y - 0.5,
    );
    expect(
      b.y + b.height,
      `${where}: ${name}이 머리 안(아래)`,
    ).toBeLessThanOrEqual(head.y + head.height + 0.5);
  }
  expect(
    nick.outer.x + nick.outer.width,
    `${where}: 닉네임이 화면 오른쪽 끝을 넘지 않는다`,
  ).toBeLessThanOrEqual(f.innerWidth + 0.5);
  expect(
    f.docScrollWidth,
    `${where}: 가로로 넘치지 않는다`,
  ).toBeLessThanOrEqual(f.innerWidth);
  // 글자: 닉네임 = h1과 같은 글꼴·크기·색·그림자. 점 = 같은 글꼴·크기, 색 --on-bg-sub, 그림자 없음
  expect(f.onBg, `${where}: 토큰 --on-bg`).not.toBe("");
  expect(f.onBgSub, `${where}: 토큰 --on-bg-sub`).not.toBe("");
  expect(nick.fontFamily, `${where}: 닉네임 글꼴`).toBe(h1.fontFamily);
  expect(nick.fontSize, `${where}: 닉네임 크기`).toBe(h1.fontSize);
  expect(nick.fontWeight, `${where}: 닉네임 굵기`).toBe(h1.fontWeight);
  expect(nick.color, `${where}: 닉네임 색 = h1 색`).toBe(h1.color);
  expect(nick.color, `${where}: 닉네임 색 = --on-bg`).toBe(f.onBg);
  expect(nick.textShadow, `${where}: 닉네임 그림자 = h1 그림자`).toBe(
    h1.textShadow,
  );
  expect(nick.textShadow, `${where}: h1에 글자 그림자가 있다`).not.toBe("none");
  expect(dot.fontFamily, `${where}: 점 글꼴`).toBe(h1.fontFamily);
  expect(dot.fontSize, `${where}: 점 크기`).toBe(h1.fontSize);
  expect(dot.color, `${where}: 점 색 --on-bg-sub`).toBe(f.onBgSub);
  expect(dot.textShadow, `${where}: 점 그림자 없음`).toBe("none");
  // 읽기: 점은 숨김
  expect(dot.ariaHidden, `${where}: 점은 aria-hidden="true" 안`).toBe(true);
  expect(nick.ariaHidden, `${where}: 닉네임은 읽힌다`).toBe(false);
  // 장식 없음
  expect(f.graphics, `${where}: 머리 안 그림(전구 줄·깃발·픽셀 점·별)`).toBe(0);
  expect(nick.framed, `${where}: 닉네임에 테두리·바탕(문패)이 없다`).toBe(0);
}

/** 두 상자가 같다(±0.5) */
function expectSameBox(a: Box, b: Box, where: string): void {
  for (const k of ["x", "y", "width", "height"] as const) {
    expect(near(a[k], b[k], 0.5), `${where} ${k}: ${a[k]} = ${b[k]}`).toBe(
      true,
    );
  }
}

/** 닉네임이 넘쳐 한 줄 끝 "…"로 줄었다(CSS text-overflow: ellipsis로 넘침, 또는 글이 "…"로 끝나고 앞부분이 닉네임) */
function expectEllipsis(f: HeadFacts, nickname: string, where: string): void {
  const nick = f.nick!;
  expect(
    nick.cssEllipsisOverflow || nick.textEllipsis,
    `${where}: 닉네임이 "…"로 줄었다(text-overflow: ellipsis + 넘침, 또는 글이 "…"로 끝남). 글 "${nick.text}"`,
  ).toBe(true);
  if (nick.textEllipsis)
    expect(
      [...nick.text].length,
      `${where}: 줄인 글은 원래보다 짧다`,
    ).toBeLessThanOrEqual([...nickname].length);
}

/** 닉네임이 없는 머리: h1 "나의 아지트"만(명세 "없는 때") */
function expectBareHead(f: HeadFacts, where: string): void {
  expect(
    f.h1Count,
    `${where}: 화면의 h1은 하나 (${f.h1Texts.join(" / ")})`,
  ).toBe(1);
  expect(f.h1?.text, `${where}: h1 글`).toBe(TITLE);
  expect(f.dots.length, `${where}: 가운뎃점 없음`).toBe(0);
  expect(f.headText, `${where}: 머리 글은 h1뿐`).toBe(TITLE);
  expect(DOT_LIKE.test(f.headText), `${where}: 점 비슷한 글자 없음`).toBe(
    false,
  );
}

/** 머리 닉네임이 그 글로 보일 때까지 */
async function waitNick(page: Page, nickname: string): Promise<HeadFacts> {
  await expect
    .poll(async () => (await headFacts(page, nickname)).nick?.text ?? null, {
      message: `머리 닉네임 ${nickname}`,
    })
    .not.toBeNull();
  return headFacts(page, nickname);
}

/** 테스트가 열 때까지 닫혀 있는 문 */
function gate(): { wait: Promise<void>; open: () => void } {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((r) => {
    open = r;
  });
  return { wait, open };
}

/** 내 아지트를 열고(가짜 서버·시계는 한 번만 깐다) 방이 보일 때까지 */
async function openMine(
  page: Page,
  nickname: string | null,
  size: { width: number; height: number } = WIDTHS[0],
): Promise<FakeApi> {
  await page.setViewportSize(size);
  const api = await openAzit(page, { nickname, keepsakes: [received(2025)] });
  await waitRoom(page);
  return api;
}

/** 같은 가짜 서버에서 내 닉네임을 바꾸고 다시 연다 */
async function renameAndReload(
  page: Page,
  api: FakeApi,
  nickname: string | null,
): Promise<void> {
  api.ownerNickname = nickname;
  api.viewer = nickname;
  await page.reload();
  await waitRoom(page);
}

/** 창 폭마다 잰다(390×844, 360×740). 문서는 다시 열지 않고 창만 바꾼다 */
async function eachWidth(
  page: Page,
  fn: (w: string) => Promise<void>,
): Promise<void> {
  for (const size of WIDTHS) {
    await page.setViewportSize(size);
    await fn(`${size.width}`);
  }
}

test.describe("my azit head nickname: shape (12-22 #677)", () => {
  test("nickname_sits_right_of_the_h1_after_a_middle_dot_on_one_line", async ({
    page,
  }) => {
    ON();
    await openMine(page, OWNER);
    await eachWidth(page, async (w) => {
      const f = await waitNick(page, OWNER);
      expect(f.nick?.text).toBe(OWNER);
      expectNamedHead(f, w);
      expect(
        f.headText.replace(/\s/g, ""),
        `${w}: 머리 글 = 나의 아지트·닉네임`,
      ).toBe(`${TITLE}${DOT}${OWNER}`.replace(/\s/g, ""));
    });
  });

  test("there_is_exactly_one_h1_and_the_nickname_is_not_a_heading", async ({
    page,
  }) => {
    ON();
    await openMine(page, OWNER);
    await waitNick(page, OWNER);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      TITLE,
    );
    await expect(page.getByRole("heading", { name: OWNER })).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: new RegExp(OWNER) }),
    ).toHaveCount(0);
  });

  test("nickname_has_the_same_font_size_colour_and_shadow_as_the_h1_and_the_dot_is_sub_coloured", async ({
    page,
  }) => {
    ON();
    await openMine(page, OWNER);
    const f = await waitNick(page, OWNER);
    expectNamedHead(f, "390");
    // 점 색(보조 색)은 닉네임 색과 다르다
    expect(f.dots[0]?.color).not.toBe(f.nick?.color);
  });
});

test.describe("my azit head nickname: reading (12-22 #677)", () => {
  test("screen_reader_reads_the_h1_then_the_nickname_and_never_the_dot", async ({
    page,
  }) => {
    ON();
    await openMine(page, OWNER);
    await waitNick(page, OWNER);
    const lines = await headSnapshot(page);
    const joined = lines.join("\n");
    expect(DOT_LIKE.test(joined), `점이 읽힌다:\n${joined}`).toBe(false);
    const h = lines.findIndex((l) =>
      l.includes(`heading "${TITLE}" [level=1]`),
    );
    expect(h, `h1이 접근성 트리에 있다:\n${joined}`).toBeGreaterThanOrEqual(0);
    // h1 다음에 읽는 글(이름 없는 묶음 줄은 건너뛴다)
    const next = lines
      .slice(h + 1)
      .find((l) => !/^\s*- (generic|group|none|presentation)\s*:?\s*$/.test(l));
    expect(next ?? "", `h1 다음에 읽는 것이 닉네임:\n${joined}`).toContain(
      OWNER,
    );
    expect(next ?? "", "닉네임은 제목이 아니다").not.toMatch(/heading/);
    expect(
      lines.filter((l) => /heading/.test(l)),
      `머리의 제목은 하나:\n${joined}`,
    ).toHaveLength(1);
  });

  test("the_dot_element_is_aria_hidden_true", async ({ page }) => {
    ON();
    await openMine(page, OWNER);
    const f = await waitNick(page, OWNER);
    expect(f.dots.map((d) => d.ariaHidden)).toEqual([true]);
    expect(f.nick?.ariaHidden).toBe(false);
  });
});

test.describe("my azit head nickname: long nickname (12-22 #677)", () => {
  test("twenty_character_nickname_shrinks_to_one_line_ending_with_an_ellipsis_and_head_stays_56", async ({
    page,
  }) => {
    ON();
    await openMine(page, LONG);
    await eachWidth(page, async (w) => {
      const f = await waitNick(page, LONG);
      expectNamedHead(f, w);
      expectEllipsis(f, LONG, w);
    });
  });

  test("long_nickname_does_not_shrink_the_h1_or_the_dot_and_does_not_move_the_room", async ({
    page,
  }) => {
    ON();
    const api = await openMine(page, "솔");
    const short = new Map<string, { f: HeadFacts; room: Box | null }>();
    await eachWidth(page, async (w) => {
      short.set(w, {
        f: await waitNick(page, "솔"),
        room: await roomArt(page).boundingBox(),
      });
    });
    await renameAndReload(page, api, LONG);
    await eachWidth(page, async (w) => {
      const long = await waitNick(page, LONG);
      const room = await roomArt(page).boundingBox();
      const s = short.get(w)!;
      expect(long.h1?.truncated, `${w}: h1이 줄지 않는다`).toBe(false);
      expect(long.h1?.text).toBe(TITLE);
      expectSameBox(long.h1!.box, s.f.h1!.box, `${w}: h1`);
      expectSameBox(long.dots[0]!.box, s.f.dots[0]!.box, `${w}: 점`);
      expectSameBox(long.head!, s.f.head!, `${w}: 머리`);
      expect(room && s.room, "방 그림 상자").toBeTruthy();
      expectSameBox(room!, s.room!, `${w}: 방`);
    });
  });

  test("emoji_nickname_stays_on_one_line", async ({ page }) => {
    ON();
    await openMine(page, EMOJI);
    await eachWidth(page, async (w) => {
      const f = await waitNick(page, EMOJI);
      expect(f.nick?.text).toBe(EMOJI);
      expectNamedHead(f, `${w} 이모지`);
    });
  });

  test("twenty_emoji_nickname_also_stays_on_one_line_with_an_ellipsis", async ({
    page,
  }) => {
    ON();
    const name = "🎄".repeat(20);
    await openMine(page, name);
    await eachWidth(page, async (w) => {
      const f = await waitNick(page, name);
      expectNamedHead(f, `${w} 이모지 20`);
      expectEllipsis(f, name, w);
    });
  });

  test("for_any_nickname_up_to_twenty_characters_the_head_is_one_line_56_high_and_the_h1_does_not_move", async ({
    page,
  }) => {
    ON();
    const piece = fc.constantFrom(
      "가",
      "털",
      "뷁",
      "W",
      "m",
      "i",
      "1",
      " ",
      "🎄",
      "é",
      "ｗ",
      "_",
    );
    const names = fc
      .sample(
        fc
          .array(piece, { minLength: 1, maxLength: 20 })
          .map((a) => a.join("").trim().replace(/ {2,}/g, " ")),
        {
          numRuns: 14,
          seed: 677,
        },
      )
      .filter((n) => n !== "");
    // 경계: 한 글자, 좁은 글자 20개, 넓은 글자 20개, 19자 + 이모지
    names.push("i", "W".repeat(20), "뷁".repeat(20), "가".repeat(19) + "🎄");
    const api = await openMine(page, "솔", WIDTHS[1]);
    const ref = await waitNick(page, "솔");
    for (const name of names) {
      await renameAndReload(page, api, name);
      const f = await waitNick(page, name);
      expectNamedHead(f, `"${name}"`);
      expectSameBox(f.h1!.box, ref.h1!.box, `"${name}": h1`);
      const overflowing = f.nick!.cssEllipsisOverflow || f.nick!.textEllipsis;
      if (!overflowing)
        expect(f.nick!.text, `"${name}": 넘치지 않으면 다 보인다`).toBe(name);
    }
  });
});

test.describe("my azit head nickname: when there is none (12-22 #677)", () => {
  test("before_a_nickname_is_made_the_head_has_only_the_h1", async ({
    page,
  }) => {
    ON();
    const api = await openMine(page, null);
    await expect
      .poll(() => api.callsTo("GET /me/azit").length)
      .toBeGreaterThan(0);
    // 응답을 그렸다: 받은 기념품 항목이 보이고 불러오는 중 줄이 없다
    await expect(itemOf(page, 2025)).toBeVisible();
    await expect
      .poll(() => spokenHas(page, LOADING_SPOKEN), {
        message: "불러오는 중이 끝났다",
      })
      .toBe(false);
    await eachWidth(page, async (w) => {
      const f = await headFacts(page, null);
      expectBareHead(f, `${w} 짓기 전`);
      expect(near(f.head!.height, 56, 0.5), `${w}: 머리 높이 56`).toBe(true);
      expect(near(f.h1!.box.x - f.head!.x, 20), `${w}: 제목 자리 왼쪽 20`).toBe(
        true,
      );
    });
  });

  test("while_my_azit_is_loading_there_is_no_dot_or_nickname_and_the_h1_keeps_its_place_when_it_arrives", async ({
    page,
  }) => {
    ON();
    const api = await installApi(page, {
      loggedIn: true,
      nickname: OWNER,
      keepsakes: [received(2025)],
    });
    await seedDeviceKeys(page, [SHELF_KEY]);
    const g = gate();
    let held = 0;
    api.on("GET /me/azit", async (_c, a) => {
      const r = a.meAzit();
      held += 1;
      await g.wait;
      return r;
    });
    await page.goto(AZIT_PATH);
    await expect
      .poll(() => held, { message: "GET /me/azit 붙잡음" })
      .toBeGreaterThan(0);
    await expect
      .poll(() => spokenHas(page, LOADING_SPOKEN), {
        message: "불러오는 중(#714 R1: 화면 읽기 글)",
      })
      .toBe(true);
    // GET /me/profile은 이미 "털실"을 주었다. 머리 닉네임은 GET /me/azit에서만 온다
    await expect
      .poll(
        () =>
          api.callsTo("GET /me/profile").length +
          api.callsTo("GET /auth/me").length,
      )
      .toBeGreaterThan(0);
    await expect(page.locator("h1")).toBeVisible();
    const before = await headFacts(page, OWNER);
    expectBareHead(before, "390 불러오는 중");
    expect(before.nick, "불러오는 중에는 닉네임이 없다").toBeNull();
    g.open();
    const after = await waitNick(page, OWNER);
    expectNamedHead(after, "390 받은 뒤");
    expectSameBox(after.h1!.box, before.h1!.box, "390: 받은 뒤 h1");
    expectSameBox(after.head!, before.head!, "390: 받은 뒤 머리");
  });

  // 12-22 #714 1b R4(목록 캐시, PM 규칙): 한 세션 안에서 다른 탭에 갔다가 돌아오면 이전 값을 바로 보이고 뒤에서 한 번 다시 부른다.
  // 같은 계정의 앞서 받은 닉네임은 다시 받는 동안에도 머리에 있다. 앞 판 이름(#677)
  // when_coming_back_to_the_azit_tab_the_old_nickname_is_not_shown_while_my_azit_loads_again은 이 규칙과 반대라 바꿨다.
  // 계정이 바뀐 경우(앞 계정 닉네임이 보이지 않음)는 ../feedback-714b/list-cache-accounts.e2e.ts가 본다.
  test("when_coming_back_to_the_azit_tab_the_nickname_already_received_stays_while_my_azit_is_asked_again", async ({
    page,
  }) => {
    ON();
    const api = await openMine(page, OWNER);
    const first = await waitNick(page, OWNER);
    // 다른 탭에 갔다가 돌아온다. 그 사이 다시 부른 GET /me/azit은 붙잡는다(같은 문서, 다시 열지 않는다)
    await tabLink(page, "다이어리").click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/diary");
    const g = gate();
    let held = 0;
    api.on("GET /me/azit", async (_c, a) => {
      const r = a.meAzit();
      held += 1;
      await g.wait;
      return r;
    });
    await tabLink(page, "아지트").click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(AZIT_PATH);
    await expect
      .poll(() => held, { message: "돌아와서 다시 부른 GET /me/azit" })
      .toBeGreaterThan(0);
    await expect(page.locator("h1")).toBeVisible();
    // 응답이 오기 전: 앞서 받은 닉네임이 그대로 머리에 있다(캐시)
    const before = await waitNick(page, OWNER);
    expectNamedHead(before, "다시 받는 중(캐시)");
    expectSameBox(before.h1!.box, first.h1!.box, "다시 받는 중 h1");
    expect(held, "뒤에서 한 번 다시 부른다").toBe(1);
    g.open();
    const after = await waitNick(page, OWNER);
    expectNamedHead(after, "다시 받은 뒤");
    expectSameBox(after.h1!.box, before.h1!.box, "다시 받은 뒤 h1");
  });

  test("while_my_azit_is_loading_at_360_the_h1_keeps_its_place_when_the_nickname_arrives", async ({
    page,
  }) => {
    ON();
    await page.setViewportSize(WIDTHS[1]);
    const api = await installApi(page, {
      loggedIn: true,
      nickname: LONG,
      keepsakes: [],
    });
    await seedDeviceKeys(page, [SHELF_KEY]);
    const g = gate();
    let held = 0;
    api.on("GET /me/azit", async (_c, a) => {
      const r = a.meAzit();
      held += 1;
      await g.wait;
      return r;
    });
    await page.goto(AZIT_PATH);
    // 페이지 기다림(GET /auth/me)에도 "불러오는 중"을 읽으므로 방 요청이 붙잡힌 것을 먼저 기다린다
    await expect
      .poll(() => held, { message: "GET /me/azit 붙잡음" })
      .toBeGreaterThan(0);
    await expect
      .poll(() => spokenHas(page, LOADING_SPOKEN), {
        message: "불러오는 중(#714 R1: 화면 읽기 글)",
      })
      .toBe(true);
    await expect(page.locator("h1")).toBeVisible();
    const before = await headFacts(page, LONG);
    expectBareHead(before, "360 불러오는 중");
    g.open();
    const after = await waitNick(page, LONG);
    expectNamedHead(after, "360 받은 뒤(20자)");
    expectSameBox(after.h1!.box, before.h1!.box, "360: 받은 뒤 h1");
    expectSameBox(after.head!, before.head!, "360: 받은 뒤 머리");
  });

  for (const kind of [
    {
      id: "server_error",
      reply: { status: 503, body: { error: "unavailable" } },
    },
    { id: "network_cut", reply: { status: 0, abort: true } },
  ] as const) {
    test(`when_my_azit_fails_to_load_${kind.id}_there_is_no_dot_or_nickname_and_retry_success_adds_them_without_moving_the_h1`, async ({
      page,
    }) => {
      ON();
      const api = await installApi(page, {
        loggedIn: true,
        nickname: OWNER,
        keepsakes: [],
      });
      await seedDeviceKeys(page, [SHELF_KEY]);
      api.on("GET /me/azit", () => ({ ...kind.reply }));
      await page.goto(AZIT_PATH);
      await expect(failedLine(page)).toBeVisible();
      const before = await headFacts(page, OWNER);
      expectBareHead(before, `실패 ${kind.id}`);
      expect(before.nick).toBeNull();
      api.off("GET /me/azit");
      await retryButton(page).click();
      const after = await waitNick(page, OWNER);
      expectNamedHead(after, "다시 시도 뒤");
      expectSameBox(after.h1!.box, before.h1!.box, "다시 시도 뒤 h1");
    });
  }

  for (const kind of [
    {
      id: "server_error",
      reply: { status: 503, body: { error: "unavailable" } },
    },
    { id: "network_cut", reply: { status: 0, abort: true } },
  ] as const) {
    test(`when_the_session_check_fails_${kind.id}_my_azit_shows_no_dot_or_nickname`, async ({
      page,
    }) => {
      ON();
      const api = await installApi(page, {
        loggedIn: true,
        nickname: OWNER,
        keepsakes: [],
      });
      await seedDeviceKeys(page, [SHELF_KEY]);
      api.on("GET /auth/me", () => ({ ...kind.reply }));
      await page.goto(AZIT_PATH);
      await expect(
        page.getByRole("button", { name: "다시 시도하기", exact: true }),
      ).toBeVisible();
      const text = await page.evaluate(() => document.body.innerText);
      expect(text, "닉네임이 화면에 없다").not.toContain(OWNER);
      expect(DOT_LIKE.test(text), "점 글자가 없다").toBe(false);
    });
  }
});

test.describe("my azit head nickname: where the value comes from (12-22 #677)", () => {
  test("head_nickname_is_the_nickname_of_the_my_azit_response_not_the_profile", async ({
    page,
  }) => {
    ON();
    // 프로필(GET /me/profile)은 "털실", 아지트 응답은 "보리": 머리는 마지막으로 받은 GET /me/azit의 nickname이다
    const api = await installApi(page, {
      loggedIn: true,
      nickname: OWNER,
      keepsakes: [],
    });
    await seedDeviceKeys(page, [SHELF_KEY]);
    api.on("GET /me/azit", (_c, a) => {
      const r = a.meAzit();
      return {
        ...r,
        body: { ...(r.body as Record<string, unknown>), nickname: "보리" },
      };
    });
    await page.goto(AZIT_PATH);
    await waitRoom(page);
    const f = await waitNick(page, "보리");
    expectNamedHead(f, "아지트 응답");
    expect(f.headText).not.toContain(OWNER);
  });

  test("after_changing_the_nickname_in_profile_edit_on_this_device_opening_the_azit_tab_shows_the_new_nickname", async ({
    page,
  }) => {
    ON();
    const api: ProfileApi = await installProfileApi(page);
    const me = api.nickname!;
    api.on("GET /me/azit", (_c, a) => ({
      status: 200,
      body: { nickname: a.nickname, icon: a.icon, keepsakes: [], bubbles: [] },
    }));
    await seedDeviceKeys(page, [SHELF_KEY]);
    await page.goto(AZIT_PATH);
    await waitRoom(page);
    await waitNick(page, me);
    // 같은 기기·같은 탭에서 더보기 → 프로필 수정 → 닉네임 바꾸기 → 더보기 → 아지트 탭(문서를 다시 열지 않는다)
    await tabLink(page, "더보기").click();
    await profileLink(page, me).click();
    await waitProfileReady(page);
    await sendNickname(page, "보리");
    await expect(
      statusWith(page, PROFILE_COPY.toastNicknameChanged),
    ).toBeVisible();
    await backButton(page).click();
    await expect(tabLink(page, "아지트")).toBeVisible();
    await tabLink(page, "아지트").click();
    await waitRoom(page);
    const f = await waitNick(page, "보리");
    expectNamedHead(f, "바꾼 뒤");
    expect(f.headText).not.toContain(me);
  });

  test("after_another_device_changes_the_nickname_the_next_my_azit_response_shows_the_new_nickname", async ({
    page,
  }) => {
    ON();
    const api: ProfileApi = await installProfileApi(page);
    const me = api.nickname!;
    api.on("GET /me/azit", (_c, a) => ({
      status: 200,
      body: { nickname: a.nickname, icon: a.icon, keepsakes: [], bubbles: [] },
    }));
    await seedDeviceKeys(page, [SHELF_KEY]);
    await page.goto(AZIT_PATH);
    await waitRoom(page);
    await waitNick(page, me);
    api.changeNicknameFromAnotherDevice("보리");
    await page.reload();
    await waitRoom(page);
    const f = await waitNick(page, "보리");
    expectNamedHead(f, "다른 기기");
    expect(f.headText).not.toContain(me);
  });
});

test.describe("my azit head nickname: account change (web-client-auth session generation)", () => {
  const A_NICK = "포근눈송이";
  const B_NICK = "솔방울";

  for (const when of [
    "before_b_opens_the_azit",
    "while_b_is_on_the_azit",
  ] as const) {
    test(`late_my_azit_response_of_the_account_before_logout_never_shows_its_nickname_${when}`, async ({
      page,
    }) => {
      ON();
      const acc: Accounts = { who: "A", bDiaryCalls: 0 };
      await page.addInitScript(textWatch([A_NICK]));
      const api = await installDiaryApi(page, { seasons: [] });
      addAccounts(api, acc);
      const g = gate();
      let held = 0;
      let answeredA = 0;
      api.on("GET /me/azit", async () => {
        if (acc.who === "B")
          return {
            status: 200,
            body: { nickname: B_NICK, icon: null, keepsakes: [], bubbles: [] },
          };
        if (acc.who === "A") {
          // A의 응답은 A가 로그인한 지금 만들고, 문이 열릴 때까지 붙잡는다
          const reply = {
            status: 200,
            body: { nickname: A_NICK, icon: null, keepsakes: [], bubbles: [] },
          };
          held += 1;
          await g.wait;
          answeredA += 1;
          return reply;
        }
        return undefined;
      });
      await seedDeviceKeys(page, [SHELF_KEY]);
      await page.goto(AZIT_PATH);
      await expect.poll(() => held, { message: "A의 GET /me/azit" }).toBe(1);
      await logOutFromMore(page);
      await logInAsB(page, acc);
      await clearSeen(page);
      if (when === "before_b_opens_the_azit") {
        g.open();
        await expect.poll(() => answeredA).toBe(1);
      }
      await tabItem(page, "아지트").click();
      await expect.poll(() => new URL(page.url()).pathname).toBe(AZIT_PATH);
      // 로그아웃이 책장 장면 표시를 지웠다(azit-tab/logout.e2e.ts): B는 첫 책장 장면을 먼저 본다
      await expect(shelfTitle(page)).toBeVisible();
      await placeButton(page).click();
      await expect(shelfTitle(page)).toHaveCount(0);
      await waitRoom(page);
      await waitNick(page, B_NICK);
      if (when === "while_b_is_on_the_azit") {
        g.open();
        await expect.poll(() => answeredA).toBe(1);
      }
      // 없음을 보는 창: 늦은 응답이 화면에 닿을 시간(고정 기다림은 이 한 곳, diary/late-response.e2e.ts와 같다)
      await page.waitForTimeout(600);
      const f = await waitNick(page, B_NICK);
      expectNamedHead(f, "B의 아지트");
      expect(f.headText).not.toContain(A_NICK);
      expect(await seenTexts(page), "A의 닉네임이 B의 화면에 보인 적").toEqual(
        [],
      );
    });
  }
});

test.describe("visited azit head is unchanged (12-22 #677)", () => {
  test("visited_azit_head_has_no_middle_dot_and_no_my_azit_title", async ({
    page,
  }) => {
    SIZE_SET();
    await openVisit(page, []);
    await eachWidth(page, async (w) => {
      const top = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of Array.from(
          document.querySelectorAll<HTMLElement>("body *"),
        )) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0 || r.top >= 100 || r.bottom <= 0)
            continue;
          for (const n of Array.from(el.childNodes))
            if (n.nodeType === Node.TEXT_NODE) out.push(n.textContent ?? "");
        }
        return out.join(" ");
      });
      expect(top, `${w}: 머리에 O 닉네임`).toContain(O);
      expect(
        DOT_LIKE.test(top),
        `${w}: 남의 머리에 가운뎃점 없음 (${top})`,
      ).toBe(false);
      expect(top, `${w}: 남의 머리는 "나의 아지트"가 아니다`).not.toContain(
        TITLE,
      );
    });
    await expect(page.getByText(TITLE, { exact: true })).toHaveCount(0);
  });
});
