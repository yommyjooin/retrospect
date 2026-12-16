// 완료 기준(#487, features.json icon-change 단계 3): 더보기에서 얼굴을 바꾸면 마당·읽기 시트에서 새 얼굴이 보이고, 새로고침 뒤에도 새 얼굴이다.
// 명세: flows 12-more.md "경계 상황"("공개 시각 전후·지난 시즌: 다음 요청부터 모든 시즌에 새 얼굴", "같은 기기의 이미 열린 마당…: 다음에 불러올 때 새 얼굴"),
// 계약 answers PUT /me/icon("답 행은 바꾸지 않는다. author_icon은 쓴 계정의 지금 아이콘이므로 다음 요청부터 모든 답·함께한 사람·시즌 요약에 새 아이콘"),
// 요구사항 person-icon-nickname.md D "아이콘을 바꾸면 어디서나(지난 시즌 포함) 지금 아이콘이 보인다".
//
// 방법(README "완료 기준을 확인하는 방법"): 흐름 03 가짜 API(공개 후 마당, 내 답 있음)를 고치지 않고 쓰고, 그 인스턴스의
// iconOf(나)·GET /me/profile·POST /me/icon-candidates·PUT /me/icon만 덮는다. 가짜 서버의 "내 지금 아이콘"은 PUT이 바꾼 값 하나다.
// 그래서 마당 얼굴 장식(summary.ornament_roster)·답 카드(author_icon)·함께한 사람(participants)이 모두 서버가 준 지금 아이콘을 그리는지,
// 새로고침 뒤 다시 받은 값을 그리는지 본다. 어느 아이콘을 그렸는지는 머리색 픽셀(정수 배율 픽셀 그림)로 가린다.
import { expect, test, type Page } from "@playwright/test";
import { iconKey, parseIcon } from "../flow-01/fake-api";
import {
  installApi as installYardApi,
  ME,
  q,
  type FakeApi as YardApi,
} from "../flow-03/fake-api";
import {
  answerCard,
  myOrnament,
  openReadSheet,
  openYard,
  peopleTab,
  personRow,
  readTree,
  unfold,
} from "../flow-03/helpers";
import { face, type Icon } from "./fake-api";
import {
  COPY,
  confirmChange,
  expectDrawnFrom,
  faceLink,
  faceTitle,
  findBigFace,
  hairPixels,
  MORE_PATH,
  pathname,
  statusWith,
  submitButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 바꾸기 전 얼굴: 분홍(7) 머리 */
const BEFORE: Icon = face(7, 1, 2, 1);
/** 후보 첫째 = 바꿀 얼굴: 파란(6) 머리 */
const AFTER: Icon = face(6, 0, 4, 2);

interface MyFace {
  icon: Icon;
  tickets: number;
}

/** 흐름 03 가짜 API 위에 "내 지금 아이콘"을 하나로 두고 얼굴 바꾸기 세 요청을 계약대로 답한다 */
async function installYardWithFaceChange(
  page: Page,
): Promise<{ api: YardApi; me: MyFace }> {
  const api = await installYardApi(page);
  const me: MyFace = { icon: BEFORE, tickets: 1 };
  const original = api.iconOf.bind(api);
  api.iconOf = (nickname: string) =>
    nickname === api.nickname ? me.icon : original(nickname);
  api.on("GET /auth/me", () => ({
    status: 200,
    body: {
      user: { id: api.userId, phone: "+8210****5678", login_method: "phone" },
    },
  }));
  api.on("GET /me/profile", () => ({
    status: 200,
    body: {
      nickname: api.nickname,
      icon: me.icon,
      nickname_changeable_at: null,
      icon_changeable: me.tickets >= 1,
    },
  }));
  api.on("POST /me/icon-candidates", () => ({
    status: 200,
    body: {
      candidates: [
        AFTER,
        ...Array.from({ length: 7 }, (_v, j) => face(j === 6 ? 0 : j, 2, j, 3)),
      ],
    },
  }));
  api.on("PUT /me/icon", (call) => {
    const icon = parseIcon(
      (call.body as Record<string, unknown> | null)?.["icon"],
    );
    if (icon === null) return { status: 400, body: { error: "invalid_icon" } };
    if (iconKey(icon) === iconKey(me.icon))
      return {
        status: 200,
        body: { icon: me.icon, icon_changeable: me.tickets >= 1 },
      };
    if (me.tickets < 1)
      return { status: 409, body: { error: "icon_change_unavailable" } };
    me.icon = icon;
    me.tickets -= 1;
    return { status: 200, body: { icon, icon_changeable: me.tickets >= 1 } };
  });
  return { api, me };
}

/** 더보기에서 얼굴을 바꾼다(얼굴 링크 → 첫 후보 → 시트 → 바꾸기 → 더보기 토스트) */
async function changeFaceFromMore(page: Page): Promise<void> {
  await page.goto(MORE_PATH);
  await faceLink(page).click();
  await expect(faceTitle(page)).toBeVisible();
  await expect(submitButton(page)).toBeEnabled();
  await confirmChange(page);
  await expect.poll(() => pathname(page)).toBe(MORE_PATH);
  await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
}

test("before_changing_the_yard_draws_my_ornament_from_my_current_icon", async ({
  page,
}) => {
  // 아래 테스트가 "새 얼굴"을 가릴 수 있다는 바탕 확인: 바꾸기 전 마당은 전 얼굴의 머리색만 그린다
  await installYardWithFaceChange(page);
  await openYard(page);
  await expect(myOrnament(page, ME)).toBeVisible();
  await expectDrawnFrom(
    page,
    myOrnament(page, ME),
    BEFORE,
    AFTER,
    "바꾸기 전 내 얼굴 장식",
  );
});

test("after_changing_the_face_on_more_the_yard_ornament_shows_the_new_face", async ({
  page,
}) => {
  const { me } = await installYardWithFaceChange(page);
  await changeFaceFromMore(page);
  expect(iconKey(me.icon)).toBe(iconKey(AFTER));
  await openYard(page);
  await expect(myOrnament(page, ME)).toBeVisible();
  await expectDrawnFrom(
    page,
    myOrnament(page, ME),
    AFTER,
    BEFORE,
    "바꾼 뒤 내 얼굴 장식",
  );
});

test("after_changing_the_face_the_read_sheet_answer_card_and_people_row_show_the_new_face", async ({
  page,
}) => {
  await installYardWithFaceChange(page);
  await changeFaceFromMore(page);
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, q(0));
  await expect(answerCard(page, ME)).toBeVisible();
  await expectDrawnFrom(
    page,
    answerCard(page, ME),
    AFTER,
    BEFORE,
    "읽기 시트 내 답 카드",
  );
  await peopleTab(page).click();
  await expect(personRow(page, ME)).toBeVisible();
  // 사람 줄에 얼굴을 그린다면 새 얼굴이다(전 얼굴의 머리색은 한 점도 없다)
  expect(
    await hairPixels(page, personRow(page, ME), BEFORE),
    "함께한 사람 줄에 전 얼굴이 없다",
  ).toBe(0);
});

test("after_changing_the_face_a_reload_still_shows_the_new_face_everywhere", async ({
  page,
}) => {
  await installYardWithFaceChange(page);
  await changeFaceFromMore(page);
  // 더보기 새로고침
  await page.reload();
  await expect(faceLink(page)).toHaveCount(0);
  const big = await findBigFace(page);
  await expectDrawnFrom(page, big, AFTER, BEFORE, "새로고침한 더보기");
  // 마당 새로고침
  await openYard(page);
  await page.reload();
  await expect(readTree(page)).toBeVisible();
  await expectDrawnFrom(
    page,
    myOrnament(page, ME),
    AFTER,
    BEFORE,
    "새로고침한 마당",
  );
  await openReadSheet(page);
  await unfold(page, q(0));
  await expectDrawnFrom(
    page,
    answerCard(page, ME),
    AFTER,
    BEFORE,
    "새로고침한 읽기 시트",
  );
});
