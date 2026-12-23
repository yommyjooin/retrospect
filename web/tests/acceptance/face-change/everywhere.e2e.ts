// 완료 기준(#487, features.json icon-change 단계 3): 프로필 수정에서 얼굴을 바꾸면 마당·읽기 시트에서 새 얼굴이 보이고,
// 닉네임을 바꾸면 보이는 곳의 이름이 새 닉네임이며, 새로고침 뒤에도 그렇다.
// 명세: flows 12-more.md "경계 상황"("공개 시각 전후·지난 시즌: 다음 요청부터 모든 시즌에 새 얼굴", "바꾼 닉네임이 보이는 곳",
// "같은 기기의 이미 열린 마당…: 다음에 불러올 때 새 얼굴"), 계약 answers PUT /me/icon·PUT /me/nickname("그 계정의 모든 답의 author_nickname을 바꾼다"),
// 요구사항 person-icon-nickname.md D "아이콘을 바꾸면 어디서나(지난 시즌 포함) 지금 아이콘이 보인다".
//
// 방법(README "완료 기준을 확인하는 방법"): 흐름 03 가짜 API(공개 후 마당, 내 답 있음)를 고치지 않고 쓰고, 그 인스턴스의
// iconOf(나)·GET /auth/me·GET /me/profile·POST /me/icon-candidates·PUT /me/icon·PUT /me/nickname만 덮는다.
// 가짜 서버의 "내 지금 아이콘·닉네임"은 PUT이 바꾼 값 하나다. 어느 아이콘을 그렸는지는 머리색 픽셀(정수 배율 픽셀 그림)로 가린다.
import { expect, test, type Page } from "@playwright/test";
import { iconKey, parseIcon } from "../flow-01/fake-api";
import {
  installApi as installYardApi,
  ME,
  q,
  type FakeApi as YardApi,
} from "../flow-03/fake-api";
import {
  myCards,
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
  confirmFace,
  COPY,
  expectDrawnFrom,
  findBigFace,
  hairPixels,
  MORE_PATH,
  profileLink,
  sendNickname,
  startFaceChoosing,
  statusWith,
  waitProfileReady,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 바꾸기 전 얼굴: 분홍(7) 머리 */
const BEFORE: Icon = face(7, 1, 2, 1);
/** 후보 첫째 = 바꿀 얼굴: 파란(6) 머리 */
const AFTER: Icon = face(6, 0, 4, 2);
/** 바꿀 닉네임 */
const NEW_NAME = "보리";

interface Me {
  icon: Icon;
  iconTickets: number;
  nicknameTickets: number;
}

/** 흐름 03 가짜 API 위에 "내 지금 아이콘·닉네임"을 하나로 두고 프로필 수정 요청을 계약대로 답한다 */
async function installYardWithProfileEdit(
  page: Page,
): Promise<{ api: YardApi; me: Me }> {
  const api = await installYardApi(page);
  const me: Me = { icon: BEFORE, iconTickets: 1, nicknameTickets: 1 };
  const original = api.iconOf.bind(api);
  api.iconOf = (nickname: string) =>
    nickname === api.nickname ? me.icon : original(nickname);
  const profile = () => ({
    nickname: api.nickname,
    icon: me.icon,
    nickname_changeable: me.nicknameTickets >= 1,
    icon_changeable: me.iconTickets >= 1,
  });
  api.on("GET /auth/me", () => ({
    status: 200,
    body: {
      user: { id: api.userId, phone: "+8210****5678", login_method: "phone" },
    },
  }));
  api.on("GET /me/profile", () => ({ status: 200, body: profile() }));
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
        body: { icon: me.icon, icon_changeable: me.iconTickets >= 1 },
      };
    if (me.iconTickets < 1)
      return { status: 409, body: { error: "icon_change_unavailable" } };
    me.icon = icon;
    me.iconTickets -= 1;
    return {
      status: 200,
      body: { icon, icon_changeable: me.iconTickets >= 1 },
    };
  });
  api.on("PUT /me/nickname", (call) => {
    const raw = (call.body as Record<string, unknown> | null)?.["nickname"];
    if (typeof raw !== "string" || raw.trim() === "")
      return { status: 400, body: { error: "invalid_nickname" } };
    const v = raw.trim();
    const old = api.nickname;
    if (v !== old) {
      if (me.nicknameTickets < 1)
        return { status: 409, body: { error: "nickname_change_unavailable" } };
      for (const a of api.answers) if (a.by === old) a.by = v;
      api.nickname = v;
      me.nicknameTickets -= 1;
    }
    return {
      status: 200,
      body: { nickname: v, nickname_changeable: me.nicknameTickets >= 1 },
    };
  });
  return { api, me };
}

/** 더보기 → 프로필 수정 → 얼굴 바꾸기 → 첫 후보 → 시트 → 바꾸기 → 토스트 */
async function changeFace(page: Page, nickname = ME): Promise<void> {
  await page.goto(MORE_PATH);
  await profileLink(page, nickname).click();
  await waitProfileReady(page);
  await startFaceChoosing(page);
  await confirmFace(page);
  await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
}

/** 더보기 → 프로필 수정 → 닉네임 바꾸기 → 시트 → 바꾸기 → 토스트 */
async function changeNickname(page: Page): Promise<void> {
  await page.goto(MORE_PATH);
  await profileLink(page, ME).click();
  await waitProfileReady(page);
  await sendNickname(page, NEW_NAME);
  await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
}

test("before_changing_the_yard_draws_my_ornament_from_my_current_icon", async ({
  page,
}) => {
  // 아래 테스트가 "새 얼굴"을 가릴 수 있다는 바탕 확인: 바꾸기 전 마당은 전 얼굴의 머리색만 그린다
  await installYardWithProfileEdit(page);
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

test("after_changing_the_face_in_profile_edit_the_yard_ornament_shows_the_new_face", async ({
  page,
}) => {
  const { me } = await installYardWithProfileEdit(page);
  await changeFace(page);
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
  await installYardWithProfileEdit(page);
  await changeFace(page);
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, q(0));
  // #714: 읽는 사람의 내 카드는 펼친 줄 맨 위 "(나)" 카드(넘겨 읽기 카드가 아니다)
  await expect(myCards(page)).toBeVisible();
  await expectDrawnFrom(
    page,
    myCards(page),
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
  await installYardWithProfileEdit(page);
  await changeFace(page);
  // 더보기 새로고침(닉네임은 아직 고칠 수 있어 링크는 남는다)
  await page.goto(MORE_PATH);
  await page.reload();
  await expect(profileLink(page, ME)).toBeVisible();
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
    myCards(page),
    AFTER,
    BEFORE,
    "새로고침한 읽기 시트",
  );
});

test("after_changing_the_nickname_the_yard_and_read_sheet_show_the_new_name_and_not_the_old_one", async ({
  page,
}) => {
  await installYardWithProfileEdit(page);
  await changeNickname(page);
  await openYard(page);
  await expect(myOrnament(page, NEW_NAME)).toBeVisible();
  await expect(myOrnament(page, ME)).toHaveCount(0);
  await openReadSheet(page);
  await unfold(page, q(0));
  await expect(myCards(page).filter({ hasText: NEW_NAME })).toBeVisible();
  await expect(myCards(page).filter({ hasText: ME })).toHaveCount(0);
  await peopleTab(page).click();
  await expect(personRow(page, NEW_NAME)).toBeVisible();
  await expect(personRow(page, ME)).toHaveCount(0);
});

test("after_changing_both_a_reload_shows_the_new_face_with_the_new_name", async ({
  page,
}) => {
  await installYardWithProfileEdit(page);
  await changeNickname(page);
  // 닉네임을 바꾼 뒤 화면에 머물러 얼굴도 바꾼다
  await startFaceChoosing(page);
  await confirmFace(page);
  await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
  await openYard(page);
  await page.reload();
  await expect(readTree(page)).toBeVisible();
  await expect(myOrnament(page, NEW_NAME)).toBeVisible();
  await expectDrawnFrom(
    page,
    myOrnament(page, NEW_NAME),
    AFTER,
    BEFORE,
    "둘 다 바꾸고 새로고침한 마당",
  );
  await openReadSheet(page);
  await unfold(page, q(0));
  await expectDrawnFrom(
    page,
    myCards(page).filter({ hasText: NEW_NAME }),
    AFTER,
    BEFORE,
    "둘 다 바꾸고 새로고침한 읽기 시트",
  );
});
