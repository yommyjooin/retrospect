// `/`가 든 닉네임의 아지트(#512): 읽기 시트 [함께한 사람]에서 "별/달"을 누르면 그 아지트가 열리고, 서버가 받는 닉네임이 "별/달"이다.
// 그 아지트에서 시즌을 누르면 시즌 안 화면이 열리고 답 목록의 author_nickname이 "별/달"이다.
// 명세: contracts/azits.md "GET /azits/{nickname}" 경로 nickname(#512: `/azits/` 뒤 경로 전체를 URL 디코딩, `/a/b`와 `/a%2Fb`는 둘 다 "a/b"),
// answers.md GET /invites/{code}/answers author_nickname(#501). 닉네임 규칙은 `/`를 허용한다.
// 마당·읽기 시트는 흐름 03 ① 가짜 API(entry.e2e.ts와 같다), 아지트 조회는 이 파일이 그 위에 덮는 page.route로 준다
// (나중에 건 route가 먼저 받는다). 화면 주소의 모양(`%2F`인지)은 보지 않는다.
import { expect, test, type Page } from '@playwright/test';
import {
	API_ORIGIN,
	CODE,
	DEFAULT_TITLE,
	REVEAL_AT,
	installApi as installAfterApi,
	standardSeeds
} from '../flow-03/fake-api';
import { openReadSheet, openYard, peopleTab, personRows, readSheet } from '../flow-03/helpers';
import { iconFor } from './fake-api';
import { escapeRe, headerText, seasonRow } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const SLASHED = '별/달';
const SLASHED_BODY = '별/달이 남긴 답, 겨울밤 산책';

/** 가짜 GET /azits/…: 받은 닉네임(경로 전체 URL 디코딩)을 모으고, 별/달이면 흐름 03 시즌 하나로 200 */
async function routeAzits(page: Page): Promise<string[]> {
	const received: string[] = [];
	await page.route(`${API_ORIGIN}/azits/**`, async (route) => {
		const req = route.request();
		const origin = req.headers()['origin'];
		const headers = {
			'access-control-allow-origin': origin ?? '*',
			...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
			'cache-control': 'no-store'
		};
		if (req.method() === 'OPTIONS') {
			await route.fulfill({
				status: 204,
				headers: {
					...headers,
					'access-control-allow-methods': 'GET',
					'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*'
				}
			});
			return;
		}
		const raw = new URL(req.url()).pathname.slice('/azits/'.length);
		let nickname = raw;
		try {
			nickname = decodeURIComponent(raw);
		} catch {
			// 깨진 인코딩은 그대로 둔다
		}
		received.push(nickname);
		const ok = nickname === SLASHED;
		await route.fulfill({
			status: ok ? 200 : 404,
			headers: { ...headers, 'content-type': 'application/json' },
			body: JSON.stringify(
				ok
					? {
							nickname: SLASHED,
							icon: iconFor(7),
							keepsakes: [{ object_type: 'tree', year: 2026, state: 'received', reveal_at: null }],
							seasons: [{ title: DEFAULT_TITLE, reveal_at: REVEAL_AT, invite_code: CODE }],
							next_cursor: null,
							bubbles: []
						}
					: { error: 'not_found' }
			)
		});
	});
	return received;
}

/** 공개 후 마당 → 읽기 시트 [함께한 사람] → 별/달의 아지트 링크를 누른다 */
async function openSlashedAzitFromPeople(page: Page): Promise<void> {
	await openYard(page);
	await openReadSheet(page);
	await peopleTab(page).click();
	await expect(personRows(page).first()).toBeVisible();
	await readSheet(page)
		.getByRole('link', { name: new RegExp(escapeRe(SLASHED)) })
		.click();
}

test('slash_nickname_from_people_tab_opens_the_azit_asking_the_server_for_that_nickname', async ({ page }) => {
	await installAfterApi(page, {
		seeds: [...standardSeeds(), { by: SLASHED, q: 0, body: SLASHED_BODY, at: '2026-12-08T01:00:00Z' }]
	});
	const received = await routeAzits(page);
	await openSlashedAzitFromPeople(page);
	await expect(seasonRow(page, DEFAULT_TITLE)).toBeVisible();
	expect(received.length, 'GET /azits/… 를 불렀다').toBeGreaterThanOrEqual(1);
	expect(received, '서버가 받은 닉네임은 모두 "별/달"').toEqual(received.map(() => SLASHED));
	expect(await headerText(page)).toContain(SLASHED);
});

test('slash_nickname_azit_season_page_filters_answers_by_that_nickname', async ({ page }) => {
	const api = await installAfterApi(page, {
		seeds: [...standardSeeds(), { by: SLASHED, q: 0, body: SLASHED_BODY, at: '2026-12-08T01:00:00Z' }]
	});
	await routeAzits(page);
	await openSlashedAzitFromPeople(page);
	await seasonRow(page, DEFAULT_TITLE).click();
	await expect(page.getByRole('article').filter({ hasText: SLASHED_BODY })).toBeVisible();
	const answerCalls = api.calls.filter(
		(c) => c.method === 'GET' && /\/answers$/.test(new URL(c.url).pathname) && new URL(c.url).searchParams.has('author_nickname')
	);
	expect(answerCalls.length, 'author_nickname을 붙인 답 목록 요청').toBeGreaterThanOrEqual(1);
	for (const c of answerCalls) {
		expect(new URL(c.url).searchParams.getAll('author_nickname'), c.url).toEqual([SLASHED]);
	}
});
