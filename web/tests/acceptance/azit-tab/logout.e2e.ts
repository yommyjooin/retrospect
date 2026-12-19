// 로그아웃과 장면 봄 표시(#489): 더보기 로그아웃 뒤 기기에 seen:keepsake-*와 seen:furniture-bookshelf가 없다. 다른 seen:*(둘러보기 등)는 남는다.
// 같은 기기에 다른 계정으로 로그인하면 앞 계정의 장면 표시가 없다(첫 책장 장면이 다시 뜬다).
// 명세: docs/design/flows/11-azit-diary.md 첫 책장 표 "언제"(로그아웃 때 지움), 도착 장면 표 "로그아웃"(같은 기기의 다른 계정이 장면을 놓치지 않게),
// 12/25 경계 "계정 삭제"(로그아웃처럼 지운다, 이 파일은 로그아웃만 본다), requirements/azit.md 경계 "로그아웃".
// 가짜 API는 다이어리의 것과 계정 바꾸기 손잡이(../diary/accounts.ts: 더보기 로그아웃, 웹 첫 주소 번호 로그인)를 쓴다. 둘 다 둘러보기 키를 미리 적지 않는다.
import { expect, test, type Page } from '@playwright/test';
import { installApi as installDiaryApi, type FakeApi as DiaryApi } from '../diary/fake-api';
import { DIARY_PATH, diaryHeading } from '../diary/helpers';
import { addAccounts, logInAsB, logOutFromMore, type Accounts } from '../diary/accounts';
import {
	AZIT_PATH,
	AZIT_TAB_ON,
	SHELF_KEY,
	TOUR_KEYS,
	keepsakeKey,
	pathOf,
	placeButton,
	seenKeys,
	shelfTitle,
	storageValue,
	waitRoom
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 둘러보기·첫 진입 안내 봄 키(로그아웃 뒤에도 남는 seen:*) */
const OTHER_SEEN = [...TOUR_KEYS, 'seen:hint-7K3MQ9TD'];
const SCENE_SEEN = [keepsakeKey(2025), keepsakeKey(2026), SHELF_KEY];

async function setUp(page: Page): Promise<{ api: DiaryApi; acc: Accounts }> {
	const api = await installDiaryApi(page, { loggedIn: true, seasons: [] });
	const acc: Accounts = { who: 'A', bDiaryCalls: 0 };
	addAccounts(api, acc);
	api.on('GET /me/azit', () =>
		acc.who === null
			? undefined
			: { status: 200, body: { nickname: acc.who === 'A' ? '털실' : '솔방울', icon: null, keepsakes: [], bubbles: [] } }
	);
	return { api, acc };
}

/** 기기에 seen:* 키를 적고 다시 불러온다(앱이 시작할 때 본 상태) */
async function seedSeen(page: Page, keys: readonly string[]): Promise<void> {
	await page.evaluate((ks) => {
		for (const k of ks) localStorage.setItem(k, JSON.stringify({ v: 1, seenAt: new Date().toISOString() }));
	}, keys);
	await page.reload();
	await expect(diaryHeading(page)).toBeVisible();
}

test('logout_clears_the_keepsake_and_bookshelf_scene_marks_but_keeps_other_seen_marks', async ({ page }) => {
	await setUp(page);
	await page.goto(DIARY_PATH);
	await expect(diaryHeading(page)).toBeVisible();
	await seedSeen(page, [...SCENE_SEEN, ...OTHER_SEEN]);
	expect(await seenKeys(page)).toEqual([...SCENE_SEEN, ...OTHER_SEEN].sort());
	await logOutFromMore(page);
	await expect.poll(() => seenKeys(page)).toEqual([...OTHER_SEEN].sort());
	for (const k of SCENE_SEEN) expect(await storageValue(page, k), k).toBeNull();
});

test('another_account_on_the_same_device_gets_the_bookshelf_scene_again', async ({ page }) => {
	test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): 첫 책장 장면이 없다');
	const { acc } = await setUp(page);
	// 계정 A가 아지트를 처음 열어 책장 장면을 본다(화면이 키를 적는다)
	await page.goto(AZIT_PATH);
	await expect(shelfTitle(page)).toBeVisible();
	await expect.poll(() => storageValue(page, SHELF_KEY)).not.toBeNull();
	await placeButton(page).click();
	await waitRoom(page);
	await logOutFromMore(page);
	expect(await storageValue(page, SHELF_KEY)).toBeNull();
	// 같은 기기에 계정 B로 로그인해 아지트를 열면 장면이 다시 뜬다
	await logInAsB(page, acc);
	await page.goto(AZIT_PATH);
	await expect.poll(() => pathOf(page)).toBe(AZIT_PATH);
	await expect(shelfTitle(page)).toBeVisible();
	await expect(placeButton(page)).toBeVisible();
});
