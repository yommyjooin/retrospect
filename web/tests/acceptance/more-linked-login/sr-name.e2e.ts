// 더보기 "연결된 로그인" 줄의 가린 번호에 스크린리더용 이름을 따로 단다(이슈 #400, Q12-400b 정함 12-15 대표 "응 그렇게 해줘.").
// 명세: docs/content/linked-login-copy.md 1절 틀과 표, flows 12 "연결된 로그인 줄의 번호" 표(Q12-400c: 0xx-••••-NNNN, 모양이 아니면 값 비움).
// 이름은 접근성 트리(ariaSnapshot)로 본다. 구현 방법(aria-label, 숨긴 글)에 묶이지 않는다.
import { expect, test } from "@playwright/test";
import {
  a11yTree,
  COPY,
  loginRowLabel,
  openMoreScreen,
  srName,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 서버 값 → [화면 글자, 앞3, 끝4]. 한글 숫자 0–9가 모두 한 번 이상 나오게 고른다 */
const NUMBERS = [
  {
    id: "p010_5678",
    server: "+8210****5678",
    shown: "010-••••-5678",
    front: "010",
    last: "5678",
  },
  {
    id: "p011_4567",
    server: "+8211****4567",
    shown: "011-••••-4567",
    front: "011",
    last: "4567",
  },
  {
    id: "p010_0427",
    server: "+8210****0427",
    shown: "010-••••-0427",
    front: "010",
    last: "0427",
  },
  {
    id: "p019_9031",
    server: "+8219****9031",
    shown: "019-••••-9031",
    front: "019",
    last: "9031",
  },
] as const;

/** 모양이 계약과 다른 서버 값: 번호 이름을 만들지 않는다(화면 값 비움 규칙과 같게) */
const BAD_PHONES = [
  { id: "empty", value: "" },
  { id: "two_tail_digits", value: "+8210****56" },
  { id: "unmasked_e164", value: "+82105551234" },
  { id: "screen_shape_not_server_shape", value: "010-****-5678" },
] as const;

test.describe("more: masked number has a separate screen reader name", () => {
  test("the_spelled_name_matches_the_copy_doc_examples_exactly", () => {
    // 테스트 손잡이가 문구 문서 표의 두 예와 글자 하나까지 같다
    expect(srName("010", "5678")).toBe(
      "휴대폰 번호 공일공, 가운데 가림, 끝 오육칠팔, 나에게만 보여요",
    );
    expect(srName("011", "4567")).toBe(
      "휴대폰 번호 공일일, 가운데 가림, 끝 사오육칠, 나에게만 보여요",
    );
  });

  for (const n of NUMBERS) {
    test(`screen_reader_hears_the_digit_by_digit_name_${n.id}`, async ({
      page,
    }) => {
      await openMoreScreen(page, { maskedPhone: n.server });
      await expect
        .poll(() => a11yTree(page))
        .toContain(srName(n.front, n.last));
    });

    test(`screen_reader_name_has_no_dots_and_not_the_screen_text_${n.id}`, async ({
      page,
    }) => {
      await openMoreScreen(page, { maskedPhone: n.server });
      await expect
        .poll(() => a11yTree(page))
        .toContain(srName(n.front, n.last));
      const tree = await a11yTree(page);
      expect(tree).not.toContain("•");
      expect(tree).not.toContain(n.shown);
      expect(tree).not.toContain(n.last); // 끝 네 자리는 아라비아 숫자로 읽히지 않는다("오천육백칠십팔")
      expect(tree).not.toContain(n.server);
    });

    test(`the_visible_text_stays_the_dotted_masked_number_${n.id}`, async ({
      page,
    }) => {
      await openMoreScreen(page, { maskedPhone: n.server });
      await expect(
        page.getByText(n.shown, { exact: false }).first(),
      ).toBeVisible();
      await expect(
        page.getByText(new RegExp(`${n.shown}\\s+·\\s+${COPY.onlyMe}`)).first(),
      ).toBeVisible();
    });
  }

  test("kakao_account_keeps_its_plain_value_and_gets_no_number_name", async ({
    page,
  }) => {
    await openMoreScreen(page, { loginMethod: "kakao" });
    await expect(
      page.getByText(COPY.kakaoValue, { exact: true }),
    ).toBeVisible();
    await expect.poll(() => a11yTree(page)).toContain(COPY.kakaoValue);
    const tree = await a11yTree(page);
    expect(tree).not.toContain(COPY.srPrefix);
    expect(tree).not.toContain("가운데 가림");
  });

  for (const bad of BAD_PHONES) {
    test(`no_number_name_for_a_badly_shaped_server_value_${bad.id}`, async ({
      page,
    }) => {
      await openMoreScreen(page, { maskedPhone: bad.value });
      await expect(loginRowLabel(page)).toBeVisible();
      await page.waitForTimeout(500);
      const tree = await a11yTree(page);
      expect(tree).not.toContain(COPY.srPrefix);
      expect(tree).not.toContain("가운데 가림");
      if (bad.value) expect(tree).not.toContain(bad.value);
    });
  }
});
