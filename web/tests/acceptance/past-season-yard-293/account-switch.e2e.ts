// 지난 시즌 마당에서 로그인이 바뀜(#293): 늦게 온 앞 계정의 응답이 마당을 열지 않는다.
// 명세: docs/architecture/web-client-auth.md 세션 세대, docs/design/flows/09-past-season.md(카드는 지금 계정으로 정한다).
import { expect, test } from '@playwright/test';
import { settle } from '../auth-late-check/helpers';
import {
	A,
	B,
	FRIEND,
	HOST,
	INVITE,
	SUMMARY,
	YARD,
	loginElsewhere,
	logoutElsewhere,
	openMore,
	openTabs,
	watch,
	type Tabs
} from '../login-change/helpers';
import { anyTree, cardLogin, endedTitle, toSeasons, withSeasonKeys } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const MINE = '앞 계정이 남긴 답';

/** 계정이 여럿인 가짜 서버의 시즌을 지난 시즌으로 둔다 */
function makePast({ world }: Tabs): void {
	for (const key of [INVITE, SUMMARY]) {
		const usual = world.api.overrides.get(key);
		world.api.on(key, async (c, a) =>
			withSeasonKeys((await usual?.(c, a)) ?? a.defaultReply(c), { stage: 'past' })
		);
	}
}

for (const to of ['logout', 'other_account'] as const) {
	test(`a_late_summary_of_the_previous_member_does_not_open_the_yard_after_${to}`, async ({ context }) => {
		const t = await openTabs(context, {
			revealed: true,
			owner: HOST,
			answers: [
				{ q: 0, by: FRIEND, body: '눈사람을 만든 날' },
				{ q: 0, by: A, body: MINE }
			],
			seen: [A],
			loggedIn: A
		});
		makePast(t);
		await openMore(t);
		const old = t.world.hold(SUMMARY, () => t.world.account?.id === A.id);
		const seen = await watch(t.a, { 트리: '트리: ', 답: MINE, 친구: FRIEND.nickname }, { fromStart: true });
		await t.a.bringToFront();
		await t.a.goto(YARD);
		await expect.poll(old.count).toBeGreaterThan(0);
		await logoutElsewhere(t);
		if (to === 'other_account') await loginElsewhere(t, B);
		await expect(endedTitle(t.a)).toBeVisible();
		await expect(to === 'logout' ? cardLogin(t.a) : toSeasons(t.a)).toBeVisible();
		old.release();
		await settle(t.a, t.tracker);
		await expect(endedTitle(t.a)).toBeVisible();
		await expect(anyTree(t.a)).toHaveCount(0);
		expect(seen()).toEqual([]);
	});

	test(`an_open_past_yard_turns_into_the_card_after_${to}_in_another_tab`, async ({ context }) => {
		const t = await openTabs(context, {
			revealed: true,
			owner: HOST,
			answers: [{ q: 0, by: A, body: MINE }],
			seen: [A],
			loggedIn: A
		});
		makePast(t);
		await openMore(t);
		await t.a.bringToFront();
		await t.a.goto(YARD);
		await expect(anyTree(t.a)).toBeVisible();
		await logoutElsewhere(t);
		if (to === 'other_account') await loginElsewhere(t, B);
		await expect(to === 'logout' ? cardLogin(t.a) : toSeasons(t.a)).toBeVisible();
		await expect(anyTree(t.a)).toHaveCount(0);
	});
}
