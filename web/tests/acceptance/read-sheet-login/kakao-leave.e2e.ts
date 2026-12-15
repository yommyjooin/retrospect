// 남기기 → 카카오 로그인 → 돌아옴 뒤에 쓰던 글이 남겨진다(이슈 #402, #262 후속).
// 명세: docs/design/flows/04-login.md 화면 순서 5 "끝: 로그인을 연 동작을 마저 한다(남기기면 남긴다)",
// "카카오 로그인" 화면 순서 2(떠나기 전 저장: 동작·대상만, 글 본문은 기기 저장에 이미 있다)·7(이어짐)·돌아갈 곳 표
// 첫 세 줄(글쓰기 "남기기" → 마당 주소, 그 질문의 쓰던 글로 남긴다 → 마당 + "남겼어요" / 공개 후 연출 안 본 사람 → 남긴 뒤 바로 연출),
// 07-after-reveal.md "로그인한 함께하지 않은 사람: 하나 남기면 바로 연출 → 읽는다". 계약: contracts/auth.md "카카오 로그인"(새 계약 없음).
// 비교용으로 같은 경로의 번호 로그인도 본다(카카오만 다른지 가르기 위해).
import { expect, test, type Page } from '@playwright/test';
import { SAVED_ICON, installApi as installBeforeRevealApi, type FakeApi as BeforeRevealApi } from '../flow-01/fake-api';
import { YARD_PATH as BEFORE_YARD_PATH, leaveButton, openWriter, paper, statusWith } from '../flow-01/helpers';
import { SEEN_AT, q, seedsWithoutMe } from '../flow-03/fake-api';
import { openReadSheet, openYard, outsiderTree, toast, writeChip } from '../flow-03/helpers';
import {
	KAKAO_STATE,
	expectOnYardPath,
	installReadSheetApi,
	kakaoLogin,
	leaveWithName,
	loginSheet,
	nicknameField,
	phoneLoginInSheet,
	skipButton,
	startWithName
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BODY_BEFORE = '카카오로 남기는 공개 전 글';
const BODY_AFTER = '카카오로 남기는 공개 뒤 첫 글';
const NEW_NAME = '새벽별';

/** 남기기에서 연 로그인 시트의 한 줄(04-login.md 화면 순서 1, 12-06 8차 10) */
const LEAVE_LINE = '쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.';

/** 로그인한 함께하지 않은 사람(털실, 이 시즌에 답 없음), 연출 본 기록 있음 */
const OUTSIDER_SEEN = {
	seeds: seedsWithoutMe(),
	revealSeenAt: SEEN_AT
} as const;
/** 로그인한 함께하지 않은 사람(털실, 이 시즌에 답 없음), 연출 본 기록 없음 */
const OUTSIDER_FRESH = { seeds: seedsWithoutMe(), revealSeenAt: null } as const;
/** 새 계정(닉네임 짓기 전), 이 시즌에 답 없음 */
const NEW_ACCOUNT = {
	nickname: null,
	isNewUser: true,
	seeds: seedsWithoutMe(),
	revealSeenAt: null
} as const;

/** 카카오가 돌려보낸 돌아온 주소(`/auth/kakao`)에 한 번 왔다 */
function cameBack(page: Page) {
	return page.waitForEvent('framenavigated', {
		predicate: (f) => f === page.mainFrame() && new URL(f.url()).pathname === '/auth/kakao',
		timeout: 10_000
	});
}

// ----- 공개 전(흐름 01 가짜 API) -----

/** 흐름 01 가짜 API에 카카오(start → 같은 출처 돌아온 주소, login → 닉네임 있는 카카오 계정)를 더한다 */
function addKakao(api: BeforeRevealApi, nickname: string | null): void {
	api.overrides.set('POST /auth/kakao/start', (call) => {
		const u = new URL('/auth/kakao', call.headers['origin'] ?? 'http://localhost');
		u.searchParams.set('code', 'kakao-code-1');
		u.searchParams.set('state', KAKAO_STATE);
		return { status: 200, body: { authorize_url: u.toString() } };
	});
	api.overrides.set('POST /auth/kakao/login', (call) => {
		const b = (call.body ?? {}) as { code?: unknown; state?: unknown };
		if (b.state !== KAKAO_STATE) return { status: 400, body: { error: 'invalid_state' } };
		api.loggedIn = true;
		api.nickname = nickname;
		api.icon = nickname === null ? null : SAVED_ICON;
		return {
			status: 200,
			body: {
				expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
				user: { id: api.userId, phone: null, login_method: 'kakao' },
				is_new_user: nickname === null
			}
		};
	});
	api.overrides.set('GET /auth/me', () =>
		api.loggedIn
			? {
					status: 200,
					body: {
						user: { id: api.userId, phone: null, login_method: 'kakao' }
					}
				}
			: undefined
	);
}

test.describe('before reveal: leave → kakao → back (04 돌아갈 곳 "남기기")', () => {
	test('guest_leaves_before_reveal_with_kakao_and_the_written_body_is_posted_with_the_left_toast', async ({ page }) => {
		const api = await installBeforeRevealApi(page);
		addKakao(api, '귤빛');
		await page.goto(BEFORE_YARD_PATH);
		await openWriter(page);
		await paper(page).fill(BODY_BEFORE);
		await leaveButton(page).click();
		await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
		const back = cameBack(page);
		await kakaoLogin(page).click();
		await back;
		await expect(statusWith(page, '남겼어요')).toBeVisible({ timeout: 10_000 });
		expect(new URL(page.url()).pathname).toBe(BEFORE_YARD_PATH);
		expect(page.url()).not.toMatch(/code=|state=|error=/);
		const posts = api.calls.filter((c) => c.method === 'POST' && /^\/invites\/[^/]+\/answers$/.test(c.path));
		expect(posts, '남기기 요청 하나').toHaveLength(1);
		expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe(BODY_BEFORE);
		expect(api.mine.map((a) => a.body)).toEqual([BODY_BEFORE]);
	});
});

// ----- 공개 후(흐름 03 가짜 API + read-sheet-login 로그인 덮어쓰기) -----

/** 처음 온 사람이 공개 후 마당 → 질문만 있는 읽기 시트 → 첫 질문 "쓰기" → 글을 적고 "남기기" → 로그인 시트 */
async function writeAfterRevealAndLeave(page: Page, body: string): Promise<void> {
	await openYard(page, outsiderTree);
	await openReadSheet(page, outsiderTree);
	await writeChip(page, q(0)).click();
	await expect(paper(page)).toBeVisible();
	await paper(page).fill(body);
	await leaveButton(page).click();
	await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
}

async function kakaoFromLeaveSheet(page: Page): Promise<void> {
	const back = cameBack(page);
	await kakaoLogin(loginSheet(page)).click();
	await back;
}

const answerPosts = (api: { callsTo: (key: string) => { body: unknown }[] }) =>
	api.callsTo('POST /invites/{code}/answers');

test.describe('after reveal: outsider leaves → kakao → back (04 돌아갈 곳, 07 로그인한 함께하지 않은 사람)', () => {
	test('outsider_who_saw_the_reveal_leaves_with_kakao_and_the_answer_is_posted_with_the_left_toast_on_the_yard', async ({
		page
	}) => {
		const api = await installReadSheetApi(page, OUTSIDER_SEEN);
		await writeAfterRevealAndLeave(page, BODY_AFTER);
		await kakaoFromLeaveSheet(page);
		await expect(toast(page, '남겼어요')).toBeVisible({ timeout: 10_000 });
		await expectOnYardPath(page);
		expect(page.url()).not.toMatch(/code=|state=|error=/);
		const posts = answerPosts(api);
		expect(posts, '남기기 요청 하나').toHaveLength(1);
		expect(posts[0]?.body).toEqual({ question_id: q(0).id, body: BODY_AFTER });
	});

	test('outsider_who_has_not_seen_the_reveal_leaves_with_kakao_and_the_answer_is_posted_then_the_reveal_plays', async ({
		page
	}) => {
		const api = await installReadSheetApi(page, OUTSIDER_FRESH);
		await writeAfterRevealAndLeave(page, BODY_AFTER);
		await kakaoFromLeaveSheet(page);
		await expect(skipButton(page), '남긴 뒤 바로 연출').toBeVisible({
			timeout: 10_000
		});
		await expectOnYardPath(page);
		const posts = answerPosts(api);
		expect(posts, '남기기 요청 하나').toHaveLength(1);
		expect(posts[0]?.body).toEqual({ question_id: q(0).id, body: BODY_AFTER });
	});

	test('new_kakao_account_from_leave_names_itself_with_the_leave_button_and_the_answer_is_posted', async ({ page }) => {
		// 카카오 화면 순서 7: 닉네임 짓기의 주 버튼은 로그인을 연 동작대로(남기기 → "이 이름으로 남기기", 12-05 Q4-7)
		const api = await installReadSheetApi(page, NEW_ACCOUNT);
		await writeAfterRevealAndLeave(page, BODY_AFTER);
		await kakaoFromLeaveSheet(page);
		await expect(nicknameField(page), '닉네임 짓기').toBeVisible({
			timeout: 10_000
		});
		await expect(leaveWithName(page)).toBeVisible();
		await expect(startWithName(page)).toHaveCount(0);
		expect(answerPosts(api), '닉네임 짓기 전에는 남기지 않는다').toHaveLength(0);
		await nicknameField(page).fill(NEW_NAME);
		await leaveWithName(page).click();
		await expect
			.poll(() => answerPosts(api).length, {
				message: '남기기 요청 하나',
				timeout: 10_000
			})
			.toBe(1);
		expect(answerPosts(api)[0]?.body).toEqual({
			question_id: q(0).id,
			body: BODY_AFTER
		});
	});

	test('control_outsider_who_saw_the_reveal_leaves_with_phone_login_and_the_answer_is_posted', async ({ page }) => {
		// 비교: 같은 경로의 번호 로그인(페이지를 떠나지 않는다)
		const api = await installReadSheetApi(page, OUTSIDER_SEEN);
		await writeAfterRevealAndLeave(page, BODY_AFTER);
		await phoneLoginInSheet(page);
		await expect(toast(page, '남겼어요')).toBeVisible({ timeout: 10_000 });
		const posts = answerPosts(api);
		expect(posts).toHaveLength(1);
		expect(posts[0]?.body).toEqual({ question_id: q(0).id, body: BODY_AFTER });
	});
});
