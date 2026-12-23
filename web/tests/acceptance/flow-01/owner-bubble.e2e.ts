// 초대 말풍선의 말하는 이 줄(이슈 #188 할 일 3): 주인 닉네임이 빈 시즌은 "회고에 초대받았어요", 있으면 "{주인}님이 회고에 초대했어요".
// 명세: design/current/flow-01-entry.md 2-1·2-1N, 문구 2·52(12-07 1차 Q10-11 3-A), contracts/seasons.md InviteSeason.owner_nickname(#99:
// 주인이 없거나 닉네임이 NULL이면 null). 본문 두 줄·자리·누름은 2-1 그대로(entry.e2e.ts가 본다).
import { expect, test, type Page } from '@playwright/test';
import { installApi, type FakeApi } from './fake-api';
import { SAME_YEAR_REVEAL_AT, YARD_PATH, pinDeviceClock, questionSheet, statusWith, tree } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 문구 52 */
const OWNERLESS = '회고에 초대받았어요';
/** 문구 2 본문(12-06 8차 2). 가짜 시즌의 공개일은 서울 2026-12-25, 기기는 같은 해(#717: 실제 날짜에 기대지 않는다) */
const BODY = /답을 하나 남겨 주세요\.\s*12월 25일에 함께 공개돼요\./;

/** 시즌 응답(GET /invites/{code}, 로그인했으면 요약의 season도)에 owner_nickname을 둔다 */
function withOwner(api: FakeApi, owner: string | null): void {
	api.on('GET /invites/{code}', (call, a) => {
		const r = a.defaultReply(call);
		if (r.status !== 200) return r;
		return { status: 200, body: { season: { ...a.season(), owner_nickname: owner } } };
	});
	api.on('GET /invites/{code}/summary', (call, a) => {
		const r = a.defaultReply(call);
		if (r.status !== 200) return r;
		const s = a.summary();
		return { status: 200, body: { ...s, season: { ...s.season, owner_nickname: owner } } };
	});
}

/** 첫 진입의 초대 말풍선(본문 글로 찾는다) */
async function inviteBubble(page: Page) {
	await page.goto(YARD_PATH);
	await expect(tree(page)).toBeVisible();
	const bubble = statusWith(page, BODY);
	await expect(bubble).toBeVisible();
	return bubble;
}

test.describe('invite bubble speaker line', () => {
	test.beforeEach(async ({ page }) => {
		await pinDeviceClock(page);
	});

	test('ownerless_season_bubble_says_invited_to_a_retrospect_above_the_same_body', async ({ page }) => {
		const api = await installApi(page, { revealAt: SAME_YEAR_REVEAL_AT });
		withOwner(api, null);
		const bubble = await inviteBubble(page);
		const text = (await bubble.innerText()).replace(/\s+/g, ' ').trim();
		expect(text).toMatch(new RegExp(`^${OWNERLESS}\\s*답을 하나 남겨 주세요\\.\\s*12월 25일에 함께 공개돼요\\.$`));
		// 주인 이름 자리를 비운 말("님이", "null")이 아니다
		expect(text).not.toContain('님이');
		expect(text).not.toContain('초대했어요');
		expect(text).not.toMatch(/null|undefined/);
	});

	test('ownerless_season_bubble_line_is_the_same_for_a_logged_in_visitor', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: '털실', revealAt: SAME_YEAR_REVEAL_AT });
		withOwner(api, null);
		const bubble = await inviteBubble(page);
		await expect(bubble).toContainText(OWNERLESS);
		await expect(bubble).not.toContainText('님이');
	});

	test('tapping_the_ownerless_bubble_passes_through_to_the_tree_like_2_1', async ({ page }) => {
		const api = await installApi(page, { revealAt: SAME_YEAR_REVEAL_AT });
		withOwner(api, null);
		const bubble = await inviteBubble(page);
		await expect(bubble).toContainText(OWNERLESS);
		const box = await bubble.boundingBox();
		if (!box) throw new Error('말풍선 상자가 없다');
		await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
		await expect(questionSheet(page)).toBeVisible();
	});
});
