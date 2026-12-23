// 초대 말풍선 본문은 시즌 상태에 따라 셋이다(#717 Q1-717a, 12-23 대표 B).
// 명세: docs/design/flows/01-entry.md 화면 순서 2 "본문" 표(열린 시즌 × 공개 전 / 열린 시즌 × 공개 후 / 닫힌 시즌(공개 전·후)),
// "공개 전·후는 공개 시각(서버의 단계 값)으로 가른다. 기기 시계로 가르지 않는다", 분기표 "처음 온 사람 × 공개 전·공개 후·닫힌 시즌 × 공개 전·후",
// "로그인한 사람 × 이 시즌 처음", 00-common-states.md 0-16 초대 말풍선 줄(날짜는 열린 시즌 × 공개 전만), 문구 docs/content/reveal-after-invite-copy-717.md.
// 말하는 이 줄은 셋 모두 그대로("{주인}님이 회고에 초대했어요" / 닉네임 없으면 "회고에 초대받았어요"). 처음 한 번, 누를 때까지(01 Q1-2).
import { expect, test } from '@playwright/test';
import { CODE } from '../flow-03/fake-api';
import {
	AFTER_REVEAL_NOW,
	BEFORE_REVEAL_NOW,
	BODY,
	OWNER,
	REVEAL_AT,
	REVEAL_DAY,
	anyTree,
	expectBubble,
	expectNoRevealDate,
	inviteBubble,
	installWorld,
	openInvite,
	speakerLine,
	type World
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 공개 시각 − 1ms, 공개 시각 */
const ONE_MS_BEFORE_REVEAL = new Date(Date.parse(REVEAL_AT) - 1).toISOString();

type State = {
	id: string;
	world: Pick<World, 'serverNow' | 'closed'>;
	body: readonly [string, string];
	dated: boolean;
};

const STATES: State[] = [
	{
		id: 'open_season_before_reveal',
		world: { serverNow: BEFORE_REVEAL_NOW, closed: false },
		body: BODY.openBeforeReveal(REVEAL_DAY),
		dated: true
	},
	{
		id: 'open_season_after_reveal',
		world: { serverNow: AFTER_REVEAL_NOW, closed: false },
		body: BODY.openAfterReveal,
		dated: false
	},
	{
		id: 'closed_season_before_reveal',
		world: { serverNow: BEFORE_REVEAL_NOW, closed: true },
		body: BODY.closed,
		dated: false
	},
	{
		id: 'closed_season_after_reveal',
		world: { serverNow: AFTER_REVEAL_NOW, closed: true },
		body: BODY.closed,
		dated: false
	}
];

const OWNERS = [
	{ id: 'owner_named', owner: OWNER },
	{ id: 'ownerless', owner: null }
] as const;

test.describe('first-time visitor: invite bubble body by season state (01 화면 순서 2 표)', () => {
	for (const s of STATES) {
		for (const o of OWNERS) {
			test(`first_time_visitor_${s.id}_bubble_has_the_${s.id}_body_and_the_same_speaker_line_${o.id}`, async ({
				page
			}) => {
				await installWorld(page, { ...s.world, owner: o.owner });
				const bubble = await openInvite(page, CODE);
				await expectBubble(bubble, speakerLine(o.owner), s.body);
				if (!s.dated) await expectNoRevealDate(bubble);
				// 닫힌 시즌은 남길 수 없으니 "남겨 주세요"라고 부탁하지 않는다
				if (s.world.closed) expect(await bubble.innerText()).not.toContain('남겨 주세요');
			});
		}
	}
});

test.describe('logged-in person new to the season gets the same bubble (분기표 "로그인한 사람 × 이 시즌 처음")', () => {
	for (const s of STATES) {
		test(`logged_in_person_new_to_the_season_${s.id}_sees_the_${s.id}_body`, async ({ page }) => {
			await installWorld(page, { ...s.world, loggedIn: true });
			const bubble = await openInvite(page, CODE);
			await expectBubble(bubble, speakerLine(null), s.body);
		});
	}
});

test.describe('season without a reveal question (공개일 질문 0개)', () => {
	test('after_reveal_body_also_for_a_season_without_a_reveal_question', async ({ page }) => {
		await installWorld(page, { serverNow: AFTER_REVEAL_NOW, closed: false, revealQuestion: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openAfterReveal);
	});

	test('before_reveal_body_also_for_a_season_without_a_reveal_question', async ({ page }) => {
		await installWorld(page, { serverNow: BEFORE_REVEAL_NOW, closed: false, revealQuestion: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
	});
});

test.describe('before or after reveal is the server stage, not the device clock (01 화면 순서 2)', () => {
	test('before_reveal_body_when_the_server_says_before_reveal_but_the_device_clock_is_past_reveal_at', async ({
		page
	}) => {
		// 기기: 서울 2026-12-26 12:00(공개 시각 뒤). 서버: 2026-12-20 12:00(공개 전)
		await installWorld(page, { serverNow: BEFORE_REVEAL_NOW, device: AFTER_REVEAL_NOW, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
	});

	test('after_reveal_body_when_the_server_says_revealed_but_the_device_clock_is_before_reveal_at', async ({
		page
	}) => {
		// 기기: 서울 2026-12-20 12:00(공개 전). 서버: 2026-12-26 12:00(공개 후)
		await installWorld(page, { serverNow: AFTER_REVEAL_NOW, device: BEFORE_REVEAL_NOW, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openAfterReveal);
		await expectNoRevealDate(bubble);
	});

	test('before_reveal_body_when_the_server_clock_is_one_ms_before_reveal_at', async ({ page }) => {
		// 경계: 서버는 공개 1ms 전에 멈춰 있다(공개 전). 기기 시계는 같은 때에서 흘러 화면이 뜰 때는 공개 시각을 넘는다
		await installWorld(page, { serverNow: ONE_MS_BEFORE_REVEAL, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
	});

	test('after_reveal_body_when_the_server_clock_is_exactly_reveal_at', async ({ page }) => {
		// 경계: 공개 = clock() >= reveal_at(seasons 계약). 정확히 공개 시각이면 공개 후
		await installWorld(page, { serverNow: REVEAL_AT, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openAfterReveal);
	});
});

test.describe('bubble rules stay the same after reveal and in a closed season (처음 한 번, 누를 때까지)', () => {
	for (const s of STATES.filter((x) => x.id !== 'open_season_before_reveal')) {
		test(`${s.id}_invite_bubble_stays_until_tapped_and_is_not_shown_again_on_reentry`, async ({ page }) => {
			await installWorld(page, s.world);
			const bubble = await openInvite(page, CODE);
			await expectBubble(bubble, speakerLine(null), s.body);
			// 첫 진입 안내(약 2.5초)와 달리 저절로 사라지지 않는다. 기기 시계(가짜)를 10초 앞당겨도 그대로다
			await page.clock.runFor(10_000);
			await expectBubble(bubble, speakerLine(null), s.body);
			// 누르면 닫힌다(그 누름은 아래로 지나간다. 열린 시트가 있으면 닫는다)
			const box = await bubble.boundingBox();
			if (!box) throw new Error('말풍선 상자가 없다');
			await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
			await expect(inviteBubble(page)).toHaveCount(0);
			await page.keyboard.press('Escape');
			await expect(page.getByRole('dialog')).toHaveCount(0);
			// 다시 들어오면 이 기기에서는 다시 뜨지 않는다
			await page.reload();
			await expect(anyTree(page).first()).toBeVisible();
			await page.clock.runFor(1_000);
			await expect(inviteBubble(page)).toHaveCount(0);
		});
	}
});
