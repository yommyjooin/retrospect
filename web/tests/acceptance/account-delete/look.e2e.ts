// 계정 삭제 화면 모양(이슈 #233, 12-10 대표 결정): 머리 ← 픽셀 아이콘(C-198a), 인증번호 단계 테마 바탕(D-195h B)·
// 아래 "그만두기" 없음(D-195e A), 미리 보기 "지워지는 것" 묶음 카드(D-195d A, P-5), 확인 503 문장은 먹 글 꼬리표(Q12-184b B, O-6·O-7).
// 명세: design/current/flow-12-account-delete.md(화면 목록 P-5·O-1·O-3·O-6·O-7, "토큰 이름" 모양·바탕 줄, "대표가 고를 것" 표),
// design/current/season-head-icons.md 5절, docs/design/flows/12-more.md 12절 화면 순서 2, system.md 1-3·1-4·3·4절.
// 동작(요청·문구)은 delete.e2e.ts. 이 파일은 모양만 본다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi, type FakeApi } from "../flow-04/fake-api";
import { exactly, otpField } from "../flow-04/helpers";
import { INK_SPEC, expectPixelIcon, headerIcons } from "../flow-04/pixel-icon";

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
