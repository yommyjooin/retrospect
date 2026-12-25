// 버튼 규칙을 재는 화면 표(#691 조각 A). 화면 여는 법은 각 흐름 폴더의 가짜 API·손잡이를 import만 한다(그 파일은 고치지 않는다).
// 날짜에 걸린 화면은 기기 시계와 공개일을 고정한다(#717): 흐름 02는 SAME_YEAR_BEFORE_REVEAL + pinDeviceClock,
// 흐름 01도 같은 때, 흐름 03·04·다이어리·아지트의 가짜 API는 스스로 page.clock.install(고정 NOW)을 한다.
import { expect, type Page } from "@playwright/test";
import { installApi as installEntryApi } from "../flow-01/fake-api";
import {
  SAME_YEAR_REVEAL_AT,
  YARD_PATH as ENTRY_YARD,
  paper as entryPaper,
  phoneField,
  phoneLogin,
  pinDeviceClock,
  questionSheet,
  requestCode,
  otpField,
  tree as entryTree,
} from "../flow-01/helpers";
import { installApi as installLandingApi } from "../flow-01c/fake-api";
import { expectLanding } from "../flow-01c/helpers";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import {
  SAME_YEAR_BEFORE_REVEAL,
  openSheet as openBeforeSheet,
  openYard as openBeforeYard,
} from "../flow-02/helpers";
import { installApi as installAfterApi } from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openAfterYard,
  readSheet,
} from "../flow-03/helpers";
import { flipBack, mixedEntry, skipReveal } from "../flow-03-flip/helpers";
import { installApi as installCreateApi } from "../flow-04/fake-api";
import {
  inviteSheet,
  manageButton,
  openStep1,
  shareButton,
  toStep2,
  toStep3,
  toStep4,
} from "../flow-04/helpers";
import {
  installApi as installSeasonTabApi,
  codeOf,
  DAY,
  seasonIn,
} from "../flow-14/fake-api";
import {
  ACTIONS_NAME,
  PRIVATE_TITLE,
  Q2,
  book,
  diaryAnswer,
  openActions,
  openDiary,
  openDiaryList,
  yearEnd,
  ROW_PRIVATE,
} from "../diary/helpers";
import { mineRow, moreIn, writer } from "../my-answer/helpers";
import { openLogoutSheet, openMoreScreen } from "../more-logout/helpers";
import { gotoProfileEdit } from "../face-change/helpers";
import { received } from "../azit-tab/fake-api";
import {
  editButton,
  openMine,
  openVisit,
  sheet as bubbleSheet,
} from "../azit-bubble/world";
import { openSeason as openVisitSeason } from "../azit-visit/helpers";
import {
  A as OWNER_ROW,
  B as ANSWERED_ROW,
  motionDone,
  openAdd,
  openCreate,
  openManage,
  openRow,
  showAgain,
} from "../flow-04/question-list";
import {
  MINE as MY_QUESTION,
  install as installParticipant,
  list as participantList,
  myRow,
  openAdd as openParticipantAdd,
  openList as openParticipantList,
} from "../contribute-737/helpers";

export interface Screen {
  /** 시험 이름 앞에 붙는 화면 이름(ASCII) */
  id: string;
  /** 사람이 읽는 화면 이름 */
  what: string;
  open: (page: Page) => Promise<void>;
  /** 장면 안 그림 단추(얼굴 장식)의 접근 이름. 3절 규칙 밖이라 뺀다 */
  drawings?: RegExp;
}

/** 흐름 03 가짜 API의 함께한 사람 얼굴 장식(이름 = 닉네임, 내 것은 "(나)"), 함께하지 않은 사람의 "얼굴 장식" */
const AFTER_FACES = /^(가람|눈오리|다온|솔방울|하늘|털실\s*\(나\)|얼굴 장식)$/;

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";

async function beforeYard(
  page: Page,
  mine: { question: number; body: string }[] = [],
): Promise<void> {
  await pinDeviceClock(page);
  await installBeforeApi(page, {
    others: ["귤껍질", "눈오리"],
    mine,
    ...SAME_YEAR_BEFORE_REVEAL,
  });
  await openBeforeYard(page);
}

async function myAnswerRead(page: Page): Promise<void> {
  await beforeYard(page, [{ question: 0, body: MY_Q0 }]);
  await openBeforeSheet(page);
  await mineRow(page, q(0)).click();
  await expect(writer(page)).toBeVisible();
  await expect(moreIn(page)).toBeVisible();
}

async function loggedOutWriter(page: Page): Promise<void> {
  await pinDeviceClock(page);
  await installEntryApi(page, { revealAt: SAME_YEAR_REVEAL_AT });
  await page.goto(ENTRY_YARD);
  await expect(entryTree(page)).toBeVisible();
  await entryTree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
  await questionSheet(page)
    .getByRole("button", { name: /, 쓰기$/ })
    .first()
    .click();
  await expect(entryPaper(page)).toBeVisible();
  await entryPaper(page).pressSequentially("오늘 아침 귤 하나");
}

async function loginSheet(page: Page): Promise<void> {
  await loggedOutWriter(page);
  await page.getByRole("button", { name: "남기기", exact: true }).click();
  await expect(phoneLogin(page)).toBeVisible();
}

async function phoneStep(page: Page): Promise<void> {
  await loginSheet(page);
  await phoneLogin(page).click();
  await expect(phoneField(page)).toBeVisible();
  await phoneField(page).pressSequentially("01012345678");
}

async function otpStep(page: Page): Promise<void> {
  await phoneStep(page);
  await requestCode(page).click();
  await expect(otpField(page)).toBeVisible();
}

async function revealEnd(page: Page): Promise<void> {
  await installAfterApi(page, { revealSeenAt: null });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/i/7K3M-Q9TD");
  const either = mixedEntry(page).or(skipReveal(page));
  await expect(either.first()).toBeVisible({ timeout: 15_000 });
  if (!(await mixedEntry(page).isVisible())) await skipReveal(page).click();
  await expect(mixedEntry(page)).toBeVisible();
}

async function ownerYard(page: Page): Promise<string> {
  const api = await installCreateApi(page, { loggedIn: true, seasons: [{}] });
  await page.goto(`/i/${api.season.invite_code}`);
  await expect(manageButton(page)).toBeVisible();
  return api.season.invite_code;
}

/**
 * 질문 목록(#737 안 A)의 줄과 그 안의 단추(#778). 만들기 2단계의 닫힌 목록은 create_step2가 본다.
 * 누름은 화면에 보이는 것만 재므로, 목록 끝의 "보관한 질문"은 화면을 따로 둔다
 */
const QUESTION_LISTS: Screen[] = [
  {
    id: "create_question_row_open",
    what: "시즌 만들기 2단계, 열린 줄",
    open: async (page) => {
      await openCreate(page);
      await openRow(page, OWNER_ROW.text);
      await motionDone(page);
    },
  },
  {
    id: "create_question_add_open",
    what: "시즌 만들기 2단계, 더하기 칸",
    open: async (page) => {
      await openCreate(page);
      await openAdd(page, "past");
      await motionDone(page);
    },
  },
  {
    id: "manage_question_list",
    what: "시즌 관리의 질문 목록",
    open: async (page) => {
      await openManage(page);
    },
  },
  {
    id: "manage_question_row_open",
    what: "시즌 관리의 질문 목록, 열린 줄",
    open: async (page) => {
      await openManage(page);
      await openRow(page, OWNER_ROW.text);
      await motionDone(page);
    },
  },
  {
    id: "manage_answered_row_open",
    what: "시즌 관리의 질문 목록, 답이 있는 열린 줄",
    open: async (page) => {
      await openManage(page);
      await openRow(page, ANSWERED_ROW.text);
      await motionDone(page);
    },
  },
  {
    id: "manage_question_add_open",
    what: "시즌 관리의 질문 목록, 더하기 칸",
    open: async (page) => {
      await openManage(page);
      await openAdd(page, "past");
      await motionDone(page);
    },
  },
  {
    id: "manage_archived_questions",
    what: "시즌 관리의 질문 목록 끝, 보관한 질문",
    open: async (page) => {
      await openManage(page);
      await showAgain(page)
        .first()
        .evaluate((el) =>
          el.scrollIntoView({ block: "center", behavior: "instant" }),
        );
      await expect(showAgain(page).first()).toBeInViewport();
    },
  },
  {
    id: "participant_question_list",
    what: "참여자의 질문 목록",
    open: async (page) => {
      await installParticipant(page);
      await openParticipantList(page);
    },
  },
  {
    id: "participant_question_row_open",
    what: "참여자의 질문 목록, 열린 내 줄",
    open: async (page) => {
      await installParticipant(page);
      await openParticipantList(page);
      await myRow(page, MY_QUESTION).click();
      await expect(
        participantList(page).getByRole("button", { name: "저장", exact: true }),
      ).toBeVisible();
      await motionDone(page);
    },
  },
  {
    id: "participant_question_add_open",
    what: "참여자의 질문 목록, 더하기 칸",
    open: async (page) => {
      await installParticipant(page);
      await openParticipantList(page);
      await openParticipantAdd(page, "past");
      await motionDone(page);
    },
  },
];

/** 화면 × 규칙 표의 화면 줄. 명세 3절이 이름을 든 면(종이: 시트, 글쓰기, 인증번호·닉네임 화면, 카드, 넘겨보기 종이 / 장면·테마 바탕)을 모두 지난다 */
export const SCREENS: Screen[] = [
  {
    id: "landing",
    what: "웹 첫 주소 로그인 화면",
    open: async (page) => {
      await installLandingApi(page, { loggedIn: false });
      await page.goto("/");
      await expectLanding(page);
    },
  },
  {
    id: "link_error",
    what: "링크 오류 화면",
    open: async (page) => {
      await installEntryApi(page);
      await page.goto("/i/ZZZZ-ZZZZ");
      await expect(
        page.getByText("이 링크로는 마당을 찾지 못했어요", { exact: true }),
      ).toBeVisible();
    },
  },
  {
    id: "season_tab",
    what: "시즌 탭(카드 있음)",
    open: async (page) => {
      await installSeasonTabApi(page, {
        pages: [
          [
            seasonIn("우리들의 크리스마스", codeOf(0), 3 * DAY, true),
            seasonIn("가을 독서 모임", codeOf(1), 9 * DAY, false),
          ],
        ],
      });
      await page.goto("/seasons");
      await expect(
        page.getByRole("link", { name: /^우리들의 크리스마스, / }),
      ).toBeVisible();
    },
  },
  {
    id: "create_step1",
    what: "시즌 만들기 1단계(세트 고르기)",
    open: async (page) => {
      await installCreateApi(page, { loggedIn: true });
      await openStep1(page);
    },
  },
  {
    id: "create_step2",
    what: "시즌 만들기 2단계(질문 목록)",
    open: async (page) => {
      await installCreateApi(page, { loggedIn: true });
      await toStep2(page);
    },
  },
  {
    id: "create_step3",
    what: "시즌 만들기 3단계(공개일·시즌 이름)",
    open: async (page) => {
      await installCreateApi(page, { loggedIn: true });
      await toStep3(page);
    },
  },
  {
    id: "create_step4",
    what: "시즌 만들기 4단계(누구와)",
    open: async (page) => {
      await installCreateApi(page, { loggedIn: true });
      await toStep4(page);
    },
  },
  {
    id: "yard_before_reveal",
    what: "마당 공개 전",
    open: async (page) => beforeYard(page),
  },
  {
    id: "question_sheet",
    what: "질문 시트",
    open: async (page) => {
      await beforeYard(page);
      await openBeforeSheet(page);
    },
  },
  {
    id: "writer",
    what: "글쓰기(로그인 전, 쓰는 중)",
    open: loggedOutWriter,
  },
  {
    id: "login_sheet",
    what: "로그인 시트 첫 단계(남기기에서)",
    open: loginSheet,
  },
  {
    id: "login_phone_step",
    what: "로그인 시트 번호 단계",
    open: phoneStep,
  },
  {
    id: "login_otp_step",
    what: "인증번호 화면",
    open: otpStep,
  },
  {
    id: "my_answer",
    what: "내 답 읽기",
    open: myAnswerRead,
  },
  {
    id: "yard_after_reveal",
    drawings: AFTER_FACES,
    what: "마당 공개 후",
    open: async (page) => {
      await installAfterApi(page);
      await openAfterYard(page);
    },
  },
  {
    id: "read_sheet",
    drawings: AFTER_FACES,
    what: "읽기 시트",
    open: async (page) => {
      await installAfterApi(page);
      await openAfterYard(page);
      await openReadSheet(page);
      await expect(readSheet(page)).toBeVisible();
    },
  },
  {
    id: "reveal_end_scene",
    drawings: AFTER_FACES,
    what: "공개일 연출 끝 장면",
    open: revealEnd,
  },
  {
    id: "flip",
    drawings: AFTER_FACES,
    what: "넘겨보기",
    open: async (page) => {
      await revealEnd(page);
      await mixedEntry(page).click();
      await expect(flipBack(page)).toBeVisible();
    },
  },
  {
    id: "diary_list",
    what: "다이어리 시즌 목록",
    open: async (page) => {
      await openDiaryList(page, { seasons: [yearEnd(), book()] });
    },
  },
  {
    id: "diary_season",
    what: "다이어리 시즌 안 화면",
    open: async (page) => {
      await openDiary(page, { seasons: [yearEnd(), book()] });
      await expect(
        diaryAnswer(page, Q2).getByRole("button", { name: ACTIONS_NAME }),
      ).toBeVisible();
    },
  },
  {
    id: "azit_mine",
    what: "내 아지트",
    open: async (page) => {
      await openMine(page, {
        bubbles: ["오늘은 뜨개 하는 날"],
        keepsakes: [received(2025)],
      });
      await expect(editButton(page)).toBeVisible();
    },
  },
  {
    id: "bubble_sheet",
    what: "아지트 말풍선 시트",
    open: async (page) => {
      await openMine(page, {
        bubbles: ["오늘은 뜨개 하는 날"],
        keepsakes: [received(2025)],
      });
      await editButton(page).click();
      await expect(bubbleSheet(page)).toBeVisible();
    },
  },
  {
    id: "azit_visit",
    what: "남의 아지트",
    open: async (page) => {
      await openVisit(page, ["가람의 첫 말"]);
    },
  },
  {
    id: "azit_visit_season",
    what: "남의 아지트 시즌 안 화면",
    open: async (page) => {
      await openVisitSeason(page);
      await expect(page.getByRole("article").first()).toBeVisible();
    },
  },
  {
    id: "more",
    what: "더보기",
    open: async (page) => {
      await openMoreScreen(page);
    },
  },
  {
    id: "logout_sheet",
    what: "로그아웃 시트",
    open: async (page) => {
      await openMoreScreen(page);
      await openLogoutSheet(page);
    },
  },
  {
    id: "profile_edit",
    what: "프로필 수정",
    open: async (page) => {
      await gotoProfileEdit(page);
    },
  },
  {
    id: "account_delete",
    what: "계정 삭제(미리 보기)",
    open: async (page) => {
      await installCreateApi(page, {
        loggedIn: true,
        deletePreview: {
          answer_count: 3,
          seasons_to_delete: [
            {
              id: "3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10",
              title: "시험 삼아 만든 시즌",
            },
          ],
          seasons_to_keep: [],
        },
      });
      await page.goto("/more/delete");
      await expect(
        page.getByRole("button", { name: /^인증번호 받기/ }),
      ).toBeVisible();
    },
  },
  {
    id: "owner_yard",
    what: "시즌 주인 마당(공개 전)",
    open: async (page) => {
      await ownerYard(page);
    },
  },
  {
    id: "invite_sheet",
    what: "초대장 보내기 시트",
    open: async (page) => {
      await ownerYard(page);
      await shareButton(page).click();
      await expect(inviteSheet(page)).toBeVisible();
    },
  },
  {
    id: "manage",
    what: "시즌 관리",
    open: async (page) => {
      const api = await installCreateApi(page, {
        loggedIn: true,
        seasons: [{}],
      });
      await page.goto(`/i/${api.season.invite_code}/manage`);
      await expect(
        page.getByRole("heading", { name: "시즌 관리" }),
      ).toBeVisible();
    },
  },
  {
    id: "diary_menu",
    what: "다이어리 ⋯ 메뉴(열린 채)",
    open: async (page) => {
      await openDiary(page, { seasons: [yearEnd(), book()] });
      await openActions(page, Q2);
    },
  },
  {
    id: "confirm_window",
    what: "확인창(나만 보기)",
    open: async (page) => {
      await openDiary(page, { seasons: [yearEnd(), book()] });
      const menu = await openActions(page, Q2);
      await menu
        .getByRole("menuitem", { name: ROW_PRIVATE })
        .or(menu.getByRole("button", { name: ROW_PRIVATE }))
        .first()
        .click();
      await expect(
        page
          .getByRole("dialog", { name: PRIVATE_TITLE })
          .or(page.getByRole("alertdialog", { name: PRIVATE_TITLE }))
          .first(),
      ).toBeVisible();
    },
  },
  {
    id: "my_answer_menu",
    what: "내 답 ⋯ 메뉴(열린 채)",
    open: async (page) => {
      await myAnswerRead(page);
      await moreIn(page).click();
      await expect(page.getByRole("menu")).toBeVisible();
    },
  },
  ...QUESTION_LISTS,
];
