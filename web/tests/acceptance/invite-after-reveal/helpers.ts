// 초대 말풍선 본문의 시즌 상태별 세 문구(#717 Q1-717a) 인수 테스트의 가짜 서버 세계.
// 명세: docs/design/flows/01-entry.md 화면 순서 2 "본문" 표·분기표, 00-common-states.md 0-16 초대 말풍선 줄,
// 문구 docs/content/reveal-after-invite-copy-717.md.
// 가짜 API는 흐름 03 것(서버 시계·공개 시각 고정, 로그인 전·함께하지 않은 사람 응답)을 그대로 쓰고, 시즌 응답만 계약 모양으로 맞춘다:
//   - seasons 계약 InviteSeason: 키는 invite_code, title, theme, object_type, reveal_at, questions, people_count, owner_nickname, closed.
//     질문 항목은 id, position, text, answer_phase, zone(#295) 다섯 키.
//   - 공개 전(서버 clock() < reveal_at)이면 공개일 질문(after_reveal)의 text가 null(#137). 공개부터는 글.
//   - closed(#280): 닫힌 시즌이면 true. 닫혀도 공개일은 그대로 온다(stage를 바꾸지 않는다).
// 서버 시계와 기기 시계는 따로 둔다. 기기 시계는 page.clock으로 정한다(날짜에 기대지 않는다, #717).
// 공개 전·후는 마당 그림과 같은 기준(기기 시계와 공개 시각)이다(PM 판단 12-23). 서버 시계를 다르게 두는 것은 그 반례(서버 신호로 가르는 구현)를 잡으려고다.
import { expect, type Locator, type Page } from '@playwright/test';
import { BEFORE_REVEAL_NOW } from '../flow-01/helpers';
import { beforeChip, revealedChip } from '../flow-03/helpers';
import {
	NOW as AFTER_REVEAL_NOW,
	REVEAL_AT,
	installApi,
	seedsWithoutMe,
	type Call,
	type FakeApi,
	type Reply
} from '../flow-03/fake-api';

export { AFTER_REVEAL_NOW, BEFORE_REVEAL_NOW, REVEAL_AT };

/** 공개 시각: 서울 2026-12-25 19:00. 화면 날짜(0-16, 기기가 같은 해)는 "12월 25일" */
export const REVEAL_DAY = '12월 25일';

/** 시즌 주인 닉네임(문구 52의 반례 쪽) */
export const OWNER = '솔방울';

/** 말하는 이 줄(01 화면 순서 2): 주인 닉네임이 있으면 "{주인}님이 회고에 초대했어요", 없으면 "회고에 초대받았어요" */
export const speakerLine = (owner: string | null): string =>
	owner === null ? '회고에 초대받았어요' : `${owner}님이 회고에 초대했어요`;

/** 본문 두 줄(01 화면 순서 2 표, "/"는 줄바꿈) */
export const BODY = {
	/** 열린 시즌 × 공개 전. 날짜는 0-16 규칙 */
	openBeforeReveal: (day: string): [string, string] => ['답을 하나 남겨 주세요.', `${day}에 함께 공개돼요.`],
	/** 열린 시즌 × 공개 후 */
	openAfterReveal: ['답을 하나 남겨 주세요.', '남기면 모두의 답을 읽을 수 있어요.'] as [string, string],
	/** 닫힌 시즌(공개 전·후 모두) */
	// 12-24 #737 flows 10 "화면 이름" 28: 앞 판 "이 시즌은 닫혔어요."
	closed: ['이 시즌은 답 받기를 멈췄어요.', '지금은 답을 남길 수 없어요.'] as [string, string]
} as const;

export interface World {
	/** 가짜 서버의 지금(계약의 clock()). 고정이다 */
	serverNow: string;
	/** 기기 시계의 시작(그 뒤로 흐른다). 기본: serverNow */
	device?: string;
	/** InviteSeason.closed */
	closed: boolean;
	/** InviteSeason.owner_nickname. 기본 null(말하는 이 줄 "회고에 초대받았어요"). 주인 닉네임 줄은 OWNER로 따로 본다 */
	owner?: string | null;
	/** 로그인한 함께하지 않은 사람(털실, 이 시즌에 답 없음)으로 연다. 기본 false(처음 온 사람, 로그인 전) */
	loggedIn?: boolean;
	/** 공개일 질문이 있는 시즌인가. 기본 true. false면 공개 전 질문만 있는 시즌(공개일 질문 0–3개, seasons 계약) */
	revealQuestion?: boolean;
	/** 공개 시각. 기본 REVEAL_AT */
	revealAt?: string;
	/** 기기 시계를 device에 멈춘다(page.clock.setFixedTime, 타이머는 돈다). 경계 시험용. 기본 false(흐른다) */
	deviceFixed?: boolean;
}

type RawQuestion = { id: string; position: number; text: string | null; answer_phase: string };

/** 가짜 서버의 season을 계약 모양으로: closed, owner_nickname, 질문 zone. 공개일 질문을 뺄 수 있다 */
function contractSeason(season: Record<string, unknown>, w: Required<Pick<World, 'closed' | 'revealQuestion'>>) {
	const questions = (season['questions'] as RawQuestion[])
		.filter((x) => w.revealQuestion || x.answer_phase !== 'after_reveal')
		.map((x) => ({
			id: x.id,
			position: x.position,
			text: x.text,
			answer_phase: x.answer_phase,
			zone: x.answer_phase === 'after_reveal' ? null : 'present'
		}));
	return { ...season, questions, closed: w.closed };
}

function withSeason(r: Reply, w: Required<Pick<World, 'closed' | 'revealQuestion'>>): Reply {
	const body = r.body as { season?: Record<string, unknown> } | undefined;
	if (r.status !== 200 || !body?.season) return r;
	return { ...r, body: { ...body, season: contractSeason(body.season, w) } };
}

/**
 * 가짜 서버 세계를 만든다. 페이지를 열기 전에 부른다. 기기 시계는 device(기본 serverNow)에서 흐른다.
 * 서버가 공개 전이면 InviteSeason의 공개일 질문 text가 null, 공개 후면 글이다(흐름 03 가짜 API, 서버 시계 고정).
 */
export async function installWorld(page: Page, w: World): Promise<FakeApi> {
	const fixed = new Date(w.serverNow);
	const api = await installApi(page, {
		loggedIn: w.loggedIn ?? false,
		owner: w.owner ?? null,
		seeds: seedsWithoutMe(),
		revealAt: w.revealAt ?? REVEAL_AT,
		clock: () => fixed
	});
	// 흐름 03 installApi는 기기 시계를 공개 후(NOW)에 둔다. 이 세계의 기기 시각으로 옮긴다(흐르거나 멈춘다).
	const device = new Date(w.device ?? w.serverNow);
	if (w.deviceFixed) await page.clock.setFixedTime(device);
	else await page.clock.setSystemTime(device);
	const shape = { closed: w.closed, revealQuestion: w.revealQuestion ?? true };
	api.on('GET /invites/{code}', (c: Call, a: FakeApi) => withSeason(a.defaultReply(c), shape));
	api.on('GET /invites/{code}/summary', (c: Call, a: FakeApi) => withSeason(a.defaultReply(c), shape));
	api.on('POST /invites/{code}/answers', (_c: Call, a: FakeApi) =>
		w.closed && a.loggedIn ? { status: 409, body: { error: 'season_closed' } } : undefined
	);
	return api;
}

/** 어느 마당이든 트리(공개 전 "트리: 질문 보기", 공개 후 "트리: 모두의 답 읽기" 등) */
export const anyTree = (p: Page) => p.getByRole('button', { name: /^트리: / });

/** 초대 말풍선: 글이 있는 role="status" 중 말하는 이 줄("회고에 초대")이 든 것(flow-01 README "초대 말풍선") */
export const inviteBubble = (p: Page) => p.getByRole('status').filter({ hasText: /회고에 초대/ });

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 말풍선 글 전체가 정확히 말하는 이 줄 + 본문 두 줄(사이 공백·줄바꿈만 허용) */
export const bubbleText = (speaker: string, body: readonly [string, string]): RegExp =>
	new RegExp(`^\\s*${esc(speaker)}\\s*${esc(body[0])}\\s*${esc(body[1])}\\s*$`);

/** 초대 링크를 열고 마당이 보인 뒤 초대 말풍선이 뜰 때까지 */
export async function openInvite(page: Page, code: string): Promise<Locator> {
	await page.goto(`/i/${code}`);
	await expect(anyTree(page).first()).toBeVisible();
	const bubble = inviteBubble(page);
	await expect(bubble).toBeVisible();
	return bubble;
}

/** 말풍선 글이 정확히 이것이다(자동 재시도) */
export async function expectBubble(bubble: Locator, speaker: string, body: readonly [string, string]): Promise<void> {
	await expect(bubble).toHaveText(bubbleText(speaker, body), { useInnerText: true });
}

/** 공개 후·닫힌 시즌 문구에는 날짜도 "공개돼요"도 없다(0-16 줄 #717) */
export async function expectNoRevealDate(bubble: Locator): Promise<void> {
	const text = await bubble.innerText();
	expect(text).not.toContain('공개돼요');
	expect(text).not.toMatch(/\d+월\s*\d+일/);
}

/** 초대 말풍선이 아닌, 글이 있는 role="status"(첫 진입 안내 등) */
export const otherStatusText = (p: Page) =>
	p.getByRole('status').filter({ hasText: /\S/ }).filter({ hasNotText: /회고에 초대/ });

/** 마당 그림: 공개 전 그림은 "{날짜} 공개 예정" 칩, 공개 후 그림은 "공개 완료" 칩(flow-03 helpers) */
export async function expectYardPicture(page: Page, picture: 'before' | 'after'): Promise<void> {
	if (picture === 'before') {
		await expect(beforeChip(page)).toBeVisible();
		await expect(revealedChip(page)).toHaveCount(0);
	} else {
		await expect(revealedChip(page)).toBeVisible();
		await expect(beforeChip(page)).toHaveCount(0);
	}
}

/** 지금 보이는 마당 그림과 본문이 같은 기준이다(공개 전 그림 = 공개 전 문구, 공개 후 그림 = 공개 후 문구) */
export async function expectBodyMatchesPicture(page: Page, bubble: Locator): Promise<void> {
	const after = (await revealedChip(page).count()) > 0;
	const before = (await beforeChip(page).count()) > 0;
	expect(after !== before, '마당 그림은 공개 전·후 중 하나다').toBe(true);
	await expectBubble(bubble, speakerLine(null), after ? BODY.openAfterReveal : BODY.openBeforeReveal(REVEAL_DAY));
	await expectYardPicture(page, after ? 'after' : 'before');
}

/** 초대 말풍선 가운데를 눌러 닫는다. 누름이 트리로 지나가 시트가 열리면 Esc로 닫고 시트가 사라질 때까지 기다린다 */
export async function closeInviteBubble(page: Page, bubble: Locator): Promise<void> {
	const box = await bubble.boundingBox();
	if (!box) throw new Error('말풍선 상자가 없다');
	await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
	await expect(inviteBubble(page)).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** 말풍선 안에서 글이 정확히 말하는 이 줄인 요소의 계산된 모양(굵기·크기·색) */
export async function speakerStyle(
	bubble: Locator,
	speaker: string
): Promise<{ fontWeight: string; fontSize: string; color: string }> {
	const el = bubble.getByText(speaker, { exact: true });
	await expect(el).toBeVisible();
	return el.evaluate((e) => {
		const c = getComputedStyle(e);
		return { fontWeight: c.fontWeight, fontSize: c.fontSize, color: c.color };
	});
}
