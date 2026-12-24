// 초대장의 보내는 사람은 계정별 값이다(GET /me/profile의 nickname·icon). 로그아웃·다른 탭 로그아웃·다른 계정 로그인 뒤
// 앞 계정의 닉네임이 다음 카드에 남지 않는다. 늦게 온 앞 계정 응답도 카드에 들어가지 않는다.
// 명세: docs/design/flows/invite-card-737.md "경계" 표 "다른 탭에서 로그아웃"(다음에 열면 보내는 사람 없음 카드),
// "공통 상태" 보내는 사람 있음·없음, docs/architecture/web-client-auth.md 세션 세대(2-2, 2-4).
// 로그아웃 뒤 탭 A를 다시 불러오지 않는다: 다시 불러오면 메모리에 남은 앞 계정 값이 지워져 시험이 아무것도 보지 못한다.
// 두 탭은 한 브라우저(context)가 가짜 서버 하나를 나눠 쓴다(../auth-late-check/helpers.ts).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { NOW, type SeedSeason } from '../flow-04/fake-api';
import {
	holdNext,
	installSharedApi,
	loginByPhone,
	logoutFromMore,
	releaseAndSettle,
	tab,
	trackApi
} from '../auth-late-check/helpers';
import { clearDrawn, fakeDevice, joinedDrawn, recorded } from './card-device';
import {
	OWNER_NICKNAME,
	REVEAL_DAY,
	SEND,
	TITLE,
	altWithSender,
	altWithoutSender,
	cardReady,
	closeSheet,
	entryButtons,
	foreignSeason,
	inviteSheet,
	manageButton,
	openFromHead,
	openFromPeopleHere,
	openYard,
	ownSeason,
	peopleSheet,
	REVEALED_AT,
	tree
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const NEXT_NICKNAME = '새벽별';

/** 탭 A(초대 마당, 가짜 기기)와 탭 B(더보기). 둘 다 시계를 NOW에 둔다 */
async function twoTabs(context: BrowserContext, seed: SeedSeason = foreignSeason()) {
	const api = await installSharedApi(context, {
		loggedIn: true,
		seasons: [seed]
	});
	const a = await context.newPage();
	await a.clock.install({ time: NOW });
	await fakeDevice(a, { share: 'files' });
	const b = await context.newPage();
	await b.clock.install({ time: NOW });
	return { api, a, b };
}

async function openMore(b: Page): Promise<void> {
	await b.goto('/more');
	await expect(tab(b, '시즌')).toBeVisible();
}

test.describe('sender after logout and account change', () => {
	test('after_another_tab_logs_out_the_next_card_has_no_sender_line', async ({ context }) => {
		const { a, b } = await twoTabs(context);
		let sheet = await openFromHead(a);
		await expect(await cardReady(sheet)).toHaveAttribute('alt', altWithSender(OWNER_NICKNAME, TITLE, REVEAL_DAY));
		await closeSheet(a, sheet);
		await openMore(b);
		await logoutFromMore(b);
		await a.bringToFront();
		// 로그아웃을 따라 머리 공유 버튼이 사라진다(로그인 전에는 없다, 0-15)
		await expect(entryButtons(a)).toHaveCount(0);
		await clearDrawn(a);
		sheet = await openFromPeopleHere(a);
		await expect(await cardReady(sheet)).toHaveAttribute('alt', altWithoutSender(TITLE, REVEAL_DAY));
		// 두 번째 카드에 그린 글에 앞 계정 닉네임이 없다
		const second = joinedDrawn((await recorded(a)).texts);
		expect(second).not.toBe('');
		expect(second).not.toContain(OWNER_NICKNAME);
		expect(second).not.toContain('초대했어요');
	});

	test('a_late_profile_response_from_before_logout_does_not_put_the_old_nickname_on_the_card', async ({ context }) => {
		const { api, a, b } = await twoTabs(context);
		await openMore(b);
		const tracker = trackApi(a);
		const held = holdNext(api, 'GET /me/profile', { page: a });
		await a.goto(`/i/${api.foreign[0]?.invite_code ?? ''}`);
		expect((await held.arrived).status).toBe(200);
		await logoutFromMore(b);
		await releaseAndSettle(a, held, '/me/profile', tracker);
		const sheet = await openFromPeopleHere(a);
		await expect(await cardReady(sheet)).toHaveAttribute('alt', altWithoutSender(TITLE, REVEAL_DAY));
		const drawn = joinedDrawn((await recorded(a)).texts);
		expect(drawn).not.toContain(OWNER_NICKNAME);
		expect(drawn).not.toContain('초대했어요');
	});

	test('after_logging_in_as_another_account_the_card_shows_the_new_nickname_only', async ({ context }) => {
		const { api, a, b } = await twoTabs(context);
		await openFromHead(a);
		await cardReady(inviteSheet(a));
		await closeSheet(a, inviteSheet(a));
		await openMore(b);
		await logoutFromMore(b);
		// 다른 계정으로 로그인(가짜 서버의 계정 닉네임이 바뀐다)
		api.nickname = NEXT_NICKNAME;
		await loginByPhone(b);
		await a.bringToFront();
		await a.reload();
		await openYard(a);
		const sheet = await openFromHead(a);
		await expect(await cardReady(sheet)).toHaveAttribute('alt', altWithSender(NEXT_NICKNAME, TITLE, REVEAL_DAY));
		const texts = (await recorded(a)).texts;
		expect(joinedDrawn(texts)).toContain(NEXT_NICKNAME);
		expect(joinedDrawn(texts)).not.toContain(OWNER_NICKNAME);
	});
});

/**
 * 시즌 주인이 마당을 연 탭 A를 다시 불러오지 않고, 탭 B에서 로그아웃한다. 탭 A가 로그인 전 모습이 되면(머리의 "관리"·공유가 사라짐)
 * 트리 → [함께한 사람]을 연다.
 */
async function ownerYardAfterLogoutElsewhere(context: BrowserContext, seed: SeedSeason): Promise<Page> {
	const { api, a, b } = await twoTabs(context, seed);
	// 공개 연출은 이미 본 것으로 둔다
	api.on('GET /invites/{code}/summary', (call, x) => {
		const reply = x.defaultReply(call);
		const body = reply.body as { viewer?: { reveal_seen: boolean } | null } | undefined;
		if (body?.viewer) body.viewer.reveal_seen = true;
		return reply;
	});
	await openYard(a);
	await expect(manageButton(a)).toBeVisible();
	await openMore(b);
	await logoutFromMore(b);
	await a.bringToFront();
	await expect(manageButton(a)).toHaveCount(0);
	await expect(entryButtons(a)).toHaveCount(0);
	await tree(a).click({ force: true });
	const people = peopleSheet(a).getByRole('tab', { name: '함께한 사람', exact: true });
	await people.click();
	await expect(people).toHaveAttribute('aria-selected', 'true');
	await expect(peopleSheet(a).getByRole('tabpanel')).toBeVisible();
	return a;
}

test.describe('owner logs out in another tab while the yard is open', () => {
	for (const [when, at] of [
		['before-reveal', {}],
		['after-reveal', { revealAt: REVEALED_AT }]
	] as const) {
		// 혼자 시즌에는 초대 입구가 없다(0-15, "들어오는 길"). 로그아웃해도 생기지 않는다: 링크를 보내도 열리지 않는 시즌이다
		test(`after_another_tab_logs_out_an_open_only_me_yard_has_no_invite_entry__${when}`, async ({ context }) => {
			const a = await ownerYardAfterLogoutElsewhere(context, { visibility: 'private', ...at });
			await expect(entryButtons(a)).toHaveCount(0);
			await expect(inviteSheet(a)).toHaveCount(0);
		});

		// 짝: 링크 시즌은 로그인 전에도 [함께한 사람] 맨 아래 입구가 있다(0-15 사람 표, Q2-8 (a))
		test(`after_another_tab_logs_out_an_open_link_yard_keeps_the_people_tab_entry__${when}`, async ({ context }) => {
			const a = await ownerYardAfterLogoutElsewhere(context, ownSeason(at));
			await peopleSheet(a).getByRole('button', { name: SEND, exact: true }).click();
			const day = when === 'before-reveal' ? REVEAL_DAY : null;
			await expect(await cardReady(inviteSheet(a))).toHaveAttribute('alt', altWithoutSender(TITLE, day));
		});
	}
});
