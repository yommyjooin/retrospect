// #737 F9: [함께한 사람] 사람 줄은 한 줄 높이 56, 얼굴 44, 얼굴은 줄 세로 가운데. 얼굴 상자와 위·아래 구분선 사이가 각각 6 이상(390 폭).
// 얼굴이 구분선에 닿거나 겹치지 않는다. 구분선은 모든 줄이 같다(내 줄 "(나)" 아래도 같다).
// 명세: docs/design/flows/02-yard-before.md 질문 시트 표 "[함께한 사람] 사람 줄 모양 (12-24 #737 F9)",
// 07-after-reveal.md "[함께한 사람] 칸" 사람 줄(얼굴 44, 위·아래 6 이상, 미리보기 줄이 있으면 두 줄 72).
// 대표 원문(12-24 #737 9, 스크린샷): 얼굴이 구분선에 붙고 내 줄 아래 선이 다른 줄보다 굵고 진하게 보임.
// 재는 법: 사람 줄 = [함께한 사람] 칸의 listitem(공개 전, flow-02 README) 또는 사람 줄 단추(공개 후, flow-03 helpers).
// 얼굴 = 줄 안에서 상자가 44×44(±1)인 가장 바깥 요소(글 요소가 아님). 구분선 = 줄 상자의 위·아래 끝에서 줄의 테두리 두께를 뺀 자리.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi as installBeforeApi } from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  peopleTab,
  questionSheet,
} from "../flow-02/helpers";
import { installApi as installAfterApi } from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openAfterYard,
  personRows as readPersonRows,
  readSheet,
} from "../flow-03/helpers";

test.use({
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
  viewport: { width: 390, height: 844 },
});

interface RowMeasure {
  text: string;
  rowTop: number;
  rowBottom: number;
  rowHeight: number;
  borderTop: number;
  borderBottom: number;
  face: { top: number; bottom: number; width: number; height: number } | null;
  lineStyle: string;
}

/** lift: 줄 단추를 감싼 listitem이 있으면 그것을 줄로 잰다(구분선은 목록 칸에 있다) */
async function measureRows(rows: Locator, lift = false): Promise<RowMeasure[]> {
  return rows.evaluateAll(
    (els, lift) =>
      els.map((found) => {
        const row =
          (lift ? found.closest('li, [role="listitem"]') : null) ?? found;
        const r = row.getBoundingClientRect();
        const s = getComputedStyle(row);
        let face: RowMeasure["face"] = null;
        for (const el of Array.from(row.querySelectorAll("*"))) {
          const b = el.getBoundingClientRect();
          if (Math.abs(b.width - 44) <= 1 && Math.abs(b.height - 44) <= 1) {
            face = {
              top: b.top,
              bottom: b.bottom,
              width: b.width,
              height: b.height,
            };
            break;
          }
        }
        return {
          text: (row as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
          rowTop: r.top,
          rowBottom: r.bottom,
          rowHeight: r.height,
          borderTop: parseFloat(s.borderTopWidth) || 0,
          borderBottom: parseFloat(s.borderBottomWidth) || 0,
          face,
          lineStyle: [
            s.borderTopWidth,
            s.borderTopStyle,
            s.borderTopColor,
            s.borderBottomWidth,
            s.borderBottomStyle,
            s.borderBottomColor,
            s.boxShadow,
            s.outlineStyle,
          ].join(" | "),
        };
      }),
    lift,
  );
}

/** 공개 전 [함께한 사람] 칸의 사람 줄(보이는 listitem) */
const beforeRows = (p: Page) =>
  questionSheet(p).getByRole("listitem").filter({ visible: true });

async function openBeforePeople(page: Page): Promise<Locator> {
  await installBeforeApi(page, {
    mine: [{ question: 0, body: "뜨개질로 만든 목도리" }],
    others: ["가람", "눈오리", "다온", "하늘"],
  });
  await openYard(page);
  await openSheet(page);
  await peopleTab(page).click();
  await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
  const rows = beforeRows(page);
  await expect(rows).toHaveCount(5);
  await expect(rows.filter({ hasText: "(나)" })).toHaveCount(1);
  return rows;
}

function expectFaceInside(
  m: RowMeasure,
  minGap: number,
  centered = true,
): void {
  expect(m.face, `${m.text}: 얼굴 44×44 상자가 있다`).not.toBeNull();
  if (!m.face) return;
  const gapTop = m.face.top - (m.rowTop + m.borderTop);
  const gapBottom = m.rowBottom - m.borderBottom - m.face.bottom;
  // 소수 픽셀 반올림만 받는다(0.5px)
  expect(
    gapTop,
    `${m.text}: 얼굴 위 끝과 위 구분선 사이 ${gapTop.toFixed(2)} ≥ ${minGap}`,
  ).toBeGreaterThanOrEqual(minGap - 0.5);
  expect(
    gapBottom,
    `${m.text}: 얼굴 아래 끝과 아래 구분선 사이 ${gapBottom.toFixed(2)} ≥ ${minGap}`,
  ).toBeGreaterThanOrEqual(minGap - 0.5);
  if (centered)
    expect(
      Math.abs(gapTop - gapBottom),
      `${m.text}: 얼굴은 줄 세로 가운데(위 ${gapTop.toFixed(2)}, 아래 ${gapBottom.toFixed(2)})`,
    ).toBeLessThanOrEqual(1);
}

test.describe("people tab row spacing before reveal (F9)", () => {
  test("each_person_row_is_56_high_with_a_44_face_centered_and_at_least_6_from_each_line", async ({
    page,
  }) => {
    const rows = await openBeforePeople(page);
    const ms = await measureRows(rows);
    for (const m of ms) {
      // 한 줄 56. 구분선 1px이 줄 상자 안에 들어가면 57까지 받는다(README 모호한 점 3)
      expect(
        m.rowHeight,
        `${m.text}: 줄 높이 ${m.rowHeight.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(55.5);
      expect(
        m.rowHeight,
        `${m.text}: 줄 높이 ${m.rowHeight.toFixed(2)}`,
      ).toBeLessThanOrEqual(57.5);
      expectFaceInside(m, 6);
    }
  });

  test("faces_never_touch_the_next_or_previous_row", async ({ page }) => {
    const rows = await openBeforePeople(page);
    const ms = await measureRows(rows);
    for (let i = 1; i < ms.length; i += 1) {
      const prev = ms[i - 1];
      const cur = ms[i];
      if (!prev?.face || !cur?.face) throw new Error("얼굴 상자가 없다");
      expect(
        cur.face.top - prev.face.bottom,
        `${prev.text} ↔ ${cur.text}: 두 얼굴 사이 12 이상`,
      ).toBeGreaterThanOrEqual(11.5);
    }
  });

  test("every_row_has_the_same_separator_style_including_my_row", async ({
    page,
  }) => {
    const rows = await openBeforePeople(page);
    const ms = await measureRows(rows);
    const styles = new Set(ms.map((m) => m.lineStyle));
    expect(
      [...styles],
      "모든 줄의 테두리·그림자가 같다(내 줄 아래 선이 더 굵거나 진하지 않다)",
    ).toHaveLength(1);
    // 줄 사이 따로 그린 구분선(hr, role=separator)이 있으면 모두 같은 모양이다
    const seps = await questionSheet(page)
      .locator('hr, [role="separator"]')
      .filter({ visible: true })
      .evaluateAll((els) =>
        els.map((e) => {
          const s = getComputedStyle(e);
          return [
            e.getBoundingClientRect().height.toFixed(1),
            s.backgroundColor,
            s.borderTopWidth,
            s.borderTopColor,
            s.borderBottomWidth,
          ].join(" | ");
        }),
      );
    expect(
      new Set(seps).size,
      `따로 그린 구분선 모양: ${seps.join(" / ")}`,
    ).toBeLessThanOrEqual(1);
  });
});

test.describe("read sheet people rows after reveal (F9, 07 같은 사람 줄 부품)", () => {
  test("each_read_sheet_person_row_has_a_44_face_at_least_6_from_each_line", async ({
    page,
  }) => {
    await installAfterApi(page);
    await openAfterYard(page);
    await openReadSheet(page);
    await readSheet(page)
      .getByRole("tab", { name: "함께한 사람", exact: true })
      .click();
    const rows = readPersonRows(page);
    await expect(rows.first()).toBeVisible();
    const ms = await measureRows(rows, true);
    expect(ms.length).toBeGreaterThan(1);
    for (const m of ms) {
      // 한 줄 56 또는 미리보기 줄이 있으면 두 줄 72(07 F9 줄)
      const oneLine = Math.abs(m.rowHeight - 56) <= 1.5;
      const twoLine = Math.abs(m.rowHeight - 72) <= 1.5;
      expect(
        oneLine || twoLine,
        `${m.text}: 줄 높이 ${m.rowHeight.toFixed(2)}은 56 또는 72`,
      ).toBe(true);
      // 두 줄(72)은 얼굴이 가운데가 아닐 수 있다(07은 가운데를 말하지 않는다)
      expectFaceInside(m, 6, oneLine);
    }
    const styles = new Set(ms.map((m) => m.lineStyle));
    expect([...styles], "모든 줄의 테두리가 같다").toHaveLength(1);
  });
});
