// 초대장 시험의 손잡이(#737). 셀렉터는 역할·접근 가능한 이름·명세 문구만 쓴다.
// 가짜 API는 ../flow-04/fake-api.ts(주인 시즌·남의 시즌·닫힌 시즌·혼자 시즌, 시계 NOW = 서울 2026-12-08 10:00)를 고치지 않고 쓴다.
// 명세: docs/design/flows/invite-card-737.md, 문구 docs/content/737-invite-card-copy.md(추천안).
import { expect, type Locator, type Page } from '@playwright/test';
import { installApi, NOW, OWNER_NICKNAME, type FakeApi, type FakeApiOptions, type SeedSeason } from '../flow-04/fake-api';
import { fakeDevice, recorded, type DeviceOptions } from './card-device';

// --- 문구(docs/content/737-invite-card-copy.md 추천안, 흐름 문서가 고른 것) ---
/** 입구 이름·시트 제목·주 단추(문구 (5)) */
export const SEND = '초대장 보내기';
/** 카드 실패·없음의 주 단추(0-15 그대로) */
export const SHARE_PLAIN = '공유하기';
/** 카드 만드는 중(문구 (5)) */
export const MAKING = '초대장을 만드는 중';
/** 카드 머리(문구 (2)) */
export const CARD_HEAD = '초대장';
/** 카드 큰 문장(문구 (1) 안 A) */
export const BIG_LINE = '질문에 답을 남기고, 함께 돌아봐요';
/** 닉네임을 모를 때의 공유 글 첫 줄(#766) */
export const SHARE_HEAD_PLAIN = '회고 초대장이 도착했어요.';
/** 닫힌 시즌의 공유 글(#766에서도 그대로) */
export const SHARE_CLOSED = '회고에 초대할게요';
/** 공유 글(#766 "공유 글" 표). day가 null이면 공개 후: 둘째 줄은 "‘{시즌 이름}’"뿐이다(쉼표와 마침표 없음) */
export const shareText = (nickname: string | null, title: string, day: string | null) =>
	`${nickname === null ? SHARE_HEAD_PLAIN : `${nickname}님의 ${SHARE_HEAD_PLAIN}`}\n‘${title}’${day === null ? '' : `, ${day}${DATE_TAIL}.`}`;
/** 보내는 사람 줄 꼬리(문구 (2)) */
export const SENDER_TAIL = '님이 초대했어요';
/** 날짜 줄 꼬리(문구 (2)) */
export const DATE_TAIL = '에 함께 열어요';
/** 시트 안 토스트(0-15 linkCopied·copyFailed) */
export const LINK_COPIED = '링크를 복사했어요';
export const COPY_FAILED = /^복사하지 못했어요\.\s*길게 눌러 직접 복사해 주세요\.$/;

// --- 시험 데이터(flow-04 fake-api 기본값) ---
export const TITLE = '우리들의 크리스마스';
export const CODE = '7K3M-Q9TD';
/** 기본 공개일 2026-12-25 19:00 서울, 지금 2026-12-08 → 같은 해(0-16 "12월 25일") */
export const REVEAL_DAY = '12월 25일';
/** 공개 후 시즌(지난 시즌 전환 12-15 전) */
export const REVEALED_AT = '2026-12-01T19:00:00+09:00';
/** 남의 시즌 주인 닉네임(flow-04 fake-api inviteSeason.owner_nickname) */
export const FOREIGN_OWNER = '귤껍질';
export { OWNER_NICKNAME };
/** 함께한 사람 여덟(주인과 아홉 명 → people_count 9). 카드 글자·시험 글자와 겹치지 않는 이름 */
export const OTHERS = ['몽글', '눈오리', '도토리', '호빵', '단팥', '모과', '보리', '찐빵'];
export const PEOPLE_COUNT = 9;
/**
 * 40자 시즌 이름(1–40자 끝). 글자가 카드의 다른 글(머리·큰 문장·날짜 줄·보내는 사람 줄·소인·닉네임)과 하나도 겹치지 않아
 * 그린 글 가운데 시즌 이름 줄을 글자로 가린다.
 */
export const TITLE_40 = '푸른 숲속 작은 오두막 벽난로 앞 포근한 털모자 썰매 노래 듣던 밤 별똥';
/** 20자 닉네임(1–20자 끝). 위와 같이 다른 글과 겹치지 않는다 */
export const NICK_20 = '뭉게뭉게솜빛햇살꽃잎톡톡눈송붕붕퐁퐁쿵쿵';

/** 초대 주소: /i/{코드}(web-client.md 1-2). 앞은 웹 출처 */
export const inviteUrlRe = (code: string) => new RegExp(`^https?://[^\\s/]+/i/${code}$`);

// --- 손잡이 ---
/** 초대 시트(제목 "초대장 보내기") */
export const inviteSheet = (p: Page) => p.getByRole('dialog', { name: SEND });
/** 초대 코드 글자가 든 대화상자(제목을 보지 않는다: 닫힌 시즌의 시트 제목은 명세가 정하지 않았다) */
export const anyInviteDialog = (p: Page, code = CODE) => p.getByRole('dialog').filter({ hasText: code });
/** 입구: 머리 공유 버튼과 [함께한 사람] 맨 아래 버튼(이름 "초대장 보내기") */
export const entryButtons = (p: Page) => p.getByRole('button', { name: SEND, exact: true });
/** 시트 안 주 단추 */
export const mainButton = (sheet: Locator) => sheet.getByRole('button', { name: SEND, exact: true });
export const plainShareButton = (sheet: Locator) => sheet.getByRole('button', { name: SHARE_PLAIN, exact: true });
export const linkCopyButton = (sheet: Locator) => sheet.getByRole('button', { name: '링크 복사', exact: true });
export const codeCopyButton = (sheet: Locator) => sheet.getByRole('button', { name: '코드 복사', exact: true });
/** 카드 미리보기 <img>(alt에 "초대장"이 든 그림) */
export const cardImage = (sheet: Locator) => sheet.getByRole('img', { name: /초대장/ });
export const makingStatus = (sheet: Locator) => sheet.getByRole('status').filter({ hasText: MAKING });
export const manageButton = (p: Page) => p.getByRole('button', { name: '관리', exact: true });
export const tree = (p: Page) => p.getByRole('button', { name: /^트리: / });
/** [함께한 사람] 칸이 있는 시트(공개 전 질문 시트, 공개 후 읽기 시트) */
export const peopleSheet = (p: Page) =>
	p.getByRole('dialog').filter({ has: p.getByRole('tab', { name: '함께한 사람', exact: true }) });

/** 카드 alt(문구 (2) 접근 이름, 흐름 문서 "접근성") */
export const altWithSender = (nickname: string, title: string, day: string | null) =>
	`${nickname}님의 초대장. ${title}.${day === null ? '' : ` ${day} 공개.`}`;
export const altWithoutSender = (title: string, day: string | null) =>
	`초대장. ${title}.${day === null ? '' : ` ${day} 공개.`}`;

export function collectPageErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	return errors;
}

export interface Setup {
	api: FakeApi;
	code: string;
}

/** 가짜 API와 가짜 기기를 심는다(페이지를 열기 전에) */
export async function prepare(page: Page, options: FakeApiOptions, device: DeviceOptions = {}): Promise<Setup> {
	const api = await installApi(page, options);
	await fakeDevice(page, device);
	const first = api.owned[0] ?? api.foreign[0];
	return { api, code: first?.invite_code ?? CODE };
}

/** 마당을 열고 트리가 보일 때까지 */
export async function openYard(page: Page, code = CODE): Promise<void> {
	await page.goto(`/i/${code}`);
	await expect(tree(page)).toBeVisible();
}

/**
 * 연 페이지의 시계를 멈춘다. 멈추는 시각은 읽지 않고 정해 둔다: installApi가 깐 시각(NOW)의 10분 뒤.
 * 시계는 NOW에서 실제 속도로 흐르고 시험 하나는 30초 안에 끝나므로 이 시각은 지난 때가 될 수 없다.
 * 지금을 읽고 조금 뒤에 멈추면 그 사이에 시각이 지나 "Cannot fast-forward to the past"가 난다(CI 51658204423).
 */
export async function stopClock(page: Page): Promise<void> {
	await page.clock.pauseAt(NOW.getTime() + 10 * 60_000);
}

/** 마당 머리의 공유 버튼으로 시트를 연다(시트가 닫힌 마당에는 이 이름의 버튼이 하나다) */
export async function openFromHead(page: Page, code = CODE): Promise<Locator> {
	await openYard(page, code);
	const head = entryButtons(page);
	await expect(head).toHaveCount(1);
	await head.click();
	const sheet = inviteSheet(page);
	await expect(sheet).toBeVisible();
	return sheet;
}

/** 트리 → [함께한 사람] → 맨 아래 "초대장 보내기" */
export async function openFromPeople(page: Page, code = CODE): Promise<Locator> {
	await openYard(page, code);
	return openFromPeopleHere(page);
}

/** 이미 열린 마당에서(다시 불러오지 않고) 트리 → [함께한 사람] → 맨 아래 "초대장 보내기" */
export async function openFromPeopleHere(page: Page): Promise<Locator> {
	await expect(tree(page)).toBeVisible();
	await tree(page).click({ force: true });
	await expect(peopleSheet(page)).toBeVisible();
	await peopleSheet(page).getByRole('tab', { name: '함께한 사람', exact: true }).click();
	await peopleSheet(page).getByRole('button', { name: SEND, exact: true }).click();
	const sheet = inviteSheet(page);
	await expect(sheet).toBeVisible();
	return sheet;
}

/** 카드 준비됨: 미리보기 <img>가 보이고 그림을 다 읽었다 */
export async function cardReady(sheet: Locator): Promise<Locator> {
	const img = cardImage(sheet);
	await expect(img).toBeVisible();
	await expect
		.poll(() => img.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth))
		.toBeGreaterThan(0);
	return img;
}

/** 시트를 닫는다(Escape, 아니면 "닫기") */
export async function closeSheet(page: Page, sheet: Locator): Promise<void> {
	await page.keyboard.press('Escape');
	await sheet
		.getByRole('button', { name: '닫기', exact: true })
		.click({ timeout: 1000 })
		.catch(() => undefined);
	await expect(sheet).toHaveCount(0);
}

/** 화면에 보이는 토스트·알림(role=status·alert) 글. "만드는 중" 상태 글은 뺀다 */
export async function visibleNotices(page: Page): Promise<string[]> {
	// 토스트는 읽는 사이 사라질 수 있다. 하나씩 innerText를 물으면 사라진 것이 다시 나타나기를 시험 시간 끝까지 기다린다.
	// 기다리지 않는 evaluateAll로 보이는지와 글을 한 번에 읽는다(#744)
	const texts = await page
		.getByRole('status')
		.or(page.getByRole('alert'))
		.evaluateAll((all) =>
			(all as HTMLElement[])
				.filter((el) => {
					const r = el.getBoundingClientRect();
					return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true });
				})
				.map((el) => el.innerText.trim())
		);
	return texts.filter((t) => t && !t.includes(MAKING));
}

/** 새 토스트 하나가 뜰 때까지 기다려 그 글을 돌려준다 */
export async function awaitNotice(page: Page, before: string[]): Promise<string> {
	let found = '';
	await expect
		.poll(async () => {
			found = (await visibleNotices(page)).find((t) => !before.includes(t)) ?? '';
			return found;
		})
		.not.toBe('');
	return found;
}

/** 남의 시즌(링크, 주인 귤껍질)과 그 시즌의 함께한 사람 */
export const foreignSeason = (seed: SeedSeason = {}): SeedSeason => ({
	foreign: true,
	others: OTHERS,
	...seed
});
/** 내 시즌(링크)과 함께한 사람 */
export const ownSeason = (seed: SeedSeason = {}): SeedSeason => ({
	others: OTHERS,
	...seed
});

/** 공유 부름 수가 n이 될 때까지 */
export async function sharesReach(page: Page, n: number): Promise<void> {
	await expect.poll(async () => (await recorded(page)).shares.length).toBe(n);
}
