// 초대장의 보내는 사람은 계정별 값이다(GET /me/profile의 nickname·icon). 로그아웃·다른 탭 로그아웃·다른 계정 로그인 뒤
// 앞 계정의 닉네임이 다음 카드에 남지 않는다. 늦게 온 앞 계정 응답도 카드에 들어가지 않는다.
// 명세: docs/design/flows/invite-card-737.md "경계" 표 "다른 탭에서 로그아웃"(다음에 열면 보내는 사람 없음 카드),
// "공통 상태" 보내는 사람 있음·없음, docs/architecture/web-client-auth.md 세션 세대(2-2, 2-4).
// 로그아웃 뒤 탭 A를 다시 불러오지 않는다: 다시 불러오면 메모리에 남은 앞 계정 값이 지워져 시험이 아무것도 보지 못한다.
// 두 탭은 한 브라우저(context)가 가짜 서버 하나를 나눠 쓴다(../auth-late-check/helpers.ts).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { NOW, type FakeApi, type SeedSeason } from '../flow-04/fake-api';
import {
	holdNext,
	installSharedApi,
	loginByPhone,
	logoutFromMore,
	otpField,
	phoneField,
	phoneLogin,
	releaseAndSettle,
	requestCode,
	tab,
	trackApi
} from '../auth-late-check/helpers';
import { keepsakeKey } from '../azit-tab/helpers';
import { loginButton } from '../read-sheet-login/helpers';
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

// --- 로그아웃한 마당에서 다시 불러오지 않고 로그인: 로그인하는 길마다 ---
// 혼자 시즌이면 새로고침해서 연 모습과 같다(입구 없음, 혼자 시즌 안내). 링크 시즌이면 입구가 있다(짝).

/** 혼자 시즌 안내(../flow-02/solo-note.e2e.ts, 문구 solo-season-logout-copy.md 1·3절) */
const SOLO_BEFORE = '혼자 쓰는 시즌이에요. 함께 쓰려면 링크 시즌으로 바꿀 수 있어요.';
const SOLO_AFTER = '혼자 쓰는 시즌이에요.';
const BODY = '로그인하기 전에 적은 한 줄';

type LeaveReply = 'saved' | 'already-answered' | 'unavailable';

/** 시즌 주인의 답을 기억하는 서버(answers 계약): 남기기 응답을 고르고, 요약과 답 목록이 남긴 답을 따른다 */
function rememberAnswers(api: FakeApi, leave: LeaveReply): void {
	const mine: { question_id: string; [key: string]: unknown }[] = [];
	const answer = (questionId: string, body: string) => ({
		id: '5d0c6f1e-2b7a-4c3e-8f9d-1a2b3c4d5e6f',
		question_id: questionId,
		author_nickname: OWNER_NICKNAME,
		author_icon: api.icon,
		created_at: '2026-12-08T10:00:00+09:00',
		body,
		is_mine: true,
		is_private: false
	});
	api.on('GET /invites/{code}/summary', (call, x) => {
		const reply = x.defaultReply(call);
		const body = reply.body as
			| {
					viewer?: { reveal_seen: boolean; is_participant: boolean } | null;
					summary?: { questions: { question_id: string; has_mine: boolean }[] } | null;
			  }
			| undefined;
		if (body?.viewer) {
			// 공개 연출은 이미 본 것으로 둔다
			body.viewer.reveal_seen = true;
			body.viewer.is_participant = mine.length > 0;
		}
		for (const q of body?.summary?.questions ?? []) q.has_mine = mine.some((m) => m.question_id === q.question_id);
		return reply;
	});
	api.on('GET /invites/{code}/answers', (call) => {
		const qid = new URL(call.url).searchParams.get('question_id');
		return {
			status: 200,
			body: { answers: mine.filter((m) => qid === null || m.question_id === qid), next_cursor: null }
		};
	});
	api.on('POST /invites/{code}/answers', (call, x) => {
		if (!x.loggedIn) return { status: 401, body: { error: 'unauthorized' } };
		if (leave === 'unavailable') return { status: 503, body: { error: 'unavailable' } };
		const b = call.body as { question_id: string; body: string };
		if (leave === 'already-answered') {
			mine.push(answer(b.question_id, '다른 기기에서 먼저 남긴 답'));
			return { status: 409, body: { error: 'already_answered' } };
		}
		const saved = answer(b.question_id, b.body);
		mine.push(saved);
		return { status: 201, body: { answer: saved } };
	});
}

/** 로그인 시트에서 번호 → 인증번호 → 시트가 닫힘 */
async function phoneLoginHere(a: Page): Promise<void> {
	await phoneLogin(a).click();
	await phoneField(a).fill('01012345678');
	await requestCode(a).click();
	await otpField(a).fill('123456');
	await expect(otpField(a)).toHaveCount(0);
}

/** 트리 → 첫 질문 쓰기 → 남기기 → 로그인. 남기기 요청이 갈 때까지 */
async function leaveThenLogin(a: Page, api: FakeApi): Promise<void> {
	await tree(a).click({ force: true });
	await peopleSheet(a).getByRole('button', { name: /쓰기$/ }).first().click();
	await a.locator('textarea').fill(BODY);
	await a.getByRole('button', { name: '남기기', exact: true }).click();
	await phoneLoginHere(a);
	await expect.poll(() => api.callsTo('POST /invites/{code}/answers').length).toBe(1);
}

/** 열린 글쓰기·시트를 보이는 단추로 닫고 마당만 남긴다(Escape는 닫히는 중에 한 번 더 뒤로 갈 수 있다) */
async function backToYard(a: Page): Promise<void> {
	const dialog = a.getByRole('dialog');
	const close = a
		.getByRole('button', { name: '쓰지 않고 닫기', exact: true })
		.or(dialog.getByRole('button', { name: '닫기', exact: true }));
	await expect(async () => {
		if ((await close.count()) > 0) await close.last().click({ timeout: 1000 });
		await expect(a.locator('textarea')).toHaveCount(0, { timeout: 500 });
		await expect(dialog).toHaveCount(0, { timeout: 500 });
	}).toPass({ timeout: 10_000 });
	await expect(tree(a)).toBeVisible();
}

/** 마당 머리의 단추 이름과 [함께한 사람] 칸의 글 */
async function ownerLook(a: Page): Promise<{ head: string[]; people: string }> {
	// 주인으로 그려질 때까지. 없어도 나머지 모습을 마저 본다(soft)
	await expect.soft(manageButton(a), '주인의 [관리]').toBeVisible();
	const head = await a
		.getByRole('banner')
		.getByRole('button')
		.evaluateAll((all) => all.map((el) => el.getAttribute('aria-label') ?? el.textContent.trim()));
	await tree(a).click({ force: true });
	await peopleSheet(a).getByRole('tab', { name: '함께한 사람', exact: true }).click();
	const panel = peopleSheet(a).getByRole('tabpanel');
	await expect.soft(panel.getByText(OWNER_NICKNAME).first(), '[함께한 사람]의 나').toBeVisible();
	return { head, people: await panel.innerText() };
}

interface LoginWay {
	id: string;
	revealed: boolean;
	leave?: LeaveReply;
	/** 로그인을 따라간 마당이 새로고침과 같은 모습인지는 명세에 없다: 입구 없음만 본다 */
	entryOnly?: true;
	login: (tabs: { api: FakeApi; a: Page; b: Page }) => Promise<void>;
}

const LOGIN_WAYS: LoginWay[] = [
	{
		id: 'read-sheet-login-button-after-reveal',
		revealed: true,
		login: async ({ a }) => {
			await tree(a).click({ force: true });
			await loginButton(a).click();
			await phoneLoginHere(a);
		}
	},
	{ id: 'leave-before-reveal', revealed: false, login: ({ a, api }) => leaveThenLogin(a, api) },
	{ id: 'leave-after-reveal', revealed: true, login: ({ a, api }) => leaveThenLogin(a, api) },
	{
		id: 'leave-refused-already-answered-before-reveal',
		revealed: false,
		leave: 'already-answered',
		login: ({ a, api }) => leaveThenLogin(a, api)
	},
	{
		id: 'leave-refused-already-answered-after-reveal',
		revealed: true,
		leave: 'already-answered',
		login: ({ a, api }) => leaveThenLogin(a, api)
	},
	{
		id: 'leave-failed-503-before-reveal',
		revealed: false,
		leave: 'unavailable',
		login: ({ a, api }) => leaveThenLogin(a, api)
	},
	// 다른 탭의 로그인을 따라간다(web-client-auth.md 2-4: 다른 탭은 GET /auth/me를 다시 보낸다)
	{
		id: 'login-in-another-tab-before-reveal',
		revealed: false,
		entryOnly: true,
		login: async ({ a, b }) => {
			await loginByPhone(b);
			await a.bringToFront();
		}
	},
	{
		id: 'login-in-another-tab-after-reveal',
		revealed: true,
		entryOnly: true,
		login: async ({ a, b }) => {
			await loginByPhone(b);
			await a.bringToFront();
		}
	}
];

async function loginAgainOnOpenYard(context: BrowserContext, seed: SeedSeason, way: LoginWay): Promise<Page> {
	const tabs = await twoTabs(context, { ...seed, ...(way.revealed ? { revealAt: REVEALED_AT } : {}) });
	const { a, b, api } = tabs;
	rememberAnswers(api, way.leave ?? 'saved');
	await openYard(a);
	await expect(manageButton(a)).toBeVisible();
	await openMore(b);
	await logoutFromMore(b);
	await a.bringToFront();
	await expect(manageButton(a)).toHaveCount(0);
	// 기념품 도착 장면은 여기서 보지 않는다(../azit-tab/arrival.e2e.ts). 로그아웃이 지운 "봄" 키를 다시 적는다
	await a.evaluate((key) => localStorage.setItem(key, '1'), keepsakeKey(2026));
	await way.login(tabs);
	await backToYard(a);
	// 로그인을 따라왔다: 머리 ←는 로그인한 사람에게만 있다(web-client-auth.md 2-2의 13)
	await expect(a.getByRole('button', { name: '시즌 목록으로', exact: true })).toBeVisible();
	return a;
}

test.describe('owner logs in again on the yard that stayed open', () => {
	for (const way of LOGIN_WAYS) {
		test(`only_me_yard_after_login_again_has_no_invite_entry_like_a_fresh_open__${way.id}`, async ({
			context
		}) => {
			const a = await loginAgainOnOpenYard(context, { visibility: 'private' }, way);
			if (way.entryOnly) {
				await expect.soft(entryButtons(a), '마당 머리').toHaveCount(0);
				await tree(a).click({ force: true });
				await peopleSheet(a).getByRole('tab', { name: '함께한 사람', exact: true }).click();
				await expect(peopleSheet(a).getByRole('tabpanel')).toBeVisible();
				await expect(peopleSheet(a).getByRole('button', { name: SEND, exact: true })).toHaveCount(0);
				return;
			}
			const now = await ownerLook(a);
			await a.reload();
			const fresh = await ownerLook(a);
			// 새로고침해서 연 모습이 기준이다: 입구 없음, 혼자 시즌 안내 있음
			expect(fresh.head).not.toContain(SEND);
			expect(fresh.people).not.toContain(SEND);
			expect(fresh.people).toContain(way.revealed ? SOLO_AFTER : SOLO_BEFORE);
			expect(now).toEqual(fresh);
		});

		test(`link_yard_after_login_again_has_the_invite_entry_and_it_opens_the_sheet__${way.id}`, async ({ context }) => {
			const a = await loginAgainOnOpenYard(context, ownSeason(), way);
			await expect(entryButtons(a)).toHaveCount(1);
			await entryButtons(a).click();
			const day = way.revealed ? null : REVEAL_DAY;
			await expect(await cardReady(inviteSheet(a))).toHaveAttribute('alt', altWithSender(OWNER_NICKNAME, TITLE, day));
		});
	}
});
