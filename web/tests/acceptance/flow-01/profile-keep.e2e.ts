// 닉네임 짓기 얼굴의 기기 유지(12-06 대표 결정 12차, 이슈 #118)와 첫 후보 요청 실패(12-07 2차 49가 12차 "다시 시도하기"를 덮음).
// 명세: docs/design/mobile-a4.md "12-06 대표 결정 (12차: 닉네임 짓기 얼굴, #118)"(브랜치 docs/flows-10th-c58),
// requirements/person-icon-nickname.md A절("새로고침해도 보던 얼굴이 그대로")·경계 상황("로그아웃·계정 삭제: 얼굴 임시 저장분을 지운다"),
// contracts/answers.md `POST /me/icon-candidates`·`POST /me/profile`, docs/design/mobile-a4.md "12-07 대표 결정 (2차)",
// design/current/flow-01-entry.md 5-7·5-7K·"얼굴 안내"·"문구" 49.
import { expect, test, type Page } from '@playwright/test';
import { candidateBatch, iconKey, installApi, testIcon, type FakeApi, type Reply } from './fake-api';
import {
	NO_RESPONSE_LINE,
	OLD_CUT_LINE,
	SERVER_LINE,
	YARD_PATH,
	accessibleName,
	alertExactly,
	faceOf,
	first,
	firstCandidate,
	goToOtp,
	leaveButton,
	nicknameConfirm,
	nicknameField,
	openWriter,
	otherFace,
	paper,
	second,
	sheetClose,
	statusWith,
	tree,
	typeOtp,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BODY = '겨울 바다에서 주운 조개';
const SAVED = /^남겼어요$/;
const retryFaces = (p: Page) => p.getByRole('button', { name: '다시 시도하기', exact: true });
const candidateCalls = (api: FakeApi) => api.callsTo('POST /me/icon-candidates').length;

/** 로그인했지만 닉네임 짓기 전인 사람이 글을 쓰고 남기기 → 닉네임 짓기(얼굴이 보일 때까지) */
async function toNamingLoggedIn(page: Page, api: FakeApi): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).fill(BODY);
	await leaveButton(page).click();
	await expect(nicknameField(page)).toBeVisible();
	await firstCandidate(api);
}

/** 닉네임 짓기에서 닫기 → 글쓰기, 다시 남기기 → 닉네임 짓기 */
async function leaveAndComeBack(page: Page): Promise<void> {
	await sheetClose(page).click();
	await expect(nicknameField(page)).toHaveCount(0);
	await expect(paper(page)).toBeVisible();
	await leaveButton(page).click();
	await expect(nicknameField(page)).toBeVisible();
}

test.describe('face is kept on this device', () => {
	test('leaving_naming_and_coming_back_shows_the_same_face_without_a_new_candidate_request', async ({
		page
	}) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNamingLoggedIn(page, api);
		await otherFace(page).click();
		await otherFace(page).click();
		await expect(faceOf(page, testIcon(2))).toBeVisible();

		await leaveAndComeBack(page);
		await expect(faceOf(page, testIcon(2))).toBeVisible();
		expect(candidateCalls(api)).toBe(1);
		// 받은 후보도 유지된다: "다른 얼굴"은 같은 묶음의 다음 후보
		await otherFace(page).click();
		await expect(faceOf(page, testIcon(3))).toBeVisible();
		expect(candidateCalls(api)).toBe(1);

		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.callsTo('POST /me/profile')[0]?.body).toMatchObject({ nickname: '지니', icon: testIcon(3) });
	});

	test('reloading_the_page_counts_as_coming_back_and_keeps_the_face', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNamingLoggedIn(page, api);
		await otherFace(page).click();
		await otherFace(page).click();
		await expect(faceOf(page, testIcon(2))).toBeVisible();

		await page.reload();
		// 닉네임 단계가 다시 열린다(03 "글쓰기·로그인 중 새로고침", 04 로그인 상태에 맞는 단계, #744)
		await expect(nicknameField(page)).toBeVisible();
		await expect(faceOf(page, testIcon(2))).toBeVisible();
		await page.waitForTimeout(300);
		expect(candidateCalls(api)).toBe(1);

		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		// 되살아난 단계를 마쳐도 저절로 보내지 않는다. 글쓰기에서 남기기를 다시 누른다(PM 12-26 #744)
		await expect(nicknameField(page)).toHaveCount(0);
		await expect(paper(page)).toHaveValue(BODY);
		await leaveButton(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.callsTo('POST /me/profile')[0]?.body).toMatchObject({ nickname: '지니', icon: testIcon(2) });
		// 저장이 성공하면 기기의 얼굴 임시 저장(iconDraft)을 지운다(web-client-scene.md 3-4 3)
		const keys = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
		expect(keys.filter((k) => k.includes('iconDraft'))).toEqual([]);
	});

	test('kept_face_taken_by_someone_meanwhile_goes_through_icon_taken_to_a_new_candidate', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNamingLoggedIn(page, api);
		await otherFace(page).click();
		await otherFace(page).click();
		await expect(faceOf(page, testIcon(2))).toBeVisible();
		await sheetClose(page).click();
		await expect(paper(page)).toBeVisible();
		// 그사이 다른 사람이 그 얼굴을 저장했다
		api.takenIconKeys.add(iconKey(testIcon(2)));
		await leaveButton(page).click();
		await expect(faceOf(page, testIcon(2))).toBeVisible();
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();

		await expect.poll(() => candidateCalls(api)).toBe(2);
		const fresh = api.lastBatch()[0] ?? testIcon(8);
		await expect(faceOf(page, fresh)).toBeVisible();
		await expect(faceOf(page, testIcon(2))).toHaveCount(0);
		expect(api.nickname).toBeNull();
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.callsTo('POST /me/profile').at(-1)?.body).toMatchObject({ nickname: '지니', icon: fresh });
	});

	test('another_account_on_the_same_device_gets_its_own_server_face_not_the_kept_one', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNamingLoggedIn(page, api);
		await otherFace(page).click();
		await otherFace(page).click();
		await expect(faceOf(page, testIcon(2))).toBeVisible();
		await sheetClose(page).click();
		await expect(paper(page)).toBeVisible();
		// 글쓰기와 시트는 새로고침하면 다시 열린다(#744). 얼굴만 보려고 닫고 새로고침한다
		await page.getByRole('button', { name: '쓰지 않고 닫기', exact: true }).click();
		await expect(paper(page)).toHaveCount(0);
		await sheetClose(page).click();
		await expect(page.getByRole('dialog')).toHaveCount(0);

		// 같은 기기에서 로그인이 풀리고 다른 번호(새 계정)로 로그인한다
		const before = candidateCalls(api);
		api.switchAccount([candidateBatch(5)]);
		await page.reload();
		await expect(tree(page)).toBeVisible();
		await openWriter(page, first());
		await paper(page).fill(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(nicknameField(page)).toBeVisible();
		await expect(faceOf(page, testIcon(40))).toBeVisible();
		await expect(faceOf(page, testIcon(2))).toHaveCount(0);
		expect(candidateCalls(api)).toBeGreaterThan(before);
	});

	test('after_a_successful_save_the_next_account_on_the_device_does_not_reuse_the_face', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNamingLoggedIn(page, api);
		await otherFace(page).click();
		await otherFace(page).click();
		await leaveAndComeBack(page);
		await expect(faceOf(page, testIcon(2))).toBeVisible();
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.icon).toEqual(testIcon(2));

		api.switchAccount([candidateBatch(5)]);
		await page.reload();
		await expect(tree(page)).toBeVisible();
		await openWriter(page, second());
		await paper(page).fill(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(nicknameField(page)).toBeVisible();
		await expect(faceOf(page, testIcon(40))).toBeVisible();
		await expect(faceOf(page, testIcon(2))).toHaveCount(0);
	});
});

// 처음 후보 요청 실패 + 기기 임시 저장 얼굴 없음(12-07 2차 49, flow-01-entry.md 5-7·5-7K·"얼굴 안내").
// 12-06 12차 face-policy의 임시 "다시 시도하기"는 2차가 덮었다: 얼굴 자리에 다시 시도 버튼을 두지 않고 "다른 얼굴"로 다시 받는다.
const FACE_MISS = "얼굴 받기가 실패했어요. '다른 얼굴'을 눌러 다시 받아 주세요.";

/** 로그인했고 닉네임이 없는 사람이 글을 쓰고 남기기 → 닉네임 짓기(얼굴이 없을 수도 있다) */
async function toNamingMaybeNoFace(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).fill(BODY);
	await leaveButton(page).click();
	await expect(nicknameField(page)).toBeVisible();
}

/** 저장이 꺼졌다: 칸에서 Enter(폼 제출)와 버튼 누름 모두 저장 요청을 보내지 않는다 */
async function expectSavingOff(page: Page, api: FakeApi): Promise<void> {
	await expect(nicknameConfirm(page)).toBeDisabled();
	await nicknameField(page).press('Enter');
	await nicknameConfirm(page).dispatchEvent('click');
	await page.waitForTimeout(300);
	expect(api.callsTo('POST /me/profile')).toHaveLength(0);
	expect(api.mine).toHaveLength(0);
}

/** "다른 얼굴"로 후보를 받으면 얼굴이 보이고 저장이 켜지고, 칸의 닉네임과 그 얼굴로 저장된다 */
async function recoverWithOtherFace(page: Page, api: FakeApi): Promise<void> {
	await expect(otherFace(page)).toBeEnabled({ timeout: 5000 });
	await otherFace(page).click();
	await expect(faceOf(page, testIcon(0))).toBeVisible();
	await expect(page.getByText(FACE_MISS)).toHaveCount(0);
	await expect(nicknameConfirm(page)).toBeEnabled();
	await expect(nicknameField(page)).toHaveValue('지니');
	await nicknameConfirm(page).click();
	await expect(statusWith(page, SAVED)).toBeVisible();
	expect(api.callsTo('POST /me/profile')[0]?.body).toMatchObject({ nickname: '지니', icon: testIcon(0) });
}

const FIRST_FAILURES_49: { id: string; reply: Reply }[] = [
	{ id: 'network_cut', reply: { status: 0, abort: true } },
	{ id: 'unavailable_503', reply: { status: 503, body: { error: 'unavailable' } } },
	{ id: 'internal_500', reply: { status: 500, body: { error: 'internal' } } }
];

/** 49번 말고 다른 까닭은 아직 결정이 없다(README 모호한 점): 문장은 보지 않고 꺼짐·회복만 본다 */
const FIRST_FAILURES_OTHER: { id: string; reply: Reply }[] = [
	{
		id: 'rate_limited_429',
		reply: { status: 429, body: { error: 'too_many_requests' }, headers: { 'retry-after': '1' } }
	},
	{ id: 'empty_list', reply: { status: 200, body: { candidates: [] } } }
];

/** 첫 후보 요청만 이 응답, 그 뒤는 기본 후보 */
function failFirstCandidates(api: FakeApi, reply: Reply): void {
	let failOnce = true;
	api.on('POST /me/icon-candidates', () => {
		if (!failOnce) return undefined;
		failOnce = false;
		return reply;
	});
}

test.describe('first candidate request fails without a kept face', () => {
	for (const { id, reply } of FIRST_FAILURES_49) {
		test(`first_candidates_${id}_shows_the_49_line_keeps_saving_off_and_other_face_brings_a_face`, async ({
			page
		}) => {
			const api = await installApi(page, { loggedIn: true, nickname: null });
			failFirstCandidates(api, reply);
			await toNamingMaybeNoFace(page);
			await expect.poll(() => candidateCalls(api)).toBe(1);

			// 49번 한 문장(까닭을 나누지 않는다), role=alert
			await expect(alertExactly(page, FACE_MISS)).toBeVisible();
			const shown = await visibleText(page);
			expect(shown).not.toContain(NO_RESPONSE_LINE);
			expect(shown).not.toContain(SERVER_LINE);
			expect(shown).not.toContain(OLD_CUT_LINE);
			// 12-06 12차의 임시 "다시 시도하기"는 없다. 얼굴도 없다
			await expect(retryFaces(page)).toHaveCount(0);
			await expect(page.getByRole('img', { name: /머리/ })).toHaveCount(0);
			// 닉네임 칸은 막지 않는다
			await expect(nicknameField(page)).toBeEditable();
			await nicknameField(page).fill('지니');
			await expect(nicknameField(page)).toHaveValue('지니');
			// 닉네임 칸 오류가 아니다
			await expect(nicknameField(page)).not.toHaveAttribute('aria-invalid', 'true');
			await expectSavingOff(page, api);
			// 저절로 다시 받지 않는다
			expect(candidateCalls(api)).toBe(1);

			await recoverWithOtherFace(page, api);
			expect(candidateCalls(api)).toBe(2);
		});
	}

	for (const { id, reply } of FIRST_FAILURES_OTHER) {
		test(`first_candidates_${id}_keeps_saving_off_without_a_retry_button_and_other_face_brings_a_face`, async ({
			page
		}) => {
			const api = await installApi(page, { loggedIn: true, nickname: null });
			failFirstCandidates(api, reply);
			await toNamingMaybeNoFace(page);
			await expect.poll(() => candidateCalls(api)).toBe(1);
			await expect(retryFaces(page)).toHaveCount(0);
			await expect(page.getByRole('img', { name: /머리/ })).toHaveCount(0);
			await nicknameField(page).fill('지니');
			await expectSavingOff(page, api);
			await recoverWithOtherFace(page, api);
		});
	}

	test('empty_face_spot_gets_no_new_screen_reader_name_and_the_alert_tells_instead', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		api.on('POST /me/icon-candidates', () => ({ status: 0, abort: true }));
		await toNamingMaybeNoFace(page);
		await expect(alertExactly(page, FACE_MISS)).toBeVisible();
		// 빈 그림은 숨거나 이름이 없다("내 사람 아이콘 없음" 같은 새 이름을 만들지 않는다, PM 12-07)
		const imgs = page.getByRole('img');
		const names: string[] = [];
		for (let i = 0; i < (await imgs.count()); i += 1) names.push(await accessibleName(imgs.nth(i)));
		expect(names.filter((n) => /아이콘|얼굴|없음/.test(n))).toEqual([]);
	});
});
