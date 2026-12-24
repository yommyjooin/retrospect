// #737 Q10-737f: 닫힌 시즌의 새 이름 "답 받기 멈춤"을 관리 밖에도 쓴다(12-24 대표 "12-16 글쓰기 문장은 바꿔").
// 명세: docs/design/flows/10-season-manage.md "화면 이름 (12-24 #730)" 22–28, 시험 10-1–10-5(3271039e),
// docs/content/737f-season-manage-copy.md A-3.
// 10-1(시즌 탭 칩·읽는 이름), 10-2(다이어리 꼬리표), 10-3(내 답 읽기 아래 줄), 10-5(초대 말풍선)는 있는 시험의 기대값을 바꿔 본다
// (README "바꾼 있는 시험"). 이 파일은 그 자리에 시험이 없던 10-4 글쓰기 토스트를 본다.
import { expect, test, type Page } from "@playwright/test";
import { q } from "../flow-02/fake-api";
import {
  leaveButton,
  openSheet,
  openYard,
  paper,
  questionSheet,
  replaceText,
  writeRow,
} from "../flow-02/helpers";
import {
  deviceDraftHas,
  expectWriterShown,
  installBefore,
  setSeasonClosed,
} from "../closed-season/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const WHILE_WRITING = "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.";
const OLD_WHILE_WRITING = "이 시즌은 닫혔어요. 이제 고칠 수 없어요.";
const DRAFT = "기기에만 있는 새 답";

/** 상태 알림(role=status·alert) 가운데 글이 정확히 text인 것 */
const statusExactly = (p: Page, text: string) =>
  p
    .getByRole("status")
    .or(p.getByRole("alert"))
    .filter({
      hasText: new RegExp(
        `^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`,
      ),
    });

test.describe("closed season names outside manage (10-4)", () => {
  test("new_answer_refused_with_season_closed_toasts_the_new_stop_receiving_sentence", async ({
    page,
  }) => {
    // 10-4: 글쓰기를 연 사이 닫힘 → 새 답 남기기 409 season_closed → 토스트 "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요."
    const api = await installBefore(page, {
      closed: false,
      mine: [{ question: 0, body: "뜨개질로 만든 목도리" }],
      others: ["몽글"],
    });
    await openYard(page);
    await openSheet(page);
    await writeRow(page, q(2)).click();
    await expectWriterShown(page);
    await replaceText(page, DRAFT);
    await expect
      .poll(() => deviceDraftHas(page, DRAFT), { timeout: 5_000 })
      .toBe(true);
    setSeasonClosed(api, true);
    await leaveButton(page).click();
    await expect(statusExactly(page, WHILE_WRITING).first()).toBeVisible();
    await expect(page.getByText(OLD_WHILE_WRITING)).toHaveCount(0);
    await expect(page.getByText(/닫혔어요/)).toHaveCount(0);
    // 그대로인 것: 새 답은 마당까지 돌아간다(03 3-8)
    await expect(paper(page)).toHaveCount(0);
    await expect(questionSheet(page)).toHaveCount(0);
  });
});
