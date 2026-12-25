// #296: flows 7 공개일 질문, flows 10 3단계·10-B, seasons 계약 POST /seasons·PATCH 질문 글.
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from './fake-api';
import {
	REVEAL_Q_RELATIONSHIP,
	REVEAL_Q_YEAR_END,
	STEP1,
	STEP2,
	STEP3,
	afterOf,
	createButton,
	dialog,
	lastCreateBody,
	next,
	questionCard,
	seasonNameField,
	setCard,
	stepHeading,
	toStep3
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 화면 문구는 흐름에서 확정되지 않아 동작이 드러나는 접근 가능한 이름으로 찾는다.
const addReveal = (page: Page) => page.getByRole('button', { name: '질문 추가하기', exact: true });
// 시안 flow-04: 2–4단계 머리의 뒤로 버튼 접근성 이름.
const back = (page: Page) => page.getByRole('button', { name: '앞 단계로', exact: true });
const removeInSheet = (page: Page) => dialog(page).getByRole('button', { name: /빼기/ });
const saveInSheet = (page: Page) =>
	dialog(page).getByRole('button', { name: /^(추가하기|저장|이대로 두기)$/ });

async function appendRevealQuestion(page: Page, text: string) {
	await addReveal(page).click();
	await dialog(page).getByRole('textbox').fill(text);
	await saveInSheet(page).click();
	await expect(dialog(page)).toHaveCount(0);
}

async function removeRevealQuestion(page: Page, text: string) {
	await questionCard(page, text).click();
	await removeInSheet(page).click();
	await expect(dialog(page)).toHaveCount(0);
	await expect(questionCard(page, text)).toHaveCount(0);
}

async function goBackAndPickRelationship(page: Page) {
	await back(page).click();
	await expect(stepHeading(page, STEP2)).toBeVisible();
	await back(page).click();
	await expect(stepHeading(page, STEP1)).toBeVisible();
	await setCard(page, '관계 회고').click();
	await next(page).click();
	await next(page).click();
	await expect(stepHeading(page, STEP3)).toBeVisible();
}

async function createSeason(page: Page, api: FakeApi) {
	await seasonNameField(page).fill('우리 시즌');
	await next(page).click();
	await createButton(page).click();
	await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
	return lastCreateBody(api);
}

test('adds_up_to_three_reveal_questions_edits_and_replaces_one_and_sends_them_in_order', async ({ page }) => {
	const api = await installApi(page, { loggedIn: true });
	await toStep3(page);
	await expect(questionCard(page, REVEAL_Q_YEAR_END)).toBeVisible();

	await appendRevealQuestion(page, '공개일에 남은 생각은?');
	await appendRevealQuestion(page, '먼저 읽고 싶은 답은?');
	await expect(addReveal(page).and(page.locator(':not([disabled], [aria-disabled=true])'))).toHaveCount(0);

	await questionCard(page, '공개일에 남은 생각은?').click();
	const field = dialog(page).getByRole('textbox');
	await field.fill('   ');
	await saveInSheet(page).click();
	await expect(dialog(page)).toBeVisible();
	const text = '🎄'.repeat(200);
	await field.fill('');
	await field.focus();
	await page.keyboard.insertText(text);
	await page.keyboard.insertText('🎄');
	await expect(field).toHaveValue(text);
	await saveInSheet(page).click();
	await expect(dialog(page)).toHaveCount(0);

	await removeRevealQuestion(page, '먼저 읽고 싶은 답은?');
	await expect(addReveal(page)).toBeVisible();
	await appendRevealQuestion(page, '답을 읽고 새로 든 생각은?');
	await expect(addReveal(page).and(page.locator(':not([disabled], [aria-disabled=true])'))).toHaveCount(0);

	const body = await createSeason(page, api);
	expect(afterOf(body).map((question) => question.text)).toEqual([
		REVEAL_Q_YEAR_END,
		text,
		'답을 읽고 새로 든 생각은?'
	]);
	expect(body.questions.slice(-3).every((question) => question.answer_phase === 'after_reveal')).toBe(true);
});

for (const edited of [false, true]) {
	test(edited ? 'an_edited_reveal_question_survives_switching_question_sets' : 'an_empty_reveal_list_survives_switching_question_sets_and_can_be_saved', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep3(page);

		const retained = '함께 읽고 새롭게 기억나는 일은?';
		if (edited) {
			await questionCard(page, REVEAL_Q_YEAR_END).click();
			await dialog(page).getByRole('textbox').fill(retained);
			await saveInSheet(page).click();
			await expect(dialog(page)).toHaveCount(0);
		} else {
			await removeRevealQuestion(page, REVEAL_Q_YEAR_END);
		}

		await goBackAndPickRelationship(page);
		await expect(questionCard(page, REVEAL_Q_RELATIONSHIP)).toHaveCount(0);
		await expect(questionCard(page, REVEAL_Q_YEAR_END)).toHaveCount(0);
		const body = await createSeason(page, api);
		expect(body.question_set).toBe('relationship');
		expect(afterOf(body).map((question) => question.text)).toEqual(edited ? [retained] : []);
	});
}

test('management_edits_the_requested_reveal_question_by_id_and_keeps_all_four_legacy_questions_in_order', async ({ page }) => {
	const original = ['첫 공개일 질문은?', '둘째 공개일 질문은?', '셋째 공개일 질문은?', '넷째 공개일 질문은?'];
	const api = await installApi(page, { loggedIn: true, seasons: [{ revealQuestions: original }] });
	const fourth = api.season.questions.find((question) => question.text === original[3]);
	await page.goto(`/i/${api.season.invite_code}/manage`);

	const rows = page.getByRole('button', { name: /(?:첫|둘째|셋째|넷째) 공개일 질문은\?/ });
	await expect(rows).toHaveCount(4);
	for (const [index, value] of original.entries()) {
		await expect(rows.nth(index)).toContainText(value);
	}
	await expect(addReveal(page).and(page.locator(':not([disabled], [aria-disabled=true])'))).toHaveCount(0);
	await rows.nth(3).click();
	await expect(removeInSheet(page)).toHaveCount(0);
	const field = dialog(page).getByRole('textbox');
	await expect(field).toHaveValue('넷째 공개일 질문은?');
	const revised = '새로운 네 번째 공개일 질문은?';
	await field.fill(revised);
	await saveInSheet(page).click();

	const request = () => api.callsTo('PATCH /seasons/{id}/questions/{qid}');
	await expect.poll(() => request().length).toBe(1);
	expect(request()[0]?.path).toBe(`/seasons/${api.season.id}/questions/${fourth?.id}`);
	expect(request()[0]?.body).toEqual({ text: revised });
	await expect(dialog(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: /새로운 네 번째 공개일 질문은/ })).toBeVisible();
	expect(api.season.questions.filter((question) => question.answer_phase === 'after_reveal').map((question) => question.text)).toEqual([...original.slice(0, 3), revised]);
});
