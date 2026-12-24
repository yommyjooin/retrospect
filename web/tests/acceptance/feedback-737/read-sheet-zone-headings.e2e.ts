// #737 Q7-737g: 공개 후 읽기 시트 [질문]도 구역 머리글과 접기·펴기를 쓴다. 맨 아래 "공개일 질문" 묶음(구역 아이콘 없음).
// 명세: docs/design/flows/07-after-reveal.md "읽기 시트 [질문]의 구역 머리글 (12-24 #737, Q7-737g)"(규칙 표, 시험할 문장 7-1–7-7,
// 절대 일어나지 않는다), 02-yard-before.md "질문 시트의 구역 머리글"·"접기와 펴기"(규칙 원본). 3271039e.
// 12-24 대표(#737 댓글) "답하기에는 소제목, 마당에는 표시 안함. 그리고 소제목 누르면 접히도록 해줘". 공개 후에 넓힌 것은 PM 해석(Q7-737g A).
// 공개 후 마당은 흐름 03 가짜 API를 쓴다. 질문은 같은 id에 구역을 붙이고, "오늘" 질문 둘을 더해 구역마다 줄 수가 다르게 한다.
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  QUESTIONS,
  installApi,
  seedsWithoutMe,
  type FakeApi,
  type Question,
} from "../flow-03/fake-api";
import {
  foldRow,
  openReadSheet,
  openYard,
  outsiderTree,
  readSheet,
  readTree,
  unfold,
} from "../flow-03/helpers";
import { ZONES, ZONE_LABEL, comesBefore, type Zone } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const REVEAL_GROUP = "공개일 질문";

type ZQ = Question & { zone: Zone | null };

/** 흐름 03 질문(같은 id)에 구역을 붙이고 "오늘" 질문 둘을 더한다. 공개일 질문은 zone null */
function zonedQuestions(o: { withReveal: boolean }): ZQ[] {
  const [a, b, c, r] = QUESTIONS;
  if (!a || !b || !c || !r) throw new Error("흐름 03 질문이 넷이 아니다");
  const list: ZQ[] = [
    { ...a, zone: "past" },
    { ...b, zone: "present" },
    { ...c, zone: "future" },
    {
      id: randomUUID(),
      position: 5,
      text: "요즘 저녁마다 듣는 노래는 무엇인가요?",
      answer_phase: "before_reveal",
      zone: "present",
    },
    {
      id: randomUUID(),
      position: 6,
      text: "요즘 가장 자주 가는 곳은 어디인가요?",
      answer_phase: "before_reveal",
      zone: "present",
    },
  ];
  if (o.withReveal) list.push({ ...r, zone: null });
  return list;
}

function useZoned(api: FakeApi, qs: ZQ[]): void {
  Object.defineProperty(api, "questions", { value: qs, configurable: true });
}

const ofZone = (qs: ZQ[], z: Zone) =>
  qs.filter((x) => x.answer_phase === "before_reveal" && x.zone === z);

const groupHeading = (p: Page, name: string) =>
  readSheet(p).getByRole("heading", { name, exact: true });
const groupButton = (p: Page, name: string) =>
  groupHeading(p, name).getByRole("button", { name, exact: true });
const zoneName = (z: Zone) => ZONE_LABEL[z];
const anyGroupHeading = (p: Page) =>
  readSheet(p).getByRole("heading", {
    name: new RegExp(
      `^(${[...Object.values(ZONE_LABEL), REVEAL_GROUP].join("|")})$`,
    ),
  });
const sheetClose = (p: Page) =>
  readSheet(p).getByRole("button", { name: "닫기", exact: true });

async function openReader(
  page: Page,
  o: { withReveal?: boolean; outsider?: boolean } = {},
): Promise<{ api: FakeApi; qs: ZQ[] }> {
  const api = await installApi(
    page,
    o.outsider ? { seeds: seedsWithoutMe() } : {},
  );
  const qs = zonedQuestions({ withReveal: o.withReveal ?? true });
  useZoned(api, qs);
  const tree = o.outsider ? outsiderTree : readTree;
  await openYard(page, tree);
  await openReadSheet(page, tree);
  return { api, qs };
}

/** 그림(svg·img·canvas, 또는 aria-hidden 안 요소) 중 14–22px 정사각에 가까운 것의 수(머리글 안) */
async function iconCount(h: Locator): Promise<number> {
  return h.evaluate((el: HTMLElement) => {
    const parent = el.parentElement;
    const scope: HTMLElement =
      parent && parent.innerText.trim() === el.innerText.trim() ? parent : el;
    const seen: DOMRect[] = [];
    for (const c of Array.from(scope.querySelectorAll("*"))) {
      const hidden = !!c.closest('[aria-hidden="true"]');
      if (
        !hidden &&
        !["svg", "img", "canvas"].includes(c.tagName.toLowerCase())
      )
        continue;
      if ((c as HTMLElement).innerText?.trim()) continue;
      const r = c.getBoundingClientRect();
      if (r.width < 14 || r.width > 22 || Math.abs(r.width - r.height) > 2)
        continue;
      if (
        seen.some(
          (s) =>
            Math.abs(s.left - r.left) < 0.5 && Math.abs(s.top - r.top) < 0.5,
        )
      )
        continue;
      seen.push(r);
    }
    // 가장 왼쪽 것만 "구역 아이콘"이 될 수 있다. 오른쪽 끝 펼침 표시는 뺀다: 글자보다 왼쪽에 있는 그림만 센다
    const text = Array.from(scope.querySelectorAll("*")).find(
      (n) =>
        (n as HTMLElement).innerText?.trim() === el.innerText.trim() &&
        n.children.length === 0,
    );
    const tx = text ? text.getBoundingClientRect().left : Infinity;
    return seen.filter((r) => r.right <= tx + 0.5).length;
  });
}

test.describe("read sheet zone headings after reveal (Q7-737g)", () => {
  // 7-1
  test("four_headings_past_present_future_then_reveal_day_question_with_the_reveal_card_under_the_last", async ({
    page,
  }) => {
    const { qs } = await openReader(page);
    await expect(anyGroupHeading(page)).toHaveCount(4);
    const order = [...ZONES.map(zoneName), REVEAL_GROUP];
    for (let i = 1; i < order.length; i += 1) {
      const a = order[i - 1] ?? "";
      const b = order[i] ?? "";
      expect(
        await comesBefore(groupHeading(page, a), groupHeading(page, b)),
        `${a} → ${b}`,
      ).toBe(true);
    }
    // 공개일 질문 카드는 "공개일 질문" 머리글 아래(다가올 날 아래가 아니다)
    const reveal = qs.find((x) => x.answer_phase === "after_reveal");
    if (!reveal) throw new Error("공개일 질문 없음");
    const revealRow = readSheet(page)
      .getByText(reveal.text ?? "", { exact: true })
      .first();
    await expect(revealRow).toBeVisible();
    expect(
      await comesBefore(groupHeading(page, REVEAL_GROUP), revealRow),
      '공개일 질문은 "공개일 질문" 머리글 아래',
    ).toBe(true);
    // 다가올 날 줄은 "공개일 질문" 머리글 앞
    for (const x of ofZone(qs, "future"))
      expect(
        await comesBefore(foldRow(page, x), groupHeading(page, REVEAL_GROUP)),
        x.text ?? "",
      ).toBe(true);
    for (const x of ofZone(qs, "present"))
      expect(
        await comesBefore(groupHeading(page, "오늘"), foldRow(page, x)),
        x.text ?? "",
      ).toBe(true);
    expect(
      await iconCount(groupHeading(page, REVEAL_GROUP)),
      '"공개일 질문" 머리글에 구역 아이콘이 없다',
    ).toBe(0);
    for (const z of ZONES)
      expect(
        await iconCount(groupHeading(page, zoneName(z))),
        `${zoneName(z)} 구역 아이콘 1개`,
      ).toBe(1);
  });

  // 7-2
  test("each_heading_holds_one_expanded_button_and_collapsing_today_hides_its_three_rows_keeping_focus", async ({
    page,
  }) => {
    const { qs } = await openReader(page);
    for (const name of [...ZONES.map(zoneName), REVEAL_GROUP]) {
      await expect(groupHeading(page, name).getByRole("button")).toHaveCount(1);
      await expect(groupButton(page, name)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(
        await groupHeading(page, name).innerText(),
        `${name}: 숫자 없음`,
      ).not.toMatch(/\d/);
    }
    const today = groupButton(page, "오늘");
    await today.click();
    await expect(today).toHaveAttribute("aria-expanded", "false");
    for (const x of ofZone(qs, "present"))
      await expect(foldRow(page, x), x.text ?? "").toHaveCount(0);
    for (const x of [...ofZone(qs, "past"), ...ofZone(qs, "future")])
      await expect(foldRow(page, x), x.text ?? "").toBeVisible();
    await expect(today, "초점은 그 단추에 남는다").toBeFocused();
  });

  // 7-3
  test("collapsing_and_expanding_past_keeps_its_unfolded_question_row_unfolded", async ({
    page,
  }) => {
    const { qs } = await openReader(page);
    const x = ofZone(qs, "past")[0];
    if (!x) throw new Error("지난날 질문 없음");
    await unfold(page, x);
    const past = groupButton(page, "지난날");
    await past.click();
    await expect(past).toHaveAttribute("aria-expanded", "false");
    await expect(foldRow(page, x)).toHaveCount(0);
    await past.click();
    await expect(past).toHaveAttribute("aria-expanded", "true");
    await expect(
      foldRow(page, x),
      "구역을 접었다 펴도 질문 줄 펼침 값은 그대로",
    ).toHaveAttribute("aria-expanded", "true");
  });

  // 7-4
  test("a_collapsed_today_stays_collapsed_after_closing_and_reopening_the_read_sheet_and_a_reload_expands_all", async ({
    page,
  }) => {
    await openReader(page);
    await groupButton(page, "오늘").click();
    await expect(groupButton(page, "오늘")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await sheetClose(page).click();
    await expect(readSheet(page)).toHaveCount(0);
    await openReadSheet(page);
    await expect(
      groupButton(page, "오늘"),
      "읽기 시트를 닫았다 열어도 접힌 채",
    ).toHaveAttribute("aria-expanded", "false");
    await page.reload();
    await expect(readTree(page)).toBeVisible();
    if ((await readSheet(page).count()) === 0) await openReadSheet(page);
    for (const name of [...ZONES.map(zoneName), REVEAL_GROUP])
      await expect(groupButton(page, name), name).toHaveAttribute(
        "aria-expanded",
        "true",
      );
  });

  // 7-5
  test("a_season_without_a_reveal_day_question_has_no_reveal_day_heading", async ({
    page,
  }) => {
    await openReader(page, { withReveal: false });
    await expect(groupHeading(page, REVEAL_GROUP)).toHaveCount(0);
    await expect(anyGroupHeading(page)).toHaveCount(3);
  });

  // 7-6
  test("an_outsiders_read_sheet_has_the_same_four_headings", async ({
    page,
  }) => {
    await openReader(page, { outsider: true });
    await expect(anyGroupHeading(page)).toHaveCount(4);
    for (const name of [...ZONES.map(zoneName), REVEAL_GROUP])
      await expect(groupHeading(page, name), name).toHaveCount(1);
  });

  // 7-7
  test("the_after_reveal_yard_scene_has_no_zone_words", async ({ page }) => {
    await openReader(page);
    await sheetClose(page).click();
    await expect(readSheet(page)).toHaveCount(0);
    await expect(readTree(page)).toBeVisible();
    const text = await page.locator("body").innerText();
    for (const z of ZONES)
      expect(text, `마당에 "${zoneName(z)}" 없음`).not.toContain(zoneName(z));
  });

  test("the_people_tab_of_the_read_sheet_has_no_zone_headings", async ({
    page,
  }) => {
    await openReader(page);
    await readSheet(page)
      .getByRole("tab", { name: /함께한 사람/ })
      .click();
    await expect(
      anyGroupHeading(page).filter({ visible: true }),
      "[함께한 사람] 칸에 머리글 없음",
    ).toHaveCount(0);
  });
});
