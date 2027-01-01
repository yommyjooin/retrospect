// 화면을 옮기며 넘기는 글은 한 번만 보인다(#454 QA 2차 2). "로그아웃했어요"는 ../history-entries/logout-back이 본다.
// 글: 10-season-manage.md 문구 14, 12-more.md 계정 삭제, solo-season-logout-copy.md.
import { expect, test, type Page } from "@playwright/test";
import {
  Q1,
  QS1,
  ROW_DELETE,
  T_SOLO,
  T_YEAR_END,
  chooseAction,
  cover,
  diaryAnswer,
  openDiary,
  solo,
  yearEnd,
} from "../diary/helpers";
import { installApi } from "../flow-04/fake-api";
import {
  closeSeason,
  deleteSeason,
  dialog,
  otpField,
} from "../flow-04/helpers";
import { toastExactly } from "../my-answer/helpers";
import { markTourSeen } from "../tour-seen";
import {
  REMOVE,
  goInApp,
  idleButton,
  letFramesPass,
  pathname,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 알림(role=status)에 새로 나타난 글을 온 차례로 적는다. 화면이 바뀌며 같은 글이 다시 나와도 적는다 */
async function recordStatuses(page: Page): Promise<() => string[]> {
  const all: string[] = [];
  await page.exposeBinding("__status454", (_s, text: string) => {
    all.push(text);
  });
  await page.addInitScript(() => {
    const last = new WeakMap<Element, string>();
    new MutationObserver(() => {
      for (const el of Array.from(
        document.querySelectorAll('[role="status"]'),
      )) {
        const now = el.textContent.trim();
        if (now === (last.get(el) ?? "")) continue;
        last.set(el, now);
        if (now !== "")
          (
            window as unknown as { __status454: (t: string) => void }
          ).__status454(now);
      }
    }).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  return () => all;
}

const CODE = "7K3M-Q9TD";

for (const { id, told, act, lands, then } of [
  {
    id: "season_closed",
    told: "답 받기를 멈췄어요",
    act: async (page: Page) => {
      await openDiary(page, {
        seasons: [{ ...yearEnd(), code: CODE, owned: true }],
      });
      await goInApp(page, `/i/${CODE}/manage`);
      await closeSeason(page).click();
      await closeSeason(page).last().click();
    },
    lands: `/i/${CODE}`,
    then: ["/seasons", "/diary"],
  },
  {
    id: "season_deleted",
    told: "시즌을 지웠어요",
    act: async (page: Page) => {
      const api = await installApi(page, { loggedIn: true, seasons: [{}] });
      await page.goto(`/i/${api.season.invite_code}/manage`);
      await deleteSeason(page).click();
      await dialog(page)
        .getByRole("button", { name: "지우기", exact: true })
        .click();
    },
    lands: "/seasons",
    then: ["/more", "/seasons"],
  },
  {
    id: "last_answer_deleted",
    told: REMOVE.done,
    act: async (page: Page) => {
      await openDiary(
        page,
        {
          seasons: [solo([{ question: QS1, body: "하나뿐인 답" }]), yearEnd()],
        },
        T_SOLO,
      );
      await chooseAction(page, QS1, ROW_DELETE);
      await idleButton(page, REMOVE).click();
    },
    lands: "/diary",
    then: ["/more", "/diary"],
  },
  {
    id: "account_deleted",
    told: "계정을 지웠어요",
    act: async (page: Page) => {
      const api = await installApi(
        page,
        {
          loggedIn: true,
          deletePreview: {
            answer_count: 3,
            seasons_to_delete: [],
            seasons_to_keep: [],
          },
        },
        { clock: false },
      );
      await page.goto("/more/delete");
      await page.getByRole("button", { name: /^인증번호 받기/ }).click();
      await otpField(page).pressSequentially(api.otp);
    },
    lands: "/",
    then: [],
  },
] as const)
  test(`handed_over_words_are_told_once__${id}`, async ({ page }) => {
    await markTourSeen(page);
    const all = await recordStatuses(page);
    await act(page);
    await expect.poll(() => pathname(page)).toBe(lands);
    const up = toastExactly(page, told);
    await expect(up).toBeVisible();
    const times = () => all().filter((t) => t === told).length;
    await expect(up).toHaveCount(0, { timeout: 10_000 });
    await letFramesPass(page);
    expect(times(), told).toBe(1);
    for (const path of then) await goInApp(page, path);
    if (id === "last_answer_deleted") {
      await cover(page, T_YEAR_END).click();
      await expect(diaryAnswer(page, Q1)).toBeVisible();
    }
    await letFramesPass(page);
    await expect(up).toHaveCount(0);
    expect(times(), told).toBe(1);
  });
