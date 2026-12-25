// 12-22 #691 시트 높이(03 "확인 시트 높이", 04-login "로그인 시트 높이", system.md 6절 "높이: 내용 맞춤").
// 확인 시트 넷(나가기, 임시 저장된 글 지우기, 바꿔 남기기, 나만 보기)과 로그인 시트 4-1은 내용 높이다. 최대 = 화면 높이 − 56.
// 390 × 844에서 선택지 둘인 시트의 위끝은 56보다 아래다(절대 일어나지 않는다). 연 뒤 줄이 생기면 아래 끝은 그대로, 위끝이 올라간다.
// 번호 입력·인증번호 입력은 "지금 높이" 하나다: 두 단계의 위끝이 같고 오류가 생겨도 움직이지 않는다.
// 시트 판(바탕이 있는 상자)은 공개 이름이 없어 sheetBox로 잰다(README "모호한 점"). 허용 오차 ±1px.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import { twoFrames } from "../answer-menu/places";
import {
  LEAVE_LINE,
  PHONE_DIGITS,
  alreadyLink,
  closeEdit,
  deleteSheet,
  discardSheet,
  installBeforeWithLogin,
  leaveIn,
  makeTempSaved,
  mineRow,
  newRow,
  paper,
  privateConfirmSheet,
  replaceSheet,
  saveIn,
  settled,
  tapToEdit,
  tempDelete,
  tempLoad,
  toPrivateIn,
} from "./helpers";

test.use({
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
  viewport: { width: 390, height: 844 },
});

const VH = 844;
const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: "창문 열고 환기하기" },
];
/** 내용 맞춤 판의 빈 곳(판 위끝 → 첫 내용, 마지막 내용 → 판 아래끝)의 합 상한. 손잡이 위 8 + 아래 여백을 넉넉히 */
const MAX_EMPTY = 120;

interface SheetBox {
  top: number;
  bottom: number;
  height: number;
  /** 판 안 보이는 내용(글·단추·손잡이)의 위끝과 아래끝 */
  contentTop: number;
  contentBottom: number;
}

/**
 * 시트 판: dialog 안에서 제목(이름 글)을 품고 위로 올라가며, 바탕색이 투명하지 않은 첫 요소.
 * dialog 자신이 판이면 그것. 판 안 내용 = 자식 요소가 없는 보이는 요소와 단추.
 */
async function sheetBox(sheet: Locator): Promise<SheetBox> {
  return sheet.evaluate((d) => {
    const opaque = (e: Element) => {
      const c = getComputedStyle(e).backgroundColor;
      return c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c);
    };
    const title =
      d.querySelector("h1, h2, h3, [role='heading']") ??
      (d.getAttribute("aria-labelledby")
        ? document.getElementById(d.getAttribute("aria-labelledby") ?? "")
        : null) ??
      d;
    let panel: Element = title;
    while (panel !== d && !opaque(panel) && panel.parentElement)
      panel = panel.parentElement;
    if (!opaque(panel)) {
      // dialog가 막까지 덮는 꼴: 제목을 품은 가장 큰 불투명 자손
      let best: Element | null = null;
      for (const e of d.querySelectorAll("*")) {
        if (!e.contains(title) || !opaque(e)) continue;
        if (!best || e.contains(best)) best = e;
      }
      panel = best ?? d;
    }
    const p = panel.getBoundingClientRect();
    let top = Infinity;
    let bottom = -Infinity;
    for (const e of panel.querySelectorAll("*")) {
      const isLeaf = e.children.length === 0 || e.matches("button, a");
      if (!isLeaf) continue;
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden") continue;
      const b = e.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.height >= p.height * 0.9) continue;
      top = Math.min(top, b.top);
      bottom = Math.max(bottom, b.bottom);
    }
    return {
      top: p.top,
      bottom: p.bottom,
      height: p.height,
      contentTop: top,
      contentBottom: bottom,
    };
  });
}

async function expectFitSheet(sheet: Locator, what: string): Promise<SheetBox> {
  await expect(sheet).toBeVisible();
  // 여는 움직임(transition·animation)이 끝날 때까지 기다리고, 위끝이 두 번 연속 같은지도 본다
  await settled(sheet);
  let prev = -1;
  await expect
    .poll(async () => {
      const t = (await sheetBox(sheet)).top;
      const same = Math.abs(t - prev) < 0.5;
      prev = t;
      return same;
    })
    .toBe(true);
  const b = await sheetBox(sheet);
  expect(b.top, `${what}: 위끝이 머리(56) 아래`).toBeGreaterThan(56 + 1);
  expect(b.bottom, `${what}: 아래에 붙는다`).toBeGreaterThanOrEqual(VH - 1);
  expect(
    b.contentTop - b.top + (b.bottom - b.contentBottom),
    `${what}: 내용 높이(빈 곳이 없다, 고정 620이 아니다)`,
  ).toBeLessThanOrEqual(MAX_EMPTY);
  return b;
}

async function openRead(page: Page) {
  const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
  await openYard(page);
  await openSheet(page);
  await mineRow(page, q(0)).click();
  await expect(toPrivateIn(page)).toBeVisible();
  return api;
}

test.describe("confirm sheets are content height (03 확인 시트 높이)", () => {
  test("discard_sheet_is_content_height_below_the_header_at_390x844", async ({
    page,
  }) => {
    await openRead(page);
    await tapToEdit(page);
    await paper(page).press("End");
    await paper(page).pressSequentially("!");
    await closeEdit(page).click();
    await expectFitSheet(discardSheet(page), "나가기 확인 시트");
  });

  test("temp_delete_sheet_is_content_height_below_the_header_at_390x844", async ({
    page,
  }) => {
    await makeTempSaved(page, {
      written: "기기에만 남은 새 글",
      existing: MY_Q0,
    });
    await alreadyLink(page).click();
    await tempDelete(page).click();
    await expectFitSheet(deleteSheet(page), "임시 저장된 글 지우기 확인 시트");
  });

  test("replace_sheet_is_content_height_below_the_header_at_390x844", async ({
    page,
  }) => {
    await makeTempSaved(page, {
      written: "기기에만 남은 새 글",
      existing: MY_Q0,
    });
    await alreadyLink(page).click();
    await tempLoad(page).click();
    await saveIn(page).click();
    await expectFitSheet(replaceSheet(page), "바꿔 남기기 확인 시트");
  });

  test("private_confirm_sheet_is_content_height_below_the_header_at_390x844", async ({
    page,
  }) => {
    await openRead(page);
    await toPrivateIn(page).click();
    await expectFitSheet(privateConfirmSheet(page), "나만 보기 확인 시트");
  });

  test("when_a_failure_line_appears_in_the_private_confirm_sheet_its_bottom_stays_and_its_top_rises", async ({
    page,
  }) => {
    const api = await openRead(page);
    await toPrivateIn(page).click();
    const sheet = privateConfirmSheet(page);
    const before = await expectFitSheet(sheet, "나만 보기 확인 시트");
    const textBefore = (await sheet.innerText()).trim();
    api.on("PATCH /answers/{answer_id}", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await sheet.getByRole("button", { name: "나만 보기", exact: true }).click();
    await expect
      .poll(async () => (await sheet.innerText()).trim().length, {
        message: "실패 한 문장이 생긴다",
      })
      .toBeGreaterThan(textBefore.length);
    await twoFrames(page);
    await expect
      .poll(async () => (await sheetBox(sheet)).top, {
        message: "위끝이 올라간다",
      })
      .toBeLessThan(before.top - 1);
    await settled(sheet);
    const after = await sheetBox(sheet);
    expect(
      Math.abs(after.bottom - before.bottom),
      "아래 끝은 그대로",
    ).toBeLessThanOrEqual(1);
    expect(after.top, "최대 = 화면 높이 − 56").toBeGreaterThanOrEqual(56 - 1);
  });
});

test.describe("login sheet heights (04 로그인 시트 높이)", () => {
  async function openLoginSheet(page: Page) {
    const api = await installBeforeWithLogin(page, { mine: [] });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(0)).click();
    await paper(page).fill("로그인 전에 쓴 글");
    await leaveIn(page).click();
    await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
    return api;
  }
  const loginDialog = (p: Page) =>
    p.getByRole("dialog").filter({ hasText: LEAVE_LINE });
  /** 번호·인증번호 단계의 시트(4-1 글이 없어질 수 있어 번호 칸·인증번호 칸으로 찾는다) */
  const stepDialog = (p: Page) =>
    p
      .getByRole("dialog")
      .filter({
        has: p
          .getByLabel("휴대폰 번호", { exact: true })
          .or(p.locator('input[autocomplete="one-time-code"]')),
      })
      .last();

  test("login_sheet_4_1_is_content_height_below_the_header_at_390x844", async ({
    page,
  }) => {
    await openLoginSheet(page);
    await expectFitSheet(loginDialog(page), "로그인 시트 4-1");
  });

  test("when_kakao_start_fails_on_4_1_the_bottom_stays_and_the_top_rises", async ({
    page,
  }) => {
    const api = await openLoginSheet(page);
    const sheet = loginDialog(page);
    const before = await expectFitSheet(sheet, "로그인 시트 4-1");
    const textBefore = (await sheet.innerText()).trim();
    api.on("POST /auth/kakao/start", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await sheet
      .getByRole("button", { name: /^\s*카카오(로)? 로그인\s*$/ })
      .or(sheet.getByRole("link", { name: /^\s*카카오(로)? 로그인\s*$/ }))
      .click();
    await expect
      .poll(async () => (await sheet.innerText()).trim().length, {
        message: "실패 줄이 생긴다",
      })
      .toBeGreaterThan(textBefore.length);
    await expect
      .poll(async () => (await sheetBox(sheet)).top, {
        message: "위끝이 올라간다",
      })
      .toBeLessThan(before.top - 1);
    await settled(sheet);
    const after = await sheetBox(sheet);
    expect(
      Math.abs(after.bottom - before.bottom),
      "아래 끝은 그대로",
    ).toBeLessThanOrEqual(1);
  });

  test("phone_and_code_steps_have_the_same_top_and_an_error_does_not_move_it", async ({
    page,
  }) => {
    await openLoginSheet(page);
    await page
      .getByRole("button", { name: "휴대폰 번호로 로그인", exact: true })
      .click();
    const phone = page.getByLabel("휴대폰 번호", { exact: true });
    await expect(phone).toBeVisible();
    // dialog가 화면 전체를 덮는 꼴이면 dialog 상자의 y는 늘 0이라 아무것도 재지 않는다. 시트 판의 위끝을 잰다
    await settled(stepDialog(page));
    const phoneTop = (await sheetBox(stepDialog(page))).top;
    await phone.pressSequentially(PHONE_DIGITS);
    await page.getByRole("button", { name: /^인증번호 받기/ }).click();
    const otp = page.locator('input[autocomplete="one-time-code"]');
    await expect(otp).toBeVisible();
    await settled(stepDialog(page));
    const codeTop = (await sheetBox(stepDialog(page))).top;
    expect(
      Math.abs(codeTop - phoneTop),
      "번호 → 인증번호: 높이가 바뀌지 않는다",
    ).toBeLessThanOrEqual(1);
    await otp.pressSequentially("000000");
    await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
    await settled(stepDialog(page));
    const errorTop = (await sheetBox(stepDialog(page))).top;
    expect(
      Math.abs(errorTop - codeTop),
      "오류가 생겨도 위끝이 그대로",
    ).toBeLessThanOrEqual(1);
  });
});
