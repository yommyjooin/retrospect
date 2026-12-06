// 공개 전 남의 답과 개수가 화면·기기·콘솔·주소 어디에도 없다. 민감한 값(번호·인증번호·토큰·답 본문)이 새지 않는다.
// 명세: AGENTS.md 원칙, docs/design/flows.md 1-A·2절 "서버"·"없는 것", web-client-rules.md 1-1·1-2, web-client-auth.md 2-6.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { ANSWER_COUNT, PER_QUESTION_COUNTS, QUESTIONS, installApi, testIcon, type AnswerItem } from './fake-api';
import {
	PHONE_DIGITS,
	YARD_PATH,
	dumpDeviceStorage,
	first,
	goToOtp,
	myAnswerRow,
	nicknameConfirm,
	nicknameField,
	openSheet,
	openWriter,
	paper,
	questionSheet,
	second,
	statusWith,
	tree,
	typeOtp,
	visibleText,
	wholeDom
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

function others(marker: string): AnswerItem[] {
	const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
	return [
		{
			id: randomUUID(),
			question_id: first().id,
			author_nickname: '눈오리',
			author_icon: testIcon(601),
			created_at: ago(30),
			body: null,
			is_mine: false
		},
		{
			id: randomUUID(),
			question_id: second().id,
			author_nickname: '몽글',
			author_icon: testIcon(602),
			created_at: ago(20),
			body: null,
			is_mine: false
		},
		// 계약을 어긴 서버(공개 전인데 남의 본문을 줌). 웹은 들어와도 그리거나 남기지 않는다(web-client-rules.md 1-1).
		{
			id: randomUUID(),
			question_id: second().id,
			author_nickname: '솔방울',
			author_icon: testIcon(603),
			created_at: ago(10),
			body: marker,
			is_mine: false
		}
	];
}

test.describe('before reveal', () => {
	test('others_answer_body_is_not_in_dom_storage_or_console_before_reveal', async ({ page }) => {
		const marker = `LEAK-${randomUUID()}`;
		const api = await installApi(page, {
			loggedIn: true,
			nickname: '지니',
			participant: true,
			othersAnswers: others(marker),
			otherNicknames: ['눈오리', '몽글', '솔방울']
		});
		api.mine.push({
			id: randomUUID(),
			question_id: first().id,
			author_nickname: '지니',
			author_icon: testIcon(604),
			created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
			body: '내가 쓴 답',
			is_mine: true
		});
		const consoleLines: string[] = [];
		page.on('console', (m) => consoleLines.push(m.text()));

		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await page.waitForTimeout(500);
		expect(await wholeDom(page), '마당').not.toContain(marker);
		await openSheet(page);
		await expect(myAnswerRow(page, first())).toBeVisible();
		await page.waitForTimeout(500);
		expect(await wholeDom(page), '질문 시트').not.toContain(marker);
		await questionSheet(page).getByRole('tab', { name: '함께한 사람', exact: true }).click();
		expect(await wholeDom(page), '함께한 사람').not.toContain(marker);
		await questionSheet(page).getByRole('tab', { name: '질문', exact: true }).click();
		// 남이 답한 질문(둘째)도 나에게는 "쓰기"다. 쓰기를 열어도 남의 본문이 채워지지 않는다.
		await openWriter(page, second());
		await expect(paper(page)).toHaveValue('');
		expect(await wholeDom(page), '글쓰기').not.toContain(marker);
		expect(await dumpDeviceStorage(page)).not.toContain(marker);
		expect(consoleLines.join('\n')).not.toContain(marker);
	});

	test('answer_counts_from_the_server_are_not_shown_before_reveal', async ({ page }) => {
		const api = await installApi(page, {
			loggedIn: true,
			nickname: '지니',
			participant: true,
			othersAnswers: others('본문'),
			otherNicknames: ['눈오리', '몽글']
		});
		api.mine.push({
			id: randomUUID(),
			question_id: first().id,
			author_nickname: '지니',
			author_icon: testIcon(605),
			created_at: new Date().toISOString(),
			body: '내 답',
			is_mine: true
		});
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		const numbers = [
			ANSWER_COUNT,
			...PER_QUESTION_COUNTS.filter((n) => n > 0),
			PER_QUESTION_COUNTS[0] + 1
		].map(String);
		for (const n of numbers)
			expect(await visibleText(page), `마당에 ${n}`).not.toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
		await openSheet(page);
		const sheet = await questionSheet(page).innerText();
		for (const n of numbers) expect(sheet, `시트에 ${n}`).not.toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
		// 함께한 사람 칸에도 답·답 개수가 없다
		await questionSheet(page).getByRole('tab', { name: '함께한 사람', exact: true }).click();
		const people = await questionSheet(page).innerText();
		for (const n of numbers) expect(people).not.toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
		expect(people).not.toMatch(/썼어요|\d+\s*개/);
	});

	test('first_timer_yard_shows_no_answer_count', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await page.waitForTimeout(3_000);
		expect(await visibleText(page)).not.toMatch(new RegExp(`(^|\\D)${ANSWER_COUNT}(\\D|$)`));
		await openSheet(page);
		expect(await questionSheet(page).innerText()).not.toMatch(new RegExp(`(^|\\D)${ANSWER_COUNT}(\\D|$)`));
	});

	test('after_hanging_my_answer_others_bodies_are_still_absent', async ({ page }) => {
		const marker = `LEAK-${randomUUID()}`;
		const api = await installApi(page, {
			isNewUser: false,
			nickname: '지니',
			othersAnswers: others(marker),
			otherNicknames: ['눈오리', '몽글', '솔방울']
		});
		await page.goto(YARD_PATH);
		await openWriter(page, QUESTIONS[2] ?? first());
		await paper(page).pressSequentially('처음 남기는 답');
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(statusWith(page, /^남겼어요$/)).toBeVisible();
		expect(await wholeDom(page), '남긴 뒤 마당').not.toContain(marker);
		await openSheet(page);
		await page.waitForTimeout(500);
		expect(await wholeDom(page), '남긴 뒤 질문 시트').not.toContain(marker);
		expect(await dumpDeviceStorage(page)).not.toContain(marker);
	});
});

test.describe('sensitive values', () => {
	test('phone_code_token_and_answer_body_never_appear_in_urls_console_or_storage_after_hanging', async ({
		page
	}) => {
		const api = await installApi(page, { isNewUser: true, otp: '480263' });
		const urls: string[] = [];
		const consoleLines: string[] = [];
		page.on('request', (r) => urls.push(r.url()));
		page.on('framenavigated', (f) => urls.push(f.url()));
		page.on('console', (m) => consoleLines.push(m.text()));
		const body = `표식-${randomUUID().slice(0, 8)}`;

		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(body);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, /^남겼어요$/)).toBeVisible();

		const secrets = [PHONE_DIGITS, '010-1234-5678', '1234-5678', api.otp, api.token, body];
		const allUrls = [...urls, page.url()].join('\n');
		const storage = await dumpDeviceStorage(page);
		for (const s of secrets) {
			expect(allUrls, `주소에 ${s}`).not.toContain(s);
			expect(allUrls, `주소에 ${s}(인코딩)`).not.toContain(encodeURIComponent(s));
			expect(consoleLines.join('\n'), `콘솔에 ${s}`).not.toContain(s);
			// 남기고 나면 쓰던 글도 지워져 기기에 아무것도 남지 않는다
			expect(storage, `기기 저장소에 ${s}`).not.toContain(s);
		}
	});

	test('my_phone_number_is_not_shown_in_full_on_the_code_step', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially('답');
		await goToOtp(page);
		const text = await visibleText(page);
		expect(text).not.toContain('010-1234-5678');
		expect(text).not.toContain(PHONE_DIGITS);
	});
});
