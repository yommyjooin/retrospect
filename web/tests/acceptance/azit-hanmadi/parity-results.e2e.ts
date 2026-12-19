// 같은 한마디 응답이면 넘겨보기 카드와 남의 아지트 시즌 안 화면이 같은 결과를 그린다(flows 7 "한마디 요청 결과": "같은 응답이면 두 화면이 같은 모양",
// flows 11 경계 표 "한마디 요청 결과(모든 응답)": 넘겨보기 카드와 같다, `401` 줄: 넘겨보기 카드와 같다).
// 한 테스트 안에서 두 페이지(같은 브라우저 문맥)를 열어 같은 경우를 만들고, 결과 요약(가는 주소, 한 줄, 다시 시도, 목록, 본문, 입력, 줄의 역할·자리, 토스트)을 견준다.
// 어느 쪽이 명세와 다른지는 각 화면의 request-results.e2e.ts가 말한다. 여기서는 두 화면이 서로 다른 것을 잡는다(예: 한 화면만 401을 첫 주소로 보냄).
import { expect, test, type Page } from '@playwright/test';
import type { FakeApi, Reply } from '../flow-03/fake-api';
import { DELETE_COMMENT, GET_COMMENTS, POST_COMMENT, type FakeComments } from '../hanmadi/fake-comments';
import { GONE_LINE, WROTE_TOAST, confirmDelete, deleteIn, deleteSheet } from '../hanmadi/helpers';
import { DRAFT, UNAUTHORIZED, endSession, linesBelowInput, noticeLines } from '../hanmadi/request-results';
import { C, othersOnGaram, withMineOnGaram } from '../hanmadi/scenarios';
import { flipSurface, type Surface } from '../hanmadi/surface';
import { PREVIEW_FAIL } from '../season-view/helpers';
import { azitSurface } from './surface';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

interface Case {
	id: string;
	/** 한마디 가짜를 고친다(열기 전) */
	arrange: (api: FakeApi, comments: FakeComments) => void;
	/** 연 뒤 하는 일 */
	act: (page: Page, s: Surface, api: FakeApi, comments: FakeComments) => Promise<void>;
	mine?: boolean;
}

const reply = (r: Reply) => () => r;

const failPost = (r: Reply): Case['act'] => {
	return async (page, s, _api, comments) => {
		comments.on(POST_COMMENT, reply(r));
		await s.input(page).fill(DRAFT);
		await s.send(page).click();
	};
};

const nothing: Case['act'] = async () => {};

const CASES: Case[] = [
	{ id: 'get_404', arrange: (_a, c) => void c.on(GET_COMMENTS, reply({ status: 404, body: { error: 'not_found' } })), act: nothing },
	{ id: 'get_403', arrange: (_a, c) => void c.on(GET_COMMENTS, reply({ status: 403, body: { error: 'not_participant' } })), act: nothing },
	{ id: 'get_409', arrange: (_a, c) => void c.on(GET_COMMENTS, reply({ status: 409, body: { error: 'not_revealed' } })), act: nothing },
	{ id: 'get_503', arrange: (_a, c) => void c.on(GET_COMMENTS, reply({ status: 503, body: { error: 'unavailable' } })), act: nothing },
	{
		id: 'get_401',
		arrange: (a, c) =>
			void c.on(GET_COMMENTS, () => {
				endSession(a);
				return { ...UNAUTHORIZED, delayMs: 1_000 };
			}),
		act: nothing
	},
	{ id: 'post_503', arrange: () => {}, act: failPost({ status: 503, body: { error: 'unavailable' } }) },
	{ id: 'post_400', arrange: () => {}, act: failPost({ status: 400, body: { error: 'invalid_comment_body' } }) },
	{ id: 'post_404', arrange: () => {}, act: failPost({ status: 404, body: { error: 'not_found' } }) },
	{ id: 'post_403', arrange: () => {}, act: failPost({ status: 403, body: { error: 'not_participant' } }) },
	{
		id: 'post_429',
		arrange: () => {},
		act: failPost({ status: 429, body: { error: 'too_many_requests' }, headers: { 'retry-after': '37' } })
	},
	{
		id: 'post_401',
		arrange: () => {},
		act: async (page, s, api, comments) => {
			comments.on(POST_COMMENT, () => {
				endSession(api);
				return undefined;
			});
			await s.input(page).fill(DRAFT);
			await s.send(page).click();
		}
	},
	{
		id: 'delete_401',
		mine: true,
		arrange: () => {},
		act: async (page, s, api, comments) => {
			await deleteIn(s.items(page).filter({ hasText: C.meOnGaram })).click();
			await expect(deleteSheet(page)).toBeVisible();
			comments.on(DELETE_COMMENT, () => {
				endSession(api);
				return undefined;
			});
			await confirmDelete(page).click();
		}
	}
];

/** 결과 요약. 문구는 GONE_LINE이 있는지만 본다. 주소는 첫 주소(`/`)인지만 견준다(두 화면의 주소는 원래 다르다) */
async function outcome(page: Page, s: Surface, c: Case): Promise<Record<string, unknown>> {
	const { api, comments } = await s.install(page, c.mine ? withMineOnGaram() : othersOnGaram());
	c.arrange(api, comments);
	await s.open(page);
	await c.act(page, s, api, comments);
	const scope = s.scope(page);
	// 결과가 보일 때까지(최대 10초): 첫 주소, 다시 시도, 읽을 수 없게 된 답 한 줄, 그 답 안 알림 줄 중 하나.
	// 아무것도 보이지 않아도 여기서 실패하지 않는다: 그 모양도 결과 요약에 들어가 다른 화면과 견준다
	const settled = async () =>
		new URL(page.url()).pathname === '/' ||
		(await s.retry(page).count()) > 0 ||
		(await scope.getByText(GONE_LINE).count()) > 0 ||
		(await noticeLines(scope).count()) > 0;
	for (let waited = 0; waited < 10_000 && !(await settled()); waited += 250) await page.waitForTimeout(250);
	await page.waitForTimeout(1_500);
	const path = new URL(page.url()).pathname;
	const input = s.input(page);
	const hasInput = (await input.count()) > 0;
	const ib = hasInput ? await input.boundingBox() : null;
	const linesWithRole = async (role: 'alert' | 'status') => {
		const out: string[] = [];
		const lines = noticeLines(scope, role);
		for (let i = 0; i < (await lines.count()); i += 1) {
			const b = await lines.nth(i).boundingBox();
			if (!b || !ib) continue;
			if (b.y + b.height <= ib.y + 1 && b.y + b.height >= ib.y - 120) out.push(role);
		}
		return out;
	};
	const pageNotices = (await noticeLines(page).allInnerTexts()).map((t) => t.trim());
	const scopeNotices = (await noticeLines(scope).allInnerTexts()).map((t) => t.trim());
	return {
		firstAddress: path === '/',
		goneLine: (await scope.getByText(GONE_LINE).count()) > 0,
		retry: (await s.retry(page).count()) > 0,
		list: (await s.items(page).count()) > 0,
		body: path === '/' ? false : (await scope.getByText(s.body).count()) > 0,
		input: hasInput,
		draftKept: hasInput ? (await input.inputValue()) === DRAFT : false,
		sendEnabled: hasInput ? await s.send(page).isEnabled() : false,
		alertAbove: (await linesWithRole('alert')).length > 0,
		statusAbove: (await linesWithRole('status')).length > 0,
		linesBelowInput: hasInput ? (await linesBelowInput(scope, input)).length : 0,
		// #568: 남의 아지트는 한 장 뒤 목록 맨 위에 미리보기 실패 줄(role=status) 하나가 있다(flows 11 "미리보기 실패 줄"). 그 줄은 세지 않는다
		noticesOutsideTheAnswer: pageNotices.filter(
			(t) => !scopeNotices.includes(t) && t !== WROTE_TOAST && !(s.id === 'azit' && t.startsWith(PREVIEW_FAIL))
		).length,
		deleteSheetOpen: (await deleteSheet(page).count()) > 0,
		resendButton: (await scope.getByRole('button', { name: /다시 보내기/ }).count()) > 0
	};
}

test.describe('same result on the flip card and the azit season page', () => {
	for (const c of CASES) {
		test(`${c.id}_gives_the_same_result_on_the_flip_card_and_the_azit_season_page`, async ({ page, context }) => {
			const flip = await outcome(page, flipSurface, c);
			const other = await context.newPage();
			const azit = await outcome(other, azitSurface, c);
			expect(azit, `${c.id}: 아지트 결과가 넘겨보기 결과와 같다`).toEqual(flip);
		});
	}

	test('after_a_401_both_screens_go_to_the_same_address', async ({ page, context }) => {
		const post401 = CASES.find((c) => c.id === 'post_401');
		if (!post401) throw new Error('post_401 경우가 없다');
		const flip = await outcome(page, flipSurface, post401);
		const other = await context.newPage();
		const azit = await outcome(other, azitSurface, post401);
		expect(flip['firstAddress']).toBe(true);
		expect(azit['firstAddress']).toBe(true);
	});
});
