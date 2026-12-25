// 공개 전 마당의 움직임과 시트·말풍선·누름(#765).
// 명세: docs/design/flows/07-after-reveal.md "공개 전 마당 (12-25 #765)" 표(큰 시트가 덮음, 말풍선, 둘러보기, 눈길 위 사람), 시험 문장 5·10·12·19·20·21.
import { expect, test, type Page } from '@playwright/test';
import { LIVING, pauseButton, playButton, runUntilVisible } from '../feedback-714-scene/helpers';
import { phoneLogin } from '../flow-01/helpers';
import { inviteButtons, leaveButton, paper, personBubble, q, questionSheet, tree, waitingPeople, writeRow } from './names';
import { contributeButton, install as installContribute, listHeading, OWNER_FUTURE } from '../contribute-737/helpers';
import { YARD_PATH } from '../flow-02/helpers';
import { pauseBeforeOpen } from '../feedback-714-scene/helpers';
import { nextButton, skipButton, tour } from '../yard-tour/helpers';
import {
	MINE,
	OTHERS,
	SNOW,
	TWO_SLOTS,
	backToYard,
	expectHeld,
	expectMoving,
	openAs,
	openFrozen,
	watchZones
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', actionTimeout: 10_000 });
test.describe.configure({ timeout: 180_000 });

const PARTICIPANT = { mine: MINE, others: OTHERS };
const inviteSheet = (p: Page) => p.getByRole('dialog', { name: '초대장 보내기' });

async function openQuestions(page: Page): Promise<void> {
	await tree(page).click({ force: true });
	await runUntilVisible(page, questionSheet(page));
}

interface Cover {
	id: string;
	/** 마당을 열고 그 화면으로 덮는다 */
	cover: (page: Page) => Promise<void>;
	/** 덮은 화면이 아직 보이나 */
	open: (page: Page) => Promise<boolean>;
}

const dialogsOpen = async (page: Page) =>
	(await page.getByRole('dialog').filter({ visible: true }).count()) > 0 || (await paper(page).isVisible());

const COVERS: readonly Cover[] = [
	{
		id: 'question_sheet',
		cover: async (page) => {
			await openFrozen(page, PARTICIPANT);
			await openQuestions(page);
		},
		open: dialogsOpen
	},
	{
		id: 'writer',
		cover: async (page) => {
			await openFrozen(page, { others: OTHERS });
			await openQuestions(page);
			await writeRow(page, q(0)).click();
			await runUntilVisible(page, paper(page));
		},
		open: dialogsOpen
	},
	{
		id: 'login_sheet',
		cover: async (page) => {
			await openFrozen(page, { loggedIn: false, nickname: null, others: OTHERS });
			await openQuestions(page);
			await writeRow(page, q(0)).click();
			await runUntilVisible(page, paper(page));
			await paper(page).fill('뜨개질');
			await leaveButton(page).click();
			await runUntilVisible(page, phoneLogin(page));
		},
		open: async (page) => (await dialogsOpen(page)) || (await phoneLogin(page).isVisible())
	},
	{
		id: 'contribute_list',
		cover: async (page) => {
			await installContribute(page);
			await pauseBeforeOpen(page, Date.parse('2026-12-20T12:00:01+09:00'));
			await page.goto(YARD_PATH);
			await runUntilVisible(page, tree(page));
			await openQuestions(page);
			await runUntilVisible(page, questionSheet(page).getByText(OWNER_FUTURE, { exact: true }));
			await contributeButton(page).click();
			await runUntilVisible(page, listHeading(page));
		},
		open: async (page) => (await dialogsOpen(page)) || (await listHeading(page).isVisible())
	},
	{
		id: 'invite_sheet',
		cover: async (page) => {
			await openFrozen(page, PARTICIPANT);
			await inviteButtons(page).click();
			await runUntilVisible(page, inviteSheet(page));
		},
		open: dialogsOpen
	},
	{
		id: 'invite_sheet_of_the_owner',
		cover: async (page) => {
			await openAs(page, 'owner');
			await inviteButtons(page).first().click();
			await runUntilVisible(page, inviteSheet(page));
		},
		open: dialogsOpen
	}
];

test.describe('a sheet over the yard (19)', () => {
	for (const { id, cover, open } of COVERS) {
		test(`events_and_snow_hold_under_the_${id}_and_go_on_after_it_closes`, async ({ page }) => {
			await cover(page);
			await page.clock.runFor(1_000);
			await expectHeld(page, id);
			await backToYard(page, () => open(page));
			await expectMoving(page, `${id} 닫은 뒤`);
			await expect(pauseButton(page), '시트가 "정지"를 누르지 않는다').toBeVisible();
		});
	}

	test('a_stopped_yard_stays_stopped_after_a_sheet_opens_and_closes', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await page.clock.runFor(2_500);
		await pauseButton(page).click();
		await expect(playButton(page)).toBeVisible();
		await openQuestions(page);
		await backToYard(page, () => dialogsOpen(page));
		await expect(playButton(page)).toBeVisible();
		await page.clock.runFor(500);
		await expectHeld(page, '정지한 채 시트를 닫은 뒤');
		await playButton(page).click();
		await expectMoving(page, '재생');
	});
});

test.describe('bubbles and people are kept clear (20)', () => {
	test('events_run_while_the_tour_is_up_and_never_cross_its_bubble_skip_or_the_people', async ({ page }) => {
		await openFrozen(page, { ...PARTICIPANT, tourSeen: false });
		await runUntilVisible(page, tour(page));
		const extra = [
			{ why: '둘러보기', at: tour(page) },
			{ why: '건너뛰기', at: skipButton(page) }
		];
		const first = await watchZones(page, TWO_SLOTS, extra);
		expect(first.hits).toEqual([]);
		expect(new Set(first.counts.map((c) => c.drawn)).size, '둘러보기 동안 사건 시계가 간다').toBeGreaterThan(1);
		// 눈길 위 사람을 가리키는 둘째 말풍선: 자리가 바뀌어도 겹치지 않는다
		await nextButton(page).click();
		await expect(tour(page)).toBeVisible();
		await page.clock.runFor(500);
		expect((await watchZones(page, TWO_SLOTS, extra)).hits).toEqual([]);
	});

	test('events_never_cross_people_chip_head_tabs_or_the_first_bubbles', async ({ page }) => {
		await openFrozen(page, { others: OTHERS });
		const r = await watchZones(page, TWO_SLOTS);
		expect(r.hits).toEqual([]);
		expect(r.drawnShots, '재는 동안 그린 것이 있다').toBeGreaterThan(0);
	});

	test('with_a_person_bubble_open_events_go_on_and_stay_off_it', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await page.getByRole('button', { name: '몽글', exact: true }).click();
		await runUntilVisible(page, personBubble(page, '몽글'));
		const r = await watchZones(page, TWO_SLOTS, [{ why: '사람 말풍선', at: personBubble(page, '몽글') }]);
		expect(r.hits).toEqual([]);
		expect(new Set(r.counts.map((c) => c.drawn)).size, '말풍선이 열려도 사건이 계속된다').toBeGreaterThan(1);
	});
});

test.describe('presses go through (5, 10, 21)', () => {
	/** 이 상자 안 6px 격자에서 맨 위가 눈·살아 있는 마당인 점 */
	const covered = (page: Page, b: { x: number; y: number; width: number; height: number }) =>
		page.evaluate(
			({ r, sel }) => {
				const out: string[] = [];
				for (let x = r.x + 2; x < r.x + r.width; x += 6)
					for (let y = r.y + 2; y < r.y + r.height; y += 6)
						if (document.elementFromPoint(x, y)?.closest(sel)) out.push(`${Math.round(x)},${Math.round(y)}`);
				return out;
			},
			{ r: b, sel: `${LIVING}, ${SNOW}` }
		);

	test('pressing_a_person_under_the_snow_opens_that_persons_bubble', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await expect(page.locator(SNOW)).toHaveCount(2);
		const b = await page.getByRole('button', { name: '몽글', exact: true }).boundingBox();
		if (!b) throw new Error('몽글 상자가 없다');
		expect(await covered(page, b)).toEqual([]);
		await page.getByRole('button', { name: '몽글', exact: true }).click();
		await runUntilVisible(page, personBubble(page, '몽글'), 2_000);
	});

	test('pressing_a_back_figure_under_the_snow_opens_its_nameless_bubble', async ({ page }) => {
		await openFrozen(page, { others: OTHERS });
		await expect(page.locator(SNOW)).toHaveCount(2);
		// 처음 뜨는 말풍선이 지나간 뒤
		await page.clock.runFor(8_000);
		await waitingPeople(page).first().click();
		await runUntilVisible(page, page.getByRole('status').filter({ hasText: '답을 하나 남기면 누구인지 보여요' }), 2_000);
	});

	test('pressing_the_tree_through_the_layers_opens_the_question_sheet', async ({ page }) => {
		await openFrozen(page, PARTICIPANT);
		await expect(page.locator(SNOW)).toHaveCount(2);
		const b = await tree(page).boundingBox();
		if (!b) throw new Error('트리 상자가 없다');
		expect(await covered(page, b)).toEqual([]);
		await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
		await runUntilVisible(page, questionSheet(page), 3_000);
	});
});
