// 더보기 프로필 덩어리와 프로필 수정 화면(#487, 12-17 대표 결정)을 따라가는 손잡이와 정한 문구.
// 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 문구: docs/content/face-change-copy.md(커밋 8f26ba4, 추천 굵은 글). 흐름: docs/design/flows/12-more.md "더보기 프로필과 프로필 수정".
// 두 영역(얼굴·닉네임)을 묶는 요소(그룹·섹션)는 정하지 않았다(라벨을 눈에 보이게 둘지는 designer). 그래서 영역은
// 그 영역에만 있는 것(버튼 "얼굴 바꾸기", 칸 "닉네임")과 한 줄의 개수로 가린다. 12-17 #542: 버튼 "닉네임 바꾸기"는
// 칸 값이 지금 닉네임과 다를 때만 있으므로 닉네임 영역을 가리는 데 쓰지 않는다.
// 12-17 #542: 얼굴 영역 "얼굴 바꾸기"는 얼굴 그림 + "바꾸기" 배지가 버튼 하나다(이름은 aria-label, 보이는 글자 없음).
import { expect, type Locator, type Page } from "@playwright/test";
import {
  colorCounts,
  escapeRe,
  HAIR_HEX,
  lookWordsUpToOutfit,
} from "../flow-01/helpers";
import {
  expectNoMoreCalls,
  MORE_PATH,
  pathname,
  PROFILE_PATH,
} from "../nickname-change/helpers";
import {
  installProfileApi,
  type FakeApi,
  type Icon,
  type ProfileApiOptions,
} from "./fake-api";

export { expectNoMoreCalls, MORE_PATH, pathname, PROFILE_PATH };
export { escapeRe };
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 정한 문구(face-change-copy.md) ---
export const COPY = {
  profileLink: (n: string) => `프로필 수정, 닉네임 ${n}`, // 6절
  title: "프로필 수정", // 1절
  backAria: "프로필 수정 그만두기", // 1절
  /** 고칠 수 있는 영역의 한 줄(2·3절). 라벨이 안 보이면 "얼굴은 …"(2절)도 같은 뜻이라 앞에 무엇이 와도 된다 */
  onceLine: /한 번만 바꿀 수 있어요\./,
  /** 잠긴 영역의 한 줄(2·3절). 마침표는 designer(남은 것) */
  lockedLine: /^\s*이미 바꿨어요\.?\s*$/,
  faceButton: "얼굴 바꾸기", // 2절
  otherFace: "다른 얼굴", // 2절
  submitFace: "이 얼굴로 바꾸기", // 2절
  /** 옛 2절 "그만두기"(같은 화면 얼굴 고르기). 12-21 #644 C1로 얼굴 고르기가 시트가 되어 이 버튼은 없다 */
  oldStopFace: "그만두기",
  /** 12-21 #644 C1 얼굴 시트 고르기 단계 제목. flows 12 화면 순서 3 '"얼굴 고르기" 류'(문구 content-writer 전, 모호한 점) */
  pickTitle: "얼굴 고르기",
  /** 12-21 #644 C1 확인 단계 보조 단추. flows 12 화면 순서 3 '"다시 고르기" 류'(문구 content-writer 전, 모호한 점) */
  backToPick: "다시 고르기",
  firstFailedLine:
    "얼굴 받기가 실패했어요. '다른 얼굴'을 눌러 다시 받아 주세요.", // 2절(49)
  /** 지금 얼굴 그림(보기): 문구 6절 "내 사람 아이콘:", 흐름 스크린리더 "지금 얼굴:" — 둘 다 받는다(README "모호한 점") */
  currentFacePrefix: /^\s*(내 사람 아이콘|지금 얼굴):/,
  newFacePrefix: "새 얼굴:", // 6절
  nicknameLabel: "닉네임", // 1·3절
  nicknameButton: "닉네임 바꾸기", // 3절
  empty: "닉네임을 적어 주세요.", // 3절
  blocked: "쓸 수 없는 닉네임이라, 다른 닉네임을 지어 주세요.", // 3절
  taken: "이미 있는 닉네임이라, 아래에서 고르거나 다른 닉네임을 지어 주세요.", // 3절
  takenNoSuggestion: "이미 있는 닉네임이라, 다른 닉네임을 지어 주세요.", // 3절
  suggestionGroup: "닉네임 제안", // 3절
  faceSheetTitle: "얼굴을 바꿀까요?", // 4-1
  nicknameSheetTitle: "닉네임을 바꿀까요?", // 4-2
  sheetLine: "한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요.", // 4-1·4-2
  sheetConfirm: "바꾸기",
  sheetCancel: "취소",
  sheetCloseAria: "닫기",
  /** 얼굴 시트의 두 그림(6절 "지금 얼굴:"·"바꿀 얼굴:", 흐름 "새 얼굴:") */
  sheetNowPrefix: /^\s*지금 얼굴:/,
  sheetNewPrefix: /^\s*(바꿀 얼굴|새 얼굴):/,
  toastFaceChanged: "얼굴을 바꿨어요", // 5절
  toastNicknameChanged: "닉네임을 바꿨어요", // 5절
  toastFaceAlready: "이미 얼굴을 바꿨어요", // 5절
  toastNicknameAlready: "이미 닉네임을 바꿨어요", // 5절
  toastTaken: "그 얼굴은 방금 다른 사람이 받아서, 새 얼굴로 바꿨어요", // 5절(46)
  toastOtherFailed: "새 얼굴을 받지 못했어요", // 5절
  toastFaceFailed: "얼굴을 바꾸지 못했어요", // 5절
  toastNicknameFailed: "닉네임을 바꾸지 못했어요", // 5절
  toastLoadFailed: "프로필을 불러오지 못했어요", // 5절
  toastServer: "잠시 뒤에 다시 시도해 주세요.", // 5절(28)
  retry: "다시 시도하기", // 29
  undo: "되돌리기", // 없앤 버튼(12-17 대표). 어디에도 없어야 한다
} as const;

// --- 더보기 ---
/** 더보기 프로필 덩어리 링크(고칠 것 있음에서만) */
export const profileLink = (p: Page, nickname: string) =>
  p.getByRole("link", { name: COPY.profileLink(nickname), exact: true });
/** 이름이 "프로필 수정"으로 시작하는 링크·버튼 아무것(없음을 볼 때) */
export const anyProfileEntry = (p: Page) =>
  p
    .getByRole("link", { name: /^프로필 수정/ })
    .or(p.getByRole("button", { name: /^프로필 수정/ }));

const GRAPHIC = 'svg, img, canvas, picture, [role="img"]';

/**
 * 화면 위쪽 절반에서 가로·세로 80px 이상인 보이는 그림 요소 중 가장 바깥 것에 data-td-face 표시를 단다.
 * 찾은 수를 돌려준다. 그림이 어떤 요소인지(svg·img·canvas)는 정하지 않았다(README "명세를 읽은 방법").
 */
export async function markBigFace(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    for (const m of Array.from(document.querySelectorAll("[data-td-face]")))
      m.removeAttribute("data-td-face");
    const found = Array.from(document.querySelectorAll(selector)).filter(
      (g) => {
        const r = g.getBoundingClientRect();
        const s = getComputedStyle(g);
        return (
          r.width >= 80 &&
          r.height >= 80 &&
          r.top < window.innerHeight / 2 &&
          s.visibility !== "hidden" &&
          s.display !== "none"
        );
      },
    );
    const outer = found.filter(
      (g) => !found.some((o) => o !== g && o.contains(g)),
    );
    outer.forEach((g) => g.setAttribute("data-td-face", "1"));
    return outer.length;
  }, GRAPHIC);
}
export const bigFace = (p: Page) => p.locator('[data-td-face="1"]');

/** 더보기에 보이는 큰 얼굴을 찾을 때까지 */
export async function findBigFace(page: Page): Promise<Locator> {
  await expect
    .poll(() => markBigFace(page), { message: "더보기 큰 얼굴" })
    .toBe(1);
  return bigFace(page);
}

/** 머리색 픽셀 수(그림이 이 아이콘에서 왔는지 본다. 정수 배율 픽셀 그림이라 칸 색이 그대로 나온다) */
export async function hairPixels(
  page: Page,
  target: Locator,
  icon: Icon,
): Promise<number> {
  const hex = HAIR_HEX[icon.hair_color];
  if (!hex) throw new Error(`머리색 ${icon.hair_color} 없음`);
  const counts = await colorCounts(page, target);
  return counts.get(hex) ?? 0;
}

/** 이 그림이 now 아이콘으로 그려졌고 before 아이콘의 머리색은 한 점도 없다 */
export async function expectDrawnFrom(
  page: Page,
  target: Locator,
  now: Icon,
  before: Icon,
  where: string,
): Promise<void> {
  await expect
    .poll(() => hairPixels(page, target, now), {
      message: `${where}: 새 얼굴의 머리색`,
    })
    .toBeGreaterThan(8);
  expect(
    await hairPixels(page, target, before),
    `${where}: 전 얼굴의 머리색이 남지 않는다`,
  ).toBe(0);
}

// --- 프로필 수정 화면 ---
export const profileTitle = (p: Page) =>
  p.getByRole("heading", { name: COPY.title, exact: true });
export const backButton = (p: Page) =>
  p
    .getByRole("button", { name: COPY.backAria, exact: true })
    .or(p.getByRole("link", { name: COPY.backAria, exact: true }));
/** 영역의 한 줄들(시트가 닫혀 있을 때 센다. 시트에도 "한 번만" 문장이 있다) */
export const onceLines = (p: Page) => p.getByText(COPY.onceLine);
export const lockedLines = (p: Page) => p.getByText(COPY.lockedLine);

// 얼굴 영역
/** 얼굴 그림 + "바꾸기" 배지 버튼(12-17 #542). 이름 정확히 "얼굴 바꾸기" — 부위 설명을 읽지 않는다 */
export const faceButton = (p: Page) =>
  p.getByRole("button", { name: COPY.faceButton, exact: true });
export const otherFaceButton = (p: Page) =>
  p.getByRole("button", { name: COPY.otherFace, exact: true });
export const submitFaceButton = (p: Page) =>
  p.getByRole("button", { name: COPY.submitFace, exact: true });
/** 옛 "그만두기"(12-21 #644 C1로 없어짐. 없음을 볼 때만 쓴다) */
export const oldStopFaceButton = (p: Page) =>
  p.getByRole("button", { name: COPY.oldStopFace, exact: true });
/** 보기의 지금 얼굴 그림 */
export const currentFaceImg = (p: Page) =>
  p.getByRole("img", { name: COPY.currentFacePrefix });
/** 얼굴 고르기의 새 얼굴 그림: role=img, 이름 "새 얼굴: {부위 설명}"(시트가 닫혀 있을 때 쓴다) */
export const newFaceImg = (p: Page) =>
  p.getByRole("img", {
    name: new RegExp(`^\\s*${escapeRe(COPY.newFacePrefix)}`),
  });
/** 화면에 보이는 새 얼굴이 이 아이콘이다(낭독 이름 앞부분으로) */
export async function expectNewFace(page: Page, icon: Icon): Promise<void> {
  await expect(newFaceImg(page)).toHaveCount(1);
  await expect(newFaceImg(page)).toHaveAccessibleName(
    new RegExp(escapeRe(lookWordsUpToOutfit(icon))),
  );
}
/** 보기의 지금 얼굴이 이 아이콘이다 */
export async function expectCurrentFace(page: Page, icon: Icon): Promise<void> {
  await expect(currentFaceImg(page)).toHaveCount(1);
  await expect(currentFaceImg(page)).toHaveAccessibleName(
    new RegExp(escapeRe(lookWordsUpToOutfit(icon))),
  );
}

// 닉네임 영역
export const nicknameField = (p: Page) =>
  p.getByRole("textbox", { name: COPY.nicknameLabel, exact: true });
export const nicknameButton = (p: Page) =>
  p.getByRole("button", { name: COPY.nicknameButton, exact: true });
export const alertWith = (p: Page) =>
  p.getByRole("alert").filter({ hasText: /\S/ });
export const suggestionGroup = (p: Page) =>
  p.getByRole("group", { name: COPY.suggestionGroup, exact: true });

/**
 * 얼굴 영역이 고칠 수 있음(보기)이다(12-17 #542 안 A): 버튼 "얼굴 바꾸기" 하나가 얼굴 그림 + 배지다.
 * - 이름은 aria-label "얼굴 바꾸기", 보이는 글자가 없다. 그림과 배지는 aria-hidden(버튼 안에 이름 있는 그림이 없다).
 * - 지금 얼굴 role=img("지금 얼굴: …")는 얼굴 잠김일 때만 있다(flows 스크린리더).
 * - icon을 주면 버튼 안 그림이 그 아이콘으로 그려졌는지 머리색 픽셀로 본다.
 */
export async function expectFaceOpen(page: Page, icon?: Icon): Promise<void> {
  const b = faceButton(page);
  await expect(b).toHaveCount(1);
  await expect(b).toBeVisible();
  await expect(b).toBeEnabled();
  await expect(b).toHaveAttribute("aria-label", COPY.faceButton);
  expect((await b.innerText()).trim(), "얼굴 버튼에 보이는 글자가 없다").toBe(
    "",
  );
  await expect(b.getByRole("img")).toHaveCount(0);
  await expect(currentFaceImg(page)).toHaveCount(0);
  if (icon) {
    await expect
      .poll(() => hairPixels(page, b, icon), {
        message: "얼굴 버튼 안 그림이 지금 얼굴",
      })
      .toBeGreaterThan(8);
  }
}
/** 얼굴 영역이 잠김이다: "얼굴 바꾸기"·고르기 버튼이 없고(꺼진 버튼도 두지 않는다) 지금 얼굴이 보인다 */
export async function expectFaceLocked(page: Page, icon: Icon): Promise<void> {
  await expect(faceButton(page)).toHaveCount(0);
  await expect(submitFaceButton(page)).toHaveCount(0);
  await expect(otherFaceButton(page)).toHaveCount(0);
  await expectCurrentFace(page, icon);
}
/** 닉네임 영역이 고칠 수 있음이다: 칸에 이 값 */
export async function expectNicknameOpen(
  page: Page,
  value: string,
): Promise<void> {
  await expect(nicknameField(page)).toBeVisible();
  await expect(nicknameField(page)).toHaveValue(value);
}
/** 닉네임 영역이 잠김이다: 칸·버튼이 없고 이름이 글자로 보인다 */
export async function expectNicknameLocked(
  page: Page,
  nickname: string,
): Promise<void> {
  await expect(nicknameField(page)).toHaveCount(0);
  await expect(nicknameButton(page)).toHaveCount(0);
  await expect(page.getByText(exactly(nickname)).first()).toBeVisible();
}

// --- 시트 ---
/**
 * 시트는 한 번에 하나다(flows 12 상태 "얼굴 확인 단계 / 닉네임 확인 시트"). 얼굴 시트(12-21 #644 C1)는 한 dialog가
 * 고르기 단계(제목 "얼굴 고르기")와 확인 단계(제목 "얼굴을 바꿀까요?")를 오간다. 닉네임 확인 시트는 그대로다.
 */
export const sheet = (p: Page) => p.getByRole("dialog");
/** 얼굴 시트 고르기 단계의 제목 */
export const pickTitle = (p: Page) =>
  sheet(p).getByRole("heading", { name: COPY.pickTitle, exact: true });
/** 얼굴 시트 확인 단계의 제목 */
export const confirmTitle = (p: Page) =>
  sheet(p).getByRole("heading", { name: COPY.faceSheetTitle, exact: true });
/** 확인 단계 "다시 고르기" */
export const backToPickButton = (p: Page) =>
  sheet(p).getByRole("button", { name: COPY.backToPick, exact: true });
/** 확인 단계의 바꿀 얼굴 그림(시트 안) */
export const sheetNewFace = (p: Page) =>
  sheet(p).getByRole("img", { name: COPY.sheetNewPrefix });
export const sheetConfirm = (p: Page) =>
  sheet(p).getByRole("button", { name: COPY.sheetConfirm, exact: true });
export const sheetCancel = (p: Page) =>
  sheet(p).getByRole("button", { name: COPY.sheetCancel, exact: true });
export const sheetClose = (p: Page) =>
  sheet(p).getByRole("button", { name: COPY.sheetCloseAria, exact: true });

// --- 토스트 ---
export const statusWith = (p: Page, text: string | RegExp) =>
  p.getByRole("status").filter({ hasText: text });
export const retryButton = (p: Page) =>
  p.getByRole("button", { name: COPY.retry, exact: true });

// --- 따라가기 ---
/** 더보기를 열고 프로필 입구(덩어리 링크, 또는 고칠 것 없음이면 이름 글자, 짓기 전이면 줄)가 보일 때까지 */
export async function openMore(
  page: Page,
  o: ProfileApiOptions = {},
): Promise<FakeApi> {
  const api = await installProfileApi(page, o);
  await page.goto(MORE_PATH);
  await expect
    .poll(() => api.callsTo("GET /me/profile").length)
    .toBeGreaterThan(0);
  await expect(
    page.getByRole("link", { name: "계정 삭제", exact: true }),
  ).toBeVisible();
  return api;
}

/** 프로필 수정 화면이 다 열릴 때까지(제목, 그리고 고칠 수 있는 영역의 버튼이 보일 때까지) */
export async function waitProfileReady(page: Page): Promise<void> {
  await expect(profileTitle(page)).toBeVisible();
  await expect(faceButton(page).or(nicknameField(page)).first()).toBeVisible();
}

/** 더보기 → 덩어리 링크 → 프로필 수정 화면 */
export async function openProfileEdit(
  page: Page,
  o: ProfileApiOptions = {},
): Promise<FakeApi> {
  const api = await openMore(page, o);
  const name = api.nickname ?? "";
  await profileLink(page, name).click();
  await waitProfileReady(page);
  return api;
}

/** 주소를 바로 열어 프로필 수정 화면 */
export async function gotoProfileEdit(
  page: Page,
  o: ProfileApiOptions = {},
): Promise<FakeApi> {
  const api = await installProfileApi(page, o);
  await page.goto(PROFILE_PATH);
  await waitProfileReady(page);
  return api;
}

/** 얼굴 단추 "얼굴 바꾸기" → 얼굴 시트 고르기 단계(12-21 #644 C1. 첫 새 얼굴이 보이고 주 버튼이 켜질 때까지) */
export async function startFaceChoosing(page: Page): Promise<void> {
  await faceButton(page).click();
  await expect(sheet(page)).toHaveCount(1);
  await expect(pickTitle(page)).toBeVisible();
  await expect(submitFaceButton(page)).toBeEnabled();
}

/** 고르기 단계 "이 얼굴로 바꾸기" → 같은 시트가 확인 단계로 바뀐다(새 시트를 띄우지 않는다) */
export async function toFaceSheet(page: Page): Promise<void> {
  await submitFaceButton(page).click();
  await expect(sheet(page)).toHaveCount(1);
  await expect(confirmTitle(page)).toBeVisible();
}

/** 얼굴 고르기 → 시트 → 바꾸기 */
export async function confirmFace(page: Page): Promise<void> {
  await toFaceSheet(page);
  await sheetConfirm(page).click();
}

/** 칸에 값을 넣고 "닉네임 바꾸기" → 닉네임 시트 */
export async function toNicknameSheet(
  page: Page,
  value: string,
): Promise<void> {
  await nicknameField(page).fill(value);
  await nicknameButton(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(
    sheet(page).getByRole("heading", { name: COPY.nicknameSheetTitle }),
  ).toBeVisible();
}

/** 칸에 값을 넣고 시트에서 "바꾸기"까지 */
export async function sendNickname(page: Page, value: string): Promise<void> {
  await toNicknameSheet(page, value);
  await sheetConfirm(page).click();
}

/** 시트 바깥(가림막)을 누른다: 화면 위쪽 가운데 */
export async function tapOutside(p: Page): Promise<void> {
  const w = p.viewportSize()?.width ?? 390;
  await p.mouse.click(Math.round(w / 2), 40);
}

/** 칸의 aria-describedby가 가리키는 요소 중 하나가 이 글을 담는다 */
export async function expectFieldDescribedBy(
  page: Page,
  text: string | RegExp,
): Promise<void> {
  const ids = (
    (await nicknameField(page).getAttribute("aria-describedby")) ?? ""
  )
    .split(/\s+/)
    .filter(Boolean);
  expect(ids.length, "칸에 aria-describedby").toBeGreaterThan(0);
  const texts = await Promise.all(
    ids.map((id) =>
      page.evaluate((i) => document.getElementById(i)?.textContent ?? "", id),
    ),
  );
  const hit = texts.some((t) =>
    typeof text === "string" ? t.includes(text) : text.test(t),
  );
  expect(hit, texts.join(" | ")).toBe(true);
}
