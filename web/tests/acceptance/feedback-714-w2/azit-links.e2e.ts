// #714 2차 6·7·8·9: 얼굴 누르기 → 아지트. 링크 하나에 얼굴과 닉네임을 묶고 `/azit/{닉네임}`(나는 `/azit`)으로 간다.
// 명세: docs/design/flows/11-azit-diary.md "얼굴 누르기 → 아지트 (12-22 #714)" 자리 표 9(넘겨보기 쓴 사람·사람별 머리),
// 10(넘겨보기 한마디 쓴 사람), 11(남의 아지트·다이어리 한 장 화면 한마디 쓴 사람), 13(남의 아지트 시즌 안 주인 줄),
// 15(시즌 관리 "함께한 사람 보기", 공개 전·후), 공통 규칙 표("가는 곳", "요소" 48×48, "이동" 기기 뒤로).
// 대표 원문(12-22): "어디서나 사람 아이콘 누르면 그 사람의 아지트로 이동할 수 있게 해줘", Q11-714a "답 넘겨볼 때 머리 누르면 아지트".
// 가짜 API: 흐름 03 ①·②(넘겨보기), 한마디 ../hanmadi, 시즌 안 화면 ../season-view/fake.ts, 시즌 관리 ../flow-04.
// 아지트 조회(GET /azits/*)는 흐름 03 가짜에서는 이 폴더 helpers routeAzits가 받는다(늘 방).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ME, q, standardSeeds } from "../flow-03/fake-api";
import { YARD_PATH } from "../flow-03/helpers";
import {
  expectAt,
  flipLive,
  flipScreen,
  nextAnswer,
  openMixedFlip,
  openPersonFlipFromSheet,
  openPersonFlipFromYard,
  openQuestionFlip,
} from "../flow-03-flip/helpers";
import {
  C,
  onMyAnswer,
  othersOnGaram,
  withMineOnGaram,
} from "../hanmadi/scenarios";
import {
  commentItem,
  deleteIn,
  deleteSheet,
  hideIn,
  installHanmadi,
} from "../hanmadi/helpers";
import { O as SV_O, ME as SV_ME } from "../season-view/fake";
import {
  C_MINE,
  C_OLD,
  answers,
  commentAt,
  openCard,
  openList,
  pageItems,
} from "../season-view/helpers";
import { installApi as installManageApi } from "../flow-04/fake-api";
import {
  azitPathOf,
  decodedPath,
  expectFaceAndNicknameInOneLink,
  expectTargetAtLeast,
  routeAzits,
  visibleAzitPaths,
  waitAzitLink,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 링크를 누르면 그 아지트 주소, 기기 뒤로 가기로 누른 화면의 주소 */
async function pressAndComeBack(
  page: Page,
  link: Locator,
  nickname: string,
  from: string,
): Promise<void> {
  await link.click();
  await expect.poll(() => decodedPath(page)).toBe(azitPathOf(nickname));
  await page.goBack();
  await expect.poll(() => decodedPath(page)).toBe(from);
}

test.describe("flip card author (6, 자리 표 9)", () => {
  test("question_flip_author_is_one_link_of_face_and_nickname_to_their_azit", async ({
    page,
  }) => {
    await installHanmadi(page);
    await routeAzits(page, () => "room");
    await openQuestionFlip(page, q(0), "가람");
    await expectAt(page, "가람", q(0));
    const link = await waitAzitLink(flipScreen(page), "가람");
    await expectFaceAndNicknameInOneLink(link, "가람");
    await expectTargetAtLeast(link, 48, 48, "쓴 사람 링크");
  });

  test("pressing_the_flip_author_opens_their_azit_and_device_back_returns_to_the_yard_address", async ({
    page,
  }) => {
    await installHanmadi(page);
    await routeAzits(page, () => "room");
    await openQuestionFlip(page, q(0), "가람");
    const link = await waitAzitLink(flipScreen(page), "가람");
    await pressAndComeBack(page, link, "가람", YARD_PATH);
  });

  test("the_author_link_follows_the_card_when_flipping_to_the_next_person", async ({
    page,
  }) => {
    // 질문 0 차례: 나 → 가람 → 눈오리 → 하늘. 가람 장에서 다음 → 눈오리 장의 링크는 눈오리
    await installHanmadi(page);
    await openQuestionFlip(page, q(0), "가람");
    await nextAnswer(page).click();
    await expectAt(page, "눈오리", q(0));
    await waitAzitLink(flipScreen(page), "눈오리");
    expect(await visibleAzitPaths(flipScreen(page))).not.toContain(
      azitPathOf("가람"),
    );
  });

  test("my_card_author_in_the_question_flip_links_to_my_own_azit", async ({
    page,
  }) => {
    await installHanmadi(page);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    const link = await waitAzitLink(flipScreen(page), "me");
    await expectFaceAndNicknameInOneLink(link, ME);
    expect(
      await visibleAzitPaths(flipScreen(page)),
      "내 장에 내 닉네임 주소 링크는 없다",
    ).not.toContain(azitPathOf(ME));
    await pressAndComeBack(page, link, "me", YARD_PATH);
  });

  test("person_flip_from_the_sheet_links_that_person_to_their_azit", async ({
    page,
  }) => {
    await installHanmadi(page);
    await openPersonFlipFromSheet(page, "하늘");
    const link = await waitAzitLink(flipScreen(page), "하늘");
    await expectFaceAndNicknameInOneLink(link, "하늘");
    await expectTargetAtLeast(link, 48, 48, "사람별 넘겨보기 머리 링크");
  });

  test("my_person_flip_from_my_ornament_links_to_my_own_azit", async ({
    page,
  }) => {
    await installHanmadi(page);
    await openPersonFlipFromYard(page, ME, true);
    await waitAzitLink(flipScreen(page), "me");
  });

  test("a_nickname_with_a_space_opens_that_exact_azit_address", async ({
    page,
  }) => {
    const spaced = "포근한 털모자";
    await installHanmadi(page, [], {
      seeds: [
        ...standardSeeds(),
        {
          by: spaced,
          q: 0,
          body: "포근한 털모자가 남긴 답",
          at: "2026-12-08T01:00:00Z",
        },
      ],
    });
    const asked = await routeAzits(page, () => "room");
    await openQuestionFlip(page, q(0), spaced);
    const link = await waitAzitLink(flipScreen(page), spaced);
    await link.click();
    await expect.poll(() => decodedPath(page)).toBe(`/azit/${spaced}`);
    await expect.poll(() => asked).toContain(spaced);
  });
});

test.describe("one-by-one flip card author (PM 판단 12-23: 넘겨보기와 같은 규칙)", () => {
  test("one_by_one_flip_card_author_is_a_link_to_that_persons_azit_and_follows_the_card", async ({
    page,
  }) => {
    // 연출 끝 장면 "한 통씩 넘겨 읽기"(연출을 아직 보지 않은 사람). 지금 장의 쓴 사람(aria-live "{닉네임}님의 답. …")의 아지트로 간다
    await installHanmadi(page, [], { revealSeenAt: null });
    await openMixedFlip(page);
    const authorOf = async () => {
      await expect(flipLive(page)).toHaveText(/님의 답\. /);
      return (
        (await flipLive(page).innerText()).split("님의 답. ")[0]?.trim() ?? ""
      );
    };
    const first = await authorOf();
    const link = await waitAzitLink(
      flipScreen(page),
      first === ME ? "me" : first,
    );
    await expectFaceAndNicknameInOneLink(link, first);
    await nextAnswer(page).click();
    await expect(flipLive(page)).not.toHaveText(
      new RegExp(`^${first}님의 답\\. `),
    );
    const second = await authorOf();
    if (second !== first) {
      await waitAzitLink(flipScreen(page), second === ME ? "me" : second);
    }
  });
});

test.describe("hanmadi author on a flip card (7, 자리 표 10)", () => {
  test("a_comment_author_is_one_link_of_face_and_nickname_to_their_azit", async ({
    page,
  }) => {
    await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const item = commentItem(page, C.skyOnGaram);
    await expect(item).toBeVisible();
    const link = await waitAzitLink(item, "하늘");
    await expectFaceAndNicknameInOneLink(link, "하늘");
    await expectTargetAtLeast(link, 48, 48, "한마디 쓴 사람 링크");
    await pressAndComeBack(page, link, "하늘", YARD_PATH);
  });

  test("my_own_comment_author_links_to_my_own_azit", async ({ page }) => {
    await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const item = commentItem(page, C.meOnGaram);
    await expect(item).toBeVisible();
    await waitAzitLink(item, "me");
    expect(await visibleAzitPaths(item)).not.toContain(azitPathOf(ME));
  });

  test("the_delete_button_on_my_comment_is_not_part_of_the_link_and_stays_on_the_card", async ({
    page,
  }) => {
    await installHanmadi(page, withMineOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    const item = commentItem(page, C.meOnGaram);
    const del = deleteIn(item);
    await expect(del).toBeVisible();
    expect(
      await del.evaluate((el) => el.closest("a[href]") === null),
      "지우기는 링크 안에 있지 않다",
    ).toBe(true);
    const before = decodedPath(page);
    await del.click();
    await expect(deleteSheet(page)).toBeVisible();
    expect(decodedPath(page)).toBe(before);
  });

  test("the_hide_button_on_a_comment_to_my_answer_is_not_part_of_the_link_and_stays_on_the_card", async ({
    page,
  }) => {
    const { comments } = await installHanmadi(page, onMyAnswer());
    await routeAzits(page, () => "room");
    await openQuestionFlip(page, q(0), ME);
    const item = commentItem(page, C.garamOnMe);
    await waitAzitLink(item, "가람");
    const hide = hideIn(item);
    await expect(hide).toBeVisible();
    expect(
      await hide.evaluate((el) => el.closest("a[href]") === null),
      "숨기기는 링크 안에 있지 않다",
    ).toBe(true);
    const before = decodedPath(page);
    await hide.click();
    await expect
      .poll(() => comments.calls.filter((c) => c.method === "PATCH").length)
      .toBeGreaterThan(0);
    expect(decodedPath(page)).toBe(before);
  });
});

test.describe("hanmadi author on the one-page screen (7, 자리 표 11)", () => {
  test("visited_azit_one_page_comment_author_links_to_their_azit", async ({
    page,
  }) => {
    await openList(page, "azit", {
      answers: answers(1),
      comments: [{ on: 0, by: "하늘", body: C_OLD, at: commentAt("azit", 0) }],
    });
    await openCard(page, answers(1)[0]?.q ?? "");
    const item = pageItems(page).filter({ hasText: C_OLD });
    await expect(item).toBeVisible();
    const link = await waitAzitLink(item, "하늘");
    await expectFaceAndNicknameInOneLink(link, "하늘");
    await expectTargetAtLeast(link, 48, 48, "한 장 한마디 쓴 사람 링크");
  });

  test("diary_one_page_comment_author_links_to_their_azit_and_mine_to_my_own", async ({
    page,
  }) => {
    await openList(page, "diary", {
      answers: answers(1),
      comments: [
        { on: 0, by: "하늘", body: C_OLD, at: commentAt("diary", 0) },
        { on: 0, by: SV_ME, body: C_MINE, at: commentAt("diary", 1) },
      ],
    });
    await openCard(page, answers(1)[0]?.q ?? "");
    await waitAzitLink(pageItems(page).filter({ hasText: C_OLD }), "하늘");
    await waitAzitLink(pageItems(page).filter({ hasText: C_MINE }), "me");
  });
});

test.describe("owner row on a visited azit season page (8, 자리 표 13)", () => {
  test("the_owner_row_links_to_the_owners_room", async ({ page }) => {
    await openList(page, "azit", { answers: answers(2), viaParent: true });
    // 주인 줄(O의 얼굴 + "{O}의 답", 문구는 content-writer가 바꿀 수 있다): 닉네임 글이 든 링크. ←(글 없음)과 가른다
    const row = page
      .locator("a[href]")
      .filter({ hasText: SV_O })
      .filter({ visible: true });
    await expect(row, "주인 줄이 링크다").toHaveCount(1);
    expect(
      await visibleAzitPaths(page.locator("body")),
      "주인 줄은 O의 방으로",
    ).toContain(`/azit/${SV_O}`);
    await expectFaceAndNicknameInOneLink(row, SV_O);
    await row.click();
    await expect.poll(() => decodedPath(page)).toBe(`/azit/${SV_O}`);
  });
});

test.describe("season manage people (9, 자리 표 15)", () => {
  const OTHERS = ["귤껍질", "눈오리"];

  async function openManage(page: Page, revealAt?: string) {
    const api = await installManageApi(page, {
      loggedIn: true,
      seasons: [{ others: OTHERS, ...(revealAt ? { revealAt } : {}) }],
    });
    await page.goto(`/i/${api.season.invite_code}/manage`);
    await expect(
      page.getByRole("heading", { name: "시즌 관리" }),
    ).toBeVisible();
    const people = page.getByRole("list").filter({ hasText: "귤껍질" });
    await expect(people).toBeVisible();
    return people;
  }

  test("before_reveal_every_person_is_a_face_and_nickname_link_to_their_azit_and_mine_to_my_own", async ({
    page,
  }) => {
    const people = await openManage(page);
    for (const name of OTHERS) {
      const link = await waitAzitLink(people, name);
      await expectFaceAndNicknameInOneLink(link, name);
      await expectTargetAtLeast(link, 48, 48, `${name} 링크`);
    }
    await waitAzitLink(people, "me");
  });

  test("after_reveal_every_person_is_still_a_link_to_their_azit", async ({
    page,
  }) => {
    const people = await openManage(page, "2026-12-01T19:00:00+09:00");
    for (const name of OTHERS) await waitAzitLink(people, name);
    await waitAzitLink(people, "me");
  });

  test("pressing_a_person_in_manage_opens_their_azit_and_device_back_returns_to_manage", async ({
    page,
  }) => {
    const people = await openManage(page);
    const from = decodedPath(page);
    const link = await waitAzitLink(people, "귤껍질");
    await pressAndComeBack(page, link, "귤껍질", from);
  });
});
