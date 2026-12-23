// #675 2절: 고른 선택지 표시. 쓰는 곳 셋(1단계 질문 세트 카드, 4단계 "누가" 카드, 관리 "누가" 시트)이 같은 규칙이다.
// 명세: flows 10 "고른 선택지 표시"(표의 "시험할 수 있는 문장" 세 줄, 포커스, 스크린리더, "색만으로 알리지 않는다"),
// system.md `--cta-soft`(남색 #FFE9D2, 초록 #FFF4CF, "고른 선택지 카드 바탕"). 대표 12-22 #675 2절 "안 A · 바탕 채움 + 눌림 + 체크".
// 첫 시즌 색 테마는 남색이다(flows 10 "색 테마"). 그래서 기대 바탕은 #FFE9D2 = rgb(255, 233, 210).
//
// 카드를 재는 법(README "정한 것"): radio에서 위로, 다른 radio를 담지 않는 가장 큰 조상이 카드 뿌리다.
// 카드 상자 = 카드 뿌리(포함) 안에서 바탕을 칠한 보이는 요소 중 가장 넓은 것. 체크 = 고르면 새로 보이는 요소.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi } from "../flow-04/fake-api";
import {
  dialog,
  linkCard,
  manageRow,
  onlyMeCard,
  openStep1,
  setCard,
  toStep4,
} from "../flow-04/helpers";
import { blurAll } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CTA_SOFT_NIGHT = "rgb(255, 233, 210)";

interface Look {
  bg: string;
  shadowY: number;
  top: number;
  outline: string[];
  boxShadow: string;
  /** 보이는 요소 자리 표시(카드 뿌리에서의 차례 경로) → 읽기 프로그램에서 숨었나 */
  shown: Record<string, boolean>;
}

async function look(radio: Locator): Promise<Look> {
  return radio.evaluate((el) => {
    const isRadio = (x: Element) =>
      x.getAttribute("role") === "radio" ||
      (x instanceof HTMLInputElement && x.type === "radio");
    let root: Element = el;
    for (;;) {
      const parent: Element | null = root.parentElement;
      if (!parent) break;
      const others = Array.from(parent.querySelectorAll("*")).filter(
        (x) => isRadio(x) && x !== el && !el.contains(x) && !x.contains(el),
      );
      if (others.length > 0) break;
      root = parent;
    }
    const opacityTo = (e: Element) => {
      let o = 1;
      for (let x: Element | null = e; x; x = x.parentElement) {
        o *= Number(getComputedStyle(x).opacity);
        if (x === root) break;
      }
      return o;
    };
    const visible = (e: Element) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return (
        r.width > 0 &&
        r.height > 0 &&
        cs.visibility !== "hidden" &&
        cs.display !== "none" &&
        opacityTo(e) > 0
      );
    };
    const all = [root, ...Array.from(root.querySelectorAll("*"))].filter(
      (e) => !(e instanceof SVGElement && e.ownerSVGElement),
    );
    const transparent = /^(transparent|rgba\(\d+,\s*\d+,\s*\d+,\s*0\))$/;
    let card: Element = el;
    let best = -1;
    for (const e of all) {
      if (!visible(e)) continue;
      if (transparent.test(getComputedStyle(e).backgroundColor)) continue;
      const r = e.getBoundingClientRect();
      if (r.width * r.height > best) {
        best = r.width * r.height;
        card = e;
      }
    }
    const shadowOf = (e: Element) => getComputedStyle(e).boxShadow;
    const shadow = shadowOf(card) !== "none" ? shadowOf(card) : shadowOf(el);
    let shadowY = 0;
    if (shadow !== "none") {
      for (const part of shadow.split(/,(?![^(]*\))/)) {
        if (/inset/.test(part)) continue;
        const m = /(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/.exec(part);
        if (m) shadowY = Math.max(shadowY, Number(m[2]));
      }
    }
    const path = (e: Element) => {
      const out: number[] = [];
      for (
        let x: Element = e;
        x !== root && x.parentElement;
        x = x.parentElement
      ) {
        out.unshift(Array.from(x.parentElement.children).indexOf(x));
      }
      return out.join(".");
    };
    const hiddenFromReaders = (e: Element) => {
      for (let x: Element | null = e; x; x = x.parentElement) {
        if (x.getAttribute("aria-hidden") === "true") return true;
        if (x === root) break;
      }
      return false;
    };
    const shown: Record<string, boolean> = {};
    for (const e of all) if (visible(e)) shown[path(e)] = hiddenFromReaders(e);
    return {
      bg: getComputedStyle(card).backgroundColor,
      shadowY,
      top: card.getBoundingClientRect().top,
      outline: [
        getComputedStyle(el).outlineStyle,
        getComputedStyle(card).outlineStyle,
      ],
      boxShadow: shadow,
      shown,
    };
  });
}

/** 포커스 없이 잰다. 바탕이 고른 값이 될 때까지(전환 효과) 기다린다 */
async function settledLook(
  page: Page,
  radio: Locator,
  chosen: boolean,
): Promise<Look> {
  await blurAll(page);
  if (chosen)
    await expect
      .poll(async () => (await look(radio)).bg, {
        message: "고른 카드 바탕(--cta-soft)",
      })
      .toBe(CTA_SOFT_NIGHT);
  await page.waitForTimeout(350);
  return look(radio);
}

const nameOf = async (radio: Locator) =>
  (await radio.ariaSnapshot()).replace(/\s*\[checked(=[^\]]*)?\]/g, "").trim();

interface Place {
  id: string;
  open: (page: Page) => Promise<{ chosen: Locator; other: Locator }>;
}

const PLACES: Place[] = [
  {
    id: "set_card",
    open: async (page) => {
      await installApi(page, { loggedIn: true });
      await openStep1(page);
      return {
        chosen: setCard(page, "연말 회고"),
        other: setCard(page, "관계 회고"),
      };
    },
  },
  {
    id: "who_card",
    open: async (page) => {
      await installApi(page, { loggedIn: true });
      await toStep4(page);
      return { chosen: linkCard(page), other: onlyMeCard(page) };
    },
  },
  {
    id: "manage_who_sheet",
    open: async (page) => {
      const api = await installApi(page, { loggedIn: true, seasons: [{}] });
      await page.goto(`/i/${api.season.invite_code}/manage`);
      await expect(
        page.getByRole("heading", { name: "시즌 관리" }),
      ).toBeVisible();
      await manageRow(page, "누가").click();
      const sheet = dialog(page);
      await expect(sheet).toBeVisible();
      return {
        chosen: sheet.getByRole("radio", { name: /^링크가 있는 사람/ }),
        other: sheet.getByRole("radio", { name: /^나만/ }),
      };
    },
  },
];

for (const place of PLACES) {
  test.describe(`chosen look: ${place.id}`, () => {
    test(`${place.id}_chosen_card_background_is_cta_soft_and_the_other_is_not`, async ({
      page,
    }) => {
      const { chosen, other } = await place.open(page);
      await expect(chosen).toHaveAttribute("aria-checked", "true");
      const c = await settledLook(page, chosen, true);
      const o = await look(other);
      expect(
        c.bg,
        'aria-checked="true" 카드 바탕 = 남색 테마 --cta-soft #FFE9D2',
      ).toBe(CTA_SOFT_NIGHT);
      expect(o.bg, "안 고른 카드는 종이 바탕").not.toBe(CTA_SOFT_NIGHT);
      await other.click();
      await expect(other).toHaveAttribute("aria-checked", "true");
      expect((await settledLook(page, other, true)).bg).toBe(CTA_SOFT_NIGHT);
      expect(
        (await look(chosen)).bg,
        "고름이 옮겨 가면 바탕도 돌아간다",
      ).not.toBe(CTA_SOFT_NIGHT);
    });

    test(`${place.id}_chosen_card_shows_a_check_hidden_from_readers_and_the_other_has_none`, async ({
      page,
    }) => {
      const { chosen, other } = await place.open(page);
      const otherBefore = await settledLook(page, other, false);
      const chosenBefore = await look(chosen);
      const otherName = await nameOf(other);
      await other.click();
      await expect(other).toHaveAttribute("aria-checked", "true");
      const otherAfter = await settledLook(page, other, true);
      const chosenAfter = await look(chosen);
      const added = Object.keys(otherAfter.shown).filter(
        (k) => !(k in otherBefore.shown),
      );
      expect(added.length, "고르면 체크 원이 새로 보인다").toBeGreaterThan(0);
      for (const k of added)
        expect(otherAfter.shown[k], "체크 원은 읽지 않는다(aria-hidden)").toBe(
          true,
        );
      const gone = Object.keys(chosenBefore.shown).filter(
        (k) => !(k in chosenAfter.shown),
      );
      expect(
        gone.length,
        'aria-checked="false"가 된 카드에서 체크 원이 사라진다',
      ).toBeGreaterThan(0);
      expect(await nameOf(other), "체크가 읽는 이름을 바꾸지 않는다").toBe(
        otherName,
      );
    });

    test(`${place.id}_chosen_and_other_cards_share_the_outline_style_without_focus`, async ({
      page,
    }) => {
      const { chosen, other } = await place.open(page);
      const c = await settledLook(page, chosen, true);
      const o = await look(other);
      expect(c.outline, "바깥 줄(outline)을 고른 표시로 쓰지 않는다").toEqual(
        o.outline,
      );
    });

    // 12-22 system.md 3절 "모든 카드 그림자 없음"(#691 조각 A): 고르기 전·후 모두 그림자가 없고, 고르면 내려앉는다
    test(`${place.id}_chosen_card_has_no_shadow_and_sits_lower`, async ({
      page,
    }) => {
      const { other } = await place.open(page);
      const before = await settledLook(page, other, false);
      await other.click();
      await expect(other).toHaveAttribute("aria-checked", "true");
      const after = await settledLook(page, other, true);
      expect(before.boxShadow, "고르기 전 카드: 그림자 없음").toBe("none");
      expect(after.boxShadow, "고른 카드: 그림자 없음").toBe("none");
      expect(after.top, "눌림: 카드가 내려앉는다").toBeGreaterThan(
        before.top + 0.4,
      );
    });
  });
}

test("set_card_keyboard_focus_ring_on_the_chosen_card_is_visible", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "WebKit은 기본 설정에서 Tab이 radio 묶음을 건너뛸 수 있다",
  );
  const { chosen } = await (PLACES[0] as Place).open(page);
  const rest = await settledLook(page, chosen, true);
  let reached = false;
  for (let i = 0; i < 12 && !reached; i += 1) {
    await page.keyboard.press("Tab");
    reached = await chosen.evaluate(
      (el) =>
        el === document.activeElement || el.contains(document.activeElement),
    );
  }
  expect(reached, "Tab으로 고른 카드에 닿는다").toBe(true);
  const focused = await look(chosen);
  const ringShown =
    focused.outline.some((s) => s !== "none") &&
    focused.outline.join() !== rest.outline.join()
      ? true
      : focused.boxShadow !== rest.boxShadow;
  expect(
    ringShown,
    "키보드 포커스 고리는 따로 보인다(바깥 줄이나 고리 그림자가 바뀐다)",
  ).toBe(true);
});
