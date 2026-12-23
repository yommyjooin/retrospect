// 초대 말풍선 본문은 시즌 상태에 따라 셋이다(#717 Q1-717a, 12-23 대표 B).
// 명세: docs/design/flows/01-entry.md 화면 순서 2 "본문" 표(열린 시즌 × 공개 전 / 열린 시즌 × 공개 후 / 닫힌 시즌(공개 전·후)),
// "공개 전·후는 지금 보이는 마당 그림과 같은 기준(web-client.md 3-4: 기기 시계와 공개 시각)으로 가른다. 둘이 어긋나는 화면이 없다.
// 말풍선이 떠 있는 동안 마당 그림이 공개 후로 바뀌면 본문도 함께 바뀐다"(PM 판단 12-23, f6184abc), "처음 한 번"은 시즌마다 하나,
// 공개 후에도 초대 말풍선이 뜨는 진입에는 첫 진입 안내가 없다, 분기표 "처음 온 사람 × 공개 전·공개 후·닫힌 시즌 × 공개 전·후",
// "로그인한 사람 × 이 시즌 처음", 00-common-states.md 0-16 초대 말풍선 줄(날짜는 열린 시즌 × 공개 전만), 문구 docs/content/reveal-after-invite-copy-717.md.
// 말하는 이 줄은 셋 모두 그대로("{주인}님이 회고에 초대했어요" / 닉네임 없으면 "회고에 초대받았어요"). 처음 한 번, 누를 때까지(01 Q1-2).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { CODE } from '../flow-03/fake-api';
import {
	AFTER_REVEAL_NOW,
	BEFORE_REVEAL_NOW,
	BODY,
	OWNER,
	REVEAL_AT,
	REVEAL_DAY,
	anyTree,
	closeInviteBubble,
	expectBodyMatchesPicture,
	expectBubble,
	expectNoRevealDate,
	expectYardPicture,
	inviteBubble,
	installWorld,
	openInvite,
	otherStatusText,
	speakerStyle,
	speakerLine,
	type World
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 공개 시각 − 1ms, 공개 시각 */
const ONE_MS_BEFORE_REVEAL = new Date(Date.parse(REVEAL_AT) - 1).toISOString();
/** 공개 시각 − 1분 */
const ONE_MINUTE_BEFORE_REVEAL = new Date(Date.parse(REVEAL_AT) - 60_000).toISOString();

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

test.describe('bubble body follows the yard picture: device clock and reveal time (01 화면 순서 2, web-client.md 3-4)', () => {
	test('after_reveal_yard_and_after_reveal_body_when_the_device_clock_is_past_reveal_at_while_the_server_is_before', async ({
		page
	}) => {
		// 기기: 서울 2026-12-26 12:00(공개 시각 뒤). 서버: 2026-12-20 12:00(공개 전, 공개일 질문 text null). 마당 그림을 따른다
		await installWorld(page, { serverNow: BEFORE_REVEAL_NOW, device: AFTER_REVEAL_NOW, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectYardPicture(page, 'after');
		await expectBubble(bubble, speakerLine(null), BODY.openAfterReveal);
		await expectNoRevealDate(bubble);
	});

	test('before_reveal_yard_and_before_reveal_body_when_the_device_clock_is_before_reveal_at_while_the_server_is_after', async ({
		page
	}) => {
		// 기기: 서울 2026-12-20 12:00(공개 전). 서버: 2026-12-26 12:00(공개 후, 공개일 질문 text 있음)
		await installWorld(page, { serverNow: AFTER_REVEAL_NOW, device: BEFORE_REVEAL_NOW, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectYardPicture(page, 'before');
		await expectBubble(bubble, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
	});

	test('before_reveal_yard_and_body_when_the_device_clock_is_one_ms_before_reveal_at', async ({ page }) => {
		// 경계: 기기 시계를 공개 시각 − 1ms에 멈춘다(서버도 같은 때)
		await installWorld(page, { serverNow: ONE_MS_BEFORE_REVEAL, closed: false, deviceFixed: true });
		const bubble = await openInvite(page, CODE);
		await expectYardPicture(page, 'before');
		await expectBubble(bubble, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
	});

	test('after_reveal_yard_and_body_when_the_device_clock_is_exactly_reveal_at', async ({ page }) => {
		// 경계: 공개 = 지금 >= 공개 시각. 기기 시계를 정확히 공개 시각에 멈춘다(서버도 같은 때)
		await installWorld(page, { serverNow: REVEAL_AT, closed: false, deviceFixed: true });
		const bubble = await openInvite(page, CODE);
		await expectYardPicture(page, 'after');
		await expectBubble(bubble, speakerLine(null), BODY.openAfterReveal);
	});

	test('passing_reveal_time_while_the_bubble_is_up_keeps_the_body_matching_the_yard_picture', async ({ page }) => {
		// 공개 1분 전에 들어와 말풍선이 떠 있는 채로 기기 시계를 2분 넘긴다(공개 시각을 지남).
		// 명세: 마당 그림이 공개 후로 바뀌면 본문도 함께 바뀐다. 그림이 그대로면(web-client.md 3-4 "다음 진입 때") 본문도 그대로. 어긋나는 화면이 없다
		await installWorld(page, { serverNow: ONE_MINUTE_BEFORE_REVEAL, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectYardPicture(page, 'before');
		await expectBubble(bubble, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
		await page.clock.runFor(120_000);
		await expect(bubble, '말풍선은 누를 때까지 떠 있다').toBeVisible();
		await expectBodyMatchesPicture(page, bubble);
	});
});

/**
 * 초대 말풍선 상자 안에서, 말풍선을 빼고 그 점 바로 아래에 있는 누를 수 있는 것(button·a·role=button)이 트리 버튼("트리: …")인 점.
 * 말풍선 가운데에 가까운 점부터 4px 격자로 찾는다. 클래스 이름을 보지 않는다
 */
async function treePointUnderBubble(page: Page, bubble: Locator): Promise<{ x: number; y: number }> {
	await anyTree(page).first().evaluate((e) => e.setAttribute('data-td-tree', ''));
	await bubble.evaluate((e) => e.setAttribute('data-td-bubble', ''));
	const at = await page.evaluate(() => {
		const b = document.querySelector('[data-td-bubble]');
		if (!b) return null;
		const r = b.getBoundingClientRect();
		const cx = r.left + r.width / 2;
		const cy = r.top + r.height / 2;
		const pts: { x: number; y: number; d: number }[] = [];
		for (let x = r.left + 2; x <= r.right - 2; x += 4)
			for (let y = r.top + 2; y <= r.bottom - 2; y += 4) pts.push({ x, y, d: Math.hypot(x - cx, y - cy) });
		pts.sort((p, q) => p.d - q.d);
		for (const pt of pts) {
			const under = document.elementsFromPoint(pt.x, pt.y).filter((e) => !b.contains(e));
			const hit = under.map((e) => e.closest('button, a, [role="button"]')).find((e) => e !== null);
			if (hit && hit.hasAttribute('data-td-tree')) return { x: pt.x, y: pt.y };
		}
		return null;
	});
	if (!at) throw new Error('말풍선 아래가 트리인 점이 없다');
	return at;
}

test.describe('no entry hint on an entry with the invite bubble after reveal (01 화면 순서 2)', () => {
	test('after_reveal_entry_with_the_invite_bubble_shows_no_entry_hint_until_the_next_entry', async ({ page }) => {
		await installWorld(page, { serverNow: AFTER_REVEAL_NOW, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openAfterReveal);
		// 초대 말풍선 말고 글이 있는 status(첫 진입 안내 등)는 없다
		const others = otherStatusText(page);
		await expect(others).toHaveCount(0);
		await page.clock.runFor(1_000);
		await expect(others).toHaveCount(0);
		// 말풍선을 닫은 뒤에도 같은 진입에는 안내가 뜨지 않는다(다음 진입으로 미룸).
		// 안내는 약 2.5초 뒤, 또는 누름·키로 사라진다. 그래서 기기 시계를 멈추고(안내가 떠 있으면 떠 있는 채로) 키를 누르지 않고 본다
		const now = await page.evaluate(() => Date.now());
		await page.clock.pauseAt(now + 2_000);
		// 말풍선 위의 누름은 아래로 지나간다(01 화면 순서 2). 아래가 얼굴이면 얼굴 말풍선이 열리므로(폭에 따라 자리가 다르다),
		// 말풍선 안에서 바로 아래 누를 수 있는 것이 트리인 점을 골라 누른다
		const at = await treePointUnderBubble(page, bubble);
		await page.touchscreen.tap(at.x, at.y);
		await expect(inviteBubble(page)).toHaveCount(0);
		// 누름이 트리로 지나가 읽기 시트가 열린다. 그 위에서도, 뒤로 가기로 시트를 닫은 뒤에도(Esc 없이) 안내가 없다
		await expect(page.getByRole('dialog')).toBeVisible();
		await expect(others).toHaveCount(0);
		await page.goBack();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(others).toHaveCount(0);
		await page.clock.runFor(1_000);
		await expect(others).toHaveCount(0);
		// 대조: 다음 진입에는 첫 진입 안내가 뜬다(07: 함께하지 않은 사람은 매번). 위 셀렉터가 안내를 실제로 찾는다는 증거
		await page.clock.resume();
		await page.reload();
		await expect(anyTree(page).first()).toBeVisible();
		await expect(others.first()).toBeVisible();
		await expect(inviteBubble(page)).toHaveCount(0);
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
			await closeInviteBubble(page, bubble);
			// 다시 들어오면 이 기기에서는 다시 뜨지 않는다
			await page.reload();
			await expect(anyTree(page).first()).toBeVisible();
			await page.clock.runFor(1_000);
			await expect(inviteBubble(page)).toHaveCount(0);
		});
	}
});

test.describe('speaker line looks the same before and after reveal (01 분기표 "초대 말풍선 규칙은 공개 전과 같다", system.md --t-label·--tx-meta)', () => {
	test('speaker_line_has_the_same_weight_size_and_color_before_and_after_reveal', async ({ page }) => {
		// 공개 전 그림에서 말풍선을 연다(누르지 않아 "봄"이 남지 않는다)
		await installWorld(page, { serverNow: BEFORE_REVEAL_NOW, closed: false });
		const before = await openInvite(page, CODE);
		await expectYardPicture(page, 'before');
		await expectBubble(before, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
		const beforeStyle = await speakerStyle(before, speakerLine(null));
		// 기기 시계를 공개 뒤로 옮겨 다시 들어온다: 공개 후 그림, 같은 시즌의 초대 말풍선
		await page.clock.setSystemTime(new Date(AFTER_REVEAL_NOW));
		await page.reload();
		await expectYardPicture(page, 'after');
		const after = inviteBubble(page);
		await expect(after).toBeVisible();
		await expectBubble(after, speakerLine(null), BODY.openAfterReveal);
		const afterStyle = await speakerStyle(after, speakerLine(null));
		expect(afterStyle, '공개 후 말하는 이 줄').toEqual(beforeStyle);
		// system.md 라벨: 본문체 700, 14px(말하는 이 줄)
		expect(beforeStyle.fontWeight).toBe('700');
		expect(beforeStyle.fontSize).toBe('14px');
	});
});

test.describe('"first time only" is one record per season (PM 판단 12-23)', () => {
	test('bubble_dismissed_before_reveal_is_not_shown_again_after_reveal', async ({ page }) => {
		await installWorld(page, { serverNow: BEFORE_REVEAL_NOW, closed: false });
		const bubble = await openInvite(page, CODE);
		await expectBubble(bubble, speakerLine(null), BODY.openBeforeReveal(REVEAL_DAY));
		await closeInviteBubble(page, bubble);
		// 기기 시계가 공개 뒤로 지난 다음 진입: 공개 후 그림이어도 초대 말풍선(공개 후 문구)은 다시 뜨지 않는다
		await page.clock.setSystemTime(new Date(AFTER_REVEAL_NOW));
		await page.reload();
		await expectYardPicture(page, 'after');
		await page.clock.runFor(1_000);
		await expect(inviteBubble(page)).toHaveCount(0);
	});
});
