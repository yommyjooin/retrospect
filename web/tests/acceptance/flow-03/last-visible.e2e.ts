// #420: 공개 후 마당 글쓰기의 "나만 보기로 바꾸기" × 마지막 보이는 답. 공개 전(flow-02/last-visible.e2e.ts)과 같은 토스트 한 문장이다.
// 명세: contracts/answers.md hide_problem·"마지막 보이는 답"(12-15 #420), requirements/shared-participant.md 2-2·2-4·P13,
// flows 03-answer.md 3절 분기표 81·82줄(공개 전·공개 후 같음). 토스트 문장은 P13(PM 12-15).
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  ME,
  installApi,
  q,
  standardSeeds,
  type FakeApi,
  type Seed,
} from "./fake-api";
import { expectMyAnswerText, myAnswerTextBox } from "../flow-01/helpers";
import {
  openMyAnswerEditor,
  myAnswerChip,
  openReadSheet,
  openYard,
  paper,
  privateSheet,
  toPrivateLink,
  toast,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 거절 토스트(P13, PM 12-15). 공개 전후 같은 한 문장 */
const LAST_VISIBLE =
  "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.";

/** 기본 시즌 + 내 질문 1 답을 나만 보는 답으로: 내 보이는 답은 질문 0 하나 */
function withMyPrivateQ1(): Seed[] {
  return standardSeeds().map((s) =>
    s.by === ME && s.q === 1 ? { ...s, private: true } : s,
  );
}

const hidePatches = (api: FakeApi) =>
  api
    .callsTo("PATCH /answers/{answer_id}")
    .map((c) => c.body as Record<string, unknown>)
    .filter((b) => b["is_private"] === true);

async function openMyQ0(page: Page): Promise<void> {
  await openYard(page);
  await openReadSheet(page);
  await openMyAnswerEditor(page, myAnswerChip(page, q(0)));
  await expect(paper(page)).toHaveValue(BODY.meQ0);
}

test.describe("last visible answer after reveal in the yard writer", () => {
  test("after_reveal_make_private_on_the_only_visible_answer_shows_the_toast_without_a_confirm_sheet", async ({
    page,
  }) => {
    await installApi(page, { seeds: withMyPrivateQ1() });
    await openMyQ0(page);
    await toPrivateLink(page).click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    // 12-22 #691: 바뀐 글 없이 링크를 누르면 내 답 읽기다(글 칸은 입력칸이거나 읽기 글 칸)
    await expectMyAnswerText(page, BODY.meQ0);
    await expect(toast(page, "이제 나만 봐요")).toHaveCount(0);
    await expect(page.getByText(/공개 뒤에는/)).toHaveCount(0);
  });

  test("after_reveal_server_refusal_while_the_confirm_sheet_is_open_closes_the_sheet_and_shows_the_toast", async ({
    page,
  }) => {
    // 기본 시즌: 내 보이는 답 둘(질문 0·1). 시트를 연 사이 다른 기기에서 질문 1을 나만 보기로(flows 03 82줄)
    const api = await installApi(page);
    await openMyQ0(page);
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    api.makePrivate(ME, q(1));
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(myAnswerTextBox(page), "글쓰기에 머문다").toBeVisible();
    await expect(toast(page, "이제 나만 봐요")).toHaveCount(0);
    expect(hidePatches(api)).toHaveLength(1);
  });
});
