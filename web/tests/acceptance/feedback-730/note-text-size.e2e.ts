// #730 10번 안내 글(대표 12-23 원문 "ㅇㅇ"(14 A로 진행), "남은시간은 2번은 13으로 가야지", "1,2 둘다 제안대로"):
// 안내 글(설명·안심·주의 문장)은 `--t-note` = 14px / 400 / 줄 간격 1.6 / 색 `--tx-sub`. 남은 시간은 `--t-meta` 13px / `--tx-meta`.
// 시트 위 설명(`.lead`)·빈 상태 문장은 16 그대로, 날짜 같은 한 줄 메타는 13 그대로.
// 명세: docs/design/system.md 1-3 "안내 글"·"메타", 1-5 7항, 9-2. 자리: design/current/feedback-730d.md "10번 정함 기록"(A 14로, B 13).
// 자리는 클래스가 아니라 글자로 찾는다. 글자를 시험이 알 수 없는 자리(세트 카드 설명, 질문 순서 안내, 다이어리 공개 전 안내, 글쓰기 임시 글 안내)는
// README "B 묶음 모호한 점"에 적었다. 색은 그 글 요소 안에서 토큰(var(--tx-sub)·var(--tx-meta))을 풀어 본 값과 견준다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { useNormalBubbleEdition } from '../azit-bubble/hidden-edition';
import { COPY as BUBBLE } from '../azit-bubble/copy';
import { editButton, openMine, sheet as bubbleSheet } from '../azit-bubble/world';
import { BOTH_ON, installMethodsApi, ONE_METHOD_LINE } from '../auth-methods/helpers';
import { openProfileEdit } from '../face-change/helpers';
import { installApi as installEntryApi } from '../flow-01/fake-api';
import {
	PHONE_DIGITS,
	YARD_PATH,
	first,
	goToOtp,
	leaveButton,
	openWriter,
	paper,
	phoneField,
	phoneLogin,
	requestCode,
	typeOtp
} from '../flow-01/helpers';
import { installApi as installYardApi, q as yardQ } from '../flow-02/fake-api';
import { editRow, openYard as openYardBefore, privateRow } from '../flow-02/helpers';
import { ME, installApi as installAfterApi, q as afterQ, seedsWithoutMe } from '../flow-03/fake-api';
import { NO_SHARED_ANSWER, openReadSheet, openYard, peopleTab, readSheet, unfold, unfoldPerson } from '../flow-03/helpers';
import { OWNER_ICON, OWNER_NICKNAME, installApi, type FakeApi } from '../flow-04/fake-api';
import { otpField, toStep4 } from '../flow-04/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

interface TextStyle {
	text: string;
	fontSize: number;
	fontWeight: number;
	/** 줄 간격 ÷ 글자 크기("normal"이면 NaN) */
	lineRatio: number;
	color: string;
	txSub: string;
	txMeta: string;
}

/** 글 요소의 글자 값과, 같은 자리에서 푼 토큰 색 */
async function styleOf(l: Locator, line = false): Promise<TextStyle> {
	await expect(l).toBeVisible();
	return l.evaluate((start, asLine) => {
		// asLine이면 이 글을 품고 다른 글도 품는 첫 조상(라벨이 든 줄)을 잰다
		let el: Element = start;
		if (asLine) {
			const own = (start.textContent ?? '').trim();
			let up = start.parentElement;
			while (up && (up.textContent ?? '').trim() === own) up = up.parentElement;
			if (!up) throw new Error('글을 품은 줄이 없다');
			el = up;
		}
		const s = getComputedStyle(el);
		const probe = (token: string) => {
			const p = document.createElement('span');
			p.style.color = `var(${token})`;
			(el.parentElement ?? el).appendChild(p);
			const c = getComputedStyle(p).color;
			p.remove();
			return c;
		};
		const fs = parseFloat(s.fontSize);
		const lh = parseFloat(s.lineHeight);
		return {
			text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
			fontSize: fs,
			fontWeight: Number(s.fontWeight),
			lineRatio: lh / fs,
			color: s.color,
			txSub: probe('--tx-sub'),
			txMeta: probe('--tx-meta')
		};
	}, line);
}

/** 안내 글의 크기·굵기·줄 간격(색은 면이 정한다) */
function expectNoteShape(st: TextStyle, where: string): void {
	expect(st.fontSize, `${where} "${st.text}" 글자 크기`).toBe(14);
	expect(st.fontWeight, `${where} 굵기`).toBe(400);
	expect(Math.abs(st.lineRatio - 1.6), `${where} 줄 간격 ${st.lineRatio.toFixed(3)}`).toBeLessThanOrEqual(0.05);
}

/** 종이·장면 면 위 안내 글: 모양 + 색 --tx-sub(그 면에서 푼 값) */
function expectNote(st: TextStyle, where: string): void {
	expectNoteShape(st, where);
	expect(st.color, `${where} 색 = --tx-sub`).toBe(st.txSub);
}

function expectMeta(st: TextStyle, where: string): void {
	expect(st.fontSize, `${where} "${st.text}" 글자 크기`).toBe(13);
	expect(st.color, `${where} 색 = --tx-meta`).toBe(st.txMeta);
}

/** 글이 정확히 이것인 가장 안쪽 요소 */
const textEl = (scope: Page | Locator, text: string | RegExp) =>
	scope.getByText(text, typeof text === 'string' ? { exact: true } : {}).filter({ visible: true }).first();

/** 남은 시간 "m:ss"를 품은 가장 안쪽 요소(입력칸 밖) */
const remainingTime = (p: Page) => p.getByText(/\b[0-3]:[0-5]\d\b/).filter({ visible: true }).first();

const DELETE_PREVIEW = {
	answer_count: 37,
	seasons_to_delete: [{ id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10', title: '시험 삼아 만든 시즌' }],
	seasons_to_keep: [{ id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21', title: '우리들의 크리스마스' }]
};

async function openDelete(page: Page): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true, deletePreview: DELETE_PREVIEW }, { clock: false });
	await page.goto('/more/delete');
	await expect(page.getByRole('button', { name: /^인증번호 받기/ })).toBeVisible();
	return api;
}

/** 로그인 시트를 연다: 마당에서 글을 쓰고 남기기 */
async function openLoginSheet(page: Page) {
	const api = await installEntryApi(page, { isNewUser: true });
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially('올해는 뜨개를 시작했어요');
	await leaveButton(page).click();
	await expect(page.getByText('남기기 전에 로그인해요', { exact: true })).toBeVisible();
	return api;
}

/** 혼자 시즌 주인(답 하나)으로 마당 → 시트 → [함께한 사람] (../flow-02/solo-note.e2e.ts와 같은 길) */
async function openSoloPeople(page: Page): Promise<Locator> {
	const api = await installApi(page, { loggedIn: true, seasons: [{ visibility: 'private' }] });
	const s = api.season;
	const firstQ = s.questions.find((x) => x.answer_phase === 'before_reveal');
	if (!firstQ) throw new Error('공개 전 질문이 없다');
	const mine = {
		id: '5d0c6f1e-2b7a-4c3e-8f9d-1a2b3c4d5e6f',
		question_id: firstQ.id,
		author_nickname: OWNER_NICKNAME,
		author_icon: OWNER_ICON,
		created_at: '2026-12-02T09:00:00+09:00',
		body: '혼자 적어 둔 올해의 작은 기쁨',
		is_mine: true,
		is_private: false
	};
	api.on('GET /invites/{code}/summary', (call, a) => {
		const reply = a.defaultReply(call);
		if (reply.status !== 200) return reply;
		const body = reply.body as {
			viewer: { is_participant: boolean; reveal_seen: boolean };
			summary: { questions: { question_id: string; has_mine: boolean }[] } | null;
		};
		body.viewer.is_participant = true;
		body.viewer.reveal_seen = true;
		for (const x of body.summary?.questions ?? []) x.has_mine = x.question_id === firstQ.id;
		return reply;
	});
	api.on('GET /invites/{code}/answers', (call) => {
		const qid = new URL(call.url).searchParams.get('question_id');
		return { status: 200, body: { answers: qid === null || qid === firstQ.id ? [mine] : [], next_cursor: null } };
	});
	await page.goto(`/i/${s.invite_code}`);
	const tree = page.getByRole('button', { name: /^트리: / });
	await expect(tree).toBeVisible();
	await tree.click({ force: true });
	const dlg = page.getByRole('dialog').filter({ has: page.getByRole('tab', { name: '함께한 사람', exact: true }) });
	await expect(dlg).toBeVisible();
	await dlg.getByRole('tab', { name: '함께한 사람', exact: true }).click();
	return dlg;
}

test.describe('note text is 14px --t-note (#730 10 A)', () => {
	test('manage_privacy_note_is_note_text', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		expectNote(await styleOf(textEl(page, '닉네임만 보이고, 휴대폰 번호는 시즌 주인에게도 보이지 않아요.')), '시즌 관리');
	});

	test('profile_once_line_is_note_text', async ({ page }) => {
		await openProfileEdit(page);
		expectNote(await styleOf(textEl(page, '한 번만 바꿀 수 있어요.')), '프로필 수정');
	});

	test('delete_preview_season_note_is_note_text', async ({ page }) => {
		await openDelete(page);
		expectNote(await styleOf(textEl(page, /^나 말고 아무도 답을 남기지 않은/)), '계정 삭제');
	});

	test('landing_one_method_note_is_note_text', async ({ page }) => {
		await installMethodsApi(page, BOTH_ON);
		await page.goto('/');
		expectNote(await styleOf(textEl(page, ONE_METHOD_LINE)), '처음 화면');
	});

	test('login_sheet_one_method_note_is_note_text', async ({ page }) => {
		await openLoginSheet(page);
		expectNote(await styleOf(textEl(page.getByRole('dialog'), ONE_METHOD_LINE)), '로그인 시트');
	});

	test('login_phone_trust_line_is_note_text', async ({ page }) => {
		await openLoginSheet(page);
		await phoneLogin(page).click();
		expectNote(await styleOf(textEl(page, '번호는 로그인에만 쓰고, 다른 사람에게는 닉네임만 보여요.')), '번호 믿음 문구');
	});

	test('login_nickname_line_is_note_text', async ({ page }) => {
		const api = await openLoginSheet(page);
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await typeOtp(page, api.otp);
		await expect(page.getByText('닉네임을 지어 주세요', { exact: true })).toBeVisible();
		expectNote(await styleOf(textEl(page, '다른 사람에게는 이 이름만 보이고, 나중에 바꿀 수 있어요.')), '닉네임 믿음 문구');
	});

	test('solo_season_people_note_is_note_text', async ({ page }) => {
		const dlg = await openSoloPeople(page);
		expectNote(await styleOf(textEl(dlg, '혼자 쓰는 시즌이에요. 함께 쓰려면 링크 시즌으로 바꿀 수 있어요.')), '혼자 시즌 안내');
	});

	test('writer_private_line_is_note_text', async ({ page }) => {
		await installYardApi(page, {
			mine: [
				{ question: 0, body: '나만 보려고 적은 글', is_private: true },
				{ question: 1, body: '함께 보는 글' }
			]
		});
		await openYardBefore(page);
		await editRow(page, (p) => privateRow(p, yardQ(0)));
		expectNote(await styleOf(textEl(page, /나만 보는 답이에요\s*·/)), '글쓰기 아래 줄');
	});

	test('create_who_card_line_is_note_text', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await toStep4(page);
		expectNote(await styleOf(textEl(page, '링크를 받은 친구들과 함께 남겨요.')), '누가 카드');
	});

	for (const [id, line, cardName] of [
		['new_season', '질문을 직접 만들고 함께할 사람을 초대해요', '새 시즌 만들기'],
		['enter_code', '초대받은 시즌에 함께해요', '초대 코드로 들어가기']
	] as const) {
		test(`azit_start_card_description_is_note_text_${id}`, async ({ page }) => {
			// 크기·굵기·줄 간격은 안내 글. 색은 면이 정한다(system.md 1-4·5-2): 카드 바탕이 --cta면 --cta-ink, 아니면 --tx-sub
			await useNormalBubbleEdition(page.context());
			await openMine(page, { bubbles: [], keepsakes: [] });
			const el = textEl(page, line);
			const st = await styleOf(el);
			expectNoteShape(st, `시작 카드 설명(${id})`);
			const face = await el.evaluate((e) => {
				let card: Element | null = e.closest('a');
				if (!card) card = e.parentElement;
				const probe = (token: string, prop: 'color' | 'backgroundColor') => {
					const p = document.createElement('span');
					p.style[prop] = `var(${token})`;
					(card ?? e).appendChild(p);
					const v = getComputedStyle(p)[prop];
					p.remove();
					return v;
				};
				return {
					bg: card ? getComputedStyle(card).backgroundColor : '',
					cta: probe('--cta', 'backgroundColor'),
					ctaInk: probe('--cta-ink', 'color')
				};
			});
			const want = face.bg === face.cta ? face.ctaInk : st.txSub;
			const which = face.bg === face.cta ? '--cta-ink(강조 면)' : '--tx-sub(종이 면)';
			expect(st.color, `시작 카드 설명(${id}, 카드 "${cardName}") 색 = ${which}`).toBe(want);
		});
	}

	test('bubble_sheet_order_hint_is_note_text', async ({ page }) => {
		await useNormalBubbleEdition(page.context());
		await openMine(page, { bubbles: ['오늘은 뜨개 하는 날', '귤 까먹는 중'], keepsakes: [] });
		await editButton(page).click();
		await expect(bubbleSheet(page)).toBeVisible();
		expectNote(await styleOf(textEl(bubbleSheet(page), BUBBLE.orderHint)), '말풍선 순서 안내');
	});
});

test.describe('remaining time is 13px --t-meta (#730 10 B)', () => {
	test('login_code_step_remaining_time_is_13px_meta', async ({ page }) => {
		await installEntryApi(page, {});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially('올해는 뜨개를 시작했어요');
		await goToOtp(page);
		expectMeta(await styleOf(remainingTime(page)), '로그인 인증번호 남은 시간 숫자');
		const line = await styleOf(remainingTime(page), true);
		expect(line.text, '줄에 "남은 시간" 라벨이 있다').toMatch(/남은 시간/);
		expectMeta(line, '로그인 인증번호 남은 시간 줄');
	});

	test('delete_code_step_remaining_time_is_13px_meta', async ({ page }) => {
		await openDelete(page);
		await page.getByRole('button', { name: /^인증번호 받기/ }).click();
		await expect(otpField(page)).toBeVisible();
		expectMeta(await styleOf(remainingTime(page)), '계정 삭제 인증번호 남은 시간 숫자');
		const line = await styleOf(remainingTime(page), true);
		expect(line.text, '줄에 "남은 시간" 라벨이 있다').toMatch(/남은 시간/);
		expectMeta(line, '계정 삭제 인증번호 남은 시간 줄');
	});
});

test.describe('boundaries stay (#730 10)', () => {
	test('login_sheet_top_lead_stays_16px', async ({ page }) => {
		await openLoginSheet(page);
		const st = await styleOf(textEl(page, '쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.'));
		expect(st.fontSize, '시트 맨 위 설명은 16').toBe(16);
	});

	test('people_tab_empty_line_stays_16px', async ({ page }) => {
		await installAfterApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe() });
		await openYard(page);
		await openReadSheet(page);
		await peopleTab(page).click();
		const panel = await unfoldPerson(page, ME);
		const st = await styleOf(textEl(panel, NO_SHARED_ANSWER));
		expect(st.fontSize, '빈 상태 문장은 16').toBe(16);
	});

	test('read_sheet_answer_date_stays_13px', async ({ page }) => {
		// 나(털실)의 질문 0 답은 서울 2026-12-02 → 같은 해 "12월 2일"(0-16)
		await installAfterApi(page);
		await openYard(page);
		await openReadSheet(page);
		await unfold(page, afterQ(0));
		const st = await styleOf(textEl(readSheet(page), '12월 2일'));
		expect(st.fontSize, '날짜는 13').toBe(13);
	});
});

