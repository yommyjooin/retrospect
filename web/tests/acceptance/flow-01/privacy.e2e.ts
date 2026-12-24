// 공개 전 남의 답과 사람 수가 화면·기기·콘솔·주소 어디에도 없다. 민감한 값(번호·인증번호·토큰·답 본문)이 새지 않는다.
// 명세: AGENTS.md 원칙, docs/design/flows.md 1-A·2절 "서버"·"없는 것", web-client-rules.md 1-1·1-2, web-client-auth.md 2-6.
// 계약(#93): 공개 전 답 목록은 내 답만, 시즌에는 개수 대신 people_count. 남의 행을 주는 서버는 계약 위반(contractBreakingOthers)으로만 흉내 낸다.
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { MANY_PEOPLE, QUESTIONS, SAVED_ICON, installApi, otherIcon, testIcon, type AnswerItem } from './fake-api';
import {
	PHONE_DIGITS,
	YARD_PATH,
	dumpDeviceStorage,
	faceOf,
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
	wholeDom,
	expectOnSheet,
	expectOnSheetThenBackToYard,
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 계약을 어긴 서버가 준, 함께한 사람 목록(participants)에 없는 사람의 공개 전 행(본문 null). 닉네임·얼굴이 공개 전에 그려지면 안 된다 */
const HIDDEN_NICK = `숨은별${randomUUID().slice(0, 4)}`;
/** 낭독 이름이 다른 사람(otherIcon·SAVED_ICON은 모자가 있다)과 겹치지 않는 얼굴 */
const HIDDEN_ICON = testIcon(77);

/** 숨은 사람의 닉네임·얼굴이 DOM에 없다. 얼굴은 낭독 이름(faceOf)으로 본다 */
async function expectNoHiddenPerson(page: Page, where: string): Promise<void> {
	expect(await wholeDom(page), `${where}: 숨은 사람 닉네임`).not.toContain(HIDDEN_NICK);
	await expect(faceOf(page, HIDDEN_ICON), `${where}: 숨은 사람 얼굴`).toHaveCount(0);
}

/** 계약을 어긴 서버(공개 전인데 남의 답 행과 본문을 줌). 웹은 들어와도 그리거나 남기지 않는다(web-client-rules.md 1-1).
 * #93 계약은 공개 전 남의 행을 주지 않는다. 본문이 null인 행(옛 계약 모양)도 넣어, 그 닉네임·얼굴을 그리지 않는지 본다. */
function leakedOthers(marker: string): AnswerItem[] {
	const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
	return [
		{
			id: randomUUID(),
			question_id: first().id,
			author_nickname: '눈오리',
			author_icon: otherIcon(0),
			created_at: ago(30),
			body: marker,
			is_mine: false
		},
		{
			id: randomUUID(),
			question_id: second().id,
			author_nickname: '솔방울',
			author_icon: otherIcon(2),
			created_at: ago(10),
			body: marker,
			is_mine: false
		},
		{
			id: randomUUID(),
			question_id: second().id,
			author_nickname: HIDDEN_NICK,
			author_icon: HIDDEN_ICON,
			created_at: ago(20),
			body: null,
			is_mine: false
		}
	];
}

function myAnswer(body: string): AnswerItem {
	return {
		id: randomUUID(),
		question_id: first().id,
		author_nickname: '지니',
		author_icon: SAVED_ICON,
		created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
		body,
		is_mine: true
	};
}

const notNumber = (n: number) => new RegExp(`(^|\\D)${n}(\\D|$)`);

test.describe('before reveal', () => {
	test('others_answer_body_is_not_in_dom_storage_or_console_before_reveal', async ({ page }) => {
		const marker = `LEAK-${randomUUID()}`;
		const api = await installApi(page, {
			loggedIn: true,
			nickname: '지니',
			participant: true,
			contractBreakingOthers: leakedOthers(marker),
			otherNicknames: ['눈오리', '몽글', '솔방울']
		});
		api.mine.push(myAnswer('내가 쓴 답'));
		const consoleLines: string[] = [];
		page.on('console', (m) => consoleLines.push(m.text()));

		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await page.waitForTimeout(500);
		expect(await wholeDom(page), '마당').not.toContain(marker);
		await expectNoHiddenPerson(page, '마당');
		await openSheet(page);
		await expect(myAnswerRow(page, first())).toBeVisible();
		await page.waitForTimeout(500);
		expect(await wholeDom(page), '질문 시트').not.toContain(marker);
		await expectNoHiddenPerson(page, '질문 시트');
		await questionSheet(page).getByRole('tab', { name: '함께한 사람', exact: true }).click();
		expect(await wholeDom(page), '함께한 사람').not.toContain(marker);
		await expectNoHiddenPerson(page, '함께한 사람');
		await questionSheet(page).getByRole('tab', { name: '질문', exact: true }).click();
		// 남이 답한 질문(둘째)도 나에게는 "쓰기"다. 쓰기를 열어도 남의 본문이 채워지지 않는다.
		await openWriter(page, second());
		await expect(paper(page)).toHaveValue('');
		expect(await wholeDom(page), '글쓰기').not.toContain(marker);
		await expectNoHiddenPerson(page, '글쓰기');
		expect(await dumpDeviceStorage(page)).not.toContain(marker);
		expect(await dumpDeviceStorage(page)).not.toContain(HIDDEN_NICK);
		expect(consoleLines.join('\n')).not.toContain(marker);
	});

	test('people_count_is_not_shown_as_a_number_to_a_participant', async ({ page }) => {
		// 함께한 사람 13명(나 + 12명). 화면에 인원수 숫자가 없다(flows 2 "없는 것").
		const others12 = [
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
			'털실'
		];
		const api = await installApi(page, {
			loggedIn: true,
			nickname: '지니',
			participant: true,
			otherNicknames: others12
		});
		api.mine.push(myAnswer('내 답'));
		const count = others12.length + 1;
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		expect(await visibleText(page), '마당').not.toMatch(notNumber(count));
		await openSheet(page);
		expect(await questionSheet(page).innerText(), '시트').not.toMatch(notNumber(count));
		await questionSheet(page).getByRole('tab', { name: '함께한 사람', exact: true }).click();
		const people = await questionSheet(page).innerText();
		expect(people).not.toMatch(notNumber(count));
		expect(people).not.toMatch(/썼어요|\d+\s*(개|명)/);
	});

	test('first_timer_yard_shows_no_people_count', async ({ page }) => {
		await installApi(page, { peopleCount: MANY_PEOPLE });
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await page.waitForTimeout(3_000);
		expect(await visibleText(page)).not.toMatch(notNumber(MANY_PEOPLE));
		await openSheet(page);
		expect(await questionSheet(page).innerText()).not.toMatch(notNumber(MANY_PEOPLE));
	});

	test('after_leaving_my_answer_others_bodies_are_still_absent', async ({ page }) => {
		const marker = `LEAK-${randomUUID()}`;
		const api = await installApi(page, {
			isNewUser: false,
			nickname: '지니',
			contractBreakingOthers: leakedOthers(marker),
			otherNicknames: ['눈오리', '몽글', '솔방울']
		});
		await page.goto(YARD_PATH);
		await openWriter(page, QUESTIONS[2] ?? first());
		await paper(page).pressSequentially('처음 남기는 답');
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(statusWith(page, /^남겼어요$/)).toBeVisible();
		// 12-24 #737 F4: 질문 시트에 머문다. 그 시트, 닫은 뒤 마당, 다시 연 시트를 차례로 본다
		await expectOnSheet(page);
		expect(await wholeDom(page), '남긴 뒤 머문 시트').not.toContain(marker);
		await expectNoHiddenPerson(page, '남긴 뒤 머문 시트');
		await expectOnSheetThenBackToYard(page);
		expect(await wholeDom(page), '남긴 뒤 마당').not.toContain(marker);
		await expectNoHiddenPerson(page, '남긴 뒤 마당');
		await openSheet(page);
		await page.waitForTimeout(500);
		expect(await wholeDom(page), '남긴 뒤 질문 시트').not.toContain(marker);
		await expectNoHiddenPerson(page, '남긴 뒤 질문 시트');
		expect(await dumpDeviceStorage(page)).not.toContain(marker);
		expect(await dumpDeviceStorage(page)).not.toContain(HIDDEN_NICK);
	});
});

test.describe('sensitive values', () => {
	test('phone_code_token_and_answer_body_never_appear_in_urls_console_or_storage_after_leaving', async ({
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
