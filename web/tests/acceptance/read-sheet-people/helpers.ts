// 읽기 시트 [함께한 사람] 펼침(#460)·내 표시 "(나)"(#459) 손잡이. 셀렉터는 역할·접근 가능한 이름·확정 문구만 쓴다.
// 읽기 시트·사람 줄 손잡이는 흐름 03 ①(../flow-03/helpers.ts), 넘겨보기 손잡이는 ②(../flow-03-flip/helpers.ts)의 것을 쓴다.
import { expect, type Locator, type Page } from '@playwright/test';
import { accessibleName } from '../flow-01/helpers';
import { peopleTab, personAnswerLines, personRow, personRows, readSheet } from '../flow-03/helpers';

// ----- 확정 문구(docs/content/read-sheet-459-460-copy.md) -----

/** 4절 남의 빈 줄·내 빈 줄 제목(noSharedAnswer, 마침표 없음) */
export const NO_ANSWERS_YET = '아직 남겨 둔 답이 없어요';
/** 4절 내 빈 줄 문장(emptyMineLine) */
export const EMPTY_MINE_LINE = '질문을 골라 지금 남겨도 바로 함께 읽어요.';
/** 4절 내 빈 줄 보조 버튼(writeFromEmpty) */
export const WRITE_FROM_EMPTY = '질문 보고 쓰기';
/** 3절 펼친 자리 실패 한 줄(answersFailed) */
export const ANSWERS_FAILED = '답을 불러오지 못했어요.';
/** 3절 펼친 자리 실패 버튼(commonMessages.retry) */
export const RETRY = '다시 시도하기';
/** 내 나만 보는 답 표시(07 읽기 시트, 12-05) */
export const PRIVATE_TAG = '나만 보는 답';
/** 6절 내 표시 */
export const ME_MARK = '(나)';

/** 1절 1-A 사람 줄 이름 */
export const personRowName = (nickname: string, me = false) => `${nickname}${me ? ME_MARK : ''}, 답 목록`;
/** 2절 펼친 답 줄 이름 */
export const answerLineName = (question: string, day: string, isPrivate = false) =>
	`${question}${isPrivate ? `, ${PRIVATE_TAG}` : ''}, ${day}, 넘겨 읽기`;

/** 사람 줄: 이름이 정확히 1-A */
export const exactPersonRow = (p: Page, nickname: string, me = false) =>
	readSheet(p).getByRole('button', { name: personRowName(nickname, me), exact: true });

/** [함께한 사람] 칸으로 간다 */
export async function toPeopleTab(page: Page): Promise<void> {
	await peopleTab(page).click();
	await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'true');
	await expect(personRows(page).first()).toBeVisible();
}

/** 펼친 목록 안 답 줄의 접근 가능한 이름들(위에서 아래로) */
export async function lineNames(panel: Locator): Promise<string[]> {
	const lines = personAnswerLines(panel);
	const n = await lines.count();
	const out: string[] = [];
	for (let i = 0; i < n; i += 1) out.push(await accessibleName(lines.nth(i)));
	return out;
}

/** 사람 줄과 그 아래 펼친 목록이 화면에서 위아래로 이어지는가: 줄 아래 끝 ≤ 목록 위 끝 */
export async function panelSitsBelow(row: Locator, panel: Locator): Promise<boolean> {
	const r = await row.boundingBox();
	const p = await panel.boundingBox();
	if (!r || !p) return false;
	return p.y >= r.y + r.height - 1;
}

/** a가 b보다 문서에서 앞인가 */
export async function comesBefore(a: Locator, b: Locator): Promise<boolean> {
	const handle = await b.elementHandle();
	return a.evaluate(
		(x, y) => !!y && (x.compareDocumentPosition(y as Node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
		handle
	);
}

/** 보이는 글 줄들(빈 줄 빼고, 앞뒤 공백 없앰) */
export async function visibleLines(loc: Locator): Promise<string[]> {
	return (await loc.innerText())
		.split('\n')
		.map((l) => l.trim())
		.filter((l) => l !== '');
}

export { personRow };
