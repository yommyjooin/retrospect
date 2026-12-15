// 더보기 "연결된 로그인" 줄의 스크린리더 이름(이슈 #400 Q12-400b). 명세 docs/content/linked-login-copy.md 1절.
// 가짜 API는 ../nickname-change/fake-api.ts를 그대로 쓰고(고치지 않는다), GET /auth/me만 계약 모양(auth.md "계정 모양")으로 덮는다.
import { expect, type Locator, type Page } from "@playwright/test";
import {
  installApi,
  type FakeApi,
  type FakeApiOptions,
} from "../nickname-change/fake-api";
import { MORE_PATH, nicknameRow } from "../nickname-change/helpers";

export { visibleText } from "../nickname-change/helpers";

export const COPY = {
  loginRowLabel: "연결된 로그인",
  onlyMe: "나에게만 보여요",
  kakaoValue: "카카오 계정",
  /** 스크린리더 이름의 첫 말(문구 1절 틀) */
  srPrefix: "휴대폰 번호",
} as const;

/** 문구 1절 한글 숫자 이름 */
const DIGIT_NAME = [
  "공",
  "일",
  "이",
  "삼",
  "사",
  "오",
  "육",
  "칠",
  "팔",
  "구",
] as const;
const spell = (digits: string) =>
  Array.from(digits)
    .map((d) => DIGIT_NAME[Number(d)])
    .join("");

/** 문구 1절 틀: "휴대폰 번호 {앞3}, 가운데 가림, 끝 {끝4}, 나에게만 보여요" */
export const srName = (front3: string, last4: string) =>
  `${COPY.srPrefix} ${spell(front3)}, 가운데 가림, 끝 ${spell(last4)}, ${COPY.onlyMe}`;

export type LoginMethod = "phone" | "kakao";

export interface MoreOptions extends FakeApiOptions {
  loginMethod?: LoginMethod;
  /** 번호 계정의 user.phone(계약: mask_phone(e164)). 기본 "+8210****5678" */
  maskedPhone?: string;
}

/** 계약 모양 GET /auth/me: 키는 id, phone, login_method 셋. 카카오 계정 phone은 null */
export async function installMoreApi(
  page: Page,
  o: MoreOptions = {},
): Promise<FakeApi> {
  const api = await installApi(page, o);
  const method = o.loginMethod ?? "phone";
  const phone = method === "kakao" ? null : (o.maskedPhone ?? "+8210****5678");
  api.on("GET /auth/me", (_c, a) =>
    a.loggedIn
      ? {
          status: 200,
          body: { user: { id: a.userId, phone, login_method: method } },
        }
      : undefined,
  );
  return api;
}

export const loginRowLabel = (p: Page): Locator =>
  p.getByText(COPY.loginRowLabel, { exact: true });

/** 더보기를 열고 닉네임 줄과 "연결된 로그인" 글이 보일 때까지 */
export async function openMoreScreen(
  page: Page,
  o: MoreOptions = {},
): Promise<FakeApi> {
  const api = await installMoreApi(page, o);
  await page.goto(MORE_PATH);
  await expect(nicknameRow(page)).toBeVisible();
  await expect(loginRowLabel(page)).toBeVisible();
  return api;
}

/** 화면 전체의 접근성 트리(스크린리더가 받는 것) */
export async function a11yTree(page: Page): Promise<string> {
  return page.locator("body").ariaSnapshot();
}
