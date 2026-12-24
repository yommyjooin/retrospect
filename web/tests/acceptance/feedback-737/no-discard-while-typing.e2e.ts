// #737 F6(버그): 내 답 읽기 → 글 칸을 눌러 입력하는 동안 나가기 확인 시트가 뜨지 않는다.
// 명세: docs/design/flows/03-answer.md "나가기 확인 시트가 뜨는 때와 뜨지 않는 때 (12-24 #737 F6, 버그)"(여는 것 다섯, 열지 않는 것 표,
// 시험할 문장, 절대 일어나지 않는다), requirements/my-answer-read-edit.md "나가기 확인 시트(12-24 #737 5·6)".
// 대표 원문(12-24): "내가 한 답변 하나 열고, 텍스트부분 눌러서 뭔가 입력하면, 갑자기 '고친 글을 저장하지 않고 나갈까요?'가 올라옴."
//
// 재현(진단 세션 12-24): WebKit 390 + 터치에서 글 칸 값이 기준 글+x → 기준 글 → 기준 글+y로 간격 없이 바뀌면 7번 중 2번 시트가 떴다.
// iPhone 한글 조합은 글자를 바꿀 때 조합 중인 글자를 지웠다(값 = 기준 글) 다시 넣는다. 그래서 "바뀐 글 있음 → 없음 → 있음"이 한 틈에 지나간다.
// 가끔만 지는 경주라 한 시험 안에서 여러 번 되풀이한다. 매번 "쓰던 글 0.5초 저장"이 끝날 때까지(기기 저장소에 그 글이 생길 때까지)
// 기다린 뒤 센다. 시간을 정해 기다리지 않는다. 시트가 잠깐 떴다 사라져도 세도록 화면 변화를 지켜본다(watchAppearances).
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import { openSheet, openYard, paper } from "../flow-02/helpers";
import {
  closeEdit,
  expectReadMode,
  mineRow,
  saveIn,
  textBox,
  writer,
} from "../my-answer/helpers";
import {
  DISCARD_TITLE,
  deviceHas,
  discardSheet,
  historyLength,
  keepIn,
  tapOn,
  watchAppearances,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BASE = "뜨개질로 만든 목도리를 선물한 날";

/** 내 답 읽기까지 연다. 시트 감시를 건다 */
async function openRead(page: Page): Promise<() => Promise<number>> {
  await installBeforeApi(page, { mine: [{ question: 0, body: BASE }] });
  await openYard(page);
  await openSheet(page);
  await mineRow(page, q(0)).click();
  await expectReadMode(page, BASE);
  return watchAppearances(page, DISCARD_TITLE);
}

/**
 * 글 칸을 손가락으로 눌러 고치기로 간다(03 #691 "들어가기": 짧은 누름).
 * 커서는 누른 자리에 놓인다(03 "커서 자리"). 이 파일은 기준 글 뒤에 이어 치므로 커서를 글 끝으로 옮긴다.
 */
async function tapIntoEdit(page: Page): Promise<void> {
  await tapOn(textBox(page), { dx: 24, dy: 12 });
  await expect(paper(page), "글 칸을 누르면 입력칸에 포커스").toBeFocused();
  await expect(paper(page), "글을 쓸 수 있다").toBeEditable();
  await caretToEnd(page);
}

const caretToEnd = (page: Page) =>
  paper(page).evaluate((el) => {
    const t = el as HTMLTextAreaElement;
    t.setSelectionRange(t.value.length, t.value.length);
  });

/**
 * 입력칸 값을 차례로 바꾼다. 한 번의 페이지 작업(한 틈) 안에서 바꾼다: 사이에 그리기·다른 일이 끼지 않는다.
 * composing이면 iPhone 한글 조합처럼 compositionstart → (지움 → 넣음)… → compositionend 순서로 보낸다.
 */
async function setValuesAtOnce(
  page: Page,
  values: string[],
  composing: boolean,
): Promise<void> {
  await paper(page).evaluate(
    (el, { values, composing }) => {
      const t = el as HTMLTextAreaElement;
      const put = (
        v: string,
        inputType: string,
        isComposing: boolean,
        data: string | null,
      ) => {
        t.value = v;
        t.setSelectionRange(v.length, v.length);
        t.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType,
            isComposing,
            data,
          }),
        );
      };
      if (!composing) {
        for (const v of values) put(v, "insertText", false, v.slice(-1));
        return;
      }
      t.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true, data: "" }),
      );
      for (const v of values) {
        const data = v.length > 0 ? v.slice(-1) : "";
        t.dispatchEvent(
          new CompositionEvent("compositionupdate", { bubbles: true, data }),
        );
        put(
          v,
          v.length < t.value.length
            ? "deleteCompositionText"
            : "insertCompositionText",
          true,
          data,
        );
      }
      const last = values.at(-1) ?? "";
      t.dispatchEvent(
        new CompositionEvent("compositionend", {
          bubbles: true,
          data: last.slice(-1),
        }),
      );
      t.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertText",
          isComposing: false,
          data: last.slice(-1),
        }),
      );
    },
    { values, composing },
  );
}

/** 같은 순서를 값마다 따로(페이지 작업 하나에 값 하나, 진단 세션의 순서) 보낸다. 사이에 기다림은 없다 */
async function setValuesOneByOne(page: Page, values: string[]): Promise<void> {
  for (const v of values) {
    await paper(page).evaluate((el, v) => {
      const t = el as HTMLTextAreaElement;
      t.value = v;
      t.setSelectionRange(v.length, v.length);
      t.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertText",
          isComposing: false,
          data: v.slice(-1),
        }),
      );
    }, v);
  }
}

/**
 * 같은 순서를 값마다 브라우저 작업(task) 하나로 나눠 보낸다. 키 입력은 저마다 다른 작업으로 온다.
 * 작업 사이에 기록 이동(뒤로 가기)의 결과가 끼어들 수 있어 고치기 전 코드에서 확인 시트가 떴다(README "F6 멈춤의 원인").
 * setTimeout 0은 작업을 나누는 것이지 기다림이 아니다.
 */
async function setValuesTaskByTask(
  page: Page,
  values: string[],
): Promise<void> {
  await paper(page).evaluate(async (el, values) => {
    const t = el as HTMLTextAreaElement;
    for (const v of values) {
      t.value = v;
      t.setSelectionRange(v.length, v.length);
      t.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertText",
          isComposing: false,
          data: v.slice(-1),
        }),
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }, values);
}

/** deviceHas는 IndexedDB를 JSON 글로 본다: 줄바꿈은 두 글자(역슬래시와 n)로 적혀 있다 */
const asStored = (text: string) => JSON.stringify(text).slice(1, -1);

/** 쓰던 글 0.5초 저장(03 "쓰던 글 저장")이 끝나 기기에 text가 생길 때까지 기다린다. 시트가 떴다면 그 사이에 뜬다 */
async function settleOn(page: Page, text: string): Promise<void> {
  await expect
    .poll(() => deviceHas(page, asStored(text)), {
      message: `쓰던 글 저장: ${text}`,
      timeout: 10_000,
    })
    .toBe(true);
}

/**
 * 한글을 조합하며 칠 때의 값 차례: 기준+ㅎ → 기준 → 기준+하 → 기준 → 기준+한 → 기준 → 기준+한{end}.
 * 사이의 "기준"이 기준 글(서버 본문)과 같아야 "바뀐 글 있음 → 없음 → 있음"이 한 틈에 지나간다.
 * end는 되풀이마다 다르게 준다: 끝 글이 기기에 저장되는 것을 기다림의 조건으로 쓴다.
 */
const hangulSteps = (base: string, end: string) => [
  `${base}ㅎ`,
  base,
  `${base}하`,
  base,
  `${base}한`,
  base,
  `${base}한${end}`,
];

const ROUNDS = 8;

test.describe("typing in edit mode never opens the leave confirmation (F6)", () => {
  // 시험할 문장(flows 03 F6): 글 칸 누름 → "가나다 abc" → 시트 0, 알약 "저장" 1 → 빈 곳 누름(키보드 내림) → 시트 0 → 머리 닫기 × → 시트 1
  test("tap_then_typing_korean_and_latin_shows_no_confirmation_and_one_save_pill_then_close_opens_it_once", async ({
    page,
  }) => {
    const seen = await openRead(page);
    await tapIntoEdit(page);
    await page.keyboard.type("가나다 abc");
    await expect(paper(page)).toHaveValue(`${BASE}가나다 abc`);
    await settleOn(page, `${BASE}가나다 abc`);
    await expect(discardSheet(page), "입력 뒤 확인 시트 0").toHaveCount(0);
    await expect(saveIn(page), '머리 알약 "저장" 1').toHaveCount(1);
    // 빈 곳 누름: 글쓰기 안의 질문 글(누르는 것이 아님)을 손가락으로 누른다. 포커스가 입력칸 밖으로 나간다(키보드 내림)
    await tapOn(writer(page).getByText(q(0).text).first());
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    await expect(paper(page)).not.toBeFocused();
    await expect(discardSheet(page), "빈 곳 누름 뒤 확인 시트 0").toHaveCount(
      0,
    );
    await expect(writer(page), "고치기에 머문다").toBeVisible();
    await expect(paper(page)).toHaveValue(`${BASE}가나다 abc`);
    expect(await seen(), "그동안 확인 시트가 한 번도 뜨지 않았다").toBe(0);
    await closeEdit(page).click();
    await expect(discardSheet(page), "머리 닫기 × → 확인 시트 1").toHaveCount(
      1,
    );
    await expect(discardSheet(page)).toBeVisible();
    expect(await seen(), "연 사람의 누름 한 번에 한 번 열린다").toBe(1);
  });

  for (const mode of ["composition_events", "plain_input_events"] as const) {
    test(`value_flipping_base_plus_x_base_base_plus_y_without_gaps_never_opens_the_confirmation_${mode}`, async ({
      page,
    }) => {
      const seen = await openRead(page);
      await tapIntoEdit(page);
      const h0 = await historyLength(page);
      let hAfterFirst = -1;
      for (let round = 0; round < ROUNDS; round += 1) {
        const steps = hangulSteps(BASE, `글${"가".repeat(round)}`);
        await setValuesAtOnce(page, steps, mode === "composition_events");
        const text = steps.at(-1) ?? BASE;
        await expect(paper(page)).toHaveValue(text);
        await settleOn(page, text);
        expect(
          await seen(),
          `${round + 1}번째 되풀이: 확인 시트가 뜨지 않는다`,
        ).toBe(0);
        await expect(discardSheet(page)).toHaveCount(0);
        await expect(writer(page), "고치기에 머문다").toBeVisible();
        await expect(saveIn(page), '바뀐 글 있음: 알약 "저장"').toBeVisible();
        const h = await historyLength(page);
        if (round === 0) {
          hAfterFirst = h;
          expect(
            h,
            "바뀐 글이 생겨도 기록은 많아야 한 칸 는다",
          ).toBeLessThanOrEqual(h0 + 1);
        } else {
          expect(
            h,
            `${round + 1}번째 되풀이: 되돌렸다 다시 고쳐도 기록이 늘지 않는다`,
          ).toBe(hAfterFirst);
        }
        // 다음 되풀이 전에 기준 글로 되돌린다(바뀐 글 없음). 다음 되풀이는 다시 기준 글에서 친다
        await setValuesAtOnce(page, [BASE], false);
        await expect(
          saveIn(page),
          "기준 글로 되돌리면 알약이 없다",
        ).toHaveCount(0);
      }
      await setValuesAtOnce(page, [`${BASE} 끝`], false);
      await settleOn(page, `${BASE} 끝`);
      expect(await seen()).toBe(0);
      await closeEdit(page).click();
      await expect(discardSheet(page)).toBeVisible();
      expect(await seen(), "× 한 번에 한 번").toBe(1);
    });
  }

  test("value_flips_sent_one_page_call_at_a_time_never_open_the_confirmation", async ({
    page,
  }) => {
    // 진단 세션의 순서 그대로(값 하나에 페이지 작업 하나, 사이 기다림 없음)
    const seen = await openRead(page);
    await tapIntoEdit(page);
    const h0 = await historyLength(page);
    for (let round = 0; round < ROUNDS; round += 1) {
      const steps = hangulSteps(BASE, `나${"다".repeat(round)}`);
      await setValuesOneByOne(page, steps);
      const text = steps.at(-1) ?? BASE;
      await settleOn(page, text);
      expect(await seen(), `${round + 1}번째 되풀이`).toBe(0);
      await expect(discardSheet(page)).toHaveCount(0);
      expect(
        await historyLength(page),
        "기록은 많아야 한 칸",
      ).toBeLessThanOrEqual(h0 + 1);
      await setValuesOneByOne(page, [BASE]);
    }
  });

  test("value_flips_one_browser_task_each_never_open_the_confirmation", async ({
    page,
  }) => {
    // 고치기 전 코드에서 확인 시트가 뜨는 것을 본 순서(WebKit은 첫 되풀이, Chromium은 몇 번째). 한 되풀이에 조합 차례를 5번 잇는다
    const seen = await openRead(page);
    await tapIntoEdit(page);
    for (let round = 0; round < ROUNDS; round += 1) {
      const end = `라${"마".repeat(round)}`;
      const steps = Array.from({ length: 5 }, () =>
        hangulSteps(BASE, end),
      ).flatMap((x, i) => (i === 0 ? x : [BASE, ...x]));
      await setValuesTaskByTask(page, steps);
      // 시트가 떴으면 저장을 기다리지 않고 바로 센다(실패 이유가 "시트가 떴다"로 남게)
      await expect
        .poll(
          async () =>
            (await seen()) > 0 ||
            (await deviceHas(page, asStored(`${BASE}한${end}`))),
          { timeout: 10_000 },
        )
        .toBe(true);
      expect(
        await seen(),
        `${round + 1}번째 되풀이: 확인 시트가 뜨지 않는다`,
      ).toBe(0);
      await expect(discardSheet(page)).toHaveCount(0);
      await expect(paper(page)).toHaveValue(`${BASE}한${end}`);
      await setValuesTaskByTask(page, [BASE]);
    }
  });
});

// "열지 않는 것" 표 줄마다: 고치기(바뀐 글 있음)에서 그 일을 한 뒤 시트가 한 번도 뜨지 않는다. 고치기에 머물고 글은 그대로다.
type Act = (page: Page) => Promise<void>;
const KEEPS: { id: string; row: string; act: Act }[] = [
  {
    id: "tap_field_again",
    row: "글 칸 누름(다시 누름)",
    act: async (page) => {
      await tapOn(paper(page), { dx: 30, dy: 14 });
      await tapOn(paper(page), { dx: 60, dy: 14 });
    },
  },
  {
    id: "typing_kinds",
    row: "글자 입력: 한글 조합, 영문, 숫자, 이모지, 줄바꿈",
    act: async (page) => {
      await setValuesAtOnce(
        page,
        hangulSteps(await paper(page).inputValue(), "글"),
        true,
      );
      await page.keyboard.type("abc 123 ");
      await page.keyboard.insertText("🎄");
      await page.keyboard.press("Enter");
      await page.keyboard.type("둘째 줄");
    },
  },
  {
    id: "paste_cut_delete_undo",
    row: "붙여넣기, 잘라내기, 지우기 키, 실행 취소",
    act: async (page) => {
      const v = await paper(page).inputValue();
      await paper(page).evaluate((el, v) => {
        const t = el as HTMLTextAreaElement;
        const fire = (value: string, inputType: string) => {
          t.dispatchEvent(
            new InputEvent("beforeinput", {
              bubbles: true,
              cancelable: true,
              inputType,
            }),
          );
          t.value = value;
          t.dispatchEvent(
            new InputEvent("input", { bubbles: true, inputType }),
          );
        };
        fire(`${v} 붙인 글`, "insertFromPaste");
        fire(v, "deleteByCut");
        fire(`${v} 붙인 글`, "historyRedo");
        fire(v, "historyUndo");
      }, v);
      await page.keyboard.press("Backspace");
      await page.keyboard.type("뜸");
    },
  },
  {
    id: "caret_select_scroll_grow",
    row: "커서 옮김, 글 고르기, 입력칸 안 스크롤, 입력칸 높이가 늘거나 줆",
    act: async (page) => {
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await paper(page).evaluate((el) =>
        (el as HTMLTextAreaElement).setSelectionRange(0, 4),
      );
      await page.keyboard.press("ArrowRight");
      await paper(page).evaluate((el) => {
        const t = el as HTMLTextAreaElement;
        t.setSelectionRange(t.value.length, t.value.length);
      });
      for (let i = 0; i < 12; i += 1) await page.keyboard.press("Enter");
      await page.keyboard.type("아래");
      await paper(page).evaluate((el) => {
        el.scrollTop = 0;
        el.scrollTop = el.scrollHeight;
      });
      for (let i = 0; i < 12; i += 1) await page.keyboard.press("Backspace");
    },
  },
  {
    id: "keyboard_up_down_and_rotate",
    row: '키보드가 올라오거나 내려감(iOS "완료"), 화면 높이가 바뀜, 기기 돌림',
    act: async (page) => {
      const size = page.viewportSize() ?? { width: 390, height: 844 };
      await page.setViewportSize({
        width: size.width,
        height: Math.round(size.height * 0.55),
      });
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
      await page.setViewportSize(size);
      await paper(page).focus();
      await page.setViewportSize({ width: size.height, height: size.width });
      await page.setViewportSize(size);
    },
  },
  {
    id: "pill_appears_and_disappears",
    row: "바뀐 글 없음 ↔ 있음(머리 알약이 생기거나 없어짐, 아래 줄·임시 저장 줄이 바뀜)",
    act: async (page) => {
      for (let i = 0; i < 3; i += 1) {
        await paper(page).fill(BASE);
        await expect(saveIn(page)).toHaveCount(0);
        await paper(page).fill(`${BASE} 다시`);
        await expect(saveIn(page)).toBeVisible();
      }
    },
  },
  {
    id: "autosave_and_hidden_save",
    row: "0.5초 저장·화면이 숨을 때 저장, 다른 앱이나 탭에 다녀옴",
    act: async (page) => {
      const v = await paper(page).inputValue();
      await settleOn(page, v);
      await page.evaluate(() => {
        const set = (state: "hidden" | "visible") => {
          Object.defineProperty(document, "visibilityState", {
            value: state,
            configurable: true,
          });
          Object.defineProperty(document, "hidden", {
            value: state === "hidden",
            configurable: true,
          });
          document.dispatchEvent(new Event("visibilitychange"));
        };
        set("hidden");
        window.dispatchEvent(new Event("pagehide"));
        window.dispatchEvent(new Event("blur"));
        set("visible");
        window.dispatchEvent(new Event("pageshow"));
        window.dispatchEvent(new Event("focus"));
      });
    },
  },
  {
    id: "focus_leaves_field",
    row: "포커스가 입력칸 밖으로 나감(빈 곳 누름)",
    act: async (page) => {
      await tapOn(writer(page).getByText(q(0).text).first());
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
    },
  },
];

test.describe('nothing in the "does not open" table opens the leave confirmation (F6 열지 않는 것)', () => {
  for (const { id, row, act } of KEEPS) {
    test(`after_${id}_the_leave_confirmation_never_appears_and_edit_mode_stays`, async ({
      page,
    }) => {
      const seen = await openRead(page);
      await tapIntoEdit(page);
      await page.keyboard.type(" 그리고");
      await expect(saveIn(page)).toBeVisible();
      await act(page);
      // 끝 표시: 한 글자를 더 치고 그 글이 기기에 저장될 때까지(0.5초 저장) 기다린 뒤 센다
      await paper(page).focus();
      await paper(page).evaluate((el) => {
        const t = el as HTMLTextAreaElement;
        t.setSelectionRange(t.value.length, t.value.length);
      });
      await page.keyboard.type("끝");
      const text = await paper(page).inputValue();
      await settleOn(page, text);
      expect(await seen(), `${row}: 확인 시트가 뜨지 않았다`).toBe(0);
      await expect(discardSheet(page)).toHaveCount(0);
      await expect(writer(page), `${row}: 고치기에 머문다`).toBeVisible();
      await expect(paper(page)).toHaveValue(text);
      await expect(paper(page)).toBeEditable();
    });
  }
});

// "확인 시트를 여는 것" 표: 머리 닫기 ×, Esc(조합 중 아님), 브라우저 뒤로. 끌어내림·가림막은 "있으면"이라 공개 이름이 없어 보지 않는다(README).
test.describe("only leaving opens the confirmation (F6 여는 것)", () => {
  for (const how of ["close_button", "escape", "browser_back"] as const) {
    test(`after_typing_${how}_opens_the_confirmation_exactly_once`, async ({
      page,
    }) => {
      const seen = await openRead(page);
      await tapIntoEdit(page);
      await setValuesAtOnce(page, hangulSteps(BASE, "글"), true);
      await settleOn(page, `${BASE}한글`);
      expect(await seen()).toBe(0);
      if (how === "close_button") await closeEdit(page).click();
      else if (how === "escape") {
        await paper(page).focus();
        await page.keyboard.press("Escape");
      } else await page.evaluate(() => history.back());
      await expect(discardSheet(page)).toBeVisible();
      await expect(keepIn(discardSheet(page))).toBeFocused();
      expect(await seen(), "한 번 열린다").toBe(1);
    });
  }

  test("escape_during_hangul_composition_does_not_open_the_confirmation", async ({
    page,
  }) => {
    // 여는 것 표 "Esc(한글 조합 중이 아님)": 조합 중 Esc는 조합만 끝낸다
    const seen = await openRead(page);
    await tapIntoEdit(page);
    await page.keyboard.type(" 그리고");
    await settleOn(page, `${BASE} 그리고`);
    await paper(page).evaluate((el) => {
      el.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true, data: "" }),
      );
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          key: "Escape",
          isComposing: true,
        }),
      );
      el.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "" }),
      );
    });
    await page.keyboard.type("끝");
    await settleOn(page, `${BASE} 그리고끝`);
    expect(await seen()).toBe(0);
    await expect(discardSheet(page)).toHaveCount(0);
  });
});
