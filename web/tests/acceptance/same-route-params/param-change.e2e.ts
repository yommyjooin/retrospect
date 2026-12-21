// 같은 라우트에서 주소 인자만 바뀌면 새 인자로 다시 불러온다(#625, #609 QA 1차 권고 2).
// 로그인이 필요한 화면(web-client-auth.md 2-2 11의 목록)은 주소의 인자(시즌 코드, 시즌 id, 닉네임)를 보고 그 화면을 불러온다.
// 같은 라우트에서 인자만 바뀌어도(SvelteKit은 같은 page 부품을 다시 쓴다) 다음이 참이다:
// 1. 새 인자의 내용이 보이고, 앞 인자의 내용이 남지 않는다(이슈 #625 "틀렸다면 보일 증거": 앞 시즌의 내용이 남음).
// 2. 같은 화면을 두 번 불러오지 않는다: 한 인자를 여는 동안 같은 요청이 겹치지 않고, 인자가 바뀐 뒤 앞 인자로 다시 부르지 않는다.
// 3. 401은 지금 주소 기준으로 따른다: 인자가 바뀐 뒤의 화면이 받은 401 → 웹 첫 주소(2-3 "401" 줄, flows 10 "다른 기기에서 계정을 지움",
//    flows 11 남의 아지트 경계·다이어리 `401` 줄). 앞 인자가 보낸 요청의 늦은 401도 지금 화면(로그인이 필요한 화면)의 규칙대로
//    웹 첫 주소로 간다(2-2 15 "지금 화면은 자기 규칙대로 따른다", flows 01-entry 12절 "떠난 화면이 보낸 요청의 늦은 `401`" 줄).
// 4. 앞 인자가 보낸 요청의 늦은 200은 새 인자의 화면에 그려지지 않는다(1과 같은 이유).
//
// 재현 길: 앱 안에 같은 라우트의 다른 인자로 바로 가는 링크는 없다(README "재현 길"). 그래서 두 가지를 쓴다.
// - 앱 안 이동(appNavigate): 같은 출처 링크를 눌러 SvelteKit이 문서를 다시 불러오지 않고 옮긴다(goto와 같은 길).
// - 기록 이동(historyGo): 앱 안 링크로 쌓인 기록에서 뒤로 가기를 길게 눌러 두 칸 앞의 다른 인자로 바로 간다(history.go(-2)).
//   이 길은 실제 사용자의 길이다. 다이어리는 화면의 링크(표지·아래 탭)만으로 기록을 쌓는다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { installApi as installFlow04Api } from '../flow-04/fake-api';
import { installApi as installDiaryApi } from '../diary/fake-api';
import {
	B1,
	B2,
	BB1,
	BB2,
	PRIVATE_CONFIRM,
	Q1,
	ROW_PRIVATE,
	T_BOOK,
	T_YEAR_END,
	book,
	chooseAction,
	enterSeason,
	privateSheet,
	seasonPathOf,
	tabItem,
	yearEnd
} from '../diary/helpers';
import { installApi as installAzitApi } from '../azit-visit/fake-api';
import {
	CODE_BOOK,
	CODE_XMAS,
	O,
	O_BODY_A,
	O_BODY_C,
	SEASON_EMPTY,
	SEASON_OWNER,
	T_BOOK as AZ_T_BOOK,
	T_LAST_YEAR,
	T_XMAS,
	roomPath,
	seasonPath,
	seasonRow,
	world
} from '../azit-visit/helpers';
import {
	appNavigate,
	delayRequests,
	expectFirstAddress,
	expectNoneVisible,
	historyGo,
	pathname,
	recordGets,
	repeated,
	seenOn,
	settle,
	trackApi,
	watchTexts
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 한 화면의 준비: 가짜 서버를 걸고 두 인자의 주소를 정한다(페이지는 아직 열지 않는다) */
interface Ready {
	/** 앞 인자의 주소 */
	a: string;
	/** 새 인자의 주소(같은 라우트) */
	b: string;
	/** 기록 이동에서 a와 b 사이에 거치는 다른 화면 */
	via: string;
	/** 앞 인자만의 요청을 가리는 글(경로 + 검색 줄, 디코딩). 인자가 바뀐 뒤 이 글이 든 GET이 없어야 한다 */
	aKeys: string[];
	/** 서버 세션이 끝난다(30일 만료·다른 기기에서 계정 삭제. 다른 탭 알림 없음). 그 뒤 도착한 요청은 401 */
	endSession: () => void;
}

interface Screen {
	id: string;
	/** 앞 인자에만 보이는 글 */
	aOnly: readonly (string | RegExp)[];
	/** 새 인자에만 보이는 글(없으면 bReady만 본다) */
	bOnly: readonly (string | RegExp)[];
	aReady: (p: Page) => Locator;
	bReady: (p: Page) => Locator;
	setup: (p: Page) => Promise<Ready>;
	/** 앞 인자의 불러오기 요청 경로에 든 글(디코딩, 새 인자의 요청에는 없다). 없으면 늦은 응답 시험을 하지 않는다 */
	aLoadKey?: string;
}

// --- 시즌 관리 /i/{코드}/manage (flows 10-B) ---
const M_TITLE_A = '눈사람 모임';
const M_TITLE_B = '귤밭 모임';
const M_REVEAL_Q_A = '눈사람에게 묻는 공개일 질문은?';
const M_REVEAL_Q_B = '귤밭에서 묻는 공개일 질문은?';
const M_CODE_A = '7K3M-Q9TD';
const M_CODE_B = 'H4NP-2WQX';
/** 관리의 "시즌 이름" 줄(버튼 이름이 "시즌 이름 {이름}"으로 시작, flow-04 helpers manageRow) */
const manageNameRow = (p: Page, title: string) => p.getByRole('button', { name: new RegExp(`^시즌 이름\\s*${title}`) });

const MANAGE: Screen = {
	id: 'season_manage',
	aOnly: [M_TITLE_A, M_REVEAL_Q_A],
	bOnly: [M_TITLE_B, M_REVEAL_Q_B],
	aReady: (p) => manageNameRow(p, M_TITLE_A),
	bReady: (p) => manageNameRow(p, M_TITLE_B),
	aLoadKey: `/invites/${M_CODE_A}`,
	setup: async (page) => {
		const api = await installFlow04Api(page, {
			loggedIn: true,
			seasons: [
				{ title: M_TITLE_A, code: M_CODE_A, revealQuestion: M_REVEAL_Q_A },
				{ title: M_TITLE_B, code: M_CODE_B, revealQuestion: M_REVEAL_Q_B }
			]
		});
		const [sa, sb] = api.owned;
		if (!sa || !sb) throw new Error('관리 시즌 둘');
		return {
			a: `/i/${sa.invite_code}/manage`,
			b: `/i/${sb.invite_code}/manage`,
			via: '/seasons',
			aKeys: [sa.invite_code, sa.id],
			endSession: () => {
				api.loggedIn = false;
			}
		};
	}
};

// --- 다이어리 시즌 안 화면 /diary/{시즌 id} (flows 11 "다이어리 두 단계") ---
// 앞 = 가을 독서 모임(공개 후), 새 = 2026 연말 회고(공개 전, 나만 보기로 바꿀 수 있는 답 Q1)
const DIARY: Screen = {
	id: 'diary_season',
	aOnly: [BB1, BB2, T_BOOK],
	bOnly: [B1, B2, T_YEAR_END],
	aReady: (p) => p.getByText(BB1).first(),
	bReady: (p) => p.getByText(B1).first(),
	setup: async (page) => {
		const api = await installDiaryApi(page, { loggedIn: true, seasons: [yearEnd(), book()] });
		return {
			a: seasonPathOf(api, T_BOOK),
			b: seasonPathOf(api, T_YEAR_END),
			via: '/diary',
			aKeys: api.season(T_BOOK).answers.map((x) => x.id),
			endSession: () => {
				api.loggedIn = false;
			}
		};
	}
};

// --- 남의 아지트 시즌 안 화면 /azit/{닉네임}/{초대 코드} (flows 11 "남의 아지트") ---
const BOOK_BODY = '두꺼운 소설 한 권';

/** aAnswersOf: 앞 인자에서 보이는 답의 주인(그 답 id의 한마디 요청은 앞 인자만의 요청이다) */
async function azitReady(
	page: Page,
	o: { a: string; b: string; via: string; aKeys: string[]; aCode?: string; aAnswersOf?: string }
): Promise<Ready> {
	const api = await installAzitApi(page, { loggedIn: true, ...world() });
	const answerIds =
		o.aCode === undefined
			? []
			: (api.seasonByCode(o.aCode)?.answers.filter((x) => x.by === o.aAnswersOf).map((x) => x.id) ?? []);
	return {
		a: o.a,
		b: o.b,
		via: o.via,
		aKeys: [...o.aKeys, ...answerIds],
		endSession: () => {
			api.loggedIn = false;
		}
	};
}

const AZIT_SEASON: Screen = {
	id: 'other_azit_season',
	aOnly: [O_BODY_A, O_BODY_C, T_XMAS],
	bOnly: [BOOK_BODY, AZ_T_BOOK],
	aReady: (p) => p.getByText(O_BODY_A).first(),
	bReady: (p) => p.getByText(BOOK_BODY).first(),
	aLoadKey: `/invites/${CODE_XMAS}`,
	// 같은 사람(가람)이라 가람 거르기는 두 인자에 모두 있다. 앞 인자만의 요청은 크리스마스 코드와 그 답의 한마디다
	setup: (page) =>
		azitReady(page, {
			a: seasonPath(O, CODE_XMAS),
			b: seasonPath(O, CODE_BOOK),
			via: roomPath(O),
			aKeys: [CODE_XMAS],
			aCode: CODE_XMAS,
			aAnswersOf: O
		})
};

/** 같은 시즌, 다른 사람: 가람의 답 → 솔방울(시즌 주인, 답 없음)의 빈 상태 */
const AZIT_SEASON_OTHER_PERSON: Screen = {
	id: 'other_azit_season_other_person',
	aOnly: [O_BODY_A, O_BODY_C, O],
	bOnly: [SEASON_EMPTY],
	aReady: (p) => p.getByText(O_BODY_A).first(),
	bReady: (p) => p.getByText(SEASON_EMPTY).first(),
	// 같은 시즌 코드라 앞 인자만의 요청은 가람 거르기와 가람의 답의 한마디다
	setup: (page) =>
		azitReady(page, {
			a: seasonPath(O, CODE_XMAS),
			b: seasonPath(SEASON_OWNER, CODE_XMAS),
			via: roomPath(O),
			aKeys: [`author_nickname=${O}`],
			aCode: CODE_XMAS,
			aAnswersOf: O
		})
};

/** 남의 아지트 방 화면 /azit/{닉네임}: 가람(함께한 시즌 셋) → 솔방울(함께한 시즌 하나) */
const AZIT_ROOM: Screen = {
	id: 'other_azit_room',
	aOnly: [AZ_T_BOOK, T_LAST_YEAR, O],
	bOnly: [SEASON_OWNER],
	aReady: (p) => seasonRow(p, AZ_T_BOOK),
	bReady: (p) => seasonRow(p, T_XMAS),
	aLoadKey: `/azits/${O}`,
	setup: (page) => azitReady(page, { a: roomPath(O), b: roomPath(SEASON_OWNER), via: '/seasons', aKeys: [`/azits/${O}`] })
};

const SCREENS: readonly Screen[] = [MANAGE, DIARY, AZIT_SEASON, AZIT_SEASON_OTHER_PERSON, AZIT_ROOM];

/** 앞 인자를 주소로 열고 다 불러올 때까지 */
async function openA(page: Page, s: Screen, r: Ready, tracker: ReturnType<typeof trackApi>): Promise<void> {
	await page.goto(r.a);
	await expect(s.aReady(page)).toBeVisible();
	await settle(page, tracker);
}

/** 새 인자의 화면이 다 그려졌고 앞 인자의 내용이 없다 */
async function expectShowsB(page: Page, s: Screen, r: Pick<Ready, 'a' | 'b'>): Promise<void> {
	expect(pathname(page)).toBe(decodeURIComponent(r.b));
	await expect(s.bReady(page), '새 인자의 내용').toBeVisible();
	await expectNoneVisible(page, s.aOnly, '앞 인자의 내용이 남지 않는다');
}

async function expectShowsA(page: Page, s: Screen, r: Pick<Ready, 'a' | 'b'>): Promise<void> {
	expect(pathname(page)).toBe(decodeURIComponent(r.a));
	await expect(s.aReady(page), '앞 인자의 내용').toBeVisible();
	await expectNoneVisible(page, s.bOnly, '새 인자의 내용이 남지 않는다');
}

for (const s of SCREENS) {
	test.describe(`${s.id}: same route, new params`, () => {
		test(`${s.id}_param_change_in_app_shows_the_new_params_content_and_not_the_previous`, async ({ page }) => {
			const r = await s.setup(page);
			const tracker = trackApi(page);
			await openA(page, s, r, tracker);
			await appNavigate(page, r.b);
			await expectShowsB(page, s, r);
			await settle(page, tracker);
			await expectShowsB(page, s, r);
		});

		test(`${s.id}_each_load_request_is_sent_at_most_once_per_params_and_never_again_for_the_previous`, async ({
			page
		}) => {
			const r = await s.setup(page);
			const gets = recordGets(page);
			const tracker = trackApi(page);
			const m0 = gets.mark();
			await openA(page, s, r, tracker);
			const first = gets.since(m0);
			expect(first.length, '앞 인자를 불러오는 요청').toBeGreaterThan(0);
			expect(repeated(first), '앞 인자를 여는 동안 같은 요청이 겹치지 않는다').toEqual([]);

			const m1 = gets.mark();
			await appNavigate(page, r.b);
			await expect(s.bReady(page)).toBeVisible();
			await settle(page, tracker);
			const after = gets.since(m1);
			expect(repeated(after), '새 인자를 여는 동안 같은 요청이 겹치지 않는다').toEqual([]);
			expect(
				after.filter((x) => r.aKeys.some((k) => x.includes(k))),
				'인자가 바뀐 뒤 앞 인자로 다시 부르지 않는다'
			).toEqual([]);
		});

		test(`${s.id}_history_jump_back_and_forward_between_params_shows_each_params_content`, async ({ page }) => {
			const r = await s.setup(page);
			const gets = recordGets(page);
			const tracker = trackApi(page);
			await openA(page, s, r, tracker);
			await appNavigate(page, r.via);
			await settle(page, tracker);
			await appNavigate(page, r.b);
			await expectShowsB(page, s, r);
			await settle(page, tracker);

			// 뒤로 가기를 길게 눌러 두 칸 앞(앞 인자)으로 바로 간다
			let m = gets.mark();
			await historyGo(page, -2, r.a);
			await expectShowsA(page, s, r);
			await settle(page, tracker);
			await expectShowsA(page, s, r);
			expect(repeated(gets.since(m)), '같은 요청이 겹치지 않는다').toEqual([]);

			// 앞으로 가기로 다시 새 인자로
			m = gets.mark();
			await historyGo(page, 2, r.b);
			await expectShowsB(page, s, r);
			await settle(page, tracker);
			await expectShowsB(page, s, r);
			expect(repeated(gets.since(m)), '같은 요청이 겹치지 않는다').toEqual([]);
		});

		if (s.id !== DIARY.id) {
			test(`${s.id}_previous_params_content_is_not_shown_while_the_new_params_load`, async ({ page }) => {
				const r = await s.setup(page);
				const tracker = trackApi(page);
				await openA(page, s, r, tracker);
				// 새 인자의 불러오기 요청을 붙잡아 둔다: 받는 동안 화면은 앞 인자의 내용을 보이지 않는다
				const held = await delayRequests(page, (m) => m === 'GET');
				await appNavigate(page, r.b);
				await expect.poll(() => held.paths().length, { message: '인자가 바뀐 뒤 새 인자를 부르는 요청' }).toBeGreaterThan(0);
				await expectNoneVisible(page, s.aOnly, '새 인자를 받는 동안 앞 인자의 내용이 남지 않는다');
				await held.release();
				await expectShowsB(page, s, r);
			});

			test(`${s.id}_401_of_the_new_params_load_goes_to_web_first_address`, async ({ page }) => {
				const r = await s.setup(page);
				const tracker = trackApi(page);
				await openA(page, s, r, tracker);
				// 새 인자의 불러오기 요청을 서버에 닿기 전에 붙잡는다. 그 사이 서버 세션이 끝난다
				const held = await delayRequests(page, (m) => m === 'GET');
				await appNavigate(page, r.b);
				await expect.poll(() => held.paths().length, { message: '인자가 바뀐 뒤 새 인자를 부르는 요청' }).toBeGreaterThan(0);
				held.stop();
				r.endSession();
				await held.release();
				await expectFirstAddress(page);
			});
		}

		if (s.aLoadKey !== undefined) {
			const aLoadKey = s.aLoadKey;
			/** 앞 인자의 불러오기 요청을 붙잡은 채 앞 인자를 열고, 앱 안에서 새 인자로 가서 새 인자가 다 보일 때까지 */
			const movedWithHeldA = async (page: Page) => {
				const r = await s.setup(page);
				const held = await delayRequests(page, (m, p) => m === 'GET' && decodeURIComponent(p).includes(aLoadKey));
				await page.goto(r.a);
				await held.arrived;
				await appNavigate(page, r.b);
				await expect(s.bReady(page), '새 인자의 내용').toBeVisible();
				held.stop();
				return { r, held };
			};

			test(`${s.id}_late_200_of_the_previous_params_load_never_shows_on_the_new_params`, async ({ page }) => {
				await watchTexts(page, s.aOnly.filter((x): x is string => typeof x === 'string'));
				const tracker = trackApi(page);
				const { r, held } = await movedWithHeldA(page);
				const n = held.paths().length;
				expect(n).toBeGreaterThan(0);
				const answered = page.waitForResponse((res) => decodeURIComponent(res.url()).includes(aLoadKey));
				await held.release();
				await (await answered).finished();
				await settle(page, tracker);
				await expectShowsB(page, s, r);
				expect(await seenOn(page, r.b), '앞 인자의 늦은 응답이 새 인자의 화면에 그려진 적').toEqual([]);
			});

			test(`${s.id}_late_401_of_the_previous_params_load_goes_to_web_first_address`, async ({ page }) => {
				const { r, held } = await movedWithHeldA(page);
				r.endSession();
				const answered = page.waitForResponse((res) => decodeURIComponent(res.url()).includes(aLoadKey));
				await held.release();
				expect((await answered).status()).toBe(401);
				// 지금 화면(로그인이 필요한 화면)은 자기 규칙대로 로그아웃을 따른다: 웹 첫 주소(2-2 15)
				await expectFirstAddress(page);
			});
		}
	});
}

test.describe('diary_season: real links only', () => {
	test('diary_season_history_jump_over_the_list_to_the_previous_season_shows_that_season', async ({ page }) => {
		// 기록은 화면의 링크로만 쌓는다: 시즌 목록 → 표지(가을 독서 모임) → 아래 탭 "다이어리" → 표지(2026 연말 회고)
		const api = await installDiaryApi(page, { loggedIn: true, seasons: [yearEnd(), book()] });
		const r = { a: seasonPathOf(api, T_BOOK), b: seasonPathOf(api, T_YEAR_END) };
		const gets = recordGets(page);
		const tracker = trackApi(page);
		await page.goto('/diary');
		await page.evaluate(() => {
			(window as unknown as { __sameDoc625?: boolean }).__sameDoc625 = true;
		});
		await enterSeason(page, api, T_BOOK);
		await expect(DIARY.aReady(page)).toBeVisible();
		await tabItem(page, '다이어리').click();
		await expect.poll(() => pathname(page)).toBe('/diary');
		await enterSeason(page, api, T_YEAR_END);
		await expectShowsB(page, DIARY, r);
		await settle(page, tracker);

		const m = gets.mark();
		await historyGo(page, -2, r.a);
		await expectShowsA(page, DIARY, r);
		await settle(page, tracker);
		await expectShowsA(page, DIARY, r);
		expect(repeated(gets.since(m)), '같은 요청이 겹치지 않는다').toEqual([]);
	});

	test('diary_season_401_of_an_action_after_param_change_goes_to_web_first_address', async ({ page }) => {
		const r = await DIARY.setup(page);
		const tracker = trackApi(page);
		await openA(page, DIARY, r, tracker);
		await appNavigate(page, r.b);
		await expectShowsB(page, DIARY, r);
		await settle(page, tracker);
		// 새 인자의 화면에서 서버 세션이 끝난 뒤 답 동작(나만 보기로 바꾸기)이 401을 받는다(flows 11 다이어리 `401` 줄)
		r.endSession();
		await chooseAction(page, Q1, ROW_PRIVATE);
		await privateSheet(page).getByRole('button', { name: PRIVATE_CONFIRM, exact: true }).click();
		await expectFirstAddress(page);
	});
});
