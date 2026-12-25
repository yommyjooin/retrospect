// 흐름 14 시즌 탭(이슈 #260)을 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름·화면에 보이는 글자만 쓴다
// (README "구현이 맞춰야 할 공개 이름"). data-testid·클래스 이름은 쓰지 않는다.
import { expect, type Locator, type Page } from '@playwright/test';
import { dayLabel } from '../date-rule/date-label';
import { normalizeInviteCode, type SeasonSeed } from './fake-api';

export const SEASON_TAB_PATH = '/seasons';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 문구(이슈 #260 PM 정리 5·7·8·9·10, 문구 #285 추천안, 시안 #288 "문구") ---
export const TAB_TITLE = '시즌 · Retrospect';
export const LIST_HEADING = '참여 중';
/** 지난 시즌 구역 머리글(#293, past-season-copy-293.md 1-1 추천 1-A) */
export const PAST_HEADING = '지난 시즌';
export const EMPTY_LINE = '답을 남기거나 만든 시즌이 여기에 모여요.';
export const LOAD_FAILED = '시즌을 불러오지 못했어요';
export const RETRY = '다시 시도하기';
export const OWNER_CHIP = '내가 만듦';
export const REVEALED_CHIP = '공개 완료';
/** 닫힌 시즌 표시(시안 flow-14-season-tab.md "문구", #360) */
// 12-24 #737 flows 10 "화면 이름" 23·24: 앞 판 "닫힘"
export const CLOSED_CHIP = '답 받기 멈춤';
/** 시즌 만들기 1단계 제목(flows 10 단계 표) */
export const STEP1 = '무엇을 돌아볼까요?';

/**
 * "M월 D일 공개 예정"(한국 시간 날짜, 앞 0 없음). 공개일의 서울 해가 지금의 서울 해와 다르면 "YYYY년 M월 D일 공개 예정"
 * (flows 0-16, 12-16 #459 "모든 화면 같은 규칙"). 이 폴더는 브라우저 시계를 고정하지 않아 지금은 실제 시각이다.
 */
export function upcomingChip(revealAt: string, now = Date.now()): string {
	return `${dayLabel(revealAt, now)} 공개 예정`;
}

/** 지난 시즌 카드의 칩 "{날짜} 공개"(#293, flows 14 "지난 시즌 구역", 날짜는 0-16 규칙) */
export const pastChip = (revealAt: string, now = Date.now()) => `${dayLabel(revealAt, now)} 공개`;

/** 시즌의 공개 칩 글자(시즌 단계로 정한다). now는 기기의 지금 */
export function chipOf(s: SeasonSeed, now = Date.now()): string {
	if (s.stage === 'past') return pastChip(s.revealAt, now);
	return s.stage === 'revealed' ? REVEALED_CHIP : upcomingChip(s.revealAt, now);
}

/** "답 받기 멈춤"이 붙는 카드인가: 닫힌 시즌이고 지난 시즌이 아니다(#293: 지난 시즌은 모두 답을 받지 않아 붙이지 않는다) */
export const showsClosed = (s: SeasonSeed) => !!s.closed && s.stage !== 'past';

/** 카드 링크의 접근 이름 "{시즌 이름}, {공개 칩}[, 답 받기 멈춤][, 내가 만듦]"(시안 접근 가능한 이름, #360 닫힘) */
export const cardName = (s: SeasonSeed, now = Date.now()) =>
	`${s.title}, ${chipOf(s, now)}${showsClosed(s) ? `, ${CLOSED_CHIP}` : ''}${s.owner ? `, ${OWNER_CHIP}` : ''}`;

/** 시즌 하나의 카드: 접근 이름이 정확히 위 형식인 링크 */
export const card = (p: Page, s: SeasonSeed, now = Date.now()) =>
	p.getByRole('link', { name: cardName(s, now), exact: true });

/** 두 버튼(링크나 버튼) */
const buttonOrLink = (p: Page | Locator, name: string) =>
	p.getByRole('button', { name, exact: true }).or(p.getByRole('link', { name, exact: true }));
export const newSeason = (p: Page) => buttonOrLink(p, '새 시즌 만들기');
/** 시즌 탭 코드 버튼. #489 12-17 대표 결정 "초대 코드로 들어가기, 새 시즌 만들기 로 맞추고"(acceptance-change) */
export const enterByCode = (p: Page) => buttonOrLink(p, '초대 코드로 들어가기');
export const retryButton = (p: Page) => buttonOrLink(p, RETRY);

/** 코드로 들어가기 화면(7-1, 흐름 01-B·01-C와 같은 이름) */
export const codeField = (p: Page) => p.getByLabel('초대 코드', { exact: true });
export const enterButton = (p: Page) => p.getByRole('button', { name: '들어가기', exact: true });
export const backButton = (p: Page) => buttonOrLink(p, '뒤로');

/** 웹 첫 주소 화면(1-C)의 번호 로그인 버튼 */
export const phoneLogin = (p: Page) => p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });

export const listHeading = (p: Page) => p.getByRole('heading', { name: LIST_HEADING, exact: true });
export const pastHeading = (p: Page) => p.getByRole('heading', { name: PAST_HEADING, exact: true });
export const emptyLine = (p: Page) => p.getByText(EMPTY_LINE, { exact: true });
export const failedAlert = (p: Page) => p.getByRole('alert').filter({ hasText: LOAD_FAILED });
export const busyStatus = (p: Page) => p.locator('[role="status"][aria-busy="true"]');

/** 아래 탭(navigation 안의 "시즌" 링크가 있는 것) */
export const tabBar = (p: Page) =>
	p.getByRole('navigation').filter({ has: p.getByRole('link', { name: '시즌', exact: true }) });

export const pathOf = (page: Page) => new URL(page.url()).pathname;

export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

/**
 * 화면에서 마당(`/i/{code}`)으로 가는 링크들의 초대 코드(정규형), DOM 순서.
 * 카드는 링크 하나로 `/i/{code}`(PM 정리 5). 보여주는 형이든 정규형이든 받는다.
 */
export async function cardCodesInOrder(page: Page): Promise<string[]> {
	const hrefs = await page
		.locator('a[href]')
		.evaluateAll((els) => els.map((e) => new URL(e.getAttribute('href') ?? '', location.href).pathname));
	return hrefs
		.map((h) => /^\/i\/([^/]+)$/.exec(h)?.[1])
		.filter((c): c is string => c !== undefined)
		.map((c) => normalizeInviteCode(decodeURIComponent(c)) ?? c);
}

/** "참여 중" 구역의 카드 순서(PM 정리 3·4): `past`를 빼고 |reveal_at − now| 오름차순, 같으면 받은 순서 */
export function expectedActive(received: SeasonSeed[], now = Date.now()): SeasonSeed[] {
	return received
		.map((s, i) => ({ s, i, d: Math.abs(Date.parse(s.revealAt) - now) }))
		.filter((x) => x.s.stage !== 'past')
		.sort((a, b) => a.d - b.d || a.i - b.i)
		.map((x) => x.s);
}

/** "지난 시즌" 구역의 카드 순서(#293): `past`만, 공개일이 늦은 것이 위, 같으면 받은 순서 */
export function expectedPast(received: SeasonSeed[]): SeasonSeed[] {
	return received
		.map((s, i) => ({ s, i, at: Date.parse(s.revealAt) }))
		.filter((x) => x.s.stage === 'past')
		.sort((a, b) => b.at - a.at || a.i - b.i)
		.map((x) => x.s);
}

/** 화면 전체의 카드 순서: "참여 중" 아래에 "지난 시즌"(flows 14 "지난 시즌 구역" 자리) */
export const expectedOrder = (received: SeasonSeed[], now = Date.now()): SeasonSeed[] => [
	...expectedActive(received, now),
	...expectedPast(received)
];

export const codesOf = (seasons: SeasonSeed[]) => seasons.map((s) => normalizeInviteCode(s.code) ?? s.code);

/** 시즌 탭을 열고 목록이 그려질 때까지(첫 카드가 보일 때까지) */
export async function openSeasonTab(page: Page, first?: SeasonSeed): Promise<void> {
	await page.goto(SEASON_TAB_PATH);
	if (first) await expect(card(page, first)).toBeVisible();
}
