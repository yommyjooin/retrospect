// 쓰던 글이 기기에 있는 채 시즌이 끝나고(닫힘·지난 시즌) 글쓰기가 다시 열릴 때(#454 QA 5차).
// 명세: 03-answer.md 분기표 "글쓰기·로그인 중 새로고침"(글은 기기 저장분), "글쓰기를 연 채 시즌이 지난 시즌·닫힌 시즌인 것을 앎"의 새로고침 줄,
//       "쓰던 글 저장"(되살리는 길은 새로고침과 뒤로·앞으로, 닫힌 시즌은 저장분을 두고 쓰지 않음), web-client-ui.md `PaperWriter`(닫힌 시즌은 읽기 전용).
//       새 답 × 새로고침의 기대(글을 받지 않고 쓰던 글이 보인다)는 PM이 적은 문장이다(12-30).
import { expect, test, type Page } from "@playwright/test";
import {
  deviceDraftHas,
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
  leaveButton,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard,
  replaceText,
} from "../flow-03/helpers";
import { browserBack, newRow, saveIn } from "../my-answer/helpers";
import {
  LEAVE,
  PATCH,
  installYard,
  setSeason,
} from "../past-season-yard-293/helpers";
import { MY_Q0, goInApp, paper, writer } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const TYPED = "쓰던 털실 이야기";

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
  await expectLocked(page, TYPED);
  expect(api.callsTo(LEAVE)).toHaveLength(0);
});

const ENDS = [
  { id: "closed", next: { closed: true } },
  { id: "past", next: { stage: "past" } },
] as const;

for (const e of ENDS) {
  test(`new_answer_reloaded_after_the_season_became_${e.id}_after_the_reveal_takes_no_text_and_keeps_it_on_the_device`, async ({
    page,
  }) => {
    const api = await installYard(page, { stage: "revealed" });
    await openYard(page);
    await openReadSheet(page);
    await openWriteLine(page, q(2));
    await replaceText(page, TYPED);
    await saved(page);
    setSeason(api, e.next);
    await page.reload();
    await expectLocked(page, TYPED);
    if (e.id === "past")
      await expect(leaveButton(page), '"남기기"가 없다').toHaveCount(0);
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
      expect(api.callsTo(PATCH)).toHaveLength(0);
    });
}
