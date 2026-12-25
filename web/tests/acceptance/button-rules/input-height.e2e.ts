// system.md 8-1 "입력칸 모양": 한 줄 입력칸 높이 56, 초대 코드 칸 높이 56, 인증번호 6칸 50×60.
// 12-22 단추 높이(52 고정·48 시트·창 안, 5-1)는 단추에만 쓴다. 입력칸이 단추 토큰을 따라 줄면 안 된다(#691 조각 A QA 빈칸).
// 칸의 보이는 높이를 잰다: <input>이 테두리를 그리면 그 상자, 아니면 테두리를 그린 가까운 조상(4단계까지),
// 그것도 없고 input이 투명하게 겹친 꼴이면 그 조상 안의 테두리 칸들(인증번호 6칸, 초대 코드 8칸). 허용 오차 ±1px.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { codeField, codeLink } from "../flow-01c/helpers";
import { installApi as installLandingApi } from "../flow-01c/fake-api";
import { installApi as installCreateApi } from "../flow-04/fake-api";
import {
  dialog,
  manageRow,
  seasonNameField,
  toStep3,
} from "../flow-04/helpers";
import {
  gotoProfileEdit,
  nicknameField as profileNicknameField,
} from "../face-change/helpers";
import {
  editButton,
  field as bubbleField,
  openMine,
  sheet as bubbleSheet,
} from "../azit-bubble/world";
import { received } from "../azit-tab/fake-api";
import { otpField, phoneField } from "../flow-01/helpers";
import { SCREENS } from "./screens";

test.use({
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
  viewport: { width: 390, height: 844 },
});

test.beforeEach(() => {
  test.skip(
    test.info().project.name !== "chromium-390",
    "버튼 규칙 표는 chromium-390에서 돈다",
  );
});

const TOL = 1;

const screen = (id: string) => {
  const s = SCREENS.find((x) => x.id === id);
  if (!s) throw new Error(`화면 표에 ${id}가 없다`);
  return s;
};

interface Drawn {
  /** 무엇을 쟀나(실패 글) */
  how: string;
  /** 칸마다 (너비, 높이) */
  boxes: { w: number; h: number }[];
}

/** 입력칸의 보이는 칸들 */
async function drawnBoxes(input: Locator): Promise<Drawn> {
  return input.evaluate((el) => {
    const bordered = (e: Element) => {
      const cs = getComputedStyle(e);
      return (
        (parseFloat(cs.borderTopWidth) || 0) >= 1.5 &&
        cs.borderTopStyle !== "none"
      );
    };
    const size = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { w: r.width, h: r.height };
    };
    if (bordered(el)) return { how: "input 자기", boxes: [size(el)] };
    let n: Element | null = el.parentElement;
    for (let i = 0; n && i < 4; i += 1, n = n.parentElement) {
      if (bordered(n))
        return { how: `조상 ${n.tagName.toLowerCase()}`, boxes: [size(n)] };
      const cells = Array.from(n.querySelectorAll("*")).filter((c) => {
        if (c === el || c.contains(el) || !bordered(c)) return false;
        const r = c.getBoundingClientRect();
        return r.width > 1 && r.height > 1;
      });
      if (cells.length >= 2)
        return { how: `칸 ${cells.length}개`, boxes: cells.map(size) };
    }
    return { how: "테두리를 그린 상자를 찾지 못함", boxes: [] };
  });
}

async function expectInputHeight(
  input: Locator,
  height: number,
  what: string,
): Promise<Drawn> {
  await expect(input).toBeVisible();
  let d: Drawn = { how: "", boxes: [] };
  await expect
    .poll(
      async () => {
        d = await drawnBoxes(input);
        return (
          d.boxes.length > 0 &&
          d.boxes.every((b) => Math.abs(b.h - height) <= TOL)
        );
      },
      { timeout: 3_000 },
    )
    .toBe(true)
    .catch(() => undefined); // 기다리기만 한다. 판정은 아래
  expect(d.boxes.length, `${what}: 테두리를 그린 칸(${d.how})`).toBeGreaterThan(
    0,
  );
  const hs = d.boxes.map((b) => Math.round(b.h * 10) / 10);
  expect(
    hs.every((h) => Math.abs(h - height) <= TOL),
    `${what}: 보이는 높이 ${height}(8-1). 잰 값 ${JSON.stringify(hs)} (${d.how})`,
  ).toBe(true);
  return d;
}

async function openManageNameSheet(page: Page): Promise<Locator> {
  const api = await installCreateApi(page, { loggedIn: true, seasons: [{}] });
  await page.goto(`/i/${api.season.invite_code}/manage`);
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
  await manageRow(page, "시즌 이름").click();
  const sheet = dialog(page);
  await expect(sheet).toBeVisible();
  return sheet.getByRole("textbox");
}

test.describe("one line inputs are 56 high (8-1)", () => {
  test("create_season_name_field_is_56_high", async ({ page }) => {
    await installCreateApi(page, { loggedIn: true });
    await toStep3(page);
    await expectInputHeight(
      seasonNameField(page),
      56,
      "시즌 만들기 시즌 이름 칸",
    );
  });

  test("login_phone_field_is_56_high", async ({ page }) => {
    await screen("login_phone_step").open(page);
    await expectInputHeight(phoneField(page), 56, "로그인 휴대폰 번호 칸");
  });

  test("manage_season_name_sheet_field_is_56_high", async ({ page }) => {
    await expectInputHeight(
      await openManageNameSheet(page),
      56,
      "시즌 관리 이름 시트 칸",
    );
  });

  test("profile_nickname_field_is_56_high", async ({ page }) => {
    await gotoProfileEdit(page);
    await expectInputHeight(
      profileNicknameField(page),
      56,
      "프로필 수정 닉네임 칸",
    );
  });

  test("azit_bubble_sheet_field_is_56_high", async ({ page }) => {
    await openMine(page, {
      bubbles: ["오늘은 뜨개 하는 날"],
      keepsakes: [received(2025)],
    });
    await editButton(page).click();
    const s = bubbleSheet(page);
    await expect(s).toBeVisible();
    await expectInputHeight(bubbleField(s, 0), 56, "아지트 말풍선 시트 칸");
  });

  test("invite_code_boxes_are_56_high", async ({ page }) => {
    await installLandingApi(page, { loggedIn: false });
    await page.goto("/");
    await codeLink(page).click();
    await expectInputHeight(codeField(page), 56, "초대 코드 칸");
  });
});

// 8-1은 인증번호를 6칸(50×60)으로 그린다고 하지만 지금 화면은 칸 하나다(6칸 그림은 이번 조각 밖, README "모호한 점").
// 칸 하나로 그리면 한 줄 입력칸 높이 56, 6칸으로 그리면 칸마다 50×60을 본다. 어느 쪽이든 단추 높이(52·48)로 줄지 않는다.
test.describe("otp box keeps the input height (8-1)", () => {
  test("login_otp_box_is_56_high_or_six_boxes_of_50x60", async ({ page }) => {
    await screen("login_otp_step").open(page);
    const d = await drawnBoxes(otpField(page));
    expect(d.boxes.length, `인증번호 칸(${d.how})`).toBeGreaterThan(0);
    if (d.boxes.length === 1) {
      await expectInputHeight(otpField(page), 56, "인증번호 칸(칸 하나)");
    } else {
      const d6 = await expectInputHeight(
        otpField(page),
        60,
        "인증번호 칸(6칸)",
      );
      expect(d6.boxes.length, `인증번호 칸은 6칸(${d6.how})`).toBe(6);
      const ws = d6.boxes.map((b) => Math.round(b.w * 10) / 10);
      expect(
        ws.every((w) => Math.abs(w - 50) <= TOL),
        `인증번호 칸 너비 50(8-1). 잰 값 ${JSON.stringify(ws)}`,
      ).toBe(true);
    }
  });
});
