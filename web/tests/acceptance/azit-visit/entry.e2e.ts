// 남의 아지트로 들어가는 길 ①(#501): 공개 후 마당 읽기 시트 [함께한 사람]에서 다른 사람 이름(닉네임·아이콘)을 누르면 `/azit/{닉네임}`.
// 내 이름은 누르는 길이 없다(PM 범위 6: 그대로). 공개 전 질문 시트 [함께한 사람]에는 이 길이 없다.
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 들어가는 길 표 ①, 주소, 07-after-reveal.md "[함께한 사람] 칸"(#460 사람 줄 펼침은 그대로).
// 가짜 API는 흐름 03 ①(../flow-03/fake-api.ts, 시계 NOW 12-26 낮, 공개 12-25 19:00)과 흐름 02(공개 전)의 것을 쓴다(read-sheet-people와 같은 방식).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ME, installApi as installAfterApi, standardSeeds } from '../flow-03/fake-api';
import { openReadSheet, openYard, peopleTab, personRow, personRows, readSheet } from '../flow-03/helpers';
import { installApi as installBeforeApi } from '../flow-02/fake-api';
import {
	openSheet as openQuestionSheet,
	openYard as openYardBefore,
	peopleTab as beforePeopleTab,
	questionSheet
} from '../flow-02/helpers';
import { decodedPath, escapeRe } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/**
 * [함께한 사람] 칸에서 그 사람의 아지트로 가는 링크: role=link, 접근 가능한 이름에 닉네임이 든다(README "구현이 맞춰야 할 공개 이름").
 * 사람 줄 펼침 버튼("{닉네임}, 답 목록", #460)과는 다른 요소다.
 */
const azitLink = (scope: Locator, nickname: string) =>
	scope.getByRole('link', { name: new RegExp(escapeRe(nickname)) });

async function openPeople(page: Page): Promise<void> {
	await openYard(page);
	await openReadSheet(page);
	await peopleTab(page).click();
	await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'true');
	await expect(personRows(page).first()).toBeVisible();
}

test.describe('read sheet people after reveal', () => {
	test('tapping_another_persons_name_in_the_people_tab_opens_their_azit', async ({ page }) => {
		await installAfterApi(page);
		await openPeople(page);
		const link = azitLink(readSheet(page), '가람');
		await expect(link).toBeVisible();
		await link.click();
		await expect.poll(() => decodedPath(page)).toBe('/azit/가람');
	});

	test('every_other_person_in_the_people_tab_has_an_azit_link', async ({ page }) => {
		await installAfterApi(page);
		await openPeople(page);
		for (const other of ['하늘', '가람', '눈오리']) {
			await expect(azitLink(readSheet(page), other), other).toHaveCount(1);
		}
	});

	test('my_own_row_has_the_same_link_to_my_own_azit', async ({ page }) => {
		// #714 acceptance-change: 앞 판 my_own_row_has_no_azit_link. 11 "얼굴 누르기 → 아지트" 자리 표 8: 내 줄에도 같은 링크 → `/azit`
		// (내 닉네임 주소 `/azit/{내 닉네임}`가 아니다)
		await installAfterApi(page);
		await openPeople(page);
		await expect(personRow(page, ME)).toBeVisible();
		await expect(readSheet(page).locator(`a[href*="/azit/${encodeURIComponent(ME)}"]`)).toHaveCount(0);
		await expect(readSheet(page).locator(`a[href*="/azit/${ME}"]`)).toHaveCount(0);
		await expect
			.poll(() =>
				readSheet(page)
					.locator('a[href]')
					.evaluateAll((els) =>
						els.filter((a) => new URL((a as HTMLAnchorElement).href).pathname.replace(/\/$/, '') === '/azit').length
					)
			)
			.toBe(1);
	});

	test('person_row_still_unfolds_their_answer_list_beside_the_azit_link', async ({ page }) => {
		await installAfterApi(page);
		await openPeople(page);
		const row = personRow(page, '가람');
		await row.click();
		await expect(row).toHaveAttribute('aria-expanded', 'true');
		// 펼침 버튼을 눌러도 아지트로 가지 않는다
		expect(decodedPath(page)).toMatch(/^\/i\//);
	});

	test('nickname_with_a_space_opens_the_azit_address_with_that_nickname', async ({ page }) => {
		const spaced = '포근한 털모자';
		await installAfterApi(page, {
			seeds: [...standardSeeds(), { by: spaced, q: 0, body: '포근한 털모자가 남긴 답', at: '2026-12-08T01:00:00Z' }]
		});
		await openPeople(page);
		await azitLink(readSheet(page), spaced).click();
		await expect.poll(() => decodedPath(page)).toBe(`/azit/${spaced}`);
	});

	test('device_back_from_the_azit_returns_to_the_yard', async ({ page }) => {
		await installAfterApi(page);
		await openPeople(page);
		const yardPath = decodedPath(page);
		await azitLink(readSheet(page), '가람').click();
		await expect.poll(() => decodedPath(page)).toBe('/azit/가람');
		await page.goBack();
		await expect.poll(() => decodedPath(page)).toBe(yardPath);
	});
});

test.describe('question sheet people before reveal', () => {
	test('before_reveal_people_tab_has_no_azit_link', async ({ page }) => {
		await installBeforeApi(page, {
			mine: [{ question: 0, body: '뜨개질하다 웃었다' }],
			others: ['몽글', '하늘', '가람']
		});
		await openYardBefore(page);
		await openQuestionSheet(page);
		await beforePeopleTab(page).click();
		const rows = questionSheet(page).getByRole('listitem');
		await expect(rows.first()).toBeVisible();
		await expect(questionSheet(page).locator('a[href*="/azit"]')).toHaveCount(0);
		for (const other of ['몽글', '하늘', '가람']) {
			await expect(azitLink(questionSheet(page), other), other).toHaveCount(0);
		}
		// 이름을 눌러도 아지트로 가지 않는다
		await rows.filter({ hasText: '가람' }).first().click();
		await page.waitForTimeout(300);
		expect(decodedPath(page)).not.toMatch(/^\/azit/);
	});
});
