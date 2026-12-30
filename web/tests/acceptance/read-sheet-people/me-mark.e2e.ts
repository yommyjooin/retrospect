// 닉네임 옆 내 표시 "(나)"(이슈 #459): 대표 원문(12-16) ""나"를 (나) 로 바꿔줘.", ❓Q7-459b 추천 B(닉네임 옆 표시 모두).
// 명세: docs/design/flows/07-after-reveal.md 읽기 시트 "내 표시 (나)"(자리: 읽기 시트 답 카드, [함께한 사람] 내 줄, 질문별 넘겨보기 카드의
// 닉네임 줄, 사람별 넘겨보기 머리. 같은 규칙을 공개 전 질문 시트 [함께한 사람]과 시즌 관리 "함께한 사람 보기"에도), 02-yard-before.md 질문 시트 표
// [함께한 사람], 10-season-manage.md "함께한 사람 보기", 문구 docs/content/read-sheet-459-460-copy.md 6절("털실(나)", 사이 빈칸 없음).
// 장면의 "나"(얼굴 장식 아래, 눈길 위)는 그대로다: ../flow-03-reveal/seats.e2e.ts가 정확히 "나"인 표를 본다(바꾸지 않음).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ME, installApi as installAfterApi, q, standardSeeds } from '../flow-03/fake-api';
import { answerCard, myCards, openReadSheet, openYard, readSheet, unfold } from '../flow-03/helpers';
import { flipScreen, nextAnswer, openPersonFlipFromSheet, openQuestionFlip, expectAt } from '../flow-03-flip/helpers';
import { installApi as installBeforeApi } from '../flow-02/fake-api';
import {
	openSheet as openQuestionSheet,
	openYard as openYardBefore,
	peopleTab as beforePeopleTab,
	questionSheet
} from '../flow-02/helpers';
import { installApi as installManageApi, OWNER_NICKNAME } from '../flow-04/fake-api';
import { ME_MARK, exactPersonRow, toPeopleTab } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** "{닉네임}(나)": 닉네임 바로 뒤. 두 요소로 나눠 그려 줄바꿈·빈칸이 끼어도 된다 */
const withMark = (nickname: string) => new RegExp(`${nickname}\\s*\\(나\\)`);

/** 보이는 글에서 "(나)"가 나온 횟수 */
async function markCount(scope: Locator): Promise<number> {
	return ((await scope.innerText()).match(/\(나\)/g) ?? []).length;
}

/** 정확히 "나"인 보이는 글 요소(앞 판의 따로 선 "나" 표) */
const bareMe = (scope: Locator | Page) => scope.getByText('나', { exact: true }).filter({ visible: true });

test.describe('read sheet after reveal (07 내 표시)', () => {
	test('my_answer_card_shows_my_nickname_with_the_me_mark', async ({ page }) => {
		await installAfterApi(page);
		await openYard(page);
		await openReadSheet(page);
		await unfold(page, q(0));
		// #714: 내 카드는 넘겨 읽기 카드가 아니라 내 답을 여는 단추다. 접근 이름은 ../my-answer/card-opens-read.e2e.ts가 본다(#870. 앞 판: ^털실(나), )
		const mine = myCards(page);
		await expect(mine).toHaveCount(1);
		await expect(mine).toContainText(withMark(ME));
		await expect(bareMe(readSheet(page)), '따로 선 "나" 표 없음').toHaveCount(0);
	});

	test('only_my_answer_card_carries_the_me_mark', async ({ page }) => {
		await installAfterApi(page);
		await openYard(page);
		await openReadSheet(page);
		await unfold(page, q(0));
		await expect(answerCard(page, '가람')).toBeVisible();
		for (const other of ['가람', '눈오리', '하늘']) await expect(answerCard(page, other)).not.toContainText(ME_MARK);
		expect(await markCount(readSheet(page)), '"(나)"는 내 카드에 한 번').toBe(1);
	});

	test('my_row_in_the_people_tab_shows_my_nickname_with_the_me_mark', async ({ page }) => {
		await installAfterApi(page);
		await openYard(page);
		await openReadSheet(page);
		await toPeopleTab(page);
		const mine = exactPersonRow(page, ME, true);
		await expect(mine).toBeVisible();
		await expect(mine).toContainText(withMark(ME));
		expect(await markCount(readSheet(page)), '"(나)"는 내 줄에 한 번').toBe(1);
		await expect(bareMe(readSheet(page)), '따로 선 "나" 표 없음').toHaveCount(0);
	});
});

test.describe('flips (07 내 표시: 질문별 카드 닉네임 줄, 사람별 머리)', () => {
	test('question_flip_card_shows_my_nickname_with_the_me_mark_and_others_without', async ({ page }) => {
		await installAfterApi(page);
		await openQuestionFlip(page, q(0), ME);
		await expectAt(page, ME, q(0));
		await expect(flipScreen(page)).toContainText(withMark(ME));
		await expect(bareMe(flipScreen(page))).toHaveCount(0);
		await nextAnswer(page).click();
		await expectAt(page, '가람', q(0));
		await expect(flipScreen(page).getByText(/가람\s*\(나\)/)).toHaveCount(0);
	});

	test('my_person_flip_head_shows_my_nickname_with_the_me_mark', async ({ page }) => {
		await installAfterApi(page, { seeds: standardSeeds() });
		await openPersonFlipFromSheet(page, ME);
		await expectAt(page, ME, q(0));
		await expect(flipScreen(page)).toContainText(withMark(ME));
		await expect(bareMe(flipScreen(page))).toHaveCount(0);
	});

	test('another_persons_flip_head_has_no_me_mark', async ({ page }) => {
		await installAfterApi(page);
		await openPersonFlipFromSheet(page, '가람');
		await expectAt(page, '가람', q(0));
		await expect(flipScreen(page)).not.toContainText(ME_MARK);
	});
});

test.describe('question sheet before reveal (02 질문 시트 [함께한 사람], Q7-459b B)', () => {
	test('my_row_in_the_before_reveal_people_tab_shows_the_me_mark', async ({ page }) => {
		await installBeforeApi(page, {
			mine: [{ question: 0, body: '뜨개질하다 웃었다' }],
			others: ['몽글', '하늘', '가람']
		});
		await openYardBefore(page);
		await openQuestionSheet(page);
		await beforePeopleTab(page).click();
		const rows = questionSheet(page).getByRole('listitem');
		await expect(rows).toHaveCount(4);
		const mine = rows.filter({ hasText: ME });
		await expect(mine).toContainText(withMark(ME));
		for (const other of ['몽글', '하늘', '가람']) await expect(rows.filter({ hasText: other })).not.toContainText(ME_MARK);
		expect(await markCount(questionSheet(page))).toBe(1);
		await expect(bareMe(questionSheet(page)), '따로 선 "나" 표 없음').toHaveCount(0);
	});
});

test.describe('season manage people (10 함께한 사람 보기, Q7-459b B)', () => {
	test('manage_people_list_shows_the_me_mark_next_to_my_nickname_only', async ({ page }) => {
		const api = await installManageApi(page, { loggedIn: true, seasons: [{ others: ['눈오리', '귤껍질', '가랑비'] }] });
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		const people = page.getByRole('list').filter({ hasText: '귤껍질' });
		const items = people.getByRole('listitem');
		await expect(items).toHaveCount(4);
		await expect(items.first()).toContainText(withMark(OWNER_NICKNAME));
		for (const other of ['눈오리', '귤껍질', '가랑비']) {
			await expect(items.filter({ hasText: other })).not.toContainText(ME_MARK);
		}
		expect(await markCount(people)).toBe(1);
	});
});
