// 넓은 화면(1280)의 시즌 안 화면(#568): 목록과 한 장 모두 가운데 칸 480 안.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "한 장 화면" 표 "1280"(system.md 10-1, 칸 밖에 띠 색을 칠하지 않는다).
// 잣대는 ../center-column/helpers.ts(10-1 "칸 너비" 표)를 그대로 쓴다.
import { test } from "@playwright/test";
import { expectInsideColumn } from "../center-column/helpers";
import type { ScreenId } from "./fake";
import {
  answers,
  card,
  commentAt,
  onePage,
  openCard,
  openList,
  pageInput,
} from "./helpers";

test.use({
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
  viewport: { width: 1280, height: 800 },
});

const SCREENS: readonly ScreenId[] = ["azit", "diary"];

for (const screen of SCREENS) {
  test(`list_cards_and_the_page_stay_in_the_center_column_on_${screen}`, async ({
    page,
  }) => {
    const o = await openList(page, screen, {
      answers: answers(3, [0]),
      comments: [
        {
          on: 0,
          by: "하늘",
          body: "넓은 화면 한마디",
          at: commentAt(screen, 0),
        },
      ],
    });
    for (const q of o.questions)
      await expectInsideColumn(card(page, q), `카드 ${q}`);
    await openCard(page, o.questions[0] ?? "");
    await expectInsideColumn(
      onePage(page).getByRole("heading").first(),
      "한 장 머리",
    );
    await expectInsideColumn(
      onePage(page).getByText(o.questions[0] ?? "", { exact: true }),
      "장의 질문",
    );
    await expectInsideColumn(pageInput(page, o), "입력 줄");
  });
}
