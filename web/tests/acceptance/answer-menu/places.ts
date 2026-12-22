// 답 동작 메뉴(⋯ → 작은 메뉴)를 세 곳에서 여는 손잡이와 관찰 도구(#700).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "적용 범위":
// 다이어리 목록 카드의 ⋯, 다이어리 한 장 화면의 ⋯, 마당 내 답 읽기의 ⋯(03-answer.md "내 답 읽기의 [지우기]", Q3-525a P2).
// 셀렉터는 역할·접근 가능한 이름만 쓴다. 다른 폴더의 가짜 API·손잡이를 그대로 쓴다(그 폴더 파일은 고치지 않는다).
import {
  expect,
  type CDPSession,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  actionMenu,
  actionsButton,
  diaryAnswer,
  openDiary,
  yearEnd,
} from "../diary/helpers";
import {
  card,
  onePage,
  openCard,
  openList,
  answers,
} from "../season-view/helpers";
import { q } from "../flow-02/fake-api";
import {
  installLinkBefore,
  moreButton,
  openMineBefore,
} from "../madang-delete/fixtures";

export { actionMenu };

/** ⋯와 메뉴의 읽는 이름(flows 11 "포커스" 표: 메뉴 이름은 ⋯의 읽는 이름과 같다) */
export const ACTIONS_NAME = "이 답에 할 수 있는 것";

/** 세 곳(flows 11 #700 "적용 범위") */
export const PLACES = ["diary-card", "diary-page", "madang-read"] as const;
export type Place = (typeof PLACES)[number];

/** 다이어리 목록 카드의 질문(공개 전 링크 시즌, 보이는 답: 줄은 고치기·나만 보기로 바꾸기·지우기) */
export const CARD_QS = [
  "가 장면에서 떠올린 것은?",
  "나 장면에서 떠올린 것은?",
  "다 장면에서 떠올린 것은?",
];

export interface Opened {
  place: Place;
  /** 이 곳의 ⋯ */
  more: Locator;
}

/**
 * 그곳 화면을 열고 ⋯가 보일 때까지 기다린다. 메뉴는 열지 않는다.
 * - diary-card: 다이어리 시즌 안 화면(공개 전 링크 시즌), 첫 카드의 ⋯
 * - diary-page: 다이어리 시즌 안 화면(공개 후 링크 시즌) → 첫 카드를 눌러 연 한 장 화면의 ⋯
 * - madang-read: 공개 전 마당 → 질문 시트 → 내 답 읽기 머리의 ⋯(줄은 "지우기" 하나)
 */
export async function openPlace(page: Page, place: Place): Promise<Opened> {
  let more: Locator;
  if (place === "diary-card") {
    await openDiary(page, {
      seasons: [
        yearEnd(
          CARD_QS.map((question, i) => ({
            question,
            body: `${i + 1}번째 답: 창가에 앉아 귤을 까먹은 저녁.`,
          })),
        ),
      ],
    });
    more = actionsButton(diaryAnswer(page, CARD_QS[0] ?? ""));
  } else if (place === "diary-page") {
    const o = await openList(page, "diary", { answers: answers(3) });
    const q0 = o.questions[0] ?? "";
    await expect(card(page, q0)).toBeVisible();
    await openCard(page, q0);
    more = onePage(page).getByRole("button", {
      name: ACTIONS_NAME,
      exact: true,
    });
  } else {
    await installLinkBefore(page, {
      mine: [
        { question: 0, body: "뜨개질로 만든 목도리를 선물한 날" },
        { question: 1, body: "창문 열고 환기하기" },
      ],
    });
    await openMineBefore(page, q(0));
    more = moreButton(page);
  }
  await expect(more).toBeVisible();
  return { place, more };
}

/** 메뉴의 줄 모두(위에서 아래 차례) */
export const rows = (page: Page) => actionMenu(page).getByRole("menuitem");

export interface HighlightState {
  /** 메뉴 안에서 data-highlighted가 붙은 요소 수 */
  highlighted: number;
  /** 포커스가 메뉴 상자 자체에 있다 */
  focusOnMenu: boolean;
  /** 포커스가 메뉴 줄(menuitem)에 있다 */
  focusOnRow: boolean;
  /** 포커스가 있는 줄의 이름(없으면 null) */
  focusedRow: string | null;
}

/** 지금 메뉴의 강조·포커스 상태(flows 11 #700 "포커스" 표) */
export async function highlightState(page: Page): Promise<HighlightState> {
  return page.evaluate(() => {
    const menu = document.querySelector('[role="menu"]');
    const a = document.activeElement;
    const row = a?.closest('[role="menuitem"]') ?? null;
    return {
      highlighted: menu
        ? menu.querySelectorAll("[data-highlighted]").length
        : 0,
      focusOnMenu: menu !== null && a === menu,
      focusOnRow: row !== null && menu !== null && menu.contains(row),
      focusedRow: row ? (row.textContent ?? "").trim() : null,
    };
  });
}

/** 포인터로 엶의 상태: 어느 줄도 강조·포커스 없음, 포커스는 메뉴 상자(flows 11 #700 "포커스" 표 1줄) */
export async function expectPointerOpenedState(
  page: Page,
  why = "",
): Promise<void> {
  const menu = actionMenu(page);
  await expect(menu, `${why} 메뉴가 열려 있다`).toBeVisible();
  await expect(menu, `${why} 포커스는 메뉴 상자`).toBeFocused();
  const s = await highlightState(page);
  expect(s.focusOnRow, `${why} 포커스가 줄에 없다`).toBe(false);
  expect(s.highlighted, `${why} 강조(data-highlighted)된 줄이 없다`).toBe(0);
}

/** 키보드로 엶·첫 화살표 뒤: 첫 줄에 포커스·강조, 다른 줄은 아님 */
export async function expectFirstRowFocused(
  page: Page,
  why = "",
): Promise<void> {
  const first = rows(page).first();
  await expect(first, `${why} 첫 줄에 포커스`).toBeFocused();
  const s = await highlightState(page);
  expect(s.highlighted, `${why} 강조는 한 줄`).toBeLessThanOrEqual(1);
}

/**
 * 메뉴가 ms 동안 한 번도 사라지지 않았는가. 화면 안에서 애니메이션 프레임마다 본다.
 * "손을 뗀 뒤에도 열린 채 남는다"(flows 11 #700 "열기" 1줄)는 시간이 지난 뒤의 상태라 정해진 시간을 지켜본다.
 * (화면 상태를 기다리는 대신 시간으로 기다리는 것이 아니다: 이 시간 자체가 명세의 조건이다.)
 */
export async function menuStaysFor(page: Page, ms: number): Promise<boolean> {
  return page.evaluate(
    (dur) =>
      new Promise<boolean>((resolve) => {
        const end = performance.now() + dur;
        let ok = true;
        const tick = () => {
          const m = document.querySelector<HTMLElement>('[role="menu"]');
          if (!m || !m.checkVisibility()) ok = false;
          if (performance.now() < end) requestAnimationFrame(tick);
          else resolve(ok);
        };
        tick();
      }),
    ms,
  );
}

/** 메뉴가 ms 동안 한 번도 나타나지 않았는가(열리지 않아야 하는 경우) */
export async function menuNeverAppearsFor(
  page: Page,
  ms: number,
): Promise<boolean> {
  return page.evaluate(
    (dur) =>
      new Promise<boolean>((resolve) => {
        const end = performance.now() + dur;
        let never = true;
        const tick = () => {
          if (document.querySelector('[role="menu"]')) never = false;
          if (performance.now() < end) requestAnimationFrame(tick);
          else resolve(never);
        };
        tick();
      }),
    ms,
  );
}

/** 요소의 가운데 점 */
export async function centerOf(l: Locator): Promise<{ x: number; y: number }> {
  const b = await l.boundingBox();
  if (!b) throw new Error("요소가 보이지 않는다");
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** 보이는 창(dialog·alertdialog) 수. "아무 일도 없다"를 볼 때 앞뒤를 견준다 */
export const visibleWindows = (page: Page) =>
  page
    .getByRole("dialog")
    .or(page.getByRole("alertdialog"))
    .filter({ visible: true });

/**
 * Chromium 터치(CDP Input.dispatchTouchEvent). 누르고·움직이고·떼는 사이를 나눠야 하는 시험(길게 누름,
 * 누른 채 미끄러짐, 끌어 스크롤)에만 쓴다. Playwright의 터치 API는 tap(한 번에 누르고 뗌)뿐이다.
 * WebKit에는 이 길이 없어서 그 시험은 Chromium에서만 돈다(같은 규칙의 마우스 시험은 두 브라우저에서 돈다).
 */
export class Touch {
  private constructor(private readonly s: CDPSession) {}
  static async open(page: Page): Promise<Touch> {
    return new Touch(await page.context().newCDPSession(page));
  }
  async start(x: number, y: number): Promise<void> {
    await this.s.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
  }
  async move(x: number, y: number): Promise<void> {
    await this.s.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y }],
    });
  }
  async end(): Promise<void> {
    await this.s.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }
  /** (x0, y0)에서 (x1, y1)까지 n걸음으로 끈다 */
  async drag(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    n = 8,
  ): Promise<void> {
    for (let i = 1; i <= n; i += 1) {
      await this.move(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
    }
  }
}

type Box = { x: number; y: number; width: number; height: number };
const inBox = (b: Box, x: number, y: number) =>
  x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;

/** 메뉴 밖의 한 점과 끄는 길의 끝 */
export interface OutsidePoint {
  x: number;
  y: number;
  /** 40px 끈 끝(메뉴에서 멀어지는 쪽) */
  y2: number;
}

/**
 * 메뉴 밖의 점을 화면에서 잰다(명세 "메뉴 밖 누름": 메뉴 상자와 그 ⋯ 밖): 메뉴 상자의 아래(자리가 없으면 위) 60px, 화면 왼쪽 20px.
 * 메뉴는 좌우 10px까지 붙을 수 있어(M-3, 360폭 마당 글쓰기에서 m.x = 10) 가로가 아니라 세로로 비켜 선다.
 * 점과 끄는 길(40px)이 메뉴·⋯ 상자 밖이고, 그 점의 맨 위 요소가 메뉴·⋯가 아닌지 확인한다. 그 아래가 무엇인지(덮개 요소 등)는 가정하지 않는다.
 */
export async function outsidePoint(
  page: Page,
  o: Opened,
): Promise<OutsidePoint> {
  const m = await actionMenu(page).boundingBox();
  const k = await o.more.boundingBox();
  if (!m || !k) throw new Error("메뉴나 ⋯가 보이지 않는다");
  const vh = page.viewportSize()?.height ?? 0;
  const x = 20;
  const below = m.y + m.height + 60;
  const down = below + 40 < vh - 90;
  const y = down ? below : m.y - 60;
  const y2 = down ? y + 40 : y - 40;
  for (const yy of [y, y2]) {
    expect(yy, "누르는 점이 화면 안").toBeGreaterThan(0);
    expect(inBox(m, x, yy), "누르는 점·끄는 길이 메뉴 밖").toBe(false);
    expect(inBox(k, x, yy), "누르는 점·끄는 길이 ⋯ 밖").toBe(false);
  }
  await expectNotOnMenuOrMore(page, x, y);
  return { x, y, y2 };
}

/** (x, y)의 맨 위 요소가 메뉴 안도 ⋯도 아니다 */
export async function expectNotOnMenuOrMore(
  page: Page,
  x: number,
  y: number,
): Promise<void> {
  const top = await page.evaluate(
    ([px, py, name]) => {
      const el = document.elementFromPoint(px, py);
      return {
        menu: el?.closest('[role="menu"]') != null,
        more: el?.closest(`button[aria-label="${name}"]`) != null,
      };
    },
    [x, y, ACTIONS_NAME] as const,
  );
  expect(top.menu, "누르는 점이 메뉴 위가 아니다").toBe(false);
  expect(top.more, "누르는 점이 ⋯ 위가 아니다").toBe(false);
}

/** 상자 안인가 */
export const isInBox = inBox;

/**
 * 메뉴 밖에서 시작해 끌어 뗀다(click이 오지 않는 누름).
 * Chromium: CDP 터치로 40px 끈다. WebKit: CDP 터치가 없어 마우스로 누르고 40px 끌어 뗀다(누른 요소와 뗀 요소가 다를 수 있다).
 */
export async function outsideDrag(
  page: Page,
  o: Opened,
  browserName: string,
): Promise<OutsidePoint> {
  const p = await outsidePoint(page, o);
  if (browserName === "chromium") {
    const t = await Touch.open(page);
    await t.start(p.x, p.y);
    await t.drag(p.x, p.y, p.x, p.y2, 6);
    await t.end();
  } else {
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x, p.y2, { steps: 6 });
    await page.mouse.up();
  }
  return p;
}

/** 두 애니메이션 프레임을 넘긴다(시간이 아니라 프레임) */
export async function twoFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
}

/** target에 pointer 이벤트만(pointerdown·pointerup) 보내고 click은 보내지 않는다(아이폰 길게 누름 꼴) */
export async function pointerPressWithoutClick(
  page: Page,
  target: Locator,
): Promise<void> {
  const c = await centerOf(target);
  await target.evaluate(
    (el, [x, y]) => {
      const init = {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: y,
        button: 0,
      };
      el.dispatchEvent(
        new PointerEvent("pointerdown", { ...init, buttons: 1 }),
      );
      el.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
    },
    [c.x, c.y] as const,
  );
  await twoFrames(page);
}

/**
 * 누름 없는 click: 키보드(Enter·Space)·화면 읽기가 보내는 click과 같은 꼴로 target에 보낸다.
 * detail은 0이다. UI Events: 키보드 등 포인터가 아닌 활성화로 생긴 click의 detail은 0. React Aria isVirtualClick도
 * `detail === 0 && !pointerType`으로 가른다. detail 1인 click은 브라우저가 누름 없이 보내지 않는 꼴이다(#700 QA 4차).
 */
export async function bareClickOn(target: Locator): Promise<void> {
  await target.evaluate((el) =>
    el.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }),
    ),
  );
}

/**
 * 옛 브라우저의 손가락 탭(click이 PointerEvent가 아니라 MouseEvent로 오는 판, 예: iOS 16 Safari)을 흉내 낸다:
 * target에 pointerdown·pointerup(pointerType touch) 뒤 MouseEvent click(detail 1)을 한 번에 보낸다.
 */
export async function legacyMouseEventTap(target: Locator): Promise<void> {
  const c = await centerOf(target);
  await target.evaluate(
    (el, [x, y]) => {
      const init = {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: 9,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: y,
        button: 0,
      };
      el.dispatchEvent(
        new PointerEvent("pointerdown", { ...init, buttons: 1 }),
      );
      el.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
      el.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          detail: 1,
          clientX: x,
          clientY: y,
          button: 0,
        }),
      );
    },
    [c.x, c.y] as const,
  );
}
