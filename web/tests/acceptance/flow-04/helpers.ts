// 흐름 04 화면을 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름·명세의 입력 속성만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 흐름 01 helpers.ts에서 필요한 것만 옮겨 왔다(흐름 01 파일은 고치지 않는다).
import { expect, type Locator, type Page } from '@playwright/test';
import { NOW, SEASON_OPTIONS, type Call, type FakeApi, type Zone } from './fake-api';

export const PHONE_DIGITS = '01012345678';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 질문 세트 문장(docs/content/questions/, flows 10 "질문 세트 카드", 7 "공개일 질문 기본 문장") ---
export interface SetQuestion {
	text: string;
	zone: Zone;
}
/** 연말 회고 기본 1–12번(christmas-2026.md, 12-25 대표 #768). 1–5 지난날, 6–8 오늘, 9–12 다가올 날 */
export const YEAR_END: SetQuestion[] = [
	{ text: '올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?', zone: 'past' },
	{ text: '작년의 나라면 안 했을 일, 올해 해 본 것은?', zone: 'past' },
	{ text: '올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?', zone: 'past' },
	{ text: '함께한 사람 가운데 한 사람을 떠올린다면, 그 사람이 성장했다고 느꼈던 부분과 이유는?', zone: 'past' },
	{ text: '우리가 함께했던 시간 중 가장 좋았던 것은?', zone: 'past' },
	{ text: '요즘 하루 중 기다려지는 일이 있나요?', zone: 'present' },
	{ text: '1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?', zone: 'present' },
	{ text: '올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?', zone: 'present' },
	{ text: '내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?', zone: 'future' },
	{ text: '내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?', zone: 'future' },
	{ text: '내년에 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!', zone: 'future' },
	{ text: '내년 목표는?', zone: 'future' }
];
/**
 * 질문 수와 구역이 정해진 작은 세트: 지난날 넷, 오늘 하나, 다가올 날 하나. 순서 바꾸기·편집 모드처럼 구역마다의 질문 수에 기대는 시험이
 * 콘텐츠와 상관없이 쓴다. setYearEndQuestions로 연말 회고 자리에 넣는다. 문장은 예시다
 */
export const SMALL_SET: SetQuestion[] = [
	{ text: '올해 나를 신나게 한 작은 물건이나 장소는?', zone: 'past' },
	{ text: '올해의 나에게 이름을 붙인다면?', zone: 'past' },
	{ text: '올해 나에게 주는 상은?', zone: 'past' },
	{ text: '작년의 나라면 안 했을 일, 올해 해 본 것은?', zone: 'past' },
	{ text: '요즘 하루 중 기다려지는 작은 낙은?', zone: 'present' },
	{ text: '내년 크리스마스, 어디서 무엇을 먹고 있을까?', zone: 'future' }
];
/** 관계 회고 기본 1–6번(relationship.md, 2·3번은 12-06 14차). 1–3 지난날, 4–5 오늘, 6 다가올 날 */
export const RELATIONSHIP: SetQuestion[] = [
	{ text: '누군가와 함께라서 더 맛있던 음식은?', zone: 'past' },
	{ text: '최근 누군가의 이야기에서 배운 것은?', zone: 'past' },
	{ text: '누군가에게 고마웠던 작은 일은?', zone: 'past' },
	{ text: '요즘 누군가와 자주 나누는 이야기는?', zone: 'present' },
	{ text: '사람들이 나를 떠올릴 때 같이 떠오를 물건은?', zone: 'present' },
	{ text: '곁에 있는 사람과 같이 가 보고 싶은 곳은?', zone: 'future' }
];
/** 연말 회고 세트의 공개 전 질문을 바꾼다(GET /season-options). 화면을 열기 전에 부른다 */
export function setYearEndQuestions(api: FakeApi, questions: SetQuestion[]): void {
	api.on('GET /season-options', () => ({
		status: 200,
		body: {
			...SEASON_OPTIONS,
			question_sets: SEASON_OPTIONS.question_sets.map((x) => (x.key === 'year_end' ? { ...x, questions } : x))
		}
	}));
}

/** 공개일 질문 기본 문장(flows 7 표, 12-04·12-06 13차) */
export const REVEAL_Q_YEAR_END = '지금 이 답들을 읽는 기분은?';
export const REVEAL_Q_RELATIONSHIP = '이 답들을 읽고 새로 알게 된 것은?';

/** 정한 문구 */
export const LOGIN_LINE_FOR_CREATE = '만든 시즌을 다시 찾고 관리하려면 로그인이 필요해요.'; // 12-06 8차 11
export const THIRTY_LINE = '질문은 30개까지 둘 수 있어요. 하나를 빼면 다시 더할 수 있어요.'; // flows 5 확정 표(choices 판 5)
export const REVEAL_CHIP = '공개일에 공개돼요'; // 12-04

// --- 첫 주소·로그인(흐름 01과 같은 이름) ---
export const newSeasonEntry = (p: Page) =>
	p.getByRole('button', { name: '새 시즌 만들기' }).or(p.getByRole('link', { name: '새 시즌 만들기' }));
export const phoneLogin = (p: Page) => p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });
export const phoneField = (p: Page) => p.getByLabel('휴대폰 번호', { exact: true });
export const requestCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
export const otpField = (p: Page) => p.locator('input[autocomplete="one-time-code"]');
export const nicknameField = (p: Page) => p.getByLabel('닉네임', { exact: true });
export const startWithName = (p: Page) => p.getByRole('button', { name: '이 이름으로 시작하기', exact: true });
export const resend = (p: Page) =>
	p.getByRole('button', { name: /다시 받기/ }).or(p.getByRole('link', { name: /다시 받기/ }));
export const fixNumber = (p: Page) =>
	p.getByRole('button', { name: '번호 고치기' }).or(p.getByRole('link', { name: '번호 고치기' }));

// --- 만들기 단계 ---
export const stepHeading = (p: Page, name: string) => p.getByRole('heading', { name, exact: true });
export const STEP1 = '무엇을 돌아볼까요?';
export const STEP2 = '질문 다듬기';
export const STEP3 = '공개일 · 시즌 이름';
export const next = (p: Page) => p.getByRole('button', { name: '다음', exact: true });
/** 1단계 질문 세트 카드: role=radio, 이름이 카드 이름으로 시작한다(뒤에 작은 줄이 붙어도 된다) */
export const setCard = (p: Page, name: string) => p.getByRole('radio', { name: new RegExp(`^${escapeRe(name)}`) });
export const CARD_NAMES = ['연말 회고', 'n일 챌린지', '관계 회고', '직접 짓기'] as const;
/**
 * 2단계 질문 카드: 이름이 질문 전체로 시작하는 버튼(시안 2-1 "카드 끝 ›").
 * #674: 같은 질문의 ≡ 손잡이(이름에 질문 글 + "옮기기"/"들었어요", question-drag.e2e.ts)는 빼고 찾는다.
 * #675: 편집 모드의 −(이름 "{질문 글} 빼기"·"{질문 글} 보관하기", ../create-polish/)도 빼고 찾는다.
 */
export const questionCard = (p: Page, text: string) =>
	p
		.getByRole('button', { name: new RegExp(`^${escapeRe(text)}(?![\\s\\S]*(옮기기|들었어요|빼기|보관하기))`) })
		.first();
export const addQuestionButton = (p: Page) => p.getByRole('button', { name: '질문 더하기', exact: true });
export const seasonNameField = (p: Page) => p.getByLabel('시즌 이름', { exact: true });
export const linkCard = (p: Page) => p.getByRole('radio', { name: /^링크가 있는 사람/ });
export const onlyMeCard = (p: Page) => p.getByRole('radio', { name: /^나만/ });
export const createButton = (p: Page) => p.getByRole('button', { name: '시즌 만들기', exact: true });
export const dialog = (p: Page) => p.getByRole('dialog');
export const alertWith = (p: Page) => p.getByRole('alert').filter({ hasText: /\S/ });
export const statusWith = (p: Page, text: string | RegExp) => p.getByRole('status').filter({ hasText: text });
export const anyStatusText = (p: Page) => p.getByRole('status').filter({ hasText: /\S/ });

// --- 만든 뒤 ---
/** 초대 시트. 제목은 "초대장 보내기"(#737 invite-card-737.md 화면 순서 1, 앞 이름 "초대 링크 보내기") */
export const inviteSheet = (p: Page) => p.getByRole('dialog', { name: '초대장 보내기' });
export const manageButton = (p: Page) => p.getByRole('button', { name: '관리', exact: true });
/** 시즌 주인 머리의 공유(아이콘) 버튼. 이름은 "초대장 보내기"(#737 입구 이름, 문구 (5). 앞 이름 "초대 링크 보내기") */
export const shareButton = (p: Page) => p.getByRole('button', { name: '초대장 보내기', exact: true });

// --- 시즌 관리 ---
/** 관리의 고칠 수 있는 줄: 이름이 그 줄 이름으로 시작하는 버튼. "공개일"은 "공개일 질문"과, "질문"은 "질문 추가하기"(#737)와 가른다 */
export const manageRow = (p: Page, label: '시즌 이름' | '질문' | '공개일' | '공개일 질문' | '누가') => {
	const re =
		label === '공개일'
			? /^공개일(?!\s*질문)/
			: label === '질문'
				? /^질문(?!\s*(다듬기|더하기|추가하기))/
				: new RegExp(`^${escapeRe(label)}`);
	return p.getByRole('button', { name: re });
};
export const deleteSeason = (p: Page) => p.getByRole('button', { name: '시즌 지우기', exact: true });
/** 12-24 #737 flows 10 "화면 이름" 8·16: 앞 판 "시즌 닫기"·"다시 열기" */
export const closeSeason = (p: Page) => p.getByRole('button', { name: '답 받기 멈추기', exact: true });
export const reopenSeason = (p: Page) => p.getByRole('button', { name: '답 다시 받기', exact: true });

/** 질문 더하기 시트로 하나 더한다. zone을 주면 그 구역을 고른다(기본 오늘) */
export async function addQuestion(page: Page, text: string, zone?: '지난날' | '오늘' | '다가올 날'): Promise<void> {
	await addQuestionButton(page).click();
	const sheet = dialog(page);
	await expect(sheet).toBeVisible();
	if (zone) await sheet.getByRole('radio', { name: zone, exact: true }).check({ force: true });
	await sheet.locator('textarea').fill(text);
	await sheet.getByRole('button', { name: '더하기', exact: true }).click();
	await expect(sheet).toHaveCount(0);
	await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
}

/** 만들기 2단계에서 질문 카드 → 고치기 시트 → "이 질문 빼기" */
export async function removeQuestion(page: Page, text: string): Promise<void> {
	await questionCard(page, text).click();
	const sheet = dialog(page);
	await expect(sheet).toBeVisible();
	await sheet.getByRole('button', { name: '이 질문 빼기', exact: true }).click();
	await expect(sheet).toHaveCount(0);
	await expect(page.getByText(text, { exact: true })).toHaveCount(0);
}

/**
 * 기기 날짜·시각 선택기(system.md 8-3, 시안 3-1 "숨은 <input type=date|time>")에 값을 넣는다.
 * 사람이 기기 선택기에서 고른 것과 같게 input·change 이벤트를 보낸다. scope 안의 첫 date·time 칸.
 */
export async function setDateTime(scope: Page | Locator, date: string, time: string): Promise<void> {
	for (const [sel, value] of [
		['input[type="date"]', date],
		['input[type="time"]', time]
	] as const) {
		await scope
			.locator(sel)
			.first()
			.evaluate((el, v) => {
				const input = el as HTMLInputElement;
				input.value = v;
				input.dispatchEvent(new Event('input', { bubbles: true }));
				input.dispatchEvent(new Event('change', { bubbles: true }));
			}, value);
	}
}

/** 첫 주소에서 로그인한 사람이 /seasons/new 1단계로 */
export async function openStep1(page: Page): Promise<void> {
	await page.goto('/seasons/new');
	await expect(stepHeading(page, STEP1)).toBeVisible();
}

/** 1단계에서 세트를 고르고 2단계로 */
export async function toStep2(page: Page, set: string = '연말 회고'): Promise<void> {
	await openStep1(page);
	await setCard(page, set).click();
	await next(page).click();
	await expect(stepHeading(page, STEP2)).toBeVisible();
}

/** 2단계 기본 질문 그대로 3단계로 */
export async function toStep3(page: Page, set: string = '연말 회고'): Promise<void> {
	await toStep2(page, set);
	await next(page).click();
	await expect(stepHeading(page, STEP3)).toBeVisible();
}

/** 3단계에서 이름만 적고 4단계로 */
export async function toStep4(page: Page, title = '우리 연말', set: string = '연말 회고'): Promise<void> {
	await toStep3(page, set);
	await seasonNameField(page).fill(title);
	await next(page).click();
	await expect(linkCard(page)).toBeVisible();
}

/** 마지막 POST /seasons 요청 본문 */
export function lastCreateBody(api: FakeApi): CreateBody {
	const c: Call | undefined = api.callsTo('POST /seasons').at(-1);
	if (!c) throw new Error('POST /seasons 요청이 없다');
	return c.body as CreateBody;
}

export interface CreateBody {
	title: string;
	reveal_at: string;
	visibility: string;
	question_set: string;
	questions: { text: string; answer_phase: string; zone?: string | null }[];
}

export const beforeOf = (b: CreateBody) => b.questions.filter((x) => x.answer_phase === 'before_reveal');
export const afterOf = (b: CreateBody) => b.questions.filter((x) => x.answer_phase === 'after_reveal');

export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

export async function placeholderCount(page: Page): Promise<number> {
	return page.locator('[placeholder]').count();
}

/** 진행 막대·단계 번호가 없다(flows 10 "진행 막대·단계 번호 없음", frontend.md 3절) */
export async function expectNoProgress(page: Page): Promise<void> {
	await expect(page.getByRole('progressbar')).toHaveCount(0);
	await expect(page.locator('progress')).toHaveCount(0);
	const text = await visibleText(page);
	expect(text).not.toMatch(/[1-4]\s*\/\s*4/);
	expect(text).not.toMatch(/[1-4]\s*단계|단계\s*[1-4]/);
	expect(text).not.toMatch(/STEP\s*\d/i);
}

/** NOW 기준 오늘(서울) YYYY-MM-DD */
export function seoulDate(ms: number): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(ms));
}
export const TODAY = seoulDate(NOW.getTime());
