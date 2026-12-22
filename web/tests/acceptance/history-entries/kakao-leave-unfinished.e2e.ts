// 카카오로 "남기기"에서 돌아온, 연출을 안 본 함께한 사람이 이 방문에 새 답 남기기를 끝내지 않을 때(이슈 #442).
// 명세: docs/design/flows/06-reveal.md 연출 분기표 "바로 위 줄 × 카카오로 돌아왔는데 이 방문에 새 답 남기기가 끝나지 않음"(#442),
// ❓Q6-442a는 12-16 대표가 A로 정했다(원문 "Q6-442: 지금처럼"): 이 방문에는 연출을 열지 않는다. 본 기록 요청을 보내지 않는다.
// 다음 진입에 첫 연출(89줄)을 본다. 고치기(edit)만 성공해도 연출을 열지 않는다.
// 끝나지 않는 경우(06 #442 줄): 남기기가 거절됨(409 already_answered, 글쓰기 띠. #458 뒤 띠 문장은 "이 질문에 남긴 답이 이미 있어요. …") 뒤 머묾 또는 내 답 고치기,
// 그 질문이 그 사이 없어짐(마당만 보임), 기기의 쓰던 글이 빔(글쓰기만 열림).
// 반례(06 #442 줄 끝): 이 방문에 다른 질문에 새 답을 남기면(고치기 전) 그 뒤에 연출을 연다(92줄).
// 남기기가 끝나는 경우(남긴 직후 연출)는 ./participant-leave-back.e2e.ts와 ../read-sheet-login/kakao-leave.e2e.ts가 본다.
import { expect, test, type Page } from "@playwright/test";
import { ME, q, standardSeeds, type Question } from "../flow-03/fake-api";
import {
  closeWithoutEditing,
  closeWriter,
  leaveButton,
  myAnswerChip,
  openMyAnswerEditor,
  openReadSheet,
  outsiderTree,
  paper,
  readTree,
  replaceText,
  saveButton,
  writeChip,
  YARD_PATH,
} from "../flow-03/helpers";
import {
  endTitle,
  laterButton,
  SEEN_POST,
  skipButton,
} from "../flow-03-reveal/helpers";
import {
  ensureReadSheet,
  expectOnYardPath,
  installReadSheetApi,
  kakaoLogin,
  loginSheet,
} from "../read-sheet-login/helpers";
import { alreadyBand } from "../my-answer/helpers";
import { appearsWithin, statusExactly, watchStatusText } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const LEFT = "남겼어요";
const EDITED = "고쳐 남겼어요";
const BODY_WRITTEN = "로그인 전에 쓰고 카카오로 다녀온 글";
const BODY_EDITED = "거절 뒤 고쳐 남기는 내 답";
const BODY_OTHER = "거절 뒤 다른 질문에 새로 남기는 답";
/** 남기기에서 연 로그인 시트의 한 줄(04-login.md 화면 순서 1) */
const LEAVE_LINE = "쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.";
const ANSWER_POST = "POST /invites/{code}/answers";
const PATCH_ANSWER = "PATCH /answers/{answer_id}";
/** 연출이 뒤늦게 열리는지 기다리는 실제 시간 */
const NO_REVEAL_MS = 2_500;

type Api = Awaited<ReturnType<typeof installReadSheetApi>>;

/** 이 방문에 새 답 남기기가 끝나지 않는 경우(06 #442 줄) */
type Unfinished =
  | "refused"
  | "refused_then_edited_from_the_read_sheet"
  | "question_removed"
  | "draft_empty";
const CASES: readonly Unfinished[] = [
  "refused",
  "refused_then_edited_from_the_read_sheet",
  "question_removed",
  "draft_empty",
];

/** 로그인 전에 쓰는 질문: 거절 경우는 털실이 이미 답한 질문 0, 나머지는 답이 없는 질문 2 */
const writtenQuestion = (c: Unfinished): Question =>
  c.startsWith("refused") ? q(0) : q(2);

/**
 * 처음 온 사람으로 공개 후 마당 → 읽기 시트 → 질문 "쓰기" → 글 → "남기기" → 로그인 시트 → 카카오 → 같은 출처 돌아온 주소(/auth/kakao).
 * 로그인한 계정은 이 시즌 함께한 사람(털실, 질문 0·1에 답, 질문 2에 답 없음, 연출 본 기록 없음)이다.
 * 카카오로 떠나기 전에 경우마다 "그 사이" 일을 만든다: 질문이 없어짐(가짜 API의 질문 목록에서 뺌), 쓰던 글이 빔(돌아온 주소에서 기기 저장 `draft:` 키를 지움).
 */
async function kakaoBackWithoutFinishing(
  page: Page,
  c: Unfinished,
): Promise<Api> {
  const api = await installReadSheetApi(page, {
    loggedIn: false,
    nickname: ME,
    seeds: standardSeeds(),
    revealSeenAt: null,
  });
  if (c === "draft_empty") {
    // 돌아온 주소의 문서가 시작하기 전에 쓰던 글을 비운다(기기 저장은 04 카카오 화면 순서 2 "쓰던 글은 이미 기기에 저장돼 있다")
    await page.addInitScript(() => {
      if (location.pathname !== "/auth/kakao") return;
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k?.startsWith("draft:")) keys.push(k);
      }
      for (const k of keys) localStorage.removeItem(k);
    });
  }
  const target = writtenQuestion(c);
  await page.goto(YARD_PATH);
  await expect(outsiderTree(page), "로그인 전: 질문 보기 트리").toBeVisible();
  await openReadSheet(page, outsiderTree);
  await writeChip(page, target).click();
  await expect(paper(page)).toBeVisible();
  await paper(page).fill(BODY_WRITTEN);
  await leaveButton(page).click();
  await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
  if (c === "question_removed") {
    // 카카오에 다녀오는 사이 그 질문이 시즌에서 없어진다
    const i = api.questions.findIndex((x) => x.id === target.id);
    expect(i, "뺄 질문이 있다").toBeGreaterThanOrEqual(0);
    api.questions.splice(i, 1);
  }
  const cameBack = page.waitForEvent("framenavigated", {
    predicate: (f) =>
      f === page.mainFrame() && new URL(f.url()).pathname === "/auth/kakao",
    timeout: 10_000,
  });
  await kakaoLogin(loginSheet(page)).click();
  await cameBack;
  return api;
}

/** 연출이 열리지 않는다: 실제 시간 동안 건너뛰기·끝 장면이 한 번도 나타나지 않음 */
async function expectNoReveal(page: Page, when: string): Promise<void> {
  expect(
    await appearsWithin(skipButton(page), NO_REVEAL_MS),
    `${when}: 건너뛰기(연출)`,
  ).toBe(false);
  await expect(endTitle(page), `${when}: 끝 장면`).toHaveCount(0);
  await expect(laterButton(page), `${when}: 끝 장면 버튼`).toHaveCount(0);
}

/**
 * 남기기가 거절됐다(409 already_answered): #458 띠 "이 질문에 남긴 답이 이미 있어요. …"(role=status, 앞 판 "남기지 못했어요"),
 * 그 질문 글쓰기에 쓴 글 그대로, 남기기 요청 하나, 덮어쓰기(PATCH) 없음
 */
async function expectRefused(page: Page, api: Api): Promise<void> {
  await expect(alreadyBand(page), "#458 띠").toBeVisible({ timeout: 10_000 });
  expect(api.callsTo(PATCH_ANSWER), "덮어쓰지 않는다(#458)").toHaveLength(0);
  await expect(paper(page), "그 질문 글쓰기, 쓴 글 그대로").toHaveValue(
    BODY_WRITTEN,
  );
  expect(api.callsTo(ANSWER_POST), "남기기 요청 하나(거절됨)").toHaveLength(1);
  expect(api.callsTo(ANSWER_POST)[0]?.body).toEqual({
    question_id: q(0).id,
    body: BODY_WRITTEN,
  });
}

/** 글쓰기의 닫기: 새 답 글쓰기 "쓰지 않고 닫기" 또는 고치기 글쓰기의 닫기(#479 "고치지 않고 내 답으로 돌아가기", 12-22 #691 바뀐 글이 있을 때)(거절 뒤 글쓰기가 어느 쪽인지 명세가 정하지 않는다) */
const writerClose = (p: Page) => closeWriter(p).or(closeWithoutEditing(p));

/** 고치기가 성공했다: 토스트 "고쳐 남겼어요", 내 답 고치기 요청 하나(본문 body), 새 답 남기기는 거절된 하나뿐 */
async function expectEdited(page: Page, api: Api, body: string): Promise<void> {
  await expect(statusExactly(page, EDITED), "고치기 성공 토스트").toBeVisible({
    timeout: 10_000,
  });
  expect(api.callsTo(PATCH_ANSWER), "고치기 요청 하나").toHaveLength(1);
  expect(api.callsTo(PATCH_ANSWER)[0]?.body).toMatchObject({ body });
  expect(api.callsTo(ANSWER_POST), "새 답 남기기는 거절된 하나뿐").toHaveLength(
    1,
  );
}

/** 띠를 본 뒤 글쓰기를 닫고 읽기 시트(함께한 사람의 트리)를 연다 */
async function closeWriterAndOpenReadSheet(page: Page): Promise<void> {
  await writerClose(page).click();
  await expect(paper(page)).toBeHidden();
  await ensureReadSheet(page, readTree);
}

/**
 * 경우마다 이 방문의 화면이 자리 잡을 때까지 가고, 그동안 연출이 열리지 않는지 본다.
 * 끝나면 연출 없음, 새 답 남기기 성공 없음(이 방문에 남긴 새 답이 없다).
 */
async function settleThisVisit(
  page: Page,
  api: Api,
  c: Unfinished,
): Promise<void> {
  switch (c) {
    case "refused": {
      await expectRefused(page, api);
      await expectNoReveal(page, "거절 띠");
      // 띠를 본 뒤 글쓰기를 닫아도 연출이 끼어들지 않는다
      await writerClose(page).click();
      await expect(paper(page)).toBeHidden();
      await expectNoReveal(page, "글쓰기를 닫은 뒤");
      return;
    }
    case "refused_then_edited_from_the_read_sheet": {
      await expectRefused(page, api);
      await closeWriterAndOpenReadSheet(page);
      await expectNoReveal(page, "거절 뒤 읽기 시트");
      // 내 답 고치기를 고른다(06 #442 줄 "뒤 내 답 고치기를 고름"). 띠 글쓰기에서 다시 누르기(기존 답을 덮어씀)는 보지 않는다(README "#442" 모호한 점)
      await openMyAnswerEditor(page, myAnswerChip(page, q(0)));
      await expect(paper(page)).toBeVisible();
      await replaceText(page, BODY_EDITED);
      // 12-22 #691 Q3-691a B: 고칠 때 머리 알약은 "저장"
      await saveButton(page).click();
      await expectEdited(page, api, BODY_EDITED);
      await expectNoReveal(page, "고치기가 성공한 뒤");
      return;
    }
    case "question_removed": {
      // 마당만 보인다(함께한 사람의 트리, 글쓰기 없음). 없는 질문에 남기지 않는다
      await expect(
        readTree(page),
        "공개 후 마당(함께한 사람의 트리)",
      ).toBeVisible({ timeout: 10_000 });
      await expectOnYardPath(page);
      await expectNoReveal(page, "질문이 없어진 마당");
      await expect(paper(page), "글쓰기 없음").toBeHidden();
      expect(api.callsTo(ANSWER_POST), "남기기 요청 없음").toHaveLength(0);
      return;
    }
    case "draft_empty": {
      // 글쓰기만 열린다(빈 글). 빈 글을 남기지 않는다
      await expect(paper(page), "글쓰기").toBeVisible({ timeout: 10_000 });
      await expect(paper(page), "쓰던 글이 빔").toHaveValue("");
      await expectOnYardPath(page);
      await expectNoReveal(page, "빈 글쓰기");
      expect(api.callsTo(ANSWER_POST), "남기기 요청 없음").toHaveLength(0);
      // 글쓰기를 닫아도 연출이 끼어들지 않는다
      await writerClose(page).click();
      await expect(paper(page)).toBeHidden();
      await expectNoReveal(page, "글쓰기를 닫은 뒤");
      expect(api.callsTo(ANSWER_POST), "남기기 요청 없음").toHaveLength(0);
      return;
    }
  }
}

for (const c of CASES) {
  test.describe(`kakao participant who has not seen the reveal comes back and leaving is unfinished: ${c} (06 #442 row, Q6-442a A)`, () => {
    test(`kakao_${c}_does_not_open_the_reveal_on_this_visit_and_sends_no_seen_record`, async ({
      page,
    }) => {
      const leftSeen = await watchStatusText(page, "__heUnfinishedLeft", LEFT);
      const api = await kakaoBackWithoutFinishing(page, c);
      await settleThisVisit(page, api, c);
      await expectOnYardPath(page);
      expect(page.url(), "돌아온 주소의 쿼리가 남지 않는다").not.toMatch(
        /code=|state=|error=/,
      );
      // 06 #442 줄: 본 기록 요청을 보내지 않는다(그래서 다음 진입에 첫 연출을 본다)
      expect(api.callsTo(SEEN_POST), "본 기록 요청").toHaveLength(0);
      expect(api.revealSeenAt, "본 기록 없음 그대로").toBeNull();
      // 이 방문에 새 답을 남기지 않았다
      expect(leftSeen(), '"남겼어요"가 나온 횟수').toBe(0);
    });

    test(`kakao_${c}_opens_the_first_reveal_on_the_next_entry`, async ({
      page,
    }) => {
      const api = await kakaoBackWithoutFinishing(page, c);
      await settleThisVisit(page, api, c);
      expect(api.callsTo(SEEN_POST)).toHaveLength(0);
      const posted = api.callsTo(ANSWER_POST).length;
      // 다음 진입: 초대 링크를 새로 연다
      await page.goto(YARD_PATH);
      await expect(skipButton(page), "다음 진입의 첫 연출").toBeVisible({
        timeout: 10_000,
      });
      await expectOnYardPath(page);
      await expect
        .poll(() => api.callsTo(SEEN_POST).length, {
          message: "본 기록 요청 하나",
        })
        .toBe(1);
      // 다음 진입이 남기기를 다시 보내지 않는다(카카오로 떠나기 전 둔 것은 이미 지웠다, 04 카카오 화면 순서 8)
      expect(api.callsTo(ANSWER_POST).length, "남기기 요청이 늘지 않는다").toBe(
        posted,
      );
      await skipButton(page).click();
      await expect(laterButton(page), "끝 장면").toBeVisible({
        timeout: 10_000,
      });
    });
  });
}

test.describe("counterexample: a new answer on another question after the refusal opens the reveal (06 #442 row, 92 row)", () => {
  test("kakao_refused_then_a_new_answer_on_another_question_opens_the_reveal_after_leaving", async ({
    page,
  }) => {
    const leftSeen = await watchStatusText(page, "__heUnfinishedLeft", LEFT);
    const api = await kakaoBackWithoutFinishing(page, "refused");
    await expectRefused(page, api);
    await closeWriterAndOpenReadSheet(page);
    await expectNoReveal(page, "거절 뒤 읽기 시트");
    expect(api.callsTo(SEEN_POST)).toHaveLength(0);
    // 고치기 전에 다른 질문(털실이 답하지 않은 질문 2)에 새 답을 남긴다
    await writeChip(page, q(2)).click();
    await expect(paper(page)).toBeVisible();
    await paper(page).fill(BODY_OTHER);
    await leaveButton(page).click();
    await expect(skipButton(page), "남긴 뒤 연출").toBeVisible({
      timeout: 10_000,
    });
    // 연출은 남긴 뒤에 연다: 연출이 보일 때 새 답 남기기는 이미 성공했다
    expect(
      api.callsTo(ANSWER_POST),
      "남기기 요청 둘(거절 하나, 새 답 하나)",
    ).toHaveLength(2);
    expect(api.callsTo(ANSWER_POST)[1]?.body).toEqual({
      question_id: q(2).id,
      body: BODY_OTHER,
    });
    await expect
      .poll(() => api.callsTo(SEEN_POST).length, {
        message: "본 기록 요청 하나",
      })
      .toBe(1);
    expect(leftSeen(), '연출 중 "남겼어요"').toBe(0);
  });
});
