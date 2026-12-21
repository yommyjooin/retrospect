// 웹 첫 주소로 따라간 뒤의 늦은 확인 응답은 화면을 움직이지 않는다(#598 QA 2차 R2, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 11
// "그 뒤 늦게 온 확인 응답은 2에 따라 버린다"). 확인을 붙잡은 탭 A가 다른 탭 로그아웃으로 `/`에 간 뒤 사람이 다음 일을 한다:
// (가) `/`에서 로그인 시트를 열고 번호 일부를 넣는다, (나) "코드로 들어가기"로 초대 마당에 들어간다.
// 그 뒤 붙잡은 응답을 놓고 끝날 때까지 기다린다. (가) 시트가 열려 있고 입력이 그대로, (나) 마당 주소 그대로.
import { expect, test, type BrowserContext } from '@playwright/test';
import {
	holdNext,
	installSharedApi,
	logoutFromMore,
	pathname,
	phoneField,
	phoneLogin,
	releaseAndSettle,
	tab,
	trackApi
} from './helpers';
import { codeEntryLink, codeField, enterButton, tree } from '../client-reports/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const OTHER = encodeURIComponent('다른이');

/** 탭 B(더보기, 로그인)와, GET /auth/me를 붙잡은 채 `where`를 연 탭 A. B가 로그아웃하고 A가 `/`에 닿을 때까지 */
async function followedToFirstAddress(context: BrowserContext, where: string) {
	const api = await installSharedApi(context, { loggedIn: true, seasons: [{}] });
	const b = await context.newPage();
	await b.goto('/more');
	await expect(tab(b, '시즌')).toBeVisible();
	const a = await context.newPage();
	const tracker = trackApi(a);
	const held = holdNext(api, 'GET /auth/me', { page: a });
	await a.goto(where.replace('{seasonId}', api.season.id).replace('{code}', api.season.invite_code));
	expect((await held.arrived).status).toBe(200);
	await logoutFromMore(b);
	await a.bringToFront();
	await expect.poll(() => pathname(a)).toBe('/');
	await expect(phoneLogin(a)).toBeVisible();
	return { api, a, held, tracker };
}

const SHEET_SCREENS = [
	{ id: 'seasons', where: '/seasons' },
	{ id: 'diary', where: '/diary' },
	{ id: 'more', where: '/more' },
	{ id: 'diary_season', where: '/diary/{seasonId}' },
	{ id: 'more_profile', where: '/more/profile' },
	{ id: 'more_delete', where: '/more/delete' },
	{ id: 'azit', where: '/azit' },
	{ id: 'other_azit', where: `/azit/${OTHER}` },
	{ id: 'other_azit_season', where: `/azit/${OTHER}/{code}` }
];
const YARD_SCREENS = SHEET_SCREENS.slice(0, 3);

test.describe('late check after following logout does not move the first address screen (contract 11, QA R2)', () => {
	for (const s of SHEET_SCREENS) {
		test(`followed_from_${s.id}_login_sheet_opened_on_first_address_stays_open_with_its_input_after_late_check`, async ({
			context
		}) => {
			const { a, held, tracker } = await followedToFirstAddress(context, s.where);
			await phoneLogin(a).click();
			await phoneField(a).pressSequentially('0101234');
			const typed = await phoneField(a).inputValue();
			expect(typed).not.toBe('');
			await releaseAndSettle(a, held, '/auth/me', { inFlight: () => tracker.inFlight() });
			expect(pathname(a)).toBe('/');
			await expect(a.getByRole('dialog')).toHaveCount(1);
			await expect(phoneField(a)).toHaveValue(typed);
		});
	}

	for (const s of YARD_SCREENS) {
		test(`followed_from_${s.id}_invite_yard_entered_by_code_stays_after_late_check`, async ({ context }) => {
			const { api, a, held, tracker } = await followedToFirstAddress(context, s.where);
			const yard = `/i/${api.season.invite_code}`;
			await codeEntryLink(a).click();
			await codeField(a).fill(api.season.invite_code);
			await enterButton(a).click();
			await expect(tree(a)).toBeVisible();
			expect(pathname(a)).toBe(yard);
			await releaseAndSettle(a, held, '/auth/me', { inFlight: () => tracker.inFlight() });
			expect(pathname(a)).toBe(yard);
			await expect(tree(a)).toBeVisible();
		});
	}
});
