// 초대장 카드(#737): 카드에 들어가는 값, 넣지 않는 것, 카드 만들기 분기표, 접근 이름.
// 명세: docs/design/flows/invite-card-737.md "카드에 들어가는 값"·"카드 만들기"·"접근성"·"경계", 시험 문장 T1·T11·T13–T17, N1·N2·N7.
// 문구: docs/content/737-invite-card-copy.md (1)(2)(5) 추천안. "그린 글"은 카드 캔버스(1200×900)의 fillText·strokeText가 받은 글이다.
import { expect, test, type Page } from '@playwright/test';
import { testIcon } from '../flow-04/fake-api';
import {
	armFault,
	joinedDrawn,
	letFramesPass,
	markToasts,
	recorded,
	squash,
	toastsSince,
	type DrawnText
} from './card-device';
import {
	BIG_LINE,
	CARD_HEAD,
	DATE_TAIL,
	FOREIGN_OWNER,
	MAKING,
	NICK_20,
	OTHERS,
	OWNER_NICKNAME,
	PEOPLE_COUNT,
	REVEAL_DAY,
	REVEALED_AT,
	SEND,
	SENDER_TAIL,
	SHARE_PLAIN,
	TITLE,
	TITLE_40,
	altWithSender,
	altWithoutSender,
	cardImage,
	cardReady,
	closeSheet,
	entryButtons,
	foreignSeason,
	inviteSheet,
	mainButton,
	makingStatus,
	openFromHead,
	openFromPeople,
	openYard,
	ownSeason,
	plainShareButton,
	prepare
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const CARD_W = 1200;
const CARD_H = 900;
/** 반올림 여유(px) */
const SLACK = 0.5;

/** 그린 글 가운데 카드 밖으로 나간 것 */
function outside(texts: DrawnText[]): string[] {
	return texts
		.filter(
			(t) =>
				t.text.trim() !== '' &&
				(t.left < -SLACK || t.top < -SLACK || t.right > CARD_W + SLACK || t.bottom > CARD_H + SLACK)
		)
		.map(
			(t) => `${t.text} [${Math.round(t.left)},${Math.round(t.top)}–${Math.round(t.right)},${Math.round(t.bottom)}]`
		);
}

/**
 * 글자 집합으로 가린 줄들: 공백을 뺀 모든 글자가 allowed에 들고 key 글자가 하나 이상인 그린 글(또는 "…"만 있는 글)을
 * 세로 자리(6px 안)로 묶는다. 묶음 안에서는 왼쪽부터, 같은 글(그림자 등 겹쳐 그린 것)은 하나로 본다.
 */
function linesOf(texts: DrawnText[], allowed: Set<string>, key: Set<string>): string[] {
	const picked = texts.filter((t) => {
		const s = squash(t.text);
		if (s === '') return false;
		if (/^(…|\.\.\.)$/.test(s)) return true;
		return [...s].every((c) => allowed.has(c) || c === '…') && [...s].some((c) => key.has(c));
	});
	const groups: DrawnText[][] = [];
	for (const t of [...picked].sort((a, b) => a.top - b.top)) {
		const g = groups.find((x) => Math.abs((x[0]?.top ?? 0) - t.top) <= 6);
		if (g) g.push(t);
		else groups.push([t]);
	}
	// "…"만 있는 묶음은 바로 위 줄에 붙인다
	const lines: string[] = [];
	for (const g of groups) {
		const seen: string[] = [];
		for (const t of g.sort((a, b) => a.left - b.left)) if (!seen.includes(squash(t.text))) seen.push(squash(t.text));
		const line = seen.join('');
		if (/^(…|\.\.\.)$/.test(line) && lines.length) lines[lines.length - 1] += line;
		else lines.push(line);
	}
	return lines;
}

/** 줄을 이어 붙인 글이 전체 글의 앞부분이고, 줄였으면 마지막 줄이 "…"로 끝난다 */
function expectTruncatedPrefix(lines: string[], full: string, maxLines: number, what: string): void {
	expect(lines.length, `${what} 줄 수: ${JSON.stringify(lines)}`).toBeGreaterThan(0);
	expect(lines.length, `${what} 줄 수: ${JSON.stringify(lines)}`).toBeLessThanOrEqual(maxLines);
	const joined = lines.join('').replace(/(…|\.\.\.)$/, '');
	expect(squash(full).startsWith(joined), `${what}이 전체의 앞부분이 아니다: ${JSON.stringify(lines)}`).toBe(true);
	if (joined !== squash(full)) {
		expect(lines.at(-1) ?? '', `${what}을 줄였는데 마지막 줄이 "…"로 끝나지 않는다`).toMatch(/…$/);
	}
}

/**
 * 카드 그림의 지문: 미리보기 <img>를 600×450 캔버스에 옮긴 화소의 SHA-256.
 * blob 주소를 fetch하지 않는다(CSP connect-src에 blob:이 없다). 카드 크기(1200×900)가 아닌 캔버스라 그린 기록에 섞이지 않는다.
 */
async function cardDigest(page: Page): Promise<string> {
	const img = await cardReady(inviteSheet(page));
	return img.evaluate(async (el) => {
		const c = document.createElement('canvas');
		c.width = 600;
		c.height = 450;
		const ctx = c.getContext('2d');
		if (!ctx) return 'no-context';
		ctx.drawImage(el as HTMLImageElement, 0, 0, 600, 450);
		const buf = ctx.getImageData(0, 0, 600, 450).data;
		const d = await crypto.subtle.digest('SHA-256', buf);
		return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
	});
}

test.describe('card values (T1)', () => {
	test('owner_before_reveal_sheet_shows_the_card_img_with_alt_nickname_title_and_reveal_day', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		const sheet = await openFromHead(page);
		const img = await cardReady(sheet);
		await expect(img).toHaveAttribute('alt', altWithSender(OWNER_NICKNAME, TITLE, REVEAL_DAY));
		// 미리보기 주소는 URL.createObjectURL(카드 만들기 8)
		expect(await img.getAttribute('src')).toMatch(/^blob:/);
		await expect(mainButton(sheet)).toBeVisible();
		await expect(plainShareButton(sheet)).toHaveCount(0);
	});

	test('card_draws_head_big_line_title_date_line_sender_line_and_stamp', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		await cardReady(await openFromHead(page));
		const texts = (await recorded(page)).texts;
		const drawn = joinedDrawn(texts);
		expect(drawn).toContain(squash(CARD_HEAD));
		expect(drawn).toContain(squash(BIG_LINE));
		expect(drawn).toContain(squash(TITLE));
		expect(drawn).toContain(squash(`${REVEAL_DAY}${DATE_TAIL}`));
		expect(drawn).toContain(squash(OWNER_NICKNAME));
		expect(drawn).toContain(squash(SENDER_TAIL));
		// 우표 소인 "{공개 월}월 {공개 해}"(예 "12월 2026")
		expect(drawn).toContain('12월');
		expect(drawn).toContain('2026');
	});

	test('card_is_one_1200x900_png_made_with_to_blob', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		await cardReady(await openFromHead(page));
		const r = await recorded(page);
		expect(r.blobs.length).toBeGreaterThan(0);
		for (const b of r.blobs) expect(b).toEqual({ type: 'image/png', w: CARD_W, h: CARD_H });
		const img = cardImage(inviteSheet(page));
		const natural = await img.evaluate((el) => [
			(el as HTMLImageElement).naturalWidth,
			(el as HTMLImageElement).naturalHeight
		]);
		expect(natural).toEqual([CARD_W, CARD_H]);
	});

	test('every_drawn_text_stays_inside_the_card', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		await cardReady(await openFromHead(page));
		const texts = (await recorded(page)).texts;
		expect(texts.length).toBeGreaterThan(0);
		expect(outside(texts)).toEqual([]);
	});

	test('the_sender_face_comes_from_my_profile_icon', async ({ page }) => {
		// 보내는 사람 줄 = 사람 아이콘(앞모습) + 글. 얼굴은 GET /me/profile의 icon(서버 절). 아이콘만 바꾸면 카드 그림이 바뀐다
		const { api } = await prepare(page, {
			loggedIn: true,
			seasons: [foreignSeason()]
		});
		api.icon = testIcon(3);
		await openFromHead(page);
		const first = await cardDigest(page);
		api.icon = testIcon(14);
		await page.reload();
		await openFromHead(page);
		const second = await cardDigest(page);
		expect(second).not.toBe(first);
	});
});

test.describe('no sender (T13)', () => {
	test('logged_out_card_from_people_tab_has_no_sender_line_and_alt_starts_with_invite_card', async ({ page }) => {
		await prepare(page, { loggedIn: false, seasons: [foreignSeason()] });
		const sheet = await openFromPeople(page);
		const img = await cardReady(sheet);
		await expect(img).toHaveAttribute('alt', altWithoutSender(TITLE, REVEAL_DAY));
		const drawn = joinedDrawn((await recorded(page)).texts);
		expect(drawn).not.toContain(squash(SENDER_TAIL));
		expect(drawn).not.toContain('초대했어요');
		// 주인 이름을 대신 넣지 않는다
		expect(drawn).not.toContain(FOREIGN_OWNER);
		expect(drawn).toContain(squash(TITLE));
	});

	test('before_nickname_card_from_head_has_no_sender_line_and_alt_starts_with_invite_card', async ({ page }) => {
		await prepare(page, {
			loggedIn: true,
			nickname: null,
			seasons: [foreignSeason()]
		});
		const sheet = await openFromHead(page);
		const img = await cardReady(sheet);
		await expect(img).toHaveAttribute('alt', altWithoutSender(TITLE, REVEAL_DAY));
		const drawn = joinedDrawn((await recorded(page)).texts);
		expect(drawn).not.toContain(squash(SENDER_TAIL));
		expect(drawn).not.toContain(FOREIGN_OWNER);
	});
});

test.describe('after reveal (T14)', () => {
	test('after_reveal_card_has_no_date_line_and_alt_has_no_reveal_day', async ({ page }) => {
		await prepare(page, {
			loggedIn: true,
			seasons: [foreignSeason({ revealAt: REVEALED_AT })]
		});
		const sheet = await openFromHead(page);
		const img = await cardReady(sheet);
		await expect(img).toHaveAttribute('alt', altWithSender(OWNER_NICKNAME, TITLE, null));
		expect((await img.getAttribute('alt')) ?? '').not.toContain('공개.');
		const drawn = joinedDrawn((await recorded(page)).texts);
		expect(drawn).not.toContain(squash(DATE_TAIL));
		expect(drawn).not.toContain('함께열어요');
		// 우표 소인은 늘 그린다(공개 월·해)
		expect(drawn).toContain('12월');
		expect(drawn).toContain('2026');
		await expect(mainButton(sheet)).toBeVisible();
	});
});

test.describe('long values (T15)', () => {
	test('a_40_character_title_takes_at_most_three_lines_ending_with_ellipsis_if_cut', async ({ page }) => {
		await prepare(page, {
			loggedIn: true,
			nickname: NICK_20,
			seasons: [foreignSeason({ title: TITLE_40 })]
		});
		const sheet = await openFromHead(page);
		const img = await cardReady(sheet);
		// alt는 시즌 이름 전체(그린 것을 줄여도 읽는 이름은 줄이지 않는다)
		await expect(img).toHaveAttribute('alt', altWithSender(NICK_20, TITLE_40, REVEAL_DAY));
		const texts = (await recorded(page)).texts;
		const titleChars = new Set([...squash(TITLE_40)]);
		expectTruncatedPrefix(linesOf(texts, titleChars, titleChars), TITLE_40, 3, '시즌 이름');
		expect(outside(texts)).toEqual([]);
	});

	test('a_20_character_nickname_sender_line_takes_at_most_two_lines_ending_with_ellipsis_if_cut', async ({ page }) => {
		await prepare(page, {
			loggedIn: true,
			nickname: NICK_20,
			seasons: [foreignSeason({ title: TITLE_40 })]
		});
		await cardReady(await openFromHead(page));
		const texts = (await recorded(page)).texts;
		const full = `${NICK_20}${SENDER_TAIL}`;
		const allowed = new Set([...squash(full)]);
		// 꼬리 "님이 초대했어요"만 따로 그린 줄도 보내는 사람 줄이다. 다른 카드 글(머리 "초대장" 등)은 이 글자 밖의 글자가 있어 빠진다
		expectTruncatedPrefix(linesOf(texts, allowed, allowed), full, 2, '보내는 사람 줄');
		expect(outside(texts)).toEqual([]);
	});
});

test.describe('what the card never draws (N1, N7)', () => {
	test('owner_card_draws_no_question_answer_body_people_count_or_other_nicknames', async ({ page }) => {
		const { api } = await prepare(page, {
			loggedIn: true,
			seasons: [ownSeason()]
		});
		const s = api.season;
		const first = s.questions.find((x) => x.answer_phase === 'before_reveal');
		const BODY = '마당에서 눈사람을 만든 저녁';
		// 화면이 내 답 본문을 가진 상태(답 목록에 내 답 하나)
		api.on('GET /invites/{code}/answers', () => ({
			status: 200,
			body: {
				answers: first
					? [
							{
								id: '0b7d5a52-8c1e-4a8e-9a55-3d2f1c0e9b11',
								question_id: first.id,
								author_nickname: OWNER_NICKNAME,
								author_icon: testIcon(3),
								created_at: '2026-12-07T10:00:00+09:00',
								body: BODY,
								is_mine: true,
								is_private: false
							}
						]
					: [],
				next_cursor: null
			}
		}));
		await cardReady(await openFromHead(page));
		const texts = (await recorded(page)).texts;
		const drawn = joinedDrawn(texts);
		for (const x of s.questions) if (x.text) expect(drawn, x.text).not.toContain(squash(x.text));
		expect(drawn).not.toContain(squash(BODY));
		for (const name of OTHERS) expect(drawn, name).not.toContain(name);
		for (const t of texts) expect(t.text, '사람 수').not.toMatch(new RegExp(`(^|\\D)${PEOPLE_COUNT}(\\D|$)`));
		expect(drawn).not.toMatch(/\d+\s*명/);
	});

	test('participant_card_never_draws_the_owner_nickname_or_other_people', async ({ page }) => {
		const { api } = await prepare(page, {
			loggedIn: true,
			seasons: [foreignSeason()]
		});
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		const texts = (await recorded(page)).texts;
		const drawn = joinedDrawn(texts);
		expect(drawn).toContain(squash(OWNER_NICKNAME));
		expect(drawn).not.toContain(FOREIGN_OWNER);
		for (const name of OTHERS) expect(drawn, name).not.toContain(name);
		for (const x of api.foreign[0]?.questions ?? []) if (x.text) expect(drawn, x.text).not.toContain(squash(x.text));
		for (const t of texts) expect(t.text, '사람 수').not.toMatch(new RegExp(`(^|\\D)${PEOPLE_COUNT}(\\D|$)`));
		// 초대 코드·주소·번호를 그리지 않는다
		expect(drawn).not.toMatch(/7K3M|Q9TD|\/i\/|010|\+82/);
		const alt = (await cardImage(sheet).getAttribute('alt')) ?? '';
		expect(alt).not.toContain(FOREIGN_OWNER);
		for (const name of OTHERS) expect(alt).not.toContain(name);
	});

	test('card_draws_only_same_origin_pictures', async ({ page, baseURL }) => {
		const origin = new URL(baseURL ?? 'http://localhost').origin;
		const foreignImages: string[] = [];
		page.on('request', (r) => {
			if (r.resourceType() === 'image' && !r.url().startsWith(origin) && !/^(data|blob):/.test(r.url()))
				foreignImages.push(r.url());
		});
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		await cardReady(await openFromHead(page));
		const images = (await recorded(page)).images;
		for (const im of images) {
			if (im.src) expect(im.src.startsWith(origin) || /^(data|blob):/.test(im.src), im.src).toBe(true);
		}
		expect(foreignImages).toEqual([]);
	});
});

test.describe('making the card (branch table)', () => {
	test('while_making_the_card_place_says_making_as_a_status_and_the_main_button_says_send', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, { fonts: 'hang' });
		await openYard(page);
		const now = await page.evaluate(() => Date.now());
		await page.clock.pauseAt(now + 50);
		await entryButtons(page).click();
		const sheet = inviteSheet(page);
		await expect(sheet).toBeVisible();
		await expect(makingStatus(sheet)).toBeVisible();
		await expect(makingStatus(sheet)).toContainText(MAKING);
		await expect(mainButton(sheet)).toBeVisible();
		await expect(cardImage(sheet)).toHaveCount(0);
	});

	test('fonts_that_never_load_are_given_up_after_three_seconds_and_the_card_is_ready', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, { fonts: 'hang' });
		await openYard(page);
		const now = await page.evaluate(() => Date.now());
		await page.clock.pauseAt(now + 50);
		await entryButtons(page).click();
		const sheet = inviteSheet(page);
		await expect(makingStatus(sheet)).toBeVisible();
		// 글꼴마다 document.fonts.load(글꼴, 그릴 글)을 부른다(카드 만들기 2)
		await expect.poll(async () => (await recorded(page)).fontLoads.length).toBeGreaterThan(0);
		const loads = (await recorded(page)).fontLoads;
		const asked = squash(loads.map((l) => l.text ?? '').join(''));
		for (const c of squash(BIG_LINE).replace(',', '')) expect(asked, `그릴 글에 "${c}"`).toContain(c);
		const before = await markToasts(page);
		// 3초 전에는 글꼴을 기다린다: 그린 글이 없다
		await page.clock.runFor(2_900);
		expect((await recorded(page)).texts).toEqual([]);
		await expect(cardImage(sheet)).toHaveCount(0);
		// 3초가 지나면 대체 글꼴로 그린다
		await page.clock.runFor(200);
		await expect.poll(async () => (await recorded(page)).texts.length).toBeGreaterThan(0);
		await page.clock.resume();
		await cardReady(sheet);
		await expect(mainButton(sheet)).toBeVisible();
		await expect(makingStatus(sheet)).toHaveCount(0);
		expect((await toastsSince(page, before)).texts).toEqual([]);
	});

	for (const fault of ['toBlobNull', 'noContext', 'throwDraw'] as const) {
		test(`card_failure_hides_the_card_place_names_the_main_button_share_and_shows_no_toast__${fault}`, async ({
			page
		}) => {
			await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
			await openYard(page);
			await armFault(page, fault);
			const before = await markToasts(page);
			await entryButtons(page).click();
			const sheet = page.getByRole('dialog').filter({
				has: page.getByRole('button', { name: SHARE_PLAIN, exact: true })
			});
			await expect(plainShareButton(sheet)).toBeVisible();
			await expect(cardImage(sheet)).toHaveCount(0);
			await expect(makingStatus(sheet)).toHaveCount(0);
			await expect(mainButton(sheet)).toHaveCount(0);
			await letFramesPass(page);
			expect((await toastsSince(page, before)).texts).toEqual([]);
		});
	}

	test('offline_the_card_is_still_ready_and_no_toast_shows', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		await openYard(page);
		const before = await markToasts(page);
		await page.context().setOffline(true);
		await entryButtons(page).click();
		const sheet = inviteSheet(page);
		await cardReady(sheet);
		await expect(mainButton(sheet)).toBeVisible();
		expect((await toastsSince(page, before)).texts).toEqual([]);
		await page.context().setOffline(false);
	});

	test('closing_the_sheet_revokes_the_preview_object_url', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		const sheet = await openFromHead(page);
		const img = await cardReady(sheet);
		const src = (await img.getAttribute('src')) ?? '';
		expect(src).toMatch(/^blob:/);
		await closeSheet(page, sheet);
		await expect.poll(async () => (await recorded(page)).revoked).toContain(src);
	});

	test('the_card_is_made_once_while_the_sheet_is_open_and_again_when_it_reopens', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		const sheet = await openFromHead(page);
		const first = (await (await cardReady(sheet)).getAttribute('src')) ?? '';
		await letFramesPass(page);
		expect((await recorded(page)).blobs).toHaveLength(1);
		await closeSheet(page, sheet);
		await entryButtons(page).click();
		const second = (await (await cardReady(inviteSheet(page))).getAttribute('src')) ?? '';
		expect(second).not.toBe(first);
		await letFramesPass(page);
		expect((await recorded(page)).blobs).toHaveLength(2);
	});

	test('opening_and_closing_the_sheet_sends_no_api_request', async ({ page }) => {
		const { api } = await prepare(page, {
			loggedIn: true,
			seasons: [ownSeason()]
		});
		await openYard(page);
		await expect(entryButtons(page)).toBeVisible();
		await page.waitForLoadState('networkidle');
		const before = api.calls.length;
		await entryButtons(page).click();
		const sheet = inviteSheet(page);
		await cardReady(sheet);
		await closeSheet(page, sheet);
		await page.waitForLoadState('networkidle');
		expect(api.calls.slice(before).map((c) => `${c.method} ${c.path}`)).toEqual([]);
	});
});

test.describe('sheet parts (screen order, accessibility)', () => {
	test('sheet_title_main_and_secondary_buttons_and_selectable_link_and_code_text', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] });
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		for (const name of [SEND, '링크 복사', '코드 복사']) {
			const b = sheet.getByRole('button', { name, exact: true });
			await expect(b).toBeVisible();
			const box = await b.boundingBox();
			// 시트가 움직이는 동안 잰 값은 47.9999처럼 나온다: 반올림 여유만 둔다
			expect(box?.height ?? 0, `${name} 높이`).toBeGreaterThanOrEqual(48 - SLACK);
		}
		// 링크 주소 글자와 코드 글자가 보이고 길게 눌러 고를 수 있다(user-select: none이 아니다)
		const result = await sheet.evaluate((root) => {
			const find = (re: RegExp): Element | null => {
				for (const el of Array.from(root.querySelectorAll('input, textarea'))) {
					if (re.test((el as HTMLInputElement).value ?? '')) return el;
				}
				const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
				for (let n = walker.nextNode(); n; n = walker.nextNode()) {
					if (re.test(n.textContent ?? '')) return n.parentElement;
				}
				return null;
			};
			const check = (el: Element | null) => {
				if (!el) return 'missing';
				for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) {
					const st = getComputedStyle(e);
					if ((st.userSelect || st.getPropertyValue('-webkit-user-select')) === 'none')
						return `user-select none on ${e.tagName}`;
				}
				return 'ok';
			};
			return {
				link: check(find(/\/i\/7K3M-?Q9TD/)),
				code: check(find(/^\s*7K3M-Q9TD\s*$/))
			};
		});
		expect(result).toEqual({ link: 'ok', code: 'ok' });
		// 카드 미리보기는 시트 맨 위(0-15에서 바뀌는 것: 시트 맨 위에 카드 자리)
		const imgBox = await cardImage(sheet).boundingBox();
		const mainBox = await mainButton(sheet).boundingBox();
		expect(imgBox && mainBox && imgBox.y < mainBox.y).toBe(true);
	});
});
