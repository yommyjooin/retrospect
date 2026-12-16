// 더보기 프로필과 얼굴 바꾸기(#487)를 따라가는 손잡이와 정한 문구. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 문구: docs/content/face-change-copy.md(커밋 3429caf, 추천 굵은 글). 흐름: docs/design/flows/12-more.md "더보기 프로필과 얼굴 바꾸기".
import { expect, type Locator, type Page } from "@playwright/test";
import {
  colorCounts,
  escapeRe,
  HAIR_HEX,
  lookWordsUpToOutfit,
} from "../flow-01/helpers";
import { CHANGE_PATH, MORE_PATH, pathname } from "../nickname-change/helpers";
import {
  installFaceApi,
  type FaceApi,
  type FaceApiOptions,
  type Icon,
} from "./fake-api";

export { CHANGE_PATH, MORE_PATH, pathname };

// --- 정한 문구(face-change-copy.md) ---
export const COPY = {
  faceLink: "얼굴 바꾸기", // 4절, flows "스크린리더"
  nameLink: (n: string) => `닉네임 바꾸기, 지금 이름 ${n}`, // 4절, flows "스크린리더"
  title: "얼굴 바꾸기", // 1절
  backAria: "더보기로 돌아가기", // 1절
  line: "얼굴은 한 번만 바꿀 수 있어요.", // 1절
  otherFace: "다른 얼굴", // 1절
  submit: "이 얼굴로 바꾸기", // 1절
  newFacePrefix: "새 얼굴:", // 4절 faceNews
  sheetTitle: "얼굴을 바꿀까요?", // 2절
  sheetLine: "한 번만 바꿀 수 있어서, 바꾸면 되돌릴 수 없어요.", // 2절
  sheetConfirm: "바꾸기", // 2절
  sheetCancel: "취소", // 2절
  sheetCloseAria: "닫기", // 2절
  sheetNowPrefix: "지금 얼굴:", // 4절
  toastChanged: "얼굴을 바꿨어요", // 3절
  toastAlready: "이미 얼굴을 바꿨어요", // 3절
  toastTaken: "그 얼굴은 방금 다른 사람이 받아서, 새 얼굴로 바꿨어요", // 3절(46)
  toastOtherFailed: "새 얼굴을 받지 못했어요", // 3절
  firstFailedLine:
    "얼굴 받기가 실패했어요. '다른 얼굴'을 눌러 다시 받아 주세요.", // 3절(49)
  toastChangeFailed: "얼굴을 바꾸지 못했어요", // 3절
  toastLoadFailed: "얼굴을 불러오지 못했어요", // 3절
  toastServer: "잠시 뒤에 다시 시도해 주세요.", // 3절(28, invalid_icon)
  retry: "다시 시도하기", // 29
  undo: "되돌리기", // 닉네임 토스트 버튼. 얼굴에는 없다(Q12-487b A)
} as const;

// --- 더보기 ---
/** 얼굴 + 연필 배지 링크(얼굴 바꿀 수 있음에서만) */
export const faceLink = (p: Page) =>
  p.getByRole("link", { name: COPY.faceLink, exact: true });
/** 라벨 "닉네임" + 이름 링크 */
export const nameLink = (p: Page, nickname: string) =>
  p.getByRole("link", { name: COPY.nameLink(nickname), exact: true });

const GRAPHIC = 'svg, img, canvas, picture, [role="img"]';

/**
 * 더보기 맨 위 큰 얼굴(가로·세로 80px 이상인 보이는 그림 요소 중 가장 바깥 것, 화면 위쪽 절반)에 data-td-face 표시를 단다.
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

// --- 얼굴 바꾸기 화면 ---
export const faceTitle = (p: Page) =>
  p.getByRole("heading", { name: COPY.title, exact: true });
export const backButton = (p: Page) =>
  p
    .getByRole("button", { name: COPY.backAria, exact: true })
    .or(p.getByRole("link", { name: COPY.backAria, exact: true }));
export const otherFaceButton = (p: Page) =>
  p.getByRole("button", { name: COPY.otherFace, exact: true });
export const submitButton = (p: Page) =>
  p.getByRole("button", { name: COPY.submit, exact: true });
/** 새 얼굴 그림: role=img, 이름 "새 얼굴: {부위 설명}" */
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

// --- 확인 시트 ---
export const sheet = (p: Page) => p.getByRole("dialog");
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
/** 더보기를 열고 프로필(이름 링크 또는 짓기 전 줄)이 보일 때까지 */
export async function openMore(
  page: Page,
  o: FaceApiOptions = {},
): Promise<FaceApi> {
  const api = await installFaceApi(page, o);
  await page.goto(MORE_PATH);
  await expect(
    page
      .getByRole("link", { name: /^닉네임/ })
      .or(page.getByRole("button", { name: /^닉네임/ })),
  ).toBeVisible();
  return api;
}

/** 더보기 → 얼굴 링크 → 얼굴 바꾸기 화면(첫 후보가 보이고 주 버튼이 켜질 때까지) */
export async function openFaceChange(
  page: Page,
  o: FaceApiOptions = {},
): Promise<FaceApi> {
  const api = await openMore(page, o);
  await faceLink(page).click();
  await expect(faceTitle(page)).toBeVisible();
  await expect(submitButton(page)).toBeEnabled();
  return api;
}

/** 얼굴 바꾸기 화면의 주소(더보기 얼굴 링크의 href). 주소는 frontend-dev가 정하므로 테스트는 링크에서 읽는다 */
export async function faceHref(page: Page): Promise<string> {
  await expect(faceLink(page)).toBeVisible();
  const href = await faceLink(page).getAttribute("href");
  if (!href) throw new Error("얼굴 바꾸기 링크에 href가 없다");
  return new URL(href, page.url()).pathname;
}

/** 주 버튼 → 시트 */
export async function toSheet(page: Page): Promise<void> {
  await submitButton(page).click();
  await expect(sheet(page)).toBeVisible();
}

/** 주 버튼 → 시트 → "바꾸기" */
export async function confirmChange(page: Page): Promise<void> {
  await toSheet(page);
  await sheetConfirm(page).click();
}

/** 시트 바깥(가림막)을 누른다: 화면 위쪽 가운데 */
export async function tapOutside(p: Page): Promise<void> {
  const w = p.viewportSize()?.width ?? 390;
  await p.mouse.click(Math.round(w / 2), 40);
}

/** 조금 기다려도 요청 수가 그대로인지 본다(자동으로 보내지 않음) */
export async function expectNoMoreCalls(
  page: Page,
  api: FaceApi,
  key: string,
  n: number,
  ms = 1500,
): Promise<void> {
  await page.waitForTimeout(ms);
  expect(api.callsTo(key), `${key} 요청 수`).toHaveLength(n);
}

/** 화면에 보이는 큰 얼굴을 찾을 때까지(더보기 프로필) */
export async function findBigFace(page: Page): Promise<Locator> {
  await expect
    .poll(() => markBigFace(page), { message: "더보기 큰 얼굴" })
    .toBe(1);
  return bigFace(page);
}
