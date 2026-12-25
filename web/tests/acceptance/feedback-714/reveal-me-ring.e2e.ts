// #714 1: 공개일 연출 "나" 표가 내 사람에 맞는다(docs/design/flows/06-reveal.md "'나' 표" 표, "모양을 바꾸면" 줄).
// 대표 원문(12-22): "나 표시를 더 정확하게 하거나, 아니면 다른 방식으로 표시하는 걸로 퀄리티를 좀 올려줘." → 대표가 시안 A1(발밑 금빛 고리)을 골랐다
// (PM 브리핑 12-22, design/explorations/1222-714/azit-714.md A). 흐름 문장의 "표"를 고리에 같은 뜻으로 쓴다:
//   - 가로 맞춤: 고리의 가로 가운데와 내 사람 그림의 가로 가운데 차이가 1px 이하
//   - 발밑: 고리는 내 사람 그림의 발끝에 있다(머리 위 꼬리표가 아니다)
//   - 다른 사람과: 고리가 다른 사람 그림과 겹치지 않는다
//   - 화면: 390×844, 360×740, 320×568 × dpr 2·3. 칸으로 반올림해 그린 그림에 맞춘다
// 4단계(안내)에서 시계를 멈추고, 층(고리·내 사람·다른 사람)을 하나씩 숨겨 찍은 화면 사진의 차이로 그린 픽셀을 잰다(README).
import { expect, test, type Page } from "@playwright/test";
import { installApi } from "../flow-03/fake-api";
import {
  advance,
  askStatus,
  crowdSeeds,
  freeze,
  myLightButton,
  openRevealing,
  revealScene,
  stepUntil,
} from "../flow-03-reveal/helpers";
import {
  ME_FIGURE,
  ME_MARK,
  OTHER_FIGURES,
  fmtBox,
  measureRevealLayers,
  toCss,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 흐름 06 "가로 맞춤" 1px(planner 기본값) */
const ALIGN = 1;

async function stopAtAsk(page: Page, n: number): Promise<void> {
  await installApi(page, {
    owner: null,
    seeds: crowdSeeds(n),
    revealSeenAt: null,
  });
  await openRevealing(page);
  await freeze(page);
  expect(
    await stepUntil(page, askStatus(page), 10_000),
    "4단계 안내",
  ).not.toBeNull();
  await expect(myLightButton(page)).toBeVisible();
  // 안내·고리가 나타나는 움직임(페이지 시계)을 끝낸다. 5초 규칙 안이다
  await advance(page, 400);
  await expect(askStatus(page)).toBeVisible();
}

async function expectRingFitsMe(page: Page, n: number): Promise<void> {
  await stopAtAsk(page, n);
  const m = await measureRevealLayers(page, revealScene(page));
  expect(m.counts.mark, `${ME_MARK} 요소(나 표)`).toBeGreaterThan(0);
  expect(m.counts.me, `${ME_FIGURE} 요소(내 사람 그림)`).toBeGreaterThan(0);
  if (n > 1)
    expect(
      m.counts.others,
      `${OTHER_FIGURES} 요소(다른 사람 그림)`,
    ).toBeGreaterThan(0);
  if (!m.mark.box) throw new Error("나 표 픽셀이 없다(숨겨도 화면이 그대로다)");
  if (!m.me.box) throw new Error("내 사람 그림 픽셀이 없다");
  const ring = toCss(m.mark.box, m.clip, m.dpr);
  const me = toCss(m.me.box, m.clip, m.dpr);
  const msg = `dpr ${m.dpr}: 나 표 ${fmtBox(ring)} / 내 사람 ${fmtBox(me)}`;
  // 가로 맞춤 1px
  expect(Math.abs(ring.cx - me.cx), `가로 가운데. ${msg}`).toBeLessThanOrEqual(
    ALIGN,
  );
  // 발밑: 고리의 세로 가운데가 내 사람 발끝 근처(그림 높이의 1/4 안)이고, 고리 아래 끝이 발끝보다 위로 올라가지 않는다
  const h = me.bottom - me.top;
  expect(
    Math.abs(ring.cy - me.bottom),
    `발밑(세로 가운데가 발끝 ± 그림 높이 1/4). ${msg}`,
  ).toBeLessThanOrEqual(h / 4);
  expect(
    ring.bottom,
    `고리 아래 끝은 발끝 아래. ${msg}`,
  ).toBeGreaterThanOrEqual(me.bottom - 0.5);
  // 다른 사람 그림과 겹치지 않는다(픽셀). 2×2 CSS px보다 적은 겹침은 다시 그릴 때의 잡음으로 본다(helpers measureRevealLayers).
  // 고리가 정말 다른 사람에 닿으면 한 장면 칸(4–7 CSS px 정사각) 넘게 겹친다
  expect(
    m.markOnOthers,
    `나 표와 다른 사람 그림이 겹친 픽셀. ${msg}; 다른 사람 ${m.others.blobs
      .map((b) => fmtBox(toCss(b, m.clip, m.dpr)))
      .join(" / ")}`,
  ).toBeLessThan(m.noise);
}

const SCREENS = [
  { id: "w390x844", width: 390, height: 844 },
  { id: "w360x740", width: 360, height: 740 },
  { id: "w320x568", width: 320, height: 568 },
] as const;

for (const s of SCREENS) {
  for (const dpr of [2, 3] as const) {
    test.describe(`me ring at ${s.id} dpr ${dpr}`, () => {
      test.use({
        viewport: { width: s.width, height: s.height },
        deviceScaleFactor: dpr,
      });
      test.beforeEach(() => {
        test.skip(
          test.info().project.name !== "chromium-390",
          "화면 크기·dpr을 직접 정한 묶음은 chromium-390 프로젝트에서 한 번만 돈다",
        );
      });

      test(`ring_is_centered_under_my_figure_within_1px_${s.id}_dpr${dpr}_alone`, async ({
        page,
      }) => {
        await expectRingFitsMe(page, 1);
      });

      test(`ring_is_centered_under_my_figure_and_clear_of_my_neighbor_${s.id}_dpr${dpr}_two_people`, async ({
        page,
      }) => {
        await expectRingFitsMe(page, 2);
      });

      test(`ring_is_centered_under_my_figure_and_touches_nobody_${s.id}_dpr${dpr}_ten_people`, async ({
        page,
      }) => {
        await expectRingFitsMe(page, 10);
      });
    });
  }
}

test.describe("me ring is a mark without words", () => {
  test("the_ring_adds_no_visible_letters_and_my_button_still_reads_my_light", async ({
    page,
  }) => {
    // A1: 글자 없음, 장식(aria-hidden). 화면 읽기는 "내 불빛을 트리에 걸기" 버튼이 맡는다(reveal-spec 2·8절)
    await stopAtAsk(page, 2);
    const marks = page.locator(ME_MARK);
    await expect(marks.first()).toBeAttached();
    for (const mk of await marks.all()) {
      expect(
        await mk.evaluate((el) => el.closest('[aria-hidden="true"]') !== null),
        "나 표는 aria-hidden 안",
      ).toBe(true);
      expect((await mk.innerText()).trim(), "나 표에 글자 없음").toBe("");
    }
    await expect(myLightButton(page)).toBeVisible();
  });
});
