// #420: 링크 시즌 주인 × 마지막 보이는 답. 링크 시즌에서는 시즌 주인도 마지막 보이는 답 규칙에 든다(12-10 대표 결정 9, 공개 전후 12-15 #420).
// 마당 글쓰기 "나만 보기로 바꾸기" → 확인 시트를 열지 않고 토스트 한 문장, 답은 그대로. 보이는 답이 둘이면 확인 시트가 열린다.
// 혼자 시즌 주인은 "나만 보기로 바꾸기"가 원래 없다(flows 03 27줄, 이 파일에서 다루지 않음).
// 명세: contracts/answers.md hide_problem("시즌 주인인지는 묻지 않는다"), "(#176) 시즌 주인", requirements/shared-participant.md 2-1·2-3·P14,
// flows 03-answer.md 3절 분기표 81줄·123줄. 토스트 문장은 P13(PM 12-15).
// 가짜 API는 흐름 03 것(viewerIsOwner: 초대 링크로 들어온 시즌 주인 = 링크 시즌). 공개 전은 revealAt을 NOW 뒤로 둔다.
import { expect, test, type Page } from "@playwright/test";
import {
  expectMyAnswerText,
  myAnswerRow,
  openMyAnswerEditor,
  questionSheet,
} from "../flow-01/helpers";
import {
  ME,
  installApi,
  q,
  seedsWithoutMe,
  type FakeApi,
  type Seed,
} from "./fake-api";
import {
  myAnswerChip,
  openReadSheet,
  openYard,
  outsiderTree,
  paper,
  privateSheet,
  toPrivateLink,
  toast,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 거절 토스트(P13, PM 12-15). 공개 전후 같은 한 문장 */
const LAST_VISIBLE =
  "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.";
/** 공개 전: 공개일을 NOW(12-26) 뒤로 */
const LATER_REVEAL_AT = "2026-12-31T19:00:00+09:00";

const OWNER_Q0 = "주인이 남긴 첫 답, 마당에 처음 심은 트리";
const OWNER_Q1 = "주인이 남긴 둘째 답, 아침 산책";

/** 남의 답 + 주인(나)의 보이는 답(질문 0, 둘이면 질문 1도). 모두 공개 전 질문, 12-20에 남김 */
function ownerSeeds(two: boolean): Seed[] {
  const mine: Seed[] = [
    { by: ME, q: 0, body: OWNER_Q0, at: "2026-12-20T01:00:00Z" },
  ];
  if (two)
    mine.push({ by: ME, q: 1, body: OWNER_Q1, at: "2026-12-20T02:00:00Z" });
  return [...seedsWithoutMe().filter((s) => s.q !== "reveal"), ...mine];
}

const myAnswers = (api: FakeApi) => api.answers.filter((a) => a.by === ME);

/** 공개 전 마당: 트리("질문 보기") → 질문 시트 → 질문 0 "내 답" → 내 답 읽기 → 글 칸 누름 → 글쓰기(#479, #691) */
async function openMyQ0BeforeReveal(page: Page): Promise<void> {
  await openYard(page, outsiderTree);
  await outsiderTree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
  await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
  await expect(paper(page)).toHaveValue(OWNER_Q0);
}

/** 공개 후 마당: 트리("모두의 답 읽기") → 읽기 시트 → 질문 0 "내 답" → 내 답 읽기 → 글 칸 누름 → 글쓰기(#479, #691) */
async function openMyQ0AfterReveal(page: Page): Promise<void> {
  await openYard(page);
  await openReadSheet(page);
  await openMyAnswerEditor(page, myAnswerChip(page, q(0)));
  await expect(paper(page)).toHaveValue(OWNER_Q0);
}

const PHASES = [
  {
    id: "before_reveal",
    revealAt: LATER_REVEAL_AT,
    open: openMyQ0BeforeReveal,
  },
  { id: "after_reveal", revealAt: undefined, open: openMyQ0AfterReveal },
] as const;

test.describe("link season owner and the last visible answer in the yard writer", () => {
  for (const phase of PHASES) {
    test(`link_season_owner_${phase.id}_make_private_on_the_only_visible_answer_shows_the_toast_without_a_confirm_sheet`, async ({
      page,
    }) => {
      const api = await installApi(page, {
        viewerIsOwner: true,
        seeds: ownerSeeds(false),
        ...(phase.revealAt ? { revealAt: phase.revealAt } : {}),
      });
      await phase.open(page);
      await toPrivateLink(page).click();
      await expect(toast(page, LAST_VISIBLE)).toBeVisible();
      await expect(privateSheet(page)).toHaveCount(0);
      // 12-22 #691: 바뀐 글 없이 링크를 누르면 내 답 읽기다(글 칸은 입력칸이거나 읽기 글 칸)
      await expectMyAnswerText(page, OWNER_Q0);
      await expect(toast(page, "이제 나만 봐요")).toHaveCount(0);
      expect(myAnswers(api).map((a) => a.is_private)).toEqual([false]);
    });

    test(`link_season_owner_${phase.id}_with_two_visible_answers_make_private_opens_the_confirm_sheet`, async ({
      page,
    }) => {
      const api = await installApi(page, {
        viewerIsOwner: true,
        seeds: ownerSeeds(true),
        ...(phase.revealAt ? { revealAt: phase.revealAt } : {}),
      });
      await phase.open(page);
      await toPrivateLink(page).click();
      await expect(privateSheet(page)).toBeVisible();
      await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
      await privateSheet(page)
        .getByRole("button", { name: "나만 보기", exact: true })
        .click();
      await expect(toast(page, "이제 나만 봐요")).toBeVisible();
      expect(myAnswers(api).map((a) => a.is_private)).toEqual([true, false]);
    });
  }
});
