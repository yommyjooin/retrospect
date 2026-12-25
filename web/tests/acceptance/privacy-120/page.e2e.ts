// 처리방침 화면 `/privacy`(#120). 명세: docs/design/flows/privacy-120.md "처리방침 화면", 분기표, "시험할 문장" 1·2·8·9·10
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
	installSharedApi,
	logoutFromMore,
	otpField,
	pathname,
	phoneLogin,
	requestCode,
	settle,
	tab,
	trackApi
} from '../auth-late-check/helpers';
import { API_ORIGIN, type FakeApi } from '../flow-01c/fake-api';
import {
	DOCUMENT_TITLE,
	PRIVACY,
	back,
	bodyText,
	cutApi,
	dateLine,
	dayNumber,
	expectPolicy,
	freezeApi,
	install,
	isOpen,
	main,
	pathOf,
	policySource,
	screenTitle,
	squeeze,
	tabBarItems
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 화면마다 앱이 하는 세션 확인. 처리방침 화면이 따로 부르는 것이 아니다 */
const SESSION_CHECK = new Set(['GET /auth/me', 'GET /auth/methods', 'GET /me/profile', 'GET /me/nickname']);

test.describe('anyone sees the same page', () => {
	test('s01_without_login_the_title_and_the_effective_date_are_visible', async ({ page, context }) => {
		await install(context, page);
		await page.goto(PRIVACY);
		await expectPolicy(page);
		await expect(page).toHaveTitle(DOCUMENT_TITLE);
		await expect(back(page)).toBeVisible();
		expect((await back(page).boundingBox())?.y ?? 999).toBeLessThan(56);
	});

	const STATES: { id: string; enter: (api: FakeApi, c: BrowserContext) => unknown }[] = [
		{ id: 'logged_in', enter: (api) => logIn(api, '털실') },
		{ id: 'nickname_not_made', enter: (api) => logIn(api, null) },
		{ id: 'session_check_pending', enter: (api) => api.hold('GET /auth/me') },
		{ id: 'session_check_failed', enter: (api) => api.on('GET /auth/me', () => ({ status: 500 })) },
		{ id: 's02_every_api_request_cut', enter: (_api, c) => cutApi(c) },
		{ id: 'api_never_answers', enter: (_api, c) => freezeApi(c) }
	];
	const logIn = (api: FakeApi, nickname: string | null) => {
		api.loggedIn = true;
		api.nickname = nickname;
		if (nickname === null) api.icon = null;
	};

	for (const { id, enter } of STATES) {
		test(`the_page_is_the_same_as_without_login__${id}`, async ({ page, context }) => {
			const api = await install(context, page);
			await page.goto(PRIVACY);
			await expectPolicy(page);
			const guest = await bodyText(page);
			await enter(api, context);
			const checked = page.waitForRequest(`${API_ORIGIN}/auth/me`);
			await watchLoading(page);
			await page.goto(PRIVACY);
			await expectPolicy(page);
			await checked;
			if (api.loggedIn) await expect.poll(() => api.callsTo('GET /me/profile').length).toBeGreaterThan(0);
			expect(await bodyText(page)).toBe(guest);
			await expect(tabBarItems(page)).toHaveCount(0);
			await expect(page.getByRole('dialog')).toHaveCount(0);
			expect(await loadingSeen(page), '불러오는 중 화면').toEqual([]);
			expect(pathOf(page)).toBe(PRIVACY);
		});
	}

	test('a_fragment_or_a_reload_shows_the_same_page', async ({ page, context }) => {
		await install(context, page);
		await page.goto(PRIVACY);
		await expectPolicy(page);
		const first = await bodyText(page);
		await page.reload();
		await expectPolicy(page);
		expect(await bodyText(page)).toBe(first);
		await page.goto('about:blank');
		await page.goto(`${PRIVACY}#no-such-part`);
		await expectPolicy(page);
		expect(await bodyText(page)).toBe(first);
	});

	for (const how of ['logout', 'account_delete'] as const) {
		test(`s08_the_page_stays_when_another_tab_ends_the_session__${how}`, async ({ context }) => {
			await installSharedApi(context, { loggedIn: true, seasons: [{}] });
			const a = await context.newPage();
			const tracker = trackApi(a);
			await a.goto(PRIVACY);
			await expectPolicy(a);
			await settle(a, tracker);
			const before = await bodyText(a);
			const b = await context.newPage();
			await b.goto(how === 'logout' ? '/more' : '/more/delete');
			if (how === 'logout') {
				await expect(tab(b, '시즌')).toBeVisible();
				await logoutFromMore(b);
			} else {
				await requestCode(b).click();
				await otpField(b).fill('123456');
				await expect.poll(() => pathname(b)).toBe('/');
			}
			await expect(phoneLogin(b)).toBeVisible();
			await a.bringToFront();
			await settle(a, tracker);
			await expectPolicy(a);
			expect(await bodyText(a)).toBe(before);
			expect(tracker.navigations.filter((path) => path !== PRIVACY)).toEqual([]);
		});
	}
});

test.describe('nothing but the web files is needed', () => {
	test('the_page_asks_the_server_for_nothing_and_loads_nothing_from_outside', async ({ page, context }) => {
		const origins = new Set<string>();
		const blocked: string[] = [];
		await page.exposeBinding('__blocked120', (_s, what: string) => blocked.push(what));
		await page.addInitScript(() => {
			document.addEventListener('securitypolicyviolation', (e) => {
				(window as unknown as { __blocked120: (s: string) => void }).__blocked120(
					`${e.effectiveDirective} ${e.blockedURI}`
				);
			});
		});
		page.on('request', (r) => {
			const u = new URL(r.url());
			if (u.protocol.startsWith('http')) origins.add(u.origin);
		});
		const api = await install(context, page);
		const tracker = trackApi(page);
		await page.goto(PRIVACY);
		await expectPolicy(page);
		await settle(page, tracker);
		const own = new URL(page.url()).origin;
		expect([...origins].filter((o) => o !== own && o !== API_ORIGIN)).toEqual([]);
		expect(blocked, 'CSP가 막은 것').toEqual([]);
		expect(api.apiKeys().filter((k) => !SESSION_CHECK.has(k))).toEqual([]);
	});
});

test.describe('the body is the source document', () => {
	test.beforeEach(async ({ page, context }) => {
		await install(context, page);
		await page.goto(PRIVACY);
		await expectPolicy(page);
	});

	test('s09_no_placeholder_or_draft_mark_is_left', async ({ page }) => {
		const text = await bodyText(page);
		for (const mark of ['〔', '〕', '[대표확인', '(초안)', '사실확인표', '본문끝', '대표용']) expect(text).not.toContain(mark);
		// 원본의 표기 기호가 글로 나오지 않는다
		expect(text).not.toMatch(/\*\*|\|-{3}|\]\(|##/);
	});

	test('the_effective_date_is_filled_in', async ({ page }) => {
		// 게시 조건 3(Q-120a). 원본의 "00일"을 게시 PR이 채우면 통과한다
		expect(await bodyText(page)).not.toMatch(/월00일/);
	});

	test('section_headings_are_those_of_the_source_in_the_same_order', async ({ page }) => {
		const shown = await main(page)
			.getByRole('heading')
			.evaluateAll((all) => all.map((h) => h.textContent.replace(/\s+/g, ' ').trim()));
		const sections = shown.filter((t) => !/(^|\s)개인정보 처리방침$/.test(t));
		expect(sections).toEqual(policySource().headings.map((h) => h.text));
	});

	test('heading_levels_start_at_one_and_skip_none_and_follow_the_source', async ({ page }) => {
		const all = await page
			.getByRole('heading')
			.evaluateAll((hs) =>
				hs.map((h) => ({
					level: Number(h.getAttribute('aria-level') ?? h.tagName.slice(1)),
					text: h.textContent.replace(/\s+/g, ' ').trim()
				}))
			);
		expect(all[0]?.level).toBe(1);
		all.forEach((h, i) => {
			if (i > 0) expect(h.level, h.text).toBeLessThanOrEqual((all[i - 1]?.level ?? 0) + 1);
		});
		const source = policySource().headings;
		const levelOf = new Map(all.map((h) => [h.text, h.level]));
		const shift = (levelOf.get(source[0]?.text ?? '') ?? 0) - (source[0]?.level ?? 0);
		expect(source.map((h) => levelOf.get(h.text))).toEqual(source.map((h) => h.level + shift));
	});

	test('every_paragraph_and_list_item_of_the_source_is_shown', async ({ page }) => {
		const { paragraphs, listItems } = policySource();
		const text = await bodyText(page);
		expect([...paragraphs, ...listItems].filter((s) => !isOpen(s) && !text.includes(squeeze(s)))).toEqual([]);
		expect(await main(page).getByRole('listitem').count()).toBeGreaterThanOrEqual(listItems.length);
	});

	test('every_table_of_the_source_is_a_table_with_a_header_row', async ({ page }) => {
		const shown = await main(page)
			.locator('table')
			.evaluateAll((tables) =>
				(tables as HTMLTableElement[]).map((t) => ({
					heads: t.rows[0] ? Array.from(t.rows[0].cells).every((c) => c.tagName === 'TH') : false,
					rows: Array.from(t.rows, (r) => Array.from(r.cells, (c) => c.textContent.replace(/\s+/g, '')))
				}))
			);
		const source = policySource().tables;
		expect(shown.map((t) => t.rows.length)).toEqual(source.map((t) => t.length));
		expect(shown.every((t) => t.heads)).toBe(true);
		source.forEach((t, i) =>
			t.forEach((row, j) =>
				row.forEach((cell, k) => {
					if (!isOpen(cell)) expect(shown[i]?.rows[j]?.[k]).toBe(squeeze(cell));
				})
			)
		);
	});

	test('s09_the_date_right_under_the_title_is_the_newest_row_of_the_last_table', async ({ page }) => {
		await expect(dateLine(page)).toHaveCount(1);
		const top = dayNumber(await dateLine(page).innerText());
		const cells = await main(page).locator('table').last().locator('tr > :first-child').allInnerTexts();
		expect(cells[0]?.trim()).toBe('시행일');
		const days = cells.slice(1).map(dayNumber);
		expect(days.length).toBeGreaterThan(0);
		expect(days).not.toContain(null);
		expect(top).toBe(Math.max(...days.map(Number)));
		// 화면 이름과 시행일 사이에 다른 글이 없다
		const title = await screenTitle(page).last().elementHandle();
		const between = await dateLine(page).evaluate((line, t) => {
			if (!t) return '제목이 없다';
			const r = document.createRange();
			r.setStartAfter(t);
			r.setEndBefore(line);
			return r.toString().trim();
		}, title);
		expect(between).toBe('');
	});
});

test('the_effective_date_keeps_its_year_in_any_year', async ({ page, context }) => {
	await install(context, page);
	const seen: string[] = [];
	for (const now of ['2026-12-27T10:00:00+09:00', '2027-06-01T10:00:00+09:00']) {
		await context.clock.setSystemTime(new Date(now));
		await page.goto(PRIVACY);
		await expectPolicy(page);
		seen.push((await dateLine(page).innerText()).trim());
	}
	expect(seen[0]).toMatch(/^시행일 20\d\d년 /);
	expect(seen[1]).toBe(seen[0]);
});

test.describe('narrow screen', () => {
	for (const width of [360, 390]) {
		test(`s10_only_tables_scroll_sideways_at_${width}`, async ({ page, context }) => {
			await page.setViewportSize({ width, height: 844 });
			await install(context, page);
			await page.goto(PRIVACY);
			await expectPolicy(page);
			const r = await page.evaluate(() => {
				const root = document.scrollingElement ?? document.documentElement;
				root.scrollLeft = 200;
				const moved = root.scrollLeft;
				root.scrollLeft = 0;
				const scrolls = (el: Element) => /auto|scroll/.test(getComputedStyle(el).overflowX);
				const within = document.querySelector('main') ?? document.body;
				const name = (el: Element) => `${el.tagName} ${el.textContent.trim().slice(0, 20)}`;
				// 옆으로 밀리는 상자에는 표만 있다
				const wrong = Array.from(document.querySelectorAll('body, body *'))
					.filter((el) => el.scrollWidth > el.clientWidth + 1 && scrolls(el))
					.filter((el) => !(el.matches('table') || (el.querySelector('table') && !el.querySelector('h1, h2, h3, h4'))))
					.map(name);
				// 글과 표는 화면 안에 있거나, 표라면 밀어서 볼 수 있다
				const cut = Array.from(within.querySelectorAll('h1, h2, h3, h4, p, li, table'))
					.filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
					.filter((el) => {
						const table = el.closest('table');
						for (let x: Element | null = table; x; x = x.parentElement) if (scrolls(x)) return false;
						return true;
					})
					.map(name);
				return { moved, wide: root.scrollWidth - root.clientWidth, wrong, cut };
			});
			expect(r).toEqual({ moved: 0, wide: 0, wrong: [], cut: [] });
		});
	}
});

test.describe('tables on a narrow screen', () => {
	for (const width of [360, 390]) {
		test(`no_short_word_is_broken_inside_a_table_cell_at_${width}`, async ({ page, context }) => {
			await page.setViewportSize({ width, height: 844 });
			await install(context, page);
			await page.goto(PRIVACY);
			await expectPolicy(page);
			await page.evaluate(() => document.fonts.ready);
			const r = await main(page).evaluate((root) => {
				const broken: string[] = [];
				let checked = 0;
				for (const cell of root.querySelectorAll('th, td')) {
					const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
					for (let n = walker.nextNode(); n; n = walker.nextNode()) {
						for (const chunk of (n.textContent ?? '').matchAll(/\S+/g)) {
							// 주소·메일·코드 이름은 꺾여도 된다
							if (/[@/_]|[a-z0-9]\.[a-z0-9]/i.test(chunk[0])) continue;
							// 문장 부호 옆에서 꺾이는 것은 낱말 중간이 아니다
							for (const word of chunk[0].matchAll(/[\p{L}\p{N}]+/gu)) {
								if (word[0].length < 2 || word[0].length > 10) continue;
								const from = chunk.index + word.index;
								const range = document.createRange();
								range.setStart(n, from);
								range.setEnd(n, from + word[0].length);
								const rects = Array.from(range.getClientRects()).filter((x) => x.width > 0);
								if (rects.length === 0) continue;
								checked += 1;
								const tops = rects.map((x) => x.top);
								if (Math.max(...tops) - Math.min(...tops) > 4) broken.push(word[0]);
							}
						}
					}
				}
				return { checked, broken };
			});
			expect(r.checked, '본 낱말 수').toBeGreaterThan(50);
			expect(r.broken).toEqual([]);
		});

		test(`tables_that_scroll_sideways_have_their_own_name_and_move_with_the_arrow_keys_at_${width}`, async ({
			page,
			context
		}) => {
			await page.setViewportSize({ width, height: 844 });
			await install(context, page);
			await page.goto(PRIVACY);
			await expectPolicy(page);
			await page.evaluate(() => document.fonts.ready);
			// 옆으로 밀리는 상자에 차례 번호를 붙인다
			const count = await main(page).evaluate((root) => {
				const boxes = Array.from(root.querySelectorAll('*')).filter(
					(el) =>
						(el.matches('table') || el.querySelector('table')) &&
						el.scrollWidth > el.clientWidth + 1 &&
						/auto|scroll/.test(getComputedStyle(el).overflowX)
				);
				boxes.forEach((el, i) => el.setAttribute('data-scroll-120', String(i)));
				return boxes.length;
			});
			// 7칸 표는 이 폭에 다 들어가지 않는다
			expect(count, '옆으로 밀리는 표').toBeGreaterThan(0);
			await expect(page.getByRole('region').and(page.locator('[data-scroll-120]'))).toHaveCount(count);
			const names: string[] = [];
			for (let i = 0; i < count; i += 1) {
				const area = page.locator(`[data-scroll-120="${i}"]`);
				const name = /region "([^"]+)"/.exec(await area.ariaSnapshot())?.[1]?.trim() ?? '';
				expect(name, `${i}번째 표 상자의 이름`).not.toBe('');
				names.push(name);
			}
			expect(new Set(names).size, names.join(' / ')).toBe(count);
			// Tab만으로 모든 상자에 차례로 닿고, 닿은 상자가 화살표로 밀린다
			const reached: string[] = [];
			const stops = await page.locator('a[href], button, [tabindex]').count();
			for (let i = 0; i < stops + 2 && reached.length < count; i += 1) {
				await page.keyboard.press('Tab');
				const at = await page.evaluate(() => document.activeElement?.getAttribute('data-scroll-120') ?? null);
				if (at === null) continue;
				reached.push(at);
				const area = page.locator(`[data-scroll-120="${at}"]`);
				await page.keyboard.press('ArrowRight');
				await expect.poll(() => area.evaluate((el) => el.scrollLeft), names[Number(at)]).toBeGreaterThan(0);
			}
			expect(reached).toEqual(Array.from({ length: count }, (_, i) => String(i)));
		});
	}
});

test.describe('links in the body', () => {
	test('outside_links_open_a_new_tab_and_mail_addresses_open_the_mail_app', async ({ page, context }) => {
		await install(context, page);
		await page.goto(PRIVACY);
		await expectPolicy(page);
		const own = new URL(page.url()).origin;
		const links = await main(page)
			.locator('a[href]')
			.evaluateAll((all) =>
				(all as HTMLAnchorElement[]).map((a) => ({ href: a.href, target: a.target, text: a.textContent.trim() }))
			);
		const outside = links.filter((l) => /^https?:/.test(l.href) && new URL(l.href).origin !== own);
		expect(outside.filter((l) => l.target !== '_blank')).toEqual([]);
		// 본문에 적힌 메일 주소와 바깥 주소는 모두 링크다
		const text = await main(page).innerText();
		const mails = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
		expect(mails.length, '연락처 메일').toBeGreaterThan(0);
		const mailLinks = links.filter((l) => l.href.startsWith('mailto:'));
		expect(mailLinks.map((l) => l.href.slice('mailto:'.length)).sort()).toEqual([...mails].sort());
		expect(mailLinks.filter((l) => l.target === '_blank')).toEqual([]);
		const urls = text.match(/https?:\/\/[^\s)]+/g) ?? [];
		expect(outside.length).toBeGreaterThanOrEqual(urls.length);
	});
});

// --- 불러오는 중 화면 감시 ---

async function watchLoading(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const seen: string[] = [];
		Object.defineProperty(window, '__loading120', { value: seen });
		const look = () => {
			if (document.querySelector('main[aria-busy="true"]')) seen.push('aria-busy');
			for (const el of document.querySelectorAll('body *')) {
				if (el.childElementCount === 0 && /불러오는 중/.test(`${el.textContent} ${el.getAttribute('aria-label') ?? ''}`)) {
					seen.push(el.tagName);
				}
			}
		};
		new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
	});
}

const loadingSeen = (page: Page) =>
	page.evaluate(() => [...new Set((window as unknown as { __loading120: string[] }).__loading120)]);
