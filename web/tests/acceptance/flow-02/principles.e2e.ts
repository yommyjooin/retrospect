// 흐름 02 원칙: 공개 전 남의 답 본문·개수가 화면·aria-label 어디에도 없다. 점수·진행 막대·남은 개수가 없다.
// 새 화면(고치기·나만 보기 시트·나만 보는 답 글쓰기·[함께한 사람] 남긴 뒤·불러오지 못함)도 48×48px·13px·자리표시자 없음.
// 명세: AGENTS.md 원칙, design/current/flow-02-before.md "원칙 점검", docs/design/flows.md 2절 "없는 것"·"서버", 3절 "서버",
// web-client-rules.md 1-1(계약을 어긴 응답도 그리지 않는다), web-client-ui.md 5절.
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { installApi, newId, otherIcon, q, type AnswerItem } from './fake-api';
import {
	allTextAndLabels,
	myAnswerRow,
	editRow,
	openSheet,
	openYard,
	paper,
	peopleTab,
	placeholderCount,
	privateRow,
	privateSheet,
	questionSheet,
	toPrivateLink,
	toast,
	wholeDom
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 계약을 어긴 서버가 준 공개 전 남의 답(본문에 표식). 웹은 들어와도 그리지 않는다 */
function leaked(marker: string): AnswerItem[] {
	return [0, 1].map((i) => ({
		id: newId(),
		question_id: q(i).id,
		author_nickname: '눈오리',
		author_icon: otherIcon(0),
		created_at: new Date(Date.now() - (60 - i) * 60_000).toISOString(),
		body: `${marker}-${i}`,
		is_mine: false,
		is_private: false
	}));
}

/** 개수·진행 표시 꼴: n/m, n개, n%, 남은 */
const COUNT_LIKE = [/\d+\s*\/\s*\d+/, /\d+\s*(개|건|%)/, /남은\s*\d|\d+\s*(개|번)?\s*남/];

async function expectNoCounts(page: Page, where: string): Promise<void> {
	const all = await allTextAndLabels(page);
	for (const re of COUNT_LIKE) expect(all, `${where}: ${re}`).not.toMatch(re);
	await expect(page.getByRole('progressbar'), where).toHaveCount(0);
	await expect(page.getByRole('meter'), where).toHaveCount(0);
}

test.describe('others answers and counts stay hidden before reveal', () => {
	test('others_answer_bodies_from_a_leaking_server_appear_on_no_flow_02_screen', async ({ page }) => {
		const marker = `LEAK-${newId()}`;
		// 질문 1의 보이는 답: 질문 0의 답이 마지막 보이는 답이 아니라 나만 보기가 된다(12-15 #420)
		await installApi(page, {
			mine: [
				{ question: 0, body: '내 답' },
				{ question: 1, body: '둘째 답' }
			],
			others: ['눈오리', '몽글'],
			contractBreakingOthers: leaked(marker)
		});
		await openYard(page);
		expect(await wholeDom(page), '마당').not.toContain(marker);
		await openSheet(page);
		expect(await wholeDom(page), '질문 시트').not.toContain(marker);
		await peopleTab(page).click();
		expect(await wholeDom(page), '함께한 사람').not.toContain(marker);
		await questionSheet(page).getByRole('tab', { name: '질문', exact: true }).click();
		await editRow(page, (p) => myAnswerRow(p, q(0)));
		expect(await wholeDom(page), '고치기 글쓰기').not.toContain(marker);
		await expect(paper(page)).toHaveValue('내 답');
		await toPrivateLink(page).click();
		await expect(privateSheet(page)).toBeVisible();
		expect(await wholeDom(page), '나만 보기 시트').not.toContain(marker);
		await privateSheet(page).getByRole('button', { name: '나만 보기', exact: true }).click();
		await expect(toast(page, '이제 나만 봐요')).toBeVisible();
		expect(await wholeDom(page), '나만 보기 뒤 질문 시트').not.toContain(marker);
		await editRow(page, (p) => privateRow(p, q(0)));
		expect(await wholeDom(page), '나만 보는 답 글쓰기').not.toContain(marker);
	});

	test('a_question_answered_only_by_others_still_offers_write_not_my_answer', async ({ page }) => {
		// 남이 어느 질문에 답했는지도 내려주지 않는다(flows 2 "서버"). 새는 행이 와도 그 질문은 "쓰기"다.
		await installApi(page, {
			mine: [{ question: 2, body: '내 답' }],
			others: ['눈오리'],
			contractBreakingOthers: leaked(`LEAK-${newId()}`)
		});
		await openYard(page);
		await openSheet(page);
		await expect(
			questionSheet(page).getByRole('button', {
				name: `${q(0).text}, 쓰기`,
				exact: true
			})
		).toBeVisible();
		await expect(myAnswerRow(page, q(0))).toHaveCount(0);
	});

	test('no_count_progress_or_remaining_number_on_yard_sheet_people_and_writers', async ({ page }) => {
		// 함께한 사람 13명(나 + 12명), 내 답 2개(하나는 나만 보는 답), 질문 3개
		const others = [
			'가랑비',
			'눈오리',
			'몽글',
			'별사탕',
			'솔방울',
			'유자차',
			'귤',
			'호떡',
			'양말',
			'눈송이',
			'별빛',
			'가람'
		];
		await installApi(page, {
			mine: [
				{ question: 0, body: '첫 답' },
				{ question: 1, body: '둘째 답', is_private: true }
			],
			others,
			hasNewAnswers: true
		});
		await openYard(page);
		await expectNoCounts(page, '마당');
		expect(await page.evaluate(() => document.body.innerText), '마당 인원수').not.toMatch(/\b13\b/);
		await openSheet(page);
		await expect(myAnswerRow(page, q(0))).toBeVisible();
		await expectNoCounts(page, '질문 시트');
		await peopleTab(page).click();
		await expect(questionSheet(page).getByRole('listitem').first()).toBeVisible();
		await expectNoCounts(page, '함께한 사람');
		expect(await questionSheet(page).innerText(), '함께한 사람 인원수').not.toMatch(/\b13\b|썼어요/);
		await questionSheet(page).getByRole('tab', { name: '질문', exact: true }).click();
		await editRow(page, (p) => privateRow(p, q(1)));
		await expectNoCounts(page, '나만 보는 답 글쓰기');
	});
});

async function check(page: Page, screen: string): Promise<void> {
	await page.waitForTimeout(400);
	expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
	expect(await findSmallText(page), `${screen}: 13px 미만 글자·16px 미만 입력칸`).toEqual([]);
	expect(await placeholderCount(page), `${screen}: 자리표시자`).toBe(0);
}

test.describe('touch, text and placeholder rules', () => {
	test('flow_02_screens_meet_touch_text_and_no_placeholder_rules', async ({ page }) => {
		// 질문 2의 보이는 답: 질문 0의 답이 마지막 보이는 답이 아니라 확인 시트가 열린다(12-15 #420)
		await installApi(page, {
			mine: [
				{ question: 0, body: '첫 답' },
				{ question: 1, body: '둘째 답', is_private: true },
				{ question: 2, body: '셋째 답' }
			],
			others: ['몽글', '가람']
		});
		await openYard(page);
		await check(page, '마당(남긴 사람)');
		await openSheet(page);
		await check(page, '질문 시트(내 답·나만 보는 답)');
		await peopleTab(page).click();
		await expect(questionSheet(page).getByRole('listitem').first()).toBeVisible();
		await check(page, '함께한 사람(남긴 뒤)');
		await questionSheet(page).getByRole('tab', { name: '질문', exact: true }).click();
		await editRow(page, (p) => myAnswerRow(p, q(0)));
		await check(page, '고치기 글쓰기');
		await toPrivateLink(page).click();
		await expect(privateSheet(page)).toBeVisible();
		await check(page, '나만 보기 확인 시트');
		await privateSheet(page).getByRole('button', { name: '그대로 두기', exact: true }).click();
		await page.keyboard.press('Escape');
		await openYard(page);
		await editRow(page, (p) => privateRow(p, q(1)));
		await check(page, '나만 보는 답 글쓰기');
	});

	test('failed_question_tab_and_people_tab_before_leaving_meet_the_rules', async ({ page }) => {
		const api = await installApi(page, {
			mine: [{ question: 0, body: '첫 답' }]
		});
		api.on('GET /invites/{code}/answers', () => ({
			status: 500,
			body: { error: 'unavailable' }
		}));
		await openYard(page);
		await openSheet(page);
		await expect(
			questionSheet(page).getByText('질문을 불러오지 못했어요.', {
				exact: true
			})
		).toBeVisible();
		await check(page, '질문을 불러오지 못함');

		const fresh = await page.context().newPage();
		await installApi(fresh, { others: ['몽글'] });
		await openYard(fresh);
		await openSheet(fresh);
		await peopleTab(fresh).click();
		await expect(
			questionSheet(fresh).getByText('답을 하나 남기면 함께한 사람이 보여요.', {
				exact: true
			})
		).toBeVisible();
		await check(fresh, '함께한 사람(남기기 전)');
	});
});
