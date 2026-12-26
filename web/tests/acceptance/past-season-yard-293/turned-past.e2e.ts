// 쓰거나 고치는 사이 지난 시즌이 됨(#293): 서버가 409 season_past로 거절한다.
// 명세: docs/design/flows/09-past-season.md "전환 순간의 경계", 03-answer.md 906줄, 문구 3-A·3-C.
import { expect, test, type Page } from '@playwright/test';
import { BODY, ME, SEEN_AT, q, seedsWithoutMe, standardSeeds } from '../flow-03/fake-api';
import {
	UNSURE_LEAVE,
	leaveButton,
	myCardWith,
	openMyCardEditor,
	openReadSheet,
	openWriteLine,
	openYard,
	outsiderTree,
	paper,
	readSheet,
	replaceText,
	saveButton,
	toast,
	unfold,
	writeChip,
	writeLines
} from '../flow-03/helpers';
import { changeMyBodyElsewhere, deviceDraftHas, expectReadOnlyWriter, patchBodies } from '../closed-season/helpers';
import { leaveWithName, nicknameField, phoneLoginInSheet } from '../read-sheet-login/helpers';
import {
	LEAVE,
	MEMBER_WITH_PRIVATE,
	NEW_ACCOUNT,
	OUTSIDER,
	PAST_ON_EDIT,
	PAST_ON_LEAVE,
	PAST_READ_ONLY,
	YARD_PATH,
	countNotices,
	expectEndedCard,
	expectFocusSomewhere,
	expectPastYard,
	installYard,
	mine,
	runTimers,
	setSeason,
	shareAgain
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const DRAFT = '첼로를 배우며 겨울을 보내고 싶다';
const kept = (page: Page) => expect.poll(() => deviceDraftHas(page, DRAFT), { message: '쓰던 글은 기기에' }).toBe(true);

test.describe('leaving a new answer', () => {
	for (const closed of [false, true]) {
		test(`refused_new_answer_closes_the_writer_says_one_sentence_and_the_yard_becomes_past${closed ? '_in_a_closed_season' : ''}`, async ({
			page
		}) => {
			const said = await countNotices(page, PAST_ON_LEAVE);
			const api = await installYard(page, { stage: 'revealed' });
			await openYard(page);
			await openReadSheet(page);
			await openWriteLine(page, q(2));
			await replaceText(page, DRAFT);
			await kept(page);
			setSeason(api, { stage: 'past', closed });
			await leaveButton(page).click();
			await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
			await expect(toast(page, PAST_ON_LEAVE).getByRole('link')).toHaveCount(0);
			await expect(toast(page, PAST_ON_LEAVE).getByRole('button')).toHaveCount(0);
			await expect(paper(page)).toHaveCount(0);
			await expectPastYard(page);
			await kept(page);
			await runTimers(page);
			expect(said(), '한 번만 말한다').toBe(1);
			expect(api.callsTo(LEAVE), '다시 보내지 않는다').toHaveLength(1);
			expect(mine(api, q(2))).toBeUndefined();
			if (!(await readSheet(page).isVisible())) await openReadSheet(page);
			await unfold(page, q(2));
			await expect(writeLines(page)).toHaveCount(0);
			// 다시 들어와도 보내지 않는다
			await openYard(page);
			await expectPastYard(page);
			await runTimers(page);
			expect(api.callsTo(LEAVE)).toHaveLength(1);
			await kept(page);
		});
	}

	test('an_answer_saved_before_the_reply_was_lost_is_shown_after_the_refusal', async ({ page }) => {
		const api = await installYard(page, { stage: 'revealed' });
		const usual = api.overrides.get(LEAVE);
		api.on(LEAVE, (c, a) => {
			const saved = a.defaultReply(c);
			expect(saved.status).toBe(201);
			return { status: 0, abort: true };
		});
		await openYard(page);
		await openReadSheet(page);
		await openWriteLine(page, q(2));
		await replaceText(page, DRAFT);
		await leaveButton(page).click();
		// 12-26 #454 W-454f acceptance-change: 응답을 받지 못했다. 앞 판은 5xx와 같은 문장
		await expect(page.getByText(UNSURE_LEAVE).first()).toBeVisible();
		if (usual) api.on(LEAVE, usual);
		setSeason(api, { stage: 'past' });
		await leaveButton(page).click();
		await expect.poll(() => api.callsTo(LEAVE).length).toBe(2);
		await expect(paper(page)).toHaveCount(0);
		await expectPastYard(page);
		if (!(await readSheet(page).isVisible())) await openReadSheet(page);
		await unfold(page, q(2));
		await expect(myCardWith(page, DRAFT)).toBeVisible();
	});
});

test.describe('saving my answer', () => {
	for (const c of [
		{ id: 'visible', o: {}, x: q(0), body: BODY.meQ0 },
		{ id: 'private', o: MEMBER_WITH_PRIVATE, x: q(1), body: BODY.meQ1 }
	]) {
		test(`refused_edit_of_my_${c.id}_answer_shows_the_server_body_read_only_and_keeps_the_text`, async ({ page }) => {
			const said = await countNotices(page, PAST_ON_EDIT);
			const api = await installYard(page, { ...c.o, stage: 'revealed' });
			await openYard(page);
			await openReadSheet(page);
			await openMyCardEditor(page, c.x, c.body);
			await replaceText(page, DRAFT);
			await kept(page);
			changeMyBodyElsewhere(api, c.x.id, '다른 기기에서 바꾼 본문');
			setSeason(api, { stage: 'past' });
			await saveButton(page).click();
			await expect(toast(page, PAST_ON_EDIT)).toBeVisible();
			await expectReadOnlyWriter(page, '다른 기기에서 바꾼 본문');
			await expect(page.getByText(PAST_READ_ONLY, { exact: true })).toBeVisible();
			await expect(saveButton(page)).toHaveCount(0);
			await kept(page);
			await runTimers(page);
			expect(said(), '한 번만 말한다').toBe(1);
			expect(patchBodies(api), '다시 보내지 않는다').toHaveLength(1);
			await openYard(page);
			await expectPastYard(page);
		});
	}
});

test('a_private_answer_whose_edit_was_refused_can_be_shown_again_without_the_refused_text', async ({ page }) => {
	const api = await installYard(page, { ...MEMBER_WITH_PRIVATE, stage: 'revealed' });
	await openYard(page);
	await openReadSheet(page);
	await openMyCardEditor(page, q(1), BODY.meQ1);
	await replaceText(page, DRAFT);
	setSeason(api, { stage: 'past' });
	await saveButton(page).click();
	await expect(toast(page, PAST_ON_EDIT)).toBeVisible();
	await expectReadOnlyWriter(page, BODY.meQ1);
	await expectFocusSomewhere(page);
	await shareAgain(page).click();
	await expect.poll(() => mine(api, q(1))?.is_private).toBe(false);
	await runTimers(page);
	expect(patchBodies(api)).toEqual([{ body: DRAFT }, { is_private: false }]);
	expect(mine(api, q(1))?.body).toBe(BODY.meQ1);
});

test.describe('while logging in to leave', () => {
	/** 로그인 안 한 사람이 공개 후 마당에서 새 답을 쓰고 남기기를 눌러 로그인 시트까지 간다 */
	async function writeThenLogin(page: Page): Promise<void> {
		await page.goto(YARD_PATH);
		await openReadSheet(page, outsiderTree);
		await writeChip(page, q(2)).click();
		await replaceText(page, DRAFT);
		await leaveButton(page).click();
	}

	test('a_person_who_did_not_join_stays_logged_in_and_sees_the_card', async ({ page }) => {
		const api = await installYard(page, { ...OUTSIDER, loggedIn: false, stage: 'revealed' });
		await writeThenLogin(page);
		setSeason(api, { stage: 'past' });
		await phoneLoginInSheet(page);
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expectEndedCard(page, 'logged_in');
		await expect(paper(page)).toHaveCount(0);
		await runTimers(page);
		expect(api.loggedIn).toBe(true);
		expect(api.callsTo(LEAVE)).toHaveLength(1);
		expect(mine(api, q(2))).toBeUndefined();
		await kept(page);
	});

	test('a_new_account_keeps_its_name_and_sees_the_card', async ({ page }) => {
		const api = await installYard(page, { ...NEW_ACCOUNT, loggedIn: false, stage: 'revealed' });
		await writeThenLogin(page);
		await phoneLoginInSheet(page);
		await nicknameField(page).fill('새벽별');
		setSeason(api, { stage: 'past' });
		await leaveWithName(page).click();
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expectEndedCard(page, 'logged_in');
		await runTimers(page);
		expect(api.nickname).toBe('새벽별');
		expect(api.loggedIn).toBe(true);
		expect(api.callsTo(LEAVE)).toHaveLength(1);
		expect(api.answers.filter((a) => a.by === '새벽별')).toEqual([]);
		await kept(page);
	});

	test('a_member_sees_the_past_yard_with_the_sentence', async ({ page }) => {
		const api = await installYard(page, {
			nickname: ME,
			seeds: standardSeeds(),
			revealSeenAt: SEEN_AT,
			loggedIn: false,
			stage: 'revealed'
		});
		await writeThenLogin(page);
		setSeason(api, { stage: 'past' });
		await phoneLoginInSheet(page);
		await expect(toast(page, PAST_ON_LEAVE)).toBeVisible();
		await expectPastYard(page);
		expect(api.answers).toHaveLength(seedsWithoutMe().length + 2);
	});
});
