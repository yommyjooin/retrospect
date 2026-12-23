// 화면 × 규칙(#691 조각 A, 12-22 대표 "어떤 버튼은 그림자가 있고 어떤 버튼은 없는데, 있는 것들은 너무 굵은 것들도 있다").
// 명세: docs/design/system.md 3절 "그림자는 두 단계뿐이다", "버튼 그림자는 면이 정한다", 단계 표의 "눌림" 칸, 5-1 강조·보조 줄.
// 화면마다 세 시험이 따로 나온다(실패한 화면이 이름에 보인다):
//   shadows_are_none_or_2px                  — 누르는 것의 그림자는 없음 또는 0 2px 0 #141414뿐
//   button_shadow_follows_the_surface        — 장면·테마 바탕 위 강조 버튼만 그림자 하나, 종이 위 강조 버튼·보조 버튼·카드·칩은 없음
//   pressed_buttons_sink_2px_with_no_shadow  — 테두리 면이 있는 것을 누르는 동안 2px 내려앉고 그림자 0
import { test } from "@playwright/test";
import {
  expectNone,
  expectSome,
  pressTargets,
  pressViolations,
  settledControls,
  surfaceViolations,
  twoStepViolations,
  withoutDrawings,
} from "./measure";
import { SCREENS } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 390 × 844 한 크기에서 본다(chromium-390). 다른 프로젝트에서는 같은 것을 다시 돌지 않는다 */
test.beforeEach(() => {
  test.skip(
    test.info().project.name !== "chromium-390",
    "버튼 규칙 표는 chromium-390에서 돈다(누름 재기에 마우스 누름 상태를 쓴다)",
  );
});

for (const s of SCREENS) {
  test.describe(`${s.id}`, () => {
    test(`${s.id}__shadows_are_none_or_2px`, async ({ page }) => {
      await s.open(page);
      const cs = withoutDrawings(await settledControls(page), s.drawings);
      expectSome(cs, s.what);
      expectNone(
        twoStepViolations(cs),
        `${s.what}: 3절 두 단계(없음, 0 2px 0 #141414)가 아닌 그림자`,
      );
    });

    test(`${s.id}__button_shadow_follows_the_surface`, async ({ page }) => {
      await s.open(page);
      const cs = withoutDrawings(await settledControls(page), s.drawings);
      expectSome(cs, s.what);
      expectNone(
        surfaceViolations(cs),
        `${s.what}: 3절 "버튼 그림자는 면이 정한다"를 어긴 것`,
      );
    });

    test(`${s.id}__pressed_buttons_sink_2px_with_no_shadow`, async ({
      page,
    }) => {
      await s.open(page);
      const cs = withoutDrawings(await settledControls(page), s.drawings);
      expectSome(cs, s.what);
      expectNone(
        await pressViolations(page, pressTargets(cs)),
        `${s.what}: 누르는 동안 2px 내려앉고 그림자 0이 아닌 것`,
      );
    });
  });
}
