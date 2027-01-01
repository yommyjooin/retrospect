// 쓰던 글이 기기에 있는 채 시즌이 끝나고(닫힘·지난 시즌) 글쓰기가 다시 열릴 때(#454 QA 5차).
// 명세: 03-answer.md 분기표 "글쓰기·로그인 중 새로고침"(글은 기기 저장분), "글쓰기를 연 채 시즌이 지난 시즌·닫힌 시즌인 것을 앎"의 새로고침 줄,
//       "쓰던 글 저장"(되살리는 길은 새로고침과 뒤로·앞으로, 닫힌 시즌은 저장분을 두고 쓰지 않음), web-client-ui.md `PaperWriter`(닫힌 시즌은 읽기 전용).
//       새 답의 기대는 PM이 정한 문장이다(PM 판단 12-30): 새로고침과 뒤로·앞으로가 같다. 글을 받지 않고 쓰던 글이 읽힌다.
//       닫힌 시즌도 "남기기"가 없다. 아래에 까닭 한 줄이 있다. 함께하지 않은 사람 × 지난 시즌: 쓰던 글이 있으면 글쓰기가 먼저, 닫으면 카드. 없으면 바로 카드.
import { expect, test, type Page } from "@playwright/test";
import {
  deviceDraftHas,
  expectReadOnlyBody,
  expectReadOnlyWriter,
  installBefore,
  setSeasonClosed,
} from "../closed-season/helpers";
import { q as beforeQ } from "../flow-02/fake-api";
import {
  openSheet,
  openYard as openYardBefore,
  tree,
} from "../flow-02/helpers";
import { BODY, q } from "../flow-03/fake-api";
import {
  YARD_PATH,
  leaveButton,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard,
  outsiderTree,
  readSheet,
  replaceText,
  writeChip,
} from "../flow-03/helpers";
import {
  CLOSED_LINE,
  browserBack,
  closeRead,
  closeNew,
  kakaoLogin,
  newRow,
  saveIn,
} from "../my-answer/helpers";
import {
  LEAVE,
  MEMBER,
  OUTSIDER,
  PAST_READ_ONLY,
  PATCH,
  countNotices,
  endedTitle,
  expectOnlyCard,
  installYard,
  openMine,
  mine,
  runTimers,
  setSeason,
  travel,
} from "../past-season-yard-293/helpers";
import { loginSheet, phoneLogin } from "../read-sheet-login/helpers";
import { MY_Q0, goInApp, letFramesPass, paper, writer } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const TYPED = "쓰던 털실 이야기";
/** 다시 열린 새 답 글쓰기의 아래 줄(PM 판단 12-30) */
const NEW_LINE = {
  closed: "답 받기를 멈춘 시즌이라 남길 수 없어요",
  past: "지난 시즌이라 남길 수 없어요",
} as const;
/** 내 답의 아래 줄은 그대로다 */
const MINE_LINE = { closed: CLOSED_LINE, past: PAST_READ_ONLY } as const;
/** 남기기가 `409 season_closed`일 때의 토스트(10 "화면 이름" 26) */
const CLOSED_TOAST = "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.";

/** 기기의 쓰던 글 본문 모두 */
const draftBodies = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("draft:"))
      .map(
        (k) =>
          (JSON.parse(localStorage.getItem(k) ?? "{}") as { body?: string })
            .body,
      ),
  );
const saved = (page: Page) =>
  expect
    .poll(() => deviceDraftHas(page, TYPED), { message: "기기에 저장됨" })
    .toBe(true);

/** 글을 받지 않고, 글자를 친 뒤 다시 새로고침해도 기기의 글이 그대로다 */
async function expectLocked(page: Page, shown: string): Promise<void> {
  await expect(writer(page), "글쓰기가 다시 열린다").toBeVisible();
  await expectReadOnlyWriter(page, shown);
  expect(await draftBodies(page), "글자를 친 뒤 기기의 글").toEqual([TYPED]);
  // 떠날 때 늦게 저장하는 것도 없다
  await page.reload();
  await expect(writer(page)).toBeVisible();
  expect(await draftBodies(page), "다시 새로고침한 뒤 기기의 글").toEqual([
    TYPED,
  ]);
}

/**
 * 새 답 글쓰기가 글을 받지 않는다: 쓰던 글이 읽히고, "남기기"가 없고, 까닭 한 줄이 있다.
 */
async function expectLockedNew(
  page: Page,
  season: "closed" | "past",
): Promise<void> {
  await expectLocked(page, TYPED);
  await expect(leaveButton(page), '"남기기"가 없다').toHaveCount(0);
  await expect(
    writer(page)
      .getByText(NEW_LINE[season], { exact: true })
      .filter({ visible: true }),
    "까닭 한 줄",
  ).toHaveCount(1);
}

test("new_answer_reloaded_after_the_season_closed_before_the_reveal_takes_no_text_and_shows_the_kept_text", async ({
  page,
}) => {
  const api = await installBefore(page, {
    closed: false,
    mine: [{ question: 0, body: MY_Q0 }],
  });
  await openYardBefore(page);
  await openSheet(page);
  await newRow(page, beforeQ(1)).click();
  await paper(page).fill(TYPED);
  await saved(page);
  setSeasonClosed(api, true);
  await page.reload();
  await expect(tree(page)).toBeAttached();
  await expectLockedNew(page, "closed");
  expect(api.callsTo(LEAVE)).toHaveLength(0);
});

const ENDS = [
  { id: "closed", next: { closed: true } },
  { id: "past", next: { stage: "past" } },
] as const;

for (const e of ENDS) {
  for (const way of ["reload", "browser_back", "browser_forward"] as const)
    test(`new_answer_opened_again_by_${way}_after_the_season_became_${e.id}_takes_no_text_and_keeps_it_on_the_device`, async ({
      page,
    }) => {
      const api = await installYard(page, { stage: "revealed" });
      await openYard(page);
      if (way === "browser_forward") {
        // 앞으로 갈 기록을 만든다: 시즌 탭 → 마당 → 읽기 시트 → 글쓰기
        await goInApp(page, "/seasons");
        await goInApp(page, YARD_PATH);
      }
      await openReadSheet(page);
      await openWriteLine(page, q(2));
      await replaceText(page, TYPED);
      await saved(page);
      if (way === "browser_back") await goInApp(page, "/seasons");
      if (way === "browser_forward") {
        // 글쓰기, 읽기 시트, 마당을 차례로 나간다
        for (let i = 0; i < 3; i += 1) await travel(page, "back");
        await expect(page).toHaveURL(/\/seasons$/);
      }
      setSeason(api, e.next);
      if (way === "reload") await page.reload();
      else if (way === "browser_back") await browserBack(page);
      else for (let i = 0; i < 3; i += 1) await travel(page, "forward");
      await expectLockedNew(page, e.id);
      expect(api.callsTo(LEAVE)).toHaveLength(0);
    });

  for (const way of ["reload", "browser_back"] as const)
    test(`changed_edit_opened_again_by_${way}_after_the_season_became_${e.id}_shows_the_server_text_read_only_and_keeps_the_text`, async ({
      page,
    }) => {
      const api = await installYard(page, { stage: "revealed" });
      await openYard(page);
      await openReadSheet(page);
      await openMyCardEditor(page, q(0), BODY.meQ0);
      await replaceText(page, TYPED);
      await saved(page);
      if (way === "browser_back") await goInApp(page, "/seasons");
      setSeason(api, e.next);
      if (way === "reload") await page.reload();
      else await browserBack(page);
      await expectLocked(page, BODY.meQ0);
      await expect(saveIn(page)).toHaveCount(0);
      await expect(
        writer(page).getByText(MINE_LINE[e.id], { exact: true }),
      ).toBeVisible();
      expect(api.callsTo(PATCH)).toHaveLength(0);
    });
}

// ----- 함께하지 않은 사람 × 지난 시즌 -----

for (const who of ["logged_in", "logged_out"] as const) {
  /** 셋째 질문의 새 답 글쓰기를 연다 */
  const openNew = async (page: Page) => {
    const api = await installYard(page, {
      ...OUTSIDER,
      loggedIn: who === "logged_in",
      stage: "revealed",
    });
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(2)).click();
    await expect(paper(page)).toBeEditable();
    return api;
  };

  test(`person_who_did_not_join_and_is_${who}_reads_the_kept_text_first_and_gets_the_card_after_closing_it_when_reloaded_in_a_past_season`, async ({
    page,
  }) => {
    const api = await openNew(page);
    await replaceText(page, TYPED);
    await saved(page);
    setSeason(api, { stage: "past" });
    await page.reload();
    await expectLockedNew(page, "past");
    await expect(endedTitle(page), "카드는 글쓰기가 닫힌 뒤").toHaveCount(0);
    // 닫기의 이름은 정해지지 않았다: 새 답의 닫기나 읽기의 닫기
    await closeNew(page).or(closeRead(page)).click();
    await expectOnlyCard(page, who);
    expect(await draftBodies(page), "닫은 뒤 기기의 글").toEqual([TYPED]);
    expect(api.callsTo(LEAVE)).toHaveLength(0);
  });

  test(`person_who_did_not_join_and_is_${who}_gets_the_card_at_once_when_reloaded_with_no_text_in_a_past_season`, async ({
    page,
  }) => {
    const api = await openNew(page);
    setSeason(api, { stage: "past" });
    await page.reload();
    await expectOnlyCard(page, who);
  });
}

// ----- 카카오 로그인에서 돌아오니 닫힌 시즌 -----
// 지난 시즌은 ../past-season-yard-293/card-only가 본다. 여기는 남기기를 보내고 거절을 따른다(분기표 "글쓰기를 연 사이 시즌이 닫힘 × 내 답 없음")

for (const [id, who] of [
  ["member", MEMBER],
  ["person_who_did_not_join", OUTSIDER],
] as const)
  test(`${id}_who_comes_back_from_kakao_while_leaving_in_a_closed_season_is_refused_once_and_the_text_stays_on_the_device`, async ({
    page,
  }) => {
    const said = await countNotices(page, CLOSED_TOAST);
    const api = await installYard(page, {
      ...who,
      loggedIn: false,
      stage: "revealed",
    });
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(2)).click();
    await replaceText(page, TYPED);
    await saved(page);
    await leaveButton(page).click();
    await expect(phoneLogin(loginSheet(page))).toBeVisible();
    setSeason(api, { closed: true });
    const back = page.waitForEvent("framenavigated", {
      predicate: (f) => new URL(f.url()).pathname === "/auth/kakao",
    });
    await kakaoLogin(loginSheet(page)).click();
    await back;
    await expect.poll(said, { message: "거절을 한 번 말한다" }).toBe(1);
    await expect(writer(page), "글쓰기가 닫힌다").toHaveCount(0);
    await expect(loginSheet(page)).toHaveCount(0);
    await runTimers(page);
    expect(said()).toBe(1);
    await expect(writer(page)).toHaveCount(0);
    expect(api.callsTo(LEAVE), "한 번만 보낸다").toHaveLength(1);
    expect(mine(api, q(2)), "답은 남지 않았다").toBeUndefined();
    expect(await draftBodies(page), "기기의 글").toEqual([TYPED]);
  });

// ----- 읽기 전용 글쓰기의 닫기에서 Backspace -----
// WebKit은 편집할 칸이 없는 곳의 Backspace를 뒤로 가기로 보낸다(../closed-season/open-season-backspace 머리글).
// 글 칸에서 누르는 것은 expectReadOnlyWriter가 본다

for (const e of ENDS)
  for (const what of ["my_answer", "new_answer_opened_again"] as const)
    test(`backspace_on_the_close_button_keeps_the_read_only_writer_of_${what}_open_in_a_${e.id}_season`, async ({
      page,
    }) => {
      if (what === "my_answer") {
        await installYard(page, { stage: "revealed", ...e.next });
        await openMine(page, q(0), BODY.meQ0);
      } else {
        const api = await installYard(page, { stage: "revealed" });
        await openYard(page);
        await openReadSheet(page);
        await openWriteLine(page, q(2));
        await replaceText(page, TYPED);
        await saved(page);
        setSeason(api, e.next);
        await page.reload();
      }
      const shown = what === "my_answer" ? BODY.meQ0 : TYPED;
      await expectReadOnlyBody(page, shown);
      const url = page.url();
      await closeRead(page).focus();
      await expect(closeRead(page)).toBeFocused();
      await page.keyboard.press("Backspace");
      await page.keyboard.press("Backspace");
      await letFramesPass(page);
      await expectReadOnlyBody(page, shown);
      expect(page.url()).toBe(url);
      // 늦은 뒤로 가기도 없었다: 닫으면 글쓰기 하나만 닫히고 읽기 시트가 남는다
      await closeRead(page).click();
      await expect(writer(page)).toHaveCount(0);
      await expect(readSheet(page)).toBeVisible();
    });
