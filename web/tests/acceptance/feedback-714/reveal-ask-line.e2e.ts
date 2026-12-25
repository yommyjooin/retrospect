// #714 1: 공개일 4단계 안내 둘째 줄. 대표 원문(12-22): "'기다려도 괜찮아요'이런거 말고 다른 워딩.." → 정함 "내 불빛을 톡 눌러 트리에 불을 켜요 이런식으로"
// (docs/content/reveal-light-copy-714.md "정함": 둘째 줄 "내 불빛을 톡 눌러서 트리에 불을 켜요", 390 폭에서 두 줄로 꺾여도 된다).
// 제목 "트리에 불을 켜 볼까요?"(11-18 확정)와 5초 규칙(카운트다운 없음)은 그대로다(flows 06 "안내 둘째 줄 문구").
import { expect, test, type Page } from "@playwright/test";
import { installApi } from "../flow-03/fake-api";
import {
  ASK_TITLE,
  askStatus,
  crowdSeeds,
  freeze,
  openRevealing,
  stepUntil,
} from "../flow-03-reveal/helpers";
import { expectReallyVisible } from "../visible";
import { ASK_LINE, OLD_ASK_WORDS, squash } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function stopAtAsk(page: Page): Promise<void> {
  await installApi(page, {
    owner: null,
    seeds: crowdSeeds(2),
    revealSeenAt: null,
  });
  await openRevealing(page);
  await freeze(page);
  expect(
    await stepUntil(page, askStatus(page), 10_000),
    "4단계 안내",
  ).not.toBeNull();
}

test("the_ask_second_line_says_tap_my_light_to_light_the_tree", async ({
  page,
}) => {
  await stopAtAsk(page);
  const text = squash((await askStatus(page).innerText()) ?? "");
  expect(text, "제목 그대로").toContain(squash(ASK_TITLE));
  expect(text, "둘째 줄(두 줄로 꺾여도 같은 글)").toContain(squash(ASK_LINE));
  // 둘째 줄이 장면 위에 정말 보인다(testing.md 7)
  const line = askStatus(page).getByText(/내 불빛을 톡/);
  await expect(line.first()).toBeVisible();
  await expectReallyVisible(line.first());
});

test("the_ask_no_longer_says_it_is_fine_to_wait", async ({ page }) => {
  await stopAtAsk(page);
  const text = (await askStatus(page).innerText()) ?? "";
  for (const w of OLD_ASK_WORDS)
    expect(squash(text), `"${w}" 없음`).not.toContain(squash(w));
  // 화면 어디에도(연출 중) 앞 판 문구가 없다
  for (const w of OLD_ASK_WORDS) await expect(page.getByText(w)).toHaveCount(0);
});

test("the_ask_has_no_countdown_digits", async ({ page }) => {
  // 5초 규칙은 그대로: 카운트다운·숫자를 두지 않는다(reveal-spec 2절)
  await stopAtAsk(page);
  const text = (await askStatus(page).innerText()) ?? "";
  expect(text).not.toMatch(/[0-9０-９]/);
});
