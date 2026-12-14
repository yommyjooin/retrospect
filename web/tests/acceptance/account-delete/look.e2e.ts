// 계정 삭제 화면 모양(이슈 #233, 12-10 대표 결정): 머리 ← 픽셀 아이콘(C-198a), 인증번호 단계 테마 바탕(D-195h B)·
// 아래 "그만두기" 없음(D-195e A), 미리 보기 "지워지는 것" 묶음 카드(D-195d A, P-5), 확인 503 문장은 먹 글 꼬리표(Q12-184b B, O-6·O-7).
// 명세: design/current/flow-12-account-delete.md(화면 목록 P-5·O-1·O-3·O-6·O-7, "토큰 이름" 모양·바탕 줄, "대표가 고를 것" 표),
// design/current/season-head-icons.md 5절, docs/design/flows/12-more.md 12절 화면 순서 2, system.md 1-3·1-4·3·4절.
// 동작(요청·문구)은 delete.e2e.ts. 이 파일은 모양만 본다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi, type FakeApi } from "../flow-04/fake-api";
import { exactly, otpField } from "../flow-04/helpers";
import {
  INK_SPEC,
  expectOtpHeadBack,
  expectPixelIcon,
  headerIcons,
} from "../flow-04/pixel-icon";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const PREVIEW = {
  answer_count: 37,
  seasons_to_delete: [
    {
      id: "3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10",
      title: "시험 삼아 만든 시즌",
    },
  ],
  seasons_to_keep: [
    {
      id: "8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21",
      title: "우리들의 크리스마스",
    },
  ],
};
/** 정한 문구 */
const CODE_TITLE = "문자로 온 6자리를 적어 주세요"; // 12-06 9차
const VERIFY_503_LINE = "아직 아무것도 지워지지 않았어요."; // 12-07
const SEND_503_LINE = "010-****-5678로 문자를 보내지 못했을 수 있어요"; // 12-06 12차

const getCode = (p: Page) => p.getByRole("button", { name: /^인증번호 받기/ });
const giveUp = (p: Page) =>
  p
    .getByRole("button", { name: "그만두기", exact: true })
    .or(p.getByRole("link", { name: "그만두기", exact: true }));
const confirmAgain = (p: Page) =>
  p.getByRole("button", { name: "다시 확인", exact: true });
/** "지워지는 것" 첫 줄. 범위는 정함(12-06 6·7차), 문장은 임시라 "휴대폰 번호"로 시작하는지만 본다 */
const phoneRow = (p: Page) =>
  p.getByRole("listitem").filter({ hasText: /^\s*휴대폰 번호/ });

async function openPreview(page: Page): Promise<FakeApi> {
  const api = await installApi(
    page,
    { loggedIn: true, deletePreview: PREVIEW },
    { clock: false },
  );
  await page.goto("/more/delete");
  await expect(getCode(page)).toBeVisible();
  return api;
}

async function toCodeStep(page: Page): Promise<FakeApi> {
  const api = await openPreview(page);
  await getCode(page).click();
  await expect(otpField(page)).toBeVisible();
  return api;
}

interface Surface {
  /** 글 뒤로 처음 칠해진 바탕색 */
  background: string;
  /** var(--bg) / var(--paper) / var(--on-bg) / var(--ink) / var(--err)가 이 자리에서 풀린 색(없으면 빈 글) */
  bg: string;
  paper: string;
  onBg: string;
  ink: string;
  err: string;
  /** 글의 계산된 색·굵기 */
  color: string;
  weight: string;
}

/** 요소 뒤 바탕(조상 중 처음으로 칠해진 background-color)과 이 자리의 토큰 값 */
function surfaceOf(target: Locator): Promise<Surface> {
  return target.evaluate((el) => {
    const SENTINEL = "rgb(1, 2, 3)";
    const token = (name: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name}, ${SENTINEL})`;
      (el.parentElement ?? document.body).appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c === SENTINEL ? "" : c;
    };
    let background = "transparent";
    for (let e: Element | null = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) {
        background = c;
        break;
      }
    }
    const cs = getComputedStyle(el);
    return {
      background,
      bg: token("--bg"),
      paper: token("--paper"),
      onBg: token("--on-bg"),
      ink: token("--ink"),
      err: token("--err"),
      color: cs.color,
      weight: cs.fontWeight,
    };
  });
}

test.describe("header back icon", () => {
  test("delete_preview_header_back_is_the_pixel_back_icon_on_paper_without_shadow", async ({
    page,
  }) => {
    await openPreview(page);
    const icons = await headerIcons(page);
    expect(icons, "미리 보기 머리 아이콘은 ← 하나").toHaveLength(1);
    const [back] = icons;
    if (!back) return;
    expectPixelIcon(back, "back", "paper", "계정 삭제 미리 보기 머리 ←");
  });

  test("delete_code_step_header_back_is_the_pixel_back_icon_and_the_only_icon", async ({
    page,
  }) => {
    await toCodeStep(page);
    const icons = await headerIcons(page);
    expect(icons, "인증번호 머리 아이콘은 ← 하나").toHaveLength(1);
    const [back] = icons;
    if (!back) return;
    // 인증번호 단계는 테마 바탕이다(D-195h B). 아이콘 모양은 5절 원본 그대로, 색은 면의 글자색(--tx = --on-bg)
    expect(back.bitmap).toEqual([
      "...K...",
      "..K....",
      ".K.....",
      "KKKKKKK",
      ".K.....",
      "..K....",
      "...K...",
    ]);
    expect(back.viewBox).toBe("0 0 7 7");
    expect(Math.round(back.svgW)).toBe(21);
    expect(Math.round(back.controlW)).toBe(48);
    expect(back.ariaHidden).toBe("true");
    expect(back.strokes.every((s) => s === "none")).toBe(true);
    expect(back.fills.every((f) => f === back.color)).toBe(true);
    expect(back.shapeRendering.every((s) => s === "crispedges")).toBe(true);
    expect(back.ariaLabel?.trim() ?? "").not.toBe("");
  });
});

test.describe("code step", () => {
  test("code_step_background_is_the_theme_not_paper", async ({ page }) => {
    await toCodeStep(page);
    const title = page.getByText(CODE_TITLE, { exact: true });
    await expect(title).toBeVisible();
    const s = await surfaceOf(title);
    expect(s.paper, "--paper 토큰이 있다").not.toBe("");
    expect(s.background, "인증번호 단계 바탕은 종이가 아니다").not.toBe(
      s.paper,
    );
    if (s.bg)
      expect(s.background, "인증번호 단계 바탕 = 테마 바탕 var(--bg)").toBe(
        s.bg,
      );
    // 테마 바탕 위 글자색은 --on-bg(system.md 1-4), 먹이 아니다
    expect(s.color).toBe(s.onBg || "rgb(255, 255, 255)");
    expect(s.color).not.toBe(s.ink || INK_SPEC);
  });

  test("preview_stays_on_paper", async ({ page }) => {
    await openPreview(page);
    const s = await surfaceOf(getCode(page));
    const row = await surfaceOf(phoneRow(page).first());
    expect(s.paper).not.toBe("");
    // 미리 보기는 .phone.paper(웹 surface-paper). 카드도 종이다
    expect(row.background).toBe(row.paper);
    const heading = await surfaceOf(page.getByRole("heading").first());
    expect(heading.background).toBe(heading.paper);
  });

  test("code_step_has_no_give_up_button_only_the_head_back", async ({
    page,
  }) => {
    await toCodeStep(page);
    await expect(otpField(page)).toBeVisible();
    await expect(giveUp(page)).toHaveCount(0);
    expect(await headerIcons(page)).toHaveLength(1);
  });

  test("code_step_after_send_503_has_no_give_up_button_either", async ({
    page,
  }) => {
    const api = await openPreview(page);
    api.on("POST /me/delete/otp", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await getCode(page).click();
    await expect(page.getByText(SEND_503_LINE, { exact: false })).toBeVisible();
    await expect(giveUp(page)).toHaveCount(0);
  });

  // 12-11 #290: 로그인 시트 인증번호 단계의 ←와 같은 부품(시안 otp-header-back-1214.md "머리 ← 부품", "다른 값은 없다").
  // 같은 검사(expectOtpHeadBack)를 flow-01/login-errors.e2e.ts의 로그인 시트 ←에도 건다. 동작은 flows 12 그대로(아래 테스트).
  test("delete_code_step_head_back_has_the_same_shape_size_and_place_as_the_login_sheet_back", async ({
    page,
  }) => {
    await toCodeStep(page);
    const [back] = await headerIcons(page);
    expect(back?.ariaLabel ?? "").not.toBe("");
    if (!back?.ariaLabel) return;
    await expectOtpHeadBack(
      page.getByRole("button", { name: back.ariaLabel, exact: true }).first(),
      page.getByText(CODE_TITLE, { exact: true }),
      "계정 삭제 인증번호 ←",
    );
  });

  test("code_step_head_back_leaves_without_deleting", async ({ page }) => {
    const api = await toCodeStep(page);
    const [back] = await headerIcons(page);
    expect(back?.ariaLabel ?? "").not.toBe("");
    if (!back?.ariaLabel) return;
    await page
      .getByRole("button", { name: back.ariaLabel, exact: true })
      .or(page.getByRole("link", { name: back.ariaLabel, exact: true }))
      .first()
      .click();
    await expect(otpField(page)).toHaveCount(0);
    expect(api.callsTo("POST /me/delete")).toHaveLength(0);
    expect(api.loggedIn).toBe(true);
  });
});

test.describe("preview list", () => {
  test("things_deleted_are_rows_in_a_card_with_a_2px_ink_border", async ({
    page,
  }) => {
    await openPreview(page);
    await expect(phoneRow(page)).toHaveCount(1);
    const card = await phoneRow(page).evaluate((li) => {
      // 줄에서 위로 올라가며 처음 만나는 2px 실선 테두리 상자
      for (
        let e: Element | null = li.parentElement;
        e && e !== document.body;
        e = e.parentElement
      ) {
        const cs = getComputedStyle(e);
        const sides = [
          cs.borderTopWidth,
          cs.borderRightWidth,
          cs.borderBottomWidth,
          cs.borderLeftWidth,
        ];
        const styles = [
          cs.borderTopStyle,
          cs.borderRightStyle,
          cs.borderBottomStyle,
          cs.borderLeftStyle,
        ];
        if (
          sides.every((w) => w === "2px") &&
          styles.every((s) => s === "solid")
        ) {
          const probe = document.createElement("span");
          probe.style.color = "var(--ink, rgb(1, 2, 3))";
          e.appendChild(probe);
          const ink = getComputedStyle(probe).color;
          probe.remove();
          return {
            found: true,
            color: cs.borderTopColor,
            colors: [
              cs.borderTopColor,
              cs.borderRightColor,
              cs.borderBottomColor,
              cs.borderLeftColor,
            ],
            ink: ink === "rgb(1, 2, 3)" ? "rgb(20, 20, 20)" : ink,
            radius: parseFloat(cs.borderTopLeftRadius),
          };
        }
      }
      return { found: false, color: "", colors: [], ink: "", radius: 0 };
    });
    expect(card.found, '"지워지는 것" 줄을 감싼 2px 실선 카드').toBe(true);
    expect(card.colors, "카드 테두리는 --ink").toEqual([
      card.ink,
      card.ink,
      card.ink,
      card.ink,
    ]);
    expect(card.radius, "카드 모서리 --r").toBeGreaterThan(0);
  });

  test("things_deleted_rows_are_at_least_48px_tall_without_bullets_and_divided_by_1px_lines", async ({
    page,
  }) => {
    await openPreview(page);
    await expect(phoneRow(page)).toHaveCount(1);
    const rows = await phoneRow(page).evaluate((li) => {
      const items = [...(li.parentElement?.children ?? [])].filter(
        (c) => c.tagName === "LI",
      );
      return items.map((it) => {
        const cs = getComputedStyle(it);
        const before = getComputedStyle(it, "::before").content;
        return {
          text: (it as HTMLElement).innerText.trim(),
          height: it.getBoundingClientRect().height,
          listStyle: cs.listStyleType,
          display: cs.display,
          beforeContent: before,
          top:
            cs.borderTopStyle === "solid" ? parseFloat(cs.borderTopWidth) : 0,
          bottom:
            cs.borderBottomStyle === "solid"
              ? parseFloat(cs.borderBottomWidth)
              : 0,
        };
      });
    });
    // 번호 계정의 지워지는 것은 네 줄(P-5). 답 없는 계정 두 줄(P-4)은 C-195b가 정해지면
    expect(rows.length, "지워지는 것 줄 수").toBeGreaterThanOrEqual(2);
    for (const [i, r] of rows.entries()) {
      expect(r.height, `${i + 1}번째 줄 높이 48 이상`).toBeGreaterThanOrEqual(
        47.5,
      );
      // 점 목록이 아니다: 표시(marker)도, ::before 점도 없다
      expect(
        r.display === "list-item" && r.listStyle !== "none",
        `${i + 1}번째 줄에 목록 점`,
      ).toBe(false);
      expect(["none", "normal", '""'], `${i + 1}번째 줄 ::before 점`).toContain(
        r.beforeContent,
      );
      expect(r.text, `${i + 1}번째 줄 글이 점으로 시작하지 않는다`).not.toMatch(
        /^[•·∙●-]/,
      );
    }
    // 줄 구분: 줄 사이마다 1px 선(위 줄의 아래 선 또는 아래 줄의 위 선)
    for (let i = 0; i + 1 < rows.length; i++) {
      const a = rows[i];
      const b = rows[i + 1];
      if (!a || !b) continue;
      expect(
        a.bottom === 1 || b.top === 1,
        `${i + 1}·${i + 2}번째 줄 사이 1px 선`,
      ).toBe(true);
    }
  });

  test("preview_keeps_get_code_as_primary_and_give_up_as_secondary", async ({
    page,
  }) => {
    await openPreview(page);
    await expect(getCode(page)).toBeVisible();
    await expect(giveUp(page)).toBeVisible();
    const code = await getCode(page).boundingBox();
    const quit = await giveUp(page).boundingBox();
    expect(code && quit).toBeTruthy();
    if (!code || !quit) return;
    // 주 버튼이 위, 보조가 아래(P-5)
    expect(code.y).toBeLessThan(quit.y);
  });
});

test.describe("verify 503 line", () => {
  test("verify_503_line_is_an_ink_tag_not_a_red_error", async ({ page }) => {
    const api = await toCodeStep(page);
    api.on("POST /me/delete", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await otpField(page).pressSequentially(api.otp);
    const line = page
      .getByRole("alert")
      .filter({ hasText: exactly(VERIFY_503_LINE) });
    await expect(line).toBeVisible();
    const textEl = page.getByText(VERIFY_503_LINE, { exact: true }).first();
    const s = await surfaceOf(textEl);
    const ink = s.ink || INK_SPEC;
    expect(s.color, "문장 글자색은 먹(--ink)").toBe(ink);
    if (s.err)
      expect(s.color, "빨간 오류 글자색(--err)이 아니다").not.toBe(s.err);
    expect(s.color).not.toBe("rgb(168, 27, 46)"); // system.md 1-4 --err #A81B2E
    // .errtag.calm: 400(system.md 1-3 기다림 꼬리표와 같은 굵기)
    expect(s.weight, "먹 글 꼬리표는 400").toBe("400");
  });

  test("verify_503_line_sits_in_a_paper_tag_with_a_2px_ink_border", async ({
    page,
  }) => {
    const api = await toCodeStep(page);
    api.on("POST /me/delete", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await otpField(page).pressSequentially(api.otp);
    const line = page
      .getByRole("alert")
      .filter({ hasText: exactly(VERIFY_503_LINE) });
    await expect(line).toBeVisible();
    const tag = await page
      .getByText(VERIFY_503_LINE, { exact: true })
      .first()
      .evaluate((el) => {
        for (
          let e: Element | null = el;
          e && e !== document.body;
          e = e.parentElement
        ) {
          const cs = getComputedStyle(e);
          if (cs.borderTopWidth === "2px" && cs.borderTopStyle === "solid") {
            const probe = (name: string) => {
              const p = document.createElement("span");
              p.style.color = `var(${name}, rgb(1, 2, 3))`;
              e.appendChild(p);
              const c = getComputedStyle(p).color;
              p.remove();
              return c === "rgb(1, 2, 3)" ? "" : c;
            };
            return {
              found: true,
              border: [
                cs.borderTopColor,
                cs.borderRightColor,
                cs.borderBottomColor,
                cs.borderLeftColor,
              ],
              widths: [
                cs.borderTopWidth,
                cs.borderRightWidth,
                cs.borderBottomWidth,
                cs.borderLeftWidth,
              ],
              background: cs.backgroundColor,
              ink: probe("--ink") || "rgb(20, 20, 20)",
              paper: probe("--paper"),
            };
          }
        }
        return {
          found: false,
          border: [],
          widths: [],
          background: "",
          ink: "",
          paper: "",
        };
      });
    expect(tag.found, "문장을 감싼 꼬리표(2px 테두리)").toBe(true);
    expect(tag.widths).toEqual(["2px", "2px", "2px", "2px"]);
    expect(tag.border).toEqual([tag.ink, tag.ink, tag.ink, tag.ink]);
    // 꼬리표는 종이(system.md 1-4 "오류 꼬리표"는 종이 면)
    expect(tag.paper).not.toBe("");
    expect(tag.background).toBe(tag.paper);
  });

  test("verify_503_keeps_the_code_not_pink_and_keeps_confirm_again", async ({
    page,
  }) => {
    const api = await toCodeStep(page);
    api.on("POST /me/delete", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await otpField(page).pressSequentially(api.otp);
    await expect(
      page.getByRole("alert").filter({ hasText: exactly(VERIFY_503_LINE) }),
    ).toBeVisible();
    await expect(otpField(page)).toHaveValue(api.otp);
    // 칸 값 그대로·분홍 아님·aria-invalid 없음(#187 E-2와 같음)
    await expect(otpField(page)).not.toHaveAttribute("aria-invalid", "true");
    await expect(confirmAgain(page)).toBeVisible();
    const tagBox = await page
      .getByRole("alert")
      .filter({ hasText: exactly(VERIFY_503_LINE) })
      .boundingBox();
    const btnBox = await confirmAgain(page).boundingBox();
    expect(tagBox && btnBox).toBeTruthy();
    if (!tagBox || !btnBox) return;
    // "다시 확인"은 문장 아래
    expect(btnBox.y).toBeGreaterThanOrEqual(tagBox.y + tagBox.height - 1);
  });
});

// --- 테마 바탕 위 인증번호 단계의 오류·버튼 색(#233 QA 1차 F1) ---
// 명세: flow-12-account-delete.html O-1·O-4·O-5·O-6 마크업(오류는 `.errtag` 종이 꼬리표, 다시 받기 `.btn.line.sm`,
// 다시 확인 `.btn.line.reverify`), 같은 파일 CSS `.btn.line{background:none;border-color:var(--on-bg);color:var(--on-bg);height:52px}`,
// `.btn[disabled]{border:2px dashed var(--on-bg-sub);color:var(--on-bg-sub)}`, system.md 1-4(테마 위 오류 글은 종이 꼬리표 안),
// WCAG 1.4.3(글 4.5:1)·1.4.11(테두리 3:1). 두 테마: 남색(theme-night), 전나무(theme-fir).

const THEMES = [
  ["night", "theme-night"],
  ["fir", "theme-fir"],
] as const;
const WRONG_CODE_LINE = "문자로 온 인증번호와 같은지 다시 확인해 주세요."; // 4절
const EXPIRED_LINE = "인증번호를 다시 받아 주세요."; // 12-06 8차 15
const resendBtn = (p: Page) => p.getByRole("button", { name: /다시 받기/ });

/** 기존 ui 인수 테스트와 같이 html의 테마 클래스를 바꾼다 */
async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    const html = document.documentElement;
    for (const c of [...html.classList])
      if (c.startsWith("theme-")) html.classList.remove(c);
    html.classList.add(t);
  }, theme);
  await expect(page.locator("html")).toHaveClass(
    new RegExp(`(^|\\s)${theme}(\\s|$)`),
  );
}

interface Paint {
  color: string;
  /** 요소 자신부터 위로 처음 칠해진 바탕 */
  behind: string;
  ownBackground: string;
  borderColors: string[];
  borderStyles: string[];
  borderWidths: string[];
  height: number;
  onBg: string;
  onBgSub: string;
  bg: string;
  paper: string;
  err: string;
}

function paintOf(target: Locator): Promise<Paint> {
  return target.evaluate((el) => {
    const SENTINEL = "rgb(1, 2, 3)";
    const token = (name: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name}, ${SENTINEL})`;
      (el.parentElement ?? document.body).appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c === SENTINEL ? "" : c;
    };
    const opaque = (c: string) =>
      c !== "" && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c);
    let behind = "transparent";
    for (let e: Element | null = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (opaque(c)) {
        behind = c;
        break;
      }
    }
    const cs = getComputedStyle(el);
    return {
      color: cs.color,
      behind,
      ownBackground: cs.backgroundColor,
      borderColors: [
        cs.borderTopColor,
        cs.borderRightColor,
        cs.borderBottomColor,
        cs.borderLeftColor,
      ],
      borderStyles: [
        cs.borderTopStyle,
        cs.borderRightStyle,
        cs.borderBottomStyle,
        cs.borderLeftStyle,
      ],
      borderWidths: [
        cs.borderTopWidth,
        cs.borderRightWidth,
        cs.borderBottomWidth,
        cs.borderLeftWidth,
      ],
      height: el.getBoundingClientRect().height,
      onBg: token("--on-bg"),
      onBgSub: token("--on-bg-sub"),
      bg: token("--bg"),
      paper: token("--paper"),
      err: token("--err"),
    };
  });
}

/** WCAG 상대 휘도 대비. rgb()/rgba()만 받는다(알파는 무시) */
function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (!m?.[1]) return NaN;
    const [r, g, bl] = m[1]
      .split(",")
      .slice(0, 3)
      .map((v) => {
        const x = Number(v.trim()) / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * (r ?? NaN) + 0.7152 * (g ?? NaN) + 0.0722 * (bl ?? NaN);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? NaN) + 0.05) / ((lo ?? NaN) + 0.05);
}

/** 오류 문장: 종이 꼬리표 안 --err 글, 글과 바로 뒤 바탕 4.5:1 이상 */
async function expectPaperErrorTag(
  page: Page,
  text: string,
  where: string,
): Promise<void> {
  const textEl = page.getByText(text, { exact: true }).first();
  await expect(textEl).toBeVisible();
  const p = await paintOf(textEl);
  expect(p.paper, `${where}: --paper 토큰`).not.toBe("");
  expect(p.behind, `${where}: 오류 문장 뒤 바탕은 종이 꼬리표`).toBe(p.paper);
  expect(p.behind, `${where}: 테마 바탕 위에 바로 놓지 않는다`).not.toBe(p.bg);
  if (p.err) expect(p.color, `${where}: 오류 글자색 --err`).toBe(p.err);
  const ratio = contrast(p.color, p.behind);
  expect(
    ratio,
    `${where}: 글 대비 ${ratio.toFixed(2)}:1`,
  ).toBeGreaterThanOrEqual(4.5);
}

/** 테마 위 켜진 보조 버튼: 바탕 없음, 테두리·글 --on-bg, 대비 글 4.5 / 테두리 3 */
async function expectThemeLineButton(
  button: Locator,
  where: string,
  height?: number,
): Promise<void> {
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  const p = await paintOf(button);
  expect(p.ownBackground, `${where}: 바탕 없음(속 비움)`).toMatch(
    /^(transparent|rgba\(.*,\s*0\))$/,
  );
  expect(p.behind, `${where}: 뒤는 테마 바탕`).toBe(p.bg);
  expect(p.color, `${where}: 글 --on-bg`).toBe(p.onBg);
  expect(p.borderColors, `${where}: 테두리 --on-bg`).toEqual([
    p.onBg,
    p.onBg,
    p.onBg,
    p.onBg,
  ]);
  expect(p.borderStyles, `${where}: 실선 테두리`).toEqual([
    "solid",
    "solid",
    "solid",
    "solid",
  ]);
  expect(
    contrast(p.color, p.behind),
    `${where}: 글 대비`,
  ).toBeGreaterThanOrEqual(4.5);
  expect(
    contrast(p.borderColors[0] ?? "", p.behind),
    `${where}: 테두리 대비`,
  ).toBeGreaterThanOrEqual(3);
  if (height !== undefined)
    expect(Math.round(p.height), `${where}: 높이`).toBe(height);
  else expect(p.height, `${where}: 높이 48 이상`).toBeGreaterThanOrEqual(47.5);
}

/** 테마 위 꺼진 버튼: 2px 점선 --on-bg-sub, 글 --on-bg-sub, 대비 글 4.5 / 테두리 3 */
async function expectThemeDisabledButton(
  button: Locator,
  where: string,
): Promise<void> {
  await expect(button).toBeVisible();
  await expect(button).toBeDisabled();
  const p = await paintOf(button);
  expect(p.onBgSub, `${where}: --on-bg-sub 토큰`).not.toBe("");
  expect(p.ownBackground, `${where}: 바탕 없음`).toMatch(
    /^(transparent|rgba\(.*,\s*0\))$/,
  );
  expect(p.behind, `${where}: 뒤는 테마 바탕`).toBe(p.bg);
  expect(p.color, `${where}: 글 --on-bg-sub`).toBe(p.onBgSub);
  expect(p.borderStyles, `${where}: 점선`).toEqual([
    "dashed",
    "dashed",
    "dashed",
    "dashed",
  ]);
  expect(p.borderWidths, `${where}: 2px`).toEqual(["2px", "2px", "2px", "2px"]);
  expect(p.borderColors, `${where}: 테두리 --on-bg-sub`).toEqual([
    p.onBgSub,
    p.onBgSub,
    p.onBgSub,
    p.onBgSub,
  ]);
  expect(
    contrast(p.color, p.behind),
    `${where}: 글 대비`,
  ).toBeGreaterThanOrEqual(4.5);
  expect(
    contrast(p.borderColors[0] ?? "", p.behind),
    `${where}: 테두리 대비`,
  ).toBeGreaterThanOrEqual(3);
}

/** 시계를 NOW에 두고(installApi 기본) 인증번호 단계까지 */
async function toCodeStepWithClock(page: Page): Promise<FakeApi> {
  const api = await installApi(page, {
    loggedIn: true,
    deletePreview: PREVIEW,
  });
  await page.goto("/more/delete");
  await getCode(page).click();
  await expect(otpField(page)).toBeVisible();
  return api;
}

test.describe("code step colours on the theme", () => {
  for (const [id, theme] of THEMES) {
    test(`wrong_code_line_is_a_paper_tag_with_red_text_readable_on_${id}`, async ({
      page,
    }) => {
      await toCodeStep(page);
      await setTheme(page, theme);
      await otpField(page).pressSequentially("654321");
      await expectPaperErrorTag(page, WRONG_CODE_LINE, `O-4 ${id}`);
    });

    test(`expired_code_line_is_a_paper_tag_with_red_text_readable_on_${id}`, async ({
      page,
    }) => {
      await toCodeStepWithClock(page);
      await setTheme(page, theme);
      await page.clock.fastForward("03:05");
      await expectPaperErrorTag(page, EXPIRED_LINE, `O-5 ${id}`);
    });

    for (const [kind, reply] of [
      ["server_500", { status: 500, body: { error: "internal" } }],
      ["no_response", { status: 0, abort: true }],
    ] as const) {
      test(`${kind}_error_on_the_code_step_never_sits_red_on_the_theme_${id}`, async ({
        page,
      }) => {
        const api = await toCodeStep(page);
        await setTheme(page, theme);
        api.on("POST /me/delete", () => reply);
        await otpField(page).pressSequentially(api.otp);
        await expect
          .poll(() => api.callsTo("POST /me/delete").length)
          .toBeGreaterThan(0);
        if (kind === "no_response") {
          // flow-12 오류 표: 응답 없음 → 화면 그대로 + 토스트 + 다시 시도(P-10 모양). 문장이 뜰 때까지 기다린다
          await expect(
            page
              .getByRole("alert")
              .or(page.getByRole("status"))
              .filter({ hasText: /\S/ })
              .first(),
          ).toBeVisible();
        } else {
          // 500은 명세 오류 표에 없다. 화면에 뜬 오류 문장이 있으면 그 모양만 본다
          await page.waitForTimeout(1500);
        }
        for (const alert of await page
          .getByRole("alert")
          .filter({ hasText: /\S/ })
          .all()) {
          if (!(await alert.isVisible())) continue;
          const text = (await alert.innerText()).trim();
          await expectPaperErrorTag(page, text, `${kind} ${id}`);
        }
      });
    }

    // 12-11 #290: 처음 60초의 꺼진 다시 받기는 없어졌다. 꺼진 모양은 0:00 뒤 받기가 429일 때만 남는다(❓Q4-290c 추천 A)
    test(`disabled_resend_after_a_429_is_a_dashed_on_bg_sub_button_readable_on_${id}`, async ({
      page,
    }) => {
      const api = await toCodeStepWithClock(page);
      await setTheme(page, theme);
      await page.clock.fastForward("03:05");
      await expect(resendBtn(page).first()).toBeEnabled();
      api.on("POST /me/delete/otp", () => ({
        status: 429,
        body: { error: "too_many_requests" },
        headers: { "retry-after": "42" },
      }));
      await resendBtn(page).first().click();
      await expectThemeDisabledButton(
        resendBtn(page).first(),
        `꺼진 다시 받기(429) ${id}`,
      );
    });

    test(`enabled_resend_is_an_outlined_on_bg_button_readable_on_${id}`, async ({
      page,
    }) => {
      await toCodeStepWithClock(page);
      await setTheme(page, theme);
      await page.clock.fastForward("03:05");
      await expect(resendBtn(page).first()).toBeEnabled();
      // 시안 .btn.line.sm: 48(높이는 48 이상만 본다)
      await expectThemeLineButton(
        resendBtn(page).first(),
        `다시 받기 켜짐 ${id}`,
      );
    });

    test(`confirm_again_is_an_outlined_on_bg_button_52px_readable_on_${id}`, async ({
      page,
    }) => {
      const api = await toCodeStep(page);
      await setTheme(page, theme);
      api.on("POST /me/delete", () => ({
        status: 503,
        body: { error: "unavailable" },
      }));
      await otpField(page).pressSequentially(api.otp);
      await expectThemeLineButton(confirmAgain(page), `다시 확인 ${id}`, 52);
    });
  }
});

test.describe("confirm failures are not resent by themselves", () => {
  // flow-12 오류 표(응답 없음 → 토스트 + "다시 시도", 확인 503 → "다시 확인" 누를 때만), flows 4 "자동 재시도 없음"(#117 금지).
  // 6자리는 한 번 저절로 보낸다. 실패 뒤 다시 보내는 것은 사람이 누를 때만이다.
  for (const [kind, reply] of [
    ["server_500", { status: 500, body: { error: "internal" } }],
    ["no_response", { status: 0, abort: true }],
  ] as const) {
    test(`confirm_${kind}_sends_post_me_delete_only_once_without_a_tap`, async ({
      page,
    }) => {
      const api = await toCodeStep(page);
      api.on("POST /me/delete", () => reply);
      await otpField(page).pressSequentially(api.otp);
      await expect
        .poll(() => api.callsTo("POST /me/delete").length)
        .toBeGreaterThan(0);
      await page.waitForTimeout(2500);
      expect(api.callsTo("POST /me/delete")).toHaveLength(1);
    });
  }
});

// --- 500·응답 없음 뒤의 칸과 꼬리표(#233 QA 2차 G2) ---
// 명세: flows 4 78행 "'다시 확인'은 확인 503 뒤에만 뜨는 유일한 확인 버튼", 416행 "그 밖의 실패 뒤에는 칸을 고치면 다시 확인된다",
// 12-more 37행 "확인이 503으로 끝난 뒤에만 '다시 확인'", 시안 O-6 "칸을 고치면 문장과 버튼이 함께 사라진다",
// system.md 8-1 표 "오류" 줄 "오류 글은 aria-describedby로 잇는다".

const FAILURES = [
  ["server_500", { status: 500, body: { error: "internal" } }],
  ["no_response", { status: 0, abort: true }],
] as const;

/** 보이는 role=alert 글(빈 것 빼고) */
async function visibleAlertTexts(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (const a of await page
    .getByRole("alert")
    .filter({ hasText: /\S/ })
    .all()) {
    if (await a.isVisible()) out.push((await a.innerText()).trim());
  }
  return out;
}

/** 칸의 aria-describedby가 가리키는 요소들의 글 */
function describedTexts(page: Page): Promise<string[]> {
  return otpField(page).evaluate((el) =>
    (el.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map(
        (id) =>
          document.getElementById(id)?.textContent?.trim() ?? `(id ${id} 없음)`,
      ),
  );
}

test.describe("code field after a failed confirm", () => {
  for (const [kind, reply] of FAILURES) {
    test(`confirm_${kind}_shows_no_confirm_again_button`, async ({ page }) => {
      const api = await toCodeStep(page);
      api.on("POST /me/delete", () => reply);
      await otpField(page).pressSequentially(api.otp);
      await expect.poll(() => api.callsTo("POST /me/delete").length).toBe(1);
      await page.waitForTimeout(1500);
      await expect(confirmAgain(page)).toHaveCount(0);
    });

    test(`after_${kind}_editing_the_code_below_six_digits_hides_the_error_tag`, async ({
      page,
    }) => {
      // 근거: 시안 O-6 "칸을 고치면 문장과 버튼이 함께 사라진다"(503 꼬리표와 같은 규칙), flows 4 416행
      const api = await toCodeStep(page);
      api.on("POST /me/delete", () => reply);
      await otpField(page).pressSequentially(api.otp);
      await expect.poll(() => api.callsTo("POST /me/delete").length).toBe(1);
      if (kind === "server_500")
        await expect.poll(() => visibleAlertTexts(page)).not.toEqual([]);
      else await page.waitForTimeout(1500); // 응답 없음은 토스트일 수 있다(flow-12 오류 표). 꼬리표가 있으면 본다
      const shown = await visibleAlertTexts(page);
      await otpField(page).press("End");
      await otpField(page).press("Backspace");
      await expect(otpField(page)).toHaveValue(api.otp.slice(0, 5));
      for (const text of shown) {
        await expect(
          page.getByRole("alert").filter({ hasText: exactly(text) }),
          `칸을 고치면 "${text}"가 사라진다`,
        ).toHaveCount(0);
      }
    });
  }

  test("after_server_500_refilling_six_digits_sends_once_more_and_a_503_leaves_only_the_nothing_deleted_tag", async ({
    page,
  }) => {
    const api = await toCodeStep(page);
    let n = 0;
    api.on("POST /me/delete", () => {
      n += 1;
      return n === 1
        ? { status: 500, body: { error: "internal" } }
        : { status: 503, body: { error: "unavailable" } };
    });
    await otpField(page).pressSequentially(api.otp);
    await expect.poll(() => visibleAlertTexts(page)).not.toEqual([]);
    const [serverLine] = await visibleAlertTexts(page);
    expect(api.callsTo("POST /me/delete")).toHaveLength(1);
    // 칸을 고쳐(한 자리 지우고 다시 적어) 6자리를 채우면 저절로 한 번 더 보낸다
    await otpField(page).press("End");
    await otpField(page).press("Backspace");
    await otpField(page).pressSequentially(api.otp.slice(-1));
    await expect.poll(() => api.callsTo("POST /me/delete").length).toBe(2);
    expect(api.callsTo("POST /me/delete")[1]?.body).toEqual({ code: api.otp });
    await expect(page.getByText(VERIFY_503_LINE, { exact: true })).toHaveCount(
      1,
    );
    await expect(
      page.getByText(VERIFY_503_LINE, { exact: true }),
    ).toBeVisible();
    if (serverLine)
      await expect(page.getByText(serverLine, { exact: true })).toHaveCount(0);
    expect(await visibleAlertTexts(page)).toEqual([
      expect.stringContaining(VERIFY_503_LINE),
    ]);
    await page.waitForTimeout(1500);
    expect(api.callsTo("POST /me/delete")).toHaveLength(2);
  });

  test("after_verify_503_editing_the_code_below_six_digits_hides_the_tag_and_confirm_again", async ({
    page,
  }) => {
    // 근거: 시안 O-6 "칸을 고치면 문장과 버튼이 함께 사라진다"
    const api = await toCodeStep(page);
    api.on("POST /me/delete", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await otpField(page).pressSequentially(api.otp);
    await expect(confirmAgain(page)).toBeVisible();
    await otpField(page).press("End");
    await otpField(page).press("Backspace");
    await expect(page.getByText(VERIFY_503_LINE, { exact: true })).toHaveCount(
      0,
    );
    await expect(confirmAgain(page)).toHaveCount(0);
  });

  for (const kind of ["wrong_code_400", "server_500", "verify_503"] as const) {
    test(`${kind}_error_tag_is_referenced_by_the_code_field_aria_describedby`, async ({
      page,
    }) => {
      // 근거: system.md 8-1 표 "오류" 줄 "오류 글은 aria-describedby로 잇는다", 시안 01 부품 `.errtag`
      const api = await toCodeStep(page);
      if (kind === "server_500")
        api.on("POST /me/delete", () => ({
          status: 500,
          body: { error: "internal" },
        }));
      if (kind === "verify_503")
        api.on("POST /me/delete", () => ({
          status: 503,
          body: { error: "unavailable" },
        }));
      await otpField(page).pressSequentially(
        kind === "wrong_code_400" ? "654321" : api.otp,
      );
      const expected =
        kind === "wrong_code_400"
          ? WRONG_CODE_LINE
          : kind === "verify_503"
            ? VERIFY_503_LINE
            : undefined;
      if (expected)
        await expect(page.getByText(expected, { exact: true })).toBeVisible();
      else await expect.poll(() => visibleAlertTexts(page)).not.toEqual([]);
      const line = expected ?? (await visibleAlertTexts(page))[0] ?? "";
      const texts = await describedTexts(page);
      expect(
        texts.some((t) => t.includes(line)),
        `aria-describedby(${JSON.stringify(texts)})가 "${line}"을 가리킨다`,
      ).toBe(true);
    });
  }
});

// --- 확인 503 뒤 다시 받기가 실패할 때(#233 QA 3차) ---
// 근거: "다시 확인"은 확인 503 뒤에만(flows 4 78행, 12-more 37행). 다시 받기는 새 인증번호를 보내므로 앞 확인의 503 상태가 끝난다.
// 그래서 받기 실패 문장 하나만 남고, 칸의 aria-describedby는 문서 안에 하나뿐인 id를 가리킨다(system.md 8-1 "오류" 줄).
test.describe("resend failure after a verify 503", () => {
  for (const [kind, reply] of FAILURES) {
    test(`resend_${kind}_after_verify_503_leaves_only_the_resend_error_tag`, async ({
      page,
    }) => {
      const api = await toCodeStepWithClock(page);
      api.on("POST /me/delete", () => ({
        status: 503,
        body: { error: "unavailable" },
      }));
      await otpField(page).pressSequentially(api.otp);
      await expect(
        page.getByText(VERIFY_503_LINE, { exact: true }),
      ).toBeVisible();
      await expect(confirmAgain(page)).toBeVisible();
      // 다시 받기는 0:00에 나타난다(12-11 #290). 그때 "다시 확인"은 이미 숨는다(Q4-15 B)
      await page.clock.fastForward("03:05");
      await expect(resendBtn(page).first()).toBeEnabled();
      api.on("POST /me/delete/otp", () => reply);
      await resendBtn(page).first().click();
      await expect
        .poll(() => api.callsTo("POST /me/delete/otp").length)
        .toBe(2);
      await expect(
        page.getByText(VERIFY_503_LINE, { exact: true }),
      ).toHaveCount(0);
      await expect(confirmAgain(page)).toHaveCount(0);
      await expect.poll(() => visibleAlertTexts(page)).toHaveLength(1);
      const [line] = await visibleAlertTexts(page);
      expect(line ?? "").not.toContain(VERIFY_503_LINE);
      const ids = await otpField(page).evaluate((el) =>
        (el.getAttribute("aria-describedby") ?? "")
          .split(/\s+/)
          .filter(Boolean)
          .map((id) => ({
            id,
            count: document.querySelectorAll(`[id="${CSS.escape(id)}"]`).length,
            text: document.getElementById(id)?.textContent?.trim() ?? "",
          })),
      );
      expect(ids.length, "칸에 aria-describedby가 있다").toBeGreaterThan(0);
      for (const r of ids)
        expect(r.count, `id "${r.id}"는 문서에 하나`).toBe(1);
      expect(
        ids.some((r) => r.text.includes(line ?? "")),
        "aria-describedby가 받기 실패 문장을 가리킨다",
      ).toBe(true);
      expect(api.callsTo("POST /me/delete")).toHaveLength(1);
    });
  }
});
