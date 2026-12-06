// 닉네임 짓기 얼굴의 기기 유지와 첫 후보 요청 실패(12-06 대표 결정 12차, 이슈 #118).
// 명세: docs/design/mobile-a4.md "12-06 대표 결정 (12차: 닉네임 짓기 얼굴, #118)"(브랜치 docs/flows-10th-c58),
// requirements/person-icon-nickname.md A절("새로고침해도 보던 얼굴이 그대로")·경계 상황("로그아웃·계정 삭제: 얼굴 임시 저장분을 지운다"),
// contracts/answers.md `POST /me/icon-candidates`·`POST /me/profile`, docs/design/system.md 5-1(다시 시도 버튼, 5차 규칙).
import { expect, test, type Page } from '@playwright/test';
import { candidateBatch, iconKey, installApi, testIcon, type FakeApi, type Reply } from './fake-api';
import {
	YARD_PATH,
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
	typeOtp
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
		await expect(tree(page)).toBeVisible();
		await openWriter(page, first());
		await paper(page).fill(BODY);
		await leaveButton(page).click();
		await expect(nicknameField(page)).toBeVisible();
		await expect(faceOf(page, testIcon(2))).toBeVisible();
		await page.waitForTimeout(300);
		expect(candidateCalls(api)).toBe(1);

		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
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

const FIRST_FAILURES: { id: string; reply: Reply }[] = [
	{
		id: 'rate_limited_429',
		reply: { status: 429, body: { error: 'too_many_requests' }, headers: { 'retry-after': '1' } }
	},
	{ id: 'network_cut', reply: { status: 0, abort: true } },
	{ id: 'server_error_503', reply: { status: 503, body: { error: 'unavailable' } } },
	{ id: 'empty_list', reply: { status: 200, body: { candidates: [] } } }
];

test.describe('first candidate request fails', () => {
	for (const { id, reply } of FIRST_FAILURES) {
		test(`first_candidate_failure_shows_retry_in_the_face_spot_and_keeps_save_off_${id}`, async ({ page }) => {
			const api = await installApi(page, { loggedIn: true, nickname: null });
			let failOnce = true;
			api.on('POST /me/icon-candidates', () => {
				if (!failOnce) return undefined;
				failOnce = false;
				return reply;
			});
			await page.goto(YARD_PATH);
			await openWriter(page, first());
			await paper(page).fill(BODY);
			await leaveButton(page).click();
			await expect(nicknameField(page)).toBeVisible();

			await expect(retryFaces(page)).toBeVisible();
			await expect(page.getByRole('img', { name: /머리/ })).toHaveCount(0);
			await nicknameField(page).fill('지니');
			await expect(nicknameConfirm(page)).toBeDisabled();
			// 칸에서 Enter(폼 제출)와 버튼 누름 모두 저장 요청을 보내지 않는다
			await nicknameField(page).press('Enter');
			await nicknameConfirm(page).dispatchEvent('click');
			await page.waitForTimeout(300);
			expect(api.callsTo('POST /me/profile')).toHaveLength(0);
			expect(api.mine).toHaveLength(0);

			// 다시 시도해 후보를 받으면 얼굴이 보이고 저장이 켜진다
			await expect(retryFaces(page)).toBeEnabled({ timeout: 5000 });
			await retryFaces(page).click();
			await expect(faceOf(page, testIcon(0))).toBeVisible();
			await expect(retryFaces(page)).toHaveCount(0);
			await expect(nicknameConfirm(page)).toBeEnabled();
			await nicknameConfirm(page).click();
			await expect(statusWith(page, SAVED)).toBeVisible();
			expect(api.callsTo('POST /me/profile')[0]?.body).toMatchObject({ nickname: '지니', icon: testIcon(0) });
		});
	}
});
