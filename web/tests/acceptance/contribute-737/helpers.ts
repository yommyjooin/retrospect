// #737 참여자 질문 보태기 화면·보태기 마감 정하기·계정 삭제 접힌 목록 인수 테스트의 손잡이. 작성: test-designer.
// 셀렉터는 역할·접근 가능한 이름·확정 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { installApi, type FakeApi, type FakeApiOptions, type Zone, type ZonedQuestion } from '../flow-02/fake-api';
import { BEFORE_REVEAL_NOW, pinDeviceClock } from '../flow-01/helpers';
import { allTextAndLabels, escapeRe, openSheet, openYard, questionSheet } from '../flow-02/helpers';
import { seedMine } from '../feedback-737/helpers';

export { escapeRe, questionSheet };

/** 컴퓨터: 마우스와 큰 창 */
export const DESKTOP = { viewport: { width: 1280, height: 800 }, hasTouch: false } as const;

// ----- 문구(docs/content/737-participant-and-delete-copy.md) -----
export const UNTIL_REVEAL_LINE = '공개될 때까지 추가할 수 있어요';
export const GUIDE_LINE = '구역 끝에서 추가하고, 내가 추가한 질문은 눌러 고치거나 밀어 지울 수 있어요.';
export const LOCKED_LINE = '답이 있어 고칠 수 없어요';
export const CLOSED_LINE = '지금은 질문을 추가할 수 없어요.';
export const NOW_ANSWERED_LINE = '답이 생겨서 고치거나 지울 수 없어요';
export const THIRTY_LINE = '질문은 30개까지 둘 수 있어요.';
export const LAST_TITLE = '마지막 질문은 지울 수 없어요';
export const LAST_BODY = '질문이 하나도 없는 시즌은 둘 수 없어서, 이 질문은 그대로 남아요.';
export const ADDED_STATUS = '질문을 추가했어요';
export const DELETE_TITLE = '이 질문을 지울까요?';

// ----- 시즌: 기기·서버 시계는 서울 2026-12-20 12:00, 공개는 12-25 저녁 7시 -----
export const REVEAL_AT = '2026-12-25T19:00:00+09:00';
/** 공개보다 5일 이른 마감(공개 − 72시간 = 12-22가 아니다) */
export const DEADLINE = '2026-12-20T19:00:00+09:00';
export const DEADLINE_LINE = '12월 20일 저녁 7시까지 추가할 수 있어요';
export const PASSED = '2026-12-20T11:59:59+09:00';

const zq = (text: string, zone: Zone): ZonedQuestion => ({
	id: randomUUID(),
	position: 0,
	text,
	answer_phase: 'before_reveal',
	zone
});

export const OWNER_PAST = '올해 나를 웃게 한 장면은?';
export const OWNER_PRESENT = '요즘 기다려지는 시간은?';
export const OWNER_FUTURE = '내년에 가 보고 싶은 곳은?';
export const OTHERS = '함께 불러 보고 싶은 노래는?';
export const MINE = '요즘 자주 쓰는 말은?';
export const MINE_LOCKED = '올해 처음 해 본 일은?';
export const REVEAL_DAY = '공개일에 읽는 기분은?';
export const OTHER_NAME = '귤껍질';
export const MY_NAME = '털실';

export interface World {
	api: FakeApi;
	/** 글로 질문을 찾는다 */
	find: (text: string) => ZonedQuestion;
}

export interface WorldOptions extends Pick<FakeApiOptions, 'contributeDeadline' | 'closed'> {
	/** 보는 계정이 답을 남긴 참여자(기본 true) */
	participant?: boolean;
	/** 시즌 주인 질문을 더 넣는다(오늘 구역) */
	extra?: string[];
}

/**
 * 지난날: 주인 질문(내 답 있음), 내가 보탠 잠긴 질문 / 오늘: 주인 질문, 내가 보탠 질문(답 없음), extra / 다가올 날: 주인 질문, 다른 참여자가 보탠 질문 /
 * 공개일 질문 하나(공개 전 참여자에게 보이지 않는다). 페이지를 열기 전에 부른다.
 */
export async function install(page: Page, o: WorldOptions = {}): Promise<World> {
	await pinDeviceClock(page);
	const questions: ZonedQuestion[] = [
		zq(OWNER_PAST, 'past'),
		zq(MINE_LOCKED, 'past'),
		zq(OWNER_PRESENT, 'present'),
		...(o.extra ?? []).map((t) => zq(t, 'present')),
		zq(MINE, 'present'),
		zq(OWNER_FUTURE, 'future'),
		zq(OTHERS, 'future'),
		{ ...zq(REVEAL_DAY, 'future'), answer_phase: 'after_reveal' as const, zone: null }
	].map((x, i) => ({ ...x, position: i + 1 }));
	const api = await installApi(page, {
		nickname: MY_NAME,
		others: [OTHER_NAME, '눈오리'],
		revealAt: REVEAL_AT,
		clock: () => new Date(BEFORE_REVEAL_NOW),
		questions,
		contributeDeadline: o.contributeDeadline ?? null,
		closed: o.closed ?? false
	});
	const find = (text: string): ZonedQuestion => {
		const x = api.questions.find((y) => y.text === text);
		if (!x) throw new Error(`질문이 없다: ${text}`);
		return x;
	};
	api.contributed.set(find(MINE).id, { nickname: MY_NAME, byMe: true, answered: false });
	api.contributed.set(find(MINE_LOCKED).id, { nickname: MY_NAME, byMe: true, answered: true });
	api.contributed.set(find(OTHERS).id, { nickname: OTHER_NAME, byMe: false, answered: false });
	if (o.participant ?? true) seedMine(api, find(OWNER_PAST), '눈 오는 날의 붕어빵');
	return { api, find };
}

// ----- 질문 시트 -----
export const contributeButton = (p: Page) =>
	questionSheet(p).getByRole('button', { name: '질문 추가하기', exact: true });

export async function openQuestionSheet(page: Page): Promise<void> {
	await openYard(page);
	await openSheet(page);
	await expect(questionSheet(page).getByText(OWNER_FUTURE, { exact: true })).toBeVisible();
}

// ----- 질문 목록(참여자 보기) -----
export const listHeading = (p: Page) => p.getByRole('heading', { name: '질문 목록', exact: true });
export const backToSheet = (p: Page) => p.getByRole('button', { name: '질문 시트로 돌아가기', exact: true });

/** 제목·←·세 구역을 함께 품은 가장 안쪽 상자. 뒤에 남은 질문 시트의 같은 글과 가른다 */
export const list = (p: Page) =>
	p
		.locator('main, dialog, [role="dialog"], section, div')
		.filter({ has: listHeading(p) })
		.filter({ has: backToSheet(p) })
		.filter({ hasText: '다가올 날' })
		.last();

/** 질문 목록을 연다(질문 시트의 "질문 추가하기") */
export async function openList(page: Page): Promise<void> {
	await openQuestionSheet(page);
	await contributeButton(page).click();
	await expect(listHeading(page)).toBeVisible();
	await expect(rowText(page, OWNER_FUTURE)).toBeVisible();
}

export const rowText = (p: Page, text: string) => list(p).getByText(text, { exact: true });
/** 닫힌 내 줄: "{질문 글}, 열기" 단추(flows 10 "밀기의 대안") */
export const myRow = (p: Page, text: string) =>
	list(p).getByRole('button', { name: `${text}, 열기`, exact: true });
/** 이 질문 글이 이름에 든 단추(어떤 꼴이든) */
export const anyRowButton = (p: Page, text: string) =>
	list(p).getByRole('button', { name: new RegExp(escapeRe(text)) });
/** 구역마다 끝의 "질문 추가하기" 줄. 차례는 지난날·오늘·다가올 날 */
export const addRows = (p: Page) => list(p).getByRole('button', { name: /질문 추가하기/ });
export const ZONE_ORDER = { past: 0, present: 1, future: 2 } as const;
/** 열린 칸(더하기 칸 또는 열린 줄의 글 칸). 한 화면에 하나다 */
export const field = (p: Page) => list(p).getByRole('textbox');
export const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
export const alertIn = (scope: Locator) => scope.getByRole('alert').filter({ hasText: /\S/ });
export const sheetNamed = (p: Page, name: string) =>
	p.getByRole('dialog', { name }).or(p.getByRole('alertdialog', { name }));

export async function openAdd(page: Page, zone: Zone): Promise<void> {
	await addRows(page).nth(ZONE_ORDER[zone]).click();
	await expect(field(page)).toBeVisible();
}

export const POST = 'POST /invites/{code}/questions';
export const PATCH = 'PATCH /invites/{code}/questions/{qid}';
export const DELETE = 'DELETE /invites/{code}/questions/{qid}';
export const SUMMARY = 'GET /invites/{code}/summary';
/** 질문을 바꾸는 요청 모두 */
export const questionWrites = (api: FakeApi) =>
	api.calls.filter((c) => c.method !== 'GET' && /\/questions(\/|$)/.test(c.path));

/** 손가락으로 줄을 옆으로 민다(Chromium CDP 터치). dx는 줄 폭에 대한 비율. holdMs는 길게 누름 */
export async function touch(page: Page, target: Locator, o: { dx?: number; holdMs?: number }): Promise<void> {
	await target.scrollIntoViewIfNeeded();
	const b = await target.boundingBox();
	if (!b) throw new Error('민 줄의 상자가 없다');
	const width = page.viewportSize()?.width ?? b.width;
	const y = b.y + b.height / 2;
	const x = b.x + b.width * 0.8;
	const end = Math.max(2, x + (o.dx ?? 0) * width);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
	// 길게 누름은 몸짓 자체다(화면을 기다리는 것이 아니다)
	if (o.holdMs) await page.waitForTimeout(o.holdMs);
	if (o.dx) {
		for (let i = 1; i <= 12; i += 1) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchMove',
				touchPoints: [{ x: x + ((end - x) * i) / 12, y }]
			});
		}
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await cdp.detach();
}

/** 같은 자리를 잇달아 두 번 누른다. 첫 누름에 단추가 사라져도 둘째 누름은 그 자리로 간다 */
export async function pressTwice(page: Page, target: Locator, how: 'tap' | 'mouse'): Promise<void> {
	await target.scrollIntoViewIfNeeded();
	const b = await target.boundingBox();
	if (!b) throw new Error('누를 단추의 상자가 없다');
	const x = b.x + b.width / 2;
	const y = b.y + b.height / 2;
	if (how === 'mouse') {
		await page.mouse.dblclick(x, y);
		return;
	}
	await page.touchscreen.tap(x, y);
	await page.touchscreen.tap(x, y);
}

/** 화면에 쓰지 않는 말(대표 12-24, 문구 문서 "낱말"). 문서와 계약의 일 이름 "질문 보태기"는 그대로다 */
export async function expectNoOldWording(page: Page, where: string): Promise<void> {
	expect(await allTextAndLabels(page), where).not.toMatch(/보태기|보탠|보탤|보탰/);
}

export async function expectNoSideScroll(page: Page): Promise<void> {
	const over = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(over, '가로로 넘치는 폭(px)').toBeLessThanOrEqual(0);
}
