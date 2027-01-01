// 흐름 02 화면을 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름·시안 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 흐름 01과 같은 이름(트리, 질문 시트, 질문 줄, 글쓰기, 토스트)은 flow-01/helpers.ts에서 가져온다.
import { expect, type Locator, type Page } from '@playwright/test';
import {
	BEFORE_REVEAL_NOW,
	SAME_YEAR_REVEAL_AT,
	exactly,
	openMyAnswerEditor,
	paper,
	questionSheet,
	tree
} from '../flow-01/helpers';
import { CODE, type Question } from './fake-api';

export {
	anyStatusText,
	closeWriter,
	editButton,
	escapeRe,
	exactly,
	leaveButton,
	meButton,
	myAnswerRow,
	nicknameField,
	openMyAnswerEditor,
	paper,
	placeholderCount,
	questionSheet,
	statusWith,
	tree,
	visibleText,
	waitingPeople,
	wholeDom,
	writeRow
} from '../flow-01/helpers';

export const YARD_PATH = `/i/${CODE}`;

/** 첫 진입 안내(flow-02-before.md "문구" 3, 줄바꿈 허용) */
export const HINT = /트리를 누르면\s*질문에 답할 수 있어요/;

/** 글이 정확히 이것인 role=status(토스트). "남겼어요"가 "고쳐 남겼어요"·"다시 남겼어요"에 걸리지 않게 정확히 비교한다 */
export const toast = (p: Page, text: string) => p.getByRole('status').filter({ hasText: exactly(text) });

/** 나만 보는 답의 질문 줄(4-5): 칩은 "내 답", 이름은 "{질문}, 나만 보는 내 답 보기"(#479 PM 판단, 앞 판 "열기") */
export const privateRow = (p: Page, x: Question) =>
	questionSheet(p).getByRole('button', {
		name: `${x.text}, 나만 보는 내 답 보기`,
		exact: true
	});

/** 마당 머리 ←(flows 2 "마당 구성") */
export const backButton = (p: Page) => p.getByRole('button', { name: '시즌 목록으로', exact: true });
/** 초대장 보내기(#737, 앞 이름 "초대 링크 보내기"): 마당 머리 공유 버튼(aria-label)과 [함께한 사람] 맨 아래 버튼이 같은 이름이다 */
export const inviteButtons = (p: Page) => p.getByRole('button', { name: '초대장 보내기', exact: true });
/** 고치기 글쓰기의 닫기(4-1). #479 뒤 내 답 읽기로 돌아간다(문구 7a, 앞 판 "고치지 않고 닫기") */
export const closeWithoutEditing = (p: Page) =>
	p.getByRole('button', { name: '고치지 않고 내 답으로 돌아가기', exact: true });
/** 내 답 읽기의 닫기(문구 7b): 연 곳으로 */
export const closeReadMode = (p: Page) => p.getByRole('button', { name: '닫기', exact: true });
/** 나만 보는 답 글쓰기의 머리 버튼(4-6) */
export const saveButton = (p: Page) => p.getByRole('button', { name: '저장', exact: true });

const buttonOrLink = (p: Page, name: string) =>
	p.getByRole('button', { name, exact: true }).or(p.getByRole('link', { name, exact: true }));
/** 고치기 글쓰기 아래 글자 링크(4-1) */
export const toPrivateLink = (p: Page) => buttonOrLink(p, '나만 보기로 바꾸기');
/** 나만 보는 답 글쓰기 아래 줄 글자 링크(4-6) */
export const leaveAgainLink = (p: Page) => buttonOrLink(p, '다시 남기기');

/** 나만 보기 확인 시트(4-3) */
export const privateSheet = (p: Page) => p.getByRole('dialog', { name: '이 답을 나만 볼까요?' });
export const PRIVATE_DESC_BEFORE = '다른 사람에게는 보이지 않고, 나에게는 그대로 남아요.';
export const PRIVATE_DESC_AFTER = '이 답에 남은 한마디도 다른 사람에게 보이지 않고, 나에게는 그대로 남아요.';

/** 질문 시트의 칸 */
export const questionsTab = (p: Page) => questionSheet(p).getByRole('tab', { name: '질문', exact: true });
export const peopleTab = (p: Page) => questionSheet(p).getByRole('tab', { name: '함께한 사람', exact: true });
/** [함께한 사람]의 사람 줄(flow-01 README: 닉네임 글이 든 role=listitem) */
export const personRow = (p: Page, nickname: string) =>
	questionSheet(p).getByRole('listitem').filter({ hasText: nickname });

/** 글쓰기 띠 "남기지 못했어요. 다시 남겨 주세요."(3-4) */
export const LEAVE_FAILED = /남기지 못했어요\.\s*다시 남겨 주세요\./;
/** 새 답의 응답을 받지 못함(끊김, 20초). #454 W-454f */
export const UNSURE_LEAVE = /남겨졌는지 확인하지 못했어요\.\s*한 번 더 눌러도 괜찮아요\./;

export { pinDeviceClock } from '../flow-01/helpers';

/**
 * 공개일 글자("12월 25일")를 보는 시험의 고정 시각(#717). installApi 옵션에 펼쳐 넣고, 페이지를 열기 전에 pinDeviceClock(page)을 부른다.
 * 기본 공개일(nextChristmas)은 실제 날짜로 정해져 서울 12-23부터 다음 해가 되고, 화면 날짜는 0-16 규칙으로 "2027년 12월 25일"이 된다.
 * 서버 시계도 기기와 같은 공개 전 때(서울 2026-12-20 12:00)에 둔다. 실제 날짜가 공개일을 넘어도 가짜 서버가 공개 후로 바꾸지 않게.
 */
export const SAME_YEAR_BEFORE_REVEAL = {
	revealAt: SAME_YEAR_REVEAL_AT,
	clock: () => new Date(BEFORE_REVEAL_NOW)
} as const;

/** 마당 말풍선(1-2, 2-5): 닉네임 + "답은 12월 25일에 함께 공개돼요"만 든 요소. 공개일이 서울 2026-12-25이고 기기가 같은 해일 때(SAME_YEAR_BEFORE_REVEAL) */
export const personBubble = (p: Page, nickname: string) =>
	p
		.locator('*')
		.filter({
			// #714 2차: 닉네임 줄이 아지트 링크가 되어 닉네임 뒤에 짧은 글(› 등)이 붙을 수 있다(11 "공개 전 말풍선과 누르기").
			// 가짜 공개일이 다음 해(12-23 이후 실행)면 연도가 붙는다(#459)
			hasText: new RegExp(`^\\s*${nickname}\\s*(\\(나\\))?.{0,20}?\\s*답은 (\\d{4}년 )?12월 25일에 함께 공개돼요\\.?\\s*$`)
		})
		.last();

/** 초대 링크를 열고 마당(트리 버튼)이 보일 때까지 */
export async function openYard(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await expect(tree(page)).toBeVisible();
}

/** 트리를 눌러 질문 시트를 연다. 말풍선이 있어도 누름이 트리로 지나간다(flows 2 분기표). */
export async function openSheet(page: Page): Promise<void> {
	await tree(page).click({ force: true });
	await expect(questionSheet(page)).toBeVisible();
}

/** 질문 시트에서 줄을 눌러 글쓰기를 연다 */
export async function openRow(page: Page, row: (p: Page) => Locator): Promise<void> {
	if (!(await questionSheet(page).isVisible())) await openSheet(page);
	await row(page).click();
	await expect(paper(page)).toBeVisible();
}

/** #479: 질문 시트에서 "내 답" 줄을 눌러 내 답 읽기 → [고치기] → 내 답 고치기 */
export async function editRow(page: Page, row: (p: Page) => Locator): Promise<void> {
	if (!(await questionSheet(page).isVisible())) await openSheet(page);
	await openMyAnswerEditor(page, row(page));
}

/** 글쓰기와 시트가 모두 닫혀 마당에 있다 */
export async function expectBackInYard(page: Page): Promise<void> {
	await expect(paper(page)).toBeHidden();
	await expect(questionSheet(page)).toBeHidden();
	await expect(tree(page)).toBeVisible();
}

/** 12-24 #737 F4: 남긴 뒤 글쓰기만 닫히고 질문 시트가 그대로 보인다. 이어서 그 시트를 보는 시험이 쓴다(트리를 다시 누르지 않는다) */
export async function expectOnSheet(page: Page): Promise<void> {
	await expect(paper(page)).toBeHidden();
	await expect(questionSheet(page), '남긴 뒤 질문 시트에 머문다(#737 F4)').toBeVisible();
}

/**
 * 12-24 #737 F4(flows 03 "남긴 뒤 가는 곳"): 남기기·고쳐 저장·나만 보는 답 저장·다시 남기기 성공 뒤 글쓰기만 닫히고 질문 시트에 머문다.
 * 뒤로 한 번이 시트를 닫아 마당으로 간다. 그 뒤 마당을 보는 앞 판 시험이 이어 쓸 수 있게 마당까지 간다.
 */
export async function expectOnSheetThenBackToYard(page: Page): Promise<void> {
	await expectOnSheet(page);
	await page.evaluate(() => history.back());
	await expectBackInYard(page);
}

/** 입력칸 글을 모두 지우고 새 글을 친다 */
export async function replaceText(page: Page, text: string): Promise<void> {
	await paper(page).fill('');
	await paper(page).pressSequentially(text);
}

/** 화면의 모든 aria-label·aria-description·title 값과 보이는 글 */
export async function allTextAndLabels(page: Page): Promise<string> {
	return page.evaluate(() => {
		const attrs: string[] = [];
		for (const el of Array.from(document.querySelectorAll('[aria-label],[aria-description],[title],[alt]'))) {
			for (const a of ['aria-label', 'aria-description', 'title', 'alt']) {
				const v = el.getAttribute(a);
				if (v) attrs.push(v);
			}
		}
		return `${document.body.innerText}\n${attrs.join('\n')}`;
	});
}
