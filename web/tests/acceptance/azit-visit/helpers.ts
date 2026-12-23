// 남의 아지트 화면(#501)을 따라가는 손잡이와 준비 데이터. 셀렉터는 역할·접근 가능한 이름·뜻이 드러나는 짧은 부분 글만 쓴다
// (README "구현이 맞춰야 할 공개 이름"). 문구는 content-writer가 정하는 중이라 전체 일치로 보지 않는다.
// 다이어리 helpers.ts에서 필요한 것을 본떠 새로 썼다(다른 폴더 파일은 import하지 않는다. 날짜 계산기 ../date-rule/date-label만 쓴다).
import { expect, type Locator, type Page } from '@playwright/test';
import { ME, installApi, type FakeApi, type FakeApiOptions, type SeedOwner, type SeedSeason } from './fake-api';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ----- 경로(PM 결정 12-17, 이슈 #501) -----

/** 방 화면 `/azit/{닉네임}` */
export const roomPath = (nickname: string) => `/azit/${encodeURIComponent(nickname)}`;
/** 시즌 안 화면 `/azit/{닉네임}/{초대 코드 보여 주는 형}` */
export const seasonPath = (nickname: string, code: string) => `${roomPath(nickname)}/${code}`;
/** 지금 주소의 경로(URL 디코딩) */
export const decodedPath = (page: Page) => decodeURIComponent(new URL(page.url()).pathname);

// ----- 문구(짧은 부분 일치. README "문구") -----

/** 불러오는 중 한 줄(flows 11 "불러오는 중 / 실패", 내 아지트와 같게) */
export const LOADING = /불러오는 중/;
/** 불러오기 실패 한 줄 */
export const LOAD_FAILED = /불러오지 못했/;
/** 다시 시도 버튼(정함, 흐름 01) */
export const TRY_AGAIN = '다시 시도하기';
/**
 * 방문 불가 화면 = "아직 못 보는 아지트"(#714 2차, flows 11 "아직 못 보는 아지트"). 카드 한 줄의 글은 content-writer가 정하는 중이라
 * 글로 찾지 않고 카드의 "돌아가기"(단추 또는 링크)로 알아본다. 앞 판: 한 줄 /(볼|열|들어갈) 수 없/(NOT_VISITABLE).
 */
export const notVisibleBack = (p: Page) =>
	p.getByRole('button', { name: '돌아가기', exact: true }).or(p.getByRole('link', { name: '돌아가기', exact: true }));
/** 방문 불가 한 줄에 나오면 안 되는 이유 말 */
export const REASON_WORDS = /닉네임|없는 (사람|계정)|함께한 시즌이 없|함께하지|탈퇴|지운 계정|꺼|공개 설정|바꾼/;
/** 시즌 안 빈 상태 한 줄("이 시즌에 남긴 답이 없어요" 류) */
export const SEASON_EMPTY = /(남긴|남겨 둔) 답이 없/;
export const READ_MORE = '더 읽기';
export const FOLD = '접기';

// ----- 준비 데이터(나 = 털실, 지금 = 2026-12-26 낮) -----

export const O = '가람';
export const O_SPACED = '포근한 털모자';
/** 함께한 시즌이 없는 계정(가짜 서버에 있음) */
export const STRANGER = '귤껍질';
/** 시즌 주인, 답 없음 */
export const SEASON_OWNER = '솔방울';

export const CODE_XMAS = '7K3M-Q9TD';
export const CODE_BOOK = 'H4NP-2WQX';
export const CODE_LAST_YEAR = 'R8VT-6KZM';
export const CODE_TREE = 'C5JD-9XRE';
export const CODE_NEW_YEAR = 'W2FB-7NPA';
export const CODE_EVE = 'M6QS-3HYC';

export const T_XMAS = '우리들의 크리스마스';
export const T_BOOK = '가을 독서 모임';
export const T_LAST_YEAR = '작년 연말 회고';
export const T_TREE = '나무 심기 모임';
export const T_NEW_YEAR = '새해 첫날 모임';
export const T_EVE = '섣달그믐 모임';

export const REVEAL_XMAS = '2026-12-25T19:00:00+09:00';
export const REVEAL_BOOK = '2026-11-30T19:00:00+09:00';
export const REVEAL_LAST_YEAR = '2025-12-25T19:00:00+09:00';
/** 서울 2026-01-01 00:00 = 해가 바뀐 바로 그때(같은 해 "1월 1일") */
export const REVEAL_NEW_YEAR = '2025-12-31T15:00:00Z';
/** 서울 2025-12-31 23:59:59.999(다른 해 "2025년 12월 31일") */
export const REVEAL_EVE = '2025-12-31T14:59:59.999Z';

/** 기본 질문(fake-api DEFAULT_QUESTIONS)의 글 */
export const QA = '어릴 적 겨울에 가장 좋아한 것은?';
export const QB = '요즘 아침마다 하는 작은 일은?';
export const QC = '다가올 해에 배워 보고 싶은 것은?';
export const QR = '지금 이 답들을 읽는 기분은?';

export const O_BODY_A = '눈 오는 날 골목에서 썰매 타기';
export const O_BODY_C = '바느질로 앞치마 만들기';
export const O_BODY_R = '조금 쑥스럽고 따뜻해요';
export const SKY_BODY_A = '하늘이 남긴 답, 바다에서 본 노을';
export const MY_BODY_B = '창문을 열고 숨을 크게 쉬기';
export const O_PRIVATE_BODY = '가람만 아는 비밀 이야기';

/** 8줄을 훨씬 넘는 답(좁은 화면·넓은 화면 모두). 다이어리 list.e2e.ts와 같은 모양 */
export const VERY_LONG_TAIL = 'VERY-LONG-END 마지막 문장은 펼쳐야만 보인다.';
export const VERY_LONG_BODY =
	'올해는 뜨개를 처음 배웠다. 처음에는 코를 잡는 것도 어려워서 몇 번이나 풀고 다시 떴다. '.repeat(9) +
	VERY_LONG_TAIL;

/**
 * 크리스마스 시즌: 가람의 답은 공개일 질문 → 다가올 날 → 지난날 순으로 썼다(서버 순서가 질문 순서와 다르다).
 * 가람은 "오늘" 질문(QB)에 답이 없다. 하늘·나(털실)의 답과 가람의 나만 보는 답도 있다.
 */
export function xmas(answers?: SeedSeason['answers']): SeedSeason {
	return {
		code: CODE_XMAS,
		title: T_XMAS,
		revealAt: REVEAL_XMAS,
		owner: SEASON_OWNER,
		answers: answers ?? [
			{ by: O, q: 3, body: O_BODY_R, at: '2026-12-25T11:00:00Z' },
			{ by: '하늘', q: 0, body: SKY_BODY_A, at: '2026-12-01T01:00:00Z' },
			{ by: ME, q: 1, body: MY_BODY_B, at: '2026-12-02T01:00:00Z' },
			{ by: O, q: 2, body: O_BODY_C, at: '2026-12-10T01:00:00Z' },
			{ by: O, q: 1, body: O_PRIVATE_BODY, at: '2026-12-11T01:00:00Z', private: true },
			{ by: O, q: 0, body: O_BODY_A, at: '2026-12-12T01:00:00Z' }
		]
	};
}

export const book = (): SeedSeason => ({
	code: CODE_BOOK,
	title: T_BOOK,
	revealAt: REVEAL_BOOK,
	answers: [{ by: O, q: 0, body: '두꺼운 소설 한 권' }]
});
export const lastYear = (): SeedSeason => ({
	code: CODE_LAST_YEAR,
	title: T_LAST_YEAR,
	revealAt: REVEAL_LAST_YEAR,
	answers: [{ by: O, q: 0, body: '할머니 댁 부엌에서 떡국' }]
});

/** 가람: 함께한 시즌 셋(크리스마스, 가을 독서, 작년 연말), 받은 기념품 2026·2025 트리 */
export const garam = (joint: string[] = [CODE_XMAS, CODE_BOOK, CODE_LAST_YEAR]): SeedOwner => ({
	nickname: O,
	keepsakes: [
		{ object_type: 'tree', year: 2026 },
		{ object_type: 'tree', year: 2025 }
	],
	joint
});

/** 기본 세계: 시즌 셋, 가람(방문 가능), 귤껍질(함께한 시즌 없음), 솔방울(크리스마스 시즌 주인, 답 없음) */
export function world(): FakeApiOptions {
	return {
		seasons: [lastYear(), xmas(), book()],
		owners: [
			garam(),
			{ nickname: STRANGER, keepsakes: [{ object_type: 'tree', year: 2026 }], joint: [] },
			{ nickname: SEASON_OWNER, keepsakes: [], joint: [CODE_XMAS] }
		]
	};
}

// ----- 화면 요소 -----

/**
 * 함께한 시즌 줄: 링크, 접근 가능한 이름에 시즌 이름이 든다. 누르면 시즌 안 화면(README "구현이 맞춰야 할 공개 이름").
 * 다이어리 시즌 줄과 같은 규칙.
 */
export const seasonRow = (p: Page, title: string) => p.getByRole('link', { name: new RegExp(escapeRe(title)) });
/** 시즌 안 화면의 답 하나(article). 질문 글로 찾는다(다이어리 시즌 안 화면 부품과 같다) */
export const answerOf = (p: Page, question: string) => p.getByRole('article').filter({ hasText: question });
export const buttonOrLink = (scope: Page | Locator, name: string) =>
	scope.getByRole('button', { name, exact: true }).or(scope.getByRole('link', { name, exact: true }));
export const tryAgain = (p: Page) => p.getByRole('button', { name: TRY_AGAIN, exact: true });

/**
 * 기념품 이름(해 + 오브제, 예 "2025 크리스마스 트리", flows 11 기념품 목록 "글"). 띄어쓰기·"년"은 받는다.
 * 12-22 #691 이름 표: 트리 × 2026 = "2026 회고 트리"(flows 11 "기념품 이름 줄과 우표")라 "회고"도 받는다
 */
export const keepsakeName = (year: number) => new RegExp(`${year}\\s*(년\\s*)?(크리스마스\\s*|회고\\s*)?트리`);
/** 방의 받은 기념품: 이름이 기념품 이름인 그림(role=img) 또는 보이는 글 */
export const keepsakeIn = (p: Page, year: number) =>
	p
		.getByRole('img', { name: keepsakeName(year) })
		.or(p.getByText(keepsakeName(year)))
		.filter({ visible: true });

export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

/** 화면 맨 위 100px 안(머리)에 보이는 글 */
export async function headerText(page: Page): Promise<string> {
	await page.evaluate(() => window.scrollTo(0, 0));
	return page.evaluate(() => {
		const out: string[] = [];
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			const t = n.textContent?.trim() ?? '';
			const el = n.parentElement;
			if (!t || !el) continue;
			const cs = getComputedStyle(el);
			if (cs.visibility === 'hidden' || cs.display === 'none') continue;
			const range = document.createRange();
			range.selectNodeContents(n);
			const r = range.getBoundingClientRect();
			if (r.width > 0 && r.height > 0 && r.top >= -1 && r.bottom <= 100) out.push(t);
		}
		return out.join(' ');
	});
}

/**
 * 머리의 ←(flows 11 "남의 아지트" 머리 "뒤로"). 이름이 정해지지 않아 자리로 찾는다(다이어리 helpers와 같다):
 * 화면 맨 위 100px 안, 왼쪽 1/3 안의 첫 버튼·링크(아래 탭 밖). 화면을 맨 위로 올린 뒤 찾는다.
 */
export async function backArrow(page: Page): Promise<Locator> {
	await page.evaluate(() => window.scrollTo(0, 0));
	const all = page.locator('button, a[href], [role=button], [role=link]');
	const idx = await all.evaluateAll((els) => {
		const vw = window.innerWidth;
		return els.findIndex((el) => {
			const r = el.getBoundingClientRect();
			return (
				r.width > 0 &&
				r.height > 0 &&
				r.top >= -1 &&
				r.bottom <= 100 &&
				r.left < vw / 3 &&
				getComputedStyle(el).visibility !== 'hidden' &&
				el.closest('nav, [role=navigation], [role=tablist]') === null
			);
		});
	});
	if (idx < 0) throw new Error('머리의 ←를 찾지 못했다');
	return all.nth(idx);
}

/** 문서 안 세로 자리(스크롤과 상관없이) */
export async function docTop(l: Locator): Promise<number> {
	return l.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
}

/** 다음 묶음을 받을 때까지 아래로 내린다(무한 스크롤 또는 "더 보기"·"더 불러오기" 버튼. README "가정") */
export async function scrollUntilVisible(page: Page, target: Locator): Promise<void> {
	for (let i = 0; i < 12; i += 1) {
		if ((await target.count()) > 0) return;
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		const scrollers = page.locator('main, [role=main]');
		if ((await scrollers.count()) > 0) {
			await scrollers.first().evaluate((el) => el.scrollTo(0, el.scrollHeight));
		}
		await page.mouse.wheel(0, 4000);
		const more = page.getByRole('button', { name: /^더 (보기|불러오기)$/ });
		if ((await more.count()) > 0 && (await more.first().isVisible())) await more.first().click();
		await page.waitForTimeout(300);
	}
}

/** 본문의 끝 글이 접혀(넘친 조상이 잘라) 보이지 않는가. 답(article)까지 올라가며 본다(다이어리 helpers와 같다) */
export async function isClipped(tail: Locator): Promise<boolean> {
	return tail.evaluate((el) => {
		for (let n: HTMLElement | null = el as HTMLElement; n; n = n.parentElement) {
			if (n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).overflow !== 'visible') return true;
			if (n.tagName === 'ARTICLE' || n.getAttribute('role') === 'article') return false;
		}
		return false;
	});
}

// ----- 따라가기 -----

/** 로그인한 사람이 방 화면을 열고 첫 시즌 줄이 보일 때까지 */
export async function openRoom(page: Page, nickname = O, o: FakeApiOptions = world()): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, ...o });
	await page.goto(roomPath(nickname));
	return api;
}

/** 방 화면에서 함께한 시즌 줄이 하나 이상 보일 때까지 기다린다 */
export async function waitRoomReady(page: Page, firstTitle: string): Promise<void> {
	await expect(seasonRow(page, firstTitle)).toBeVisible();
}

/** 로그인한 사람이 시즌 안 화면을 주소로 바로 연다 */
export async function openSeason(
	page: Page,
	nickname = O,
	code = CODE_XMAS,
	o: FakeApiOptions = world()
): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, ...o });
	await page.goto(seasonPath(nickname, code));
	return api;
}

/** 시즌 안 화면에서 article들이 나온 순서대로 어떤 질문의 답인지 */
export async function articleQuestionOrder(page: Page, questions: readonly string[]): Promise<string[]> {
	const texts = await page.getByRole('article').allInnerTexts();
	return texts.map((t) => questions.find((q) => t.includes(q)) ?? `?${t.slice(0, 20)}`);
}
