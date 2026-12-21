// 내 아지트 시작하기 두 카드(12-21 대표 #644 2차 B1): 기념품 "목록 없음"일 때 방 아래 카드 둘.
// 명세: docs/design/flows/11-azit-diary.md "시작하기 두 카드 (12-21 #644)"(항목 표, 접근 규칙 표, 원칙 점검, ❓Q11-644d),
// "12/25 아지트 탭 화면" 자리 표 "시작하기" 줄, requirements/azit.md "시작하기 두 카드" 체크 항목.
// 설명 문구는 대표 문구 그대로다("바꾸지 않는다"). 아이콘 그림(화분 트리·하트 편지)은 장식이라 어느 그림인지는 보지 않는다.
// 셀렉터는 역할·접근 가능한 이름·글·계산된 스타일만 쓴다. 클래스 이름을 보지 않는다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectInsideColumn } from '../center-column/helpers';
import { received, upcoming } from './fake-api';
import { AZIT_TAB_ON, COPY, openAzit, pathOf, roomArt, waitRoom } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ON = () => test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');
const WEBKIT_TAB =
	'WebKit은 기본 설정에서 Tab이 링크를 건너뛴다(Safari "Tab으로 각 항목 강조" 꺼짐). Tab 순서는 Chromium에서 본다';

/** 12-21 대표 문구 그대로(flows 11 "시작하기 두 카드" 표 "설명(한 줄)") */
const NEW_SEASON_LINE = '질문을 직접 만들고 함께할 사람을 초대해요';
const ENTER_CODE_LINE = '초대받은 시즌에 함께해요';

/** 카드 = 링크 하나. 접근 이름은 제목 글자 그대로(설명을 이름에 합치지 않는다) */
const newSeasonCard = (p: Page) => p.getByRole('link', { name: COPY.newSeason, exact: true });
const enterCodeCard = (p: Page) => p.getByRole('link', { name: COPY.enterByCode, exact: true });

/** 색 글자 "rgb(a, b, c)"·"rgba(a, b, c, d)"의 [밝기(0–1), 알파] */
function colorOf(css: string): { lum: number; alpha: number } {
	const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(css);
	if (!m) return { lum: NaN, alpha: css === 'transparent' ? 0 : NaN };
	const [r, g, b] = [m[1], m[2], m[3]].map((x) => Number(x) / 255);
	return { lum: 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0), alpha: m[4] === undefined ? 1 : Number(m[4]) };
}

/** 카드(링크) 자신의 바탕·테두리 */
async function surface(card: Locator) {
	return card.evaluate((el) => {
		const cs = getComputedStyle(el);
		const sides = ['Top', 'Right', 'Bottom', 'Left'] as const;
		return {
			bg: cs.backgroundColor,
			bgImage: cs.backgroundImage,
			borders: sides.map((s) => ({
				width: parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)),
				style: cs.getPropertyValue(`border-${s.toLowerCase()}-style`),
				color: cs.getPropertyValue(`border-${s.toLowerCase()}-color`)
			}))
		};
	});
}

async function openEmpty(page: Page) {
	ON();
	const api = await openAzit(page, { keepsakes: [] });
	await waitRoom(page);
	await expect(newSeasonCard(page)).toBeVisible();
	await expect(enterCodeCard(page)).toBeVisible();
	return api;
}

test.describe('start cards (12-21 #644 B1)', () => {
	test('empty_room_start_cards_are_two_links_named_exactly_by_their_titles', async ({ page }) => {
		await openEmpty(page);
		await expect(newSeasonCard(page)).toHaveCount(1);
		await expect(enterCodeCard(page)).toHaveCount(1);
		// 가는 곳이 주소라 단추가 아니다
		for (const name of [COPY.newSeason, COPY.enterByCode]) {
			await expect(page.getByRole('button', { name, exact: true }), `"${name}"은 단추가 아니라 링크`).toHaveCount(0);
			await expect(page.getByRole('link', { name: new RegExp(name) }), `"${name}" 링크는 하나`).toHaveCount(1);
		}
	});

	test('new_season_card_is_first_and_enter_code_card_is_second_below_the_room', async ({ page }) => {
		await openEmpty(page);
		const room = await roomArt(page).boundingBox();
		const first = await newSeasonCard(page).boundingBox();
		const second = await enterCodeCard(page).boundingBox();
		if (!room || !first || !second) throw new Error('상자가 없다');
		expect(first.y, '새 시즌 만들기 카드는 방 아래').toBeGreaterThanOrEqual(room.y + room.height - 1);
		expect(second.y, '초대 코드로 들어가기 카드가 그 아래(둘째)').toBeGreaterThanOrEqual(first.y + first.height - 1);
	});

	test('each_card_shows_the_owner_description_line_word_for_word', async ({ page }) => {
		await openEmpty(page);
		await expect(newSeasonCard(page).getByText(NEW_SEASON_LINE, { exact: true })).toBeVisible();
		await expect(enterCodeCard(page).getByText(ENTER_CODE_LINE, { exact: true })).toBeVisible();
		// 설명은 제 카드에만 있다(서로 바뀌지 않았다)
		await expect(newSeasonCard(page).getByText(ENTER_CODE_LINE)).toHaveCount(0);
		await expect(enterCodeCard(page).getByText(NEW_SEASON_LINE)).toHaveCount(0);
	});

	test('the_description_is_the_accessible_description_and_not_part_of_the_name', async ({ page }) => {
		await openEmpty(page);
		await expect(newSeasonCard(page)).toHaveAccessibleName(COPY.newSeason);
		await expect(enterCodeCard(page)).toHaveAccessibleName(COPY.enterByCode);
		await expect(newSeasonCard(page)).toHaveAccessibleDescription(NEW_SEASON_LINE);
		await expect(enterCodeCard(page)).toHaveAccessibleDescription(ENTER_CODE_LINE);
		// aria-describedby로 잇는다(flows 접근 규칙 "설명")
		for (const [card, line] of [
			[newSeasonCard(page), NEW_SEASON_LINE],
			[enterCodeCard(page), ENTER_CODE_LINE]
		] as const) {
			const ids = ((await card.getAttribute('aria-describedby')) ?? '').split(/\s+/).filter(Boolean);
			expect(ids.length, 'aria-describedby').toBeGreaterThan(0);
			const texts = await Promise.all(
				ids.map((id) => page.evaluate((i) => (document.getElementById(i)?.textContent ?? '').trim(), id))
			);
			expect(texts.join(' ').replace(/\s+/g, ' ').trim()).toBe(line);
		}
	});

	test('the_card_icon_is_decorative_and_adds_nothing_to_name_or_description', async ({ page }) => {
		await openEmpty(page);
		for (const card of [newSeasonCard(page), enterCodeCard(page)]) {
			await expect(card.getByRole('img'), '카드 안에 이름 있는 그림이 없다').toHaveCount(0);
			// 그림은 있다: 카드 안 aria-hidden 덩어리 중 12×12 이상인 것이 하나 이상(어느 그림인지는 보지 않는다)
			const decorative = await card.evaluate((root) =>
				Array.from(root.querySelectorAll('*')).some((el) => {
					if (el.closest('[aria-hidden="true"]') === null) return false;
					const r = el.getBoundingClientRect();
					return r.width >= 12 && r.height >= 12;
				})
			);
			expect(decorative, '장식 아이콘(aria-hidden)이 카드 안에 있다').toBe(true);
		}
	});

	test('names_and_descriptions_add_no_recommendation_word_and_no_number', async ({ page }) => {
		// 주 카드의 바탕은 보이는 무게만이다. 화면 읽기에 "추천" 같은 말을 더하지 않는다. 숫자·재촉이 없다
		await openEmpty(page);
		for (const card of [newSeasonCard(page), enterCodeCard(page)]) {
			const spoken = await card.evaluate((el) => {
				const label = el.getAttribute('aria-label') ?? '';
				return `${label} ${(el as HTMLElement).innerText}`;
			});
			expect(spoken).not.toMatch(/추천|권장|인기|먼저|지금 바로|\d/);
		}
	});

	test('each_card_is_at_least_48px_tall_and_the_whole_card_is_the_link', async ({ page }) => {
		await openEmpty(page);
		for (const card of [newSeasonCard(page), enterCodeCard(page)]) {
			const box = await card.boundingBox();
			expect(box?.height ?? 0, '카드 높이 48 이상').toBeGreaterThanOrEqual(47.5);
		}
		// 설명 줄은 카드(링크) 안이다: 설명을 눌러도 같은 곳으로 간다
		await newSeasonCard(page).getByText(NEW_SEASON_LINE, { exact: true }).click();
		await expect.poll(() => pathOf(page)).toBe('/seasons/new');
	});

	test('pressing_the_enter_code_card_description_opens_the_code_entry', async ({ page }) => {
		await openEmpty(page);
		await enterCodeCard(page).getByText(ENTER_CODE_LINE, { exact: true }).click();
		await expect(page.getByLabel('초대 코드', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: '들어가기', exact: true })).toBeVisible();
	});

	test('new_season_card_is_the_main_card_with_a_painted_surface', async ({ page }) => {
		await openEmpty(page);
		const s = await surface(newSeasonCard(page));
		const painted = colorOf(s.bg).alpha > 0.5 || s.bgImage !== 'none';
		expect(painted, `주 카드는 바탕이 칠해져 있다(bg ${s.bg}, image ${s.bgImage})`).toBe(true);
	});

	test('enter_code_card_is_the_secondary_card_with_no_surface_and_a_white_border', async ({ page }) => {
		await openEmpty(page);
		const s = await surface(enterCodeCard(page));
		expect(colorOf(s.bg).alpha, `보조 카드는 바탕이 없다(bg ${s.bg})`).toBeLessThan(0.05);
		expect(s.bgImage, '보조 카드에 바탕 그림이 없다').toBe('none');
		for (const b of s.borders) {
			expect(b.width, '테두리가 있다').toBeGreaterThanOrEqual(1);
			expect(b.style, '테두리 선').not.toBe('none');
			const c = colorOf(b.color);
			expect(c.lum, `흰 테두리(${b.color})`).toBeGreaterThan(0.85);
			expect(c.alpha, `흰 테두리(${b.color})`).toBeGreaterThan(0.5);
		}
	});

	test('the_two_cards_differ_in_weight', async ({ page }) => {
		await openEmpty(page);
		const main = await surface(newSeasonCard(page));
		const sub = await surface(enterCodeCard(page));
		expect(
			main.bg !== sub.bg || main.bgImage !== sub.bgImage,
			'두 카드의 바탕이 다르다(B1 무게 차. G1 흰 바탕 둘이 아니다)'
		).toBe(true);
	});

	test('keyboard_reaches_the_new_season_card_then_the_enter_code_card_after_the_room_buttons', async ({
		page,
		browserName
	}) => {
		test.skip(browserName === 'webkit', WEBKIT_TAB);
		await openEmpty(page);
		const order: string[] = [];
		for (let i = 0; i < 40; i += 1) {
			await page.keyboard.press('Tab');
			const name = await page.evaluate(() => {
				const el = document.activeElement as HTMLElement | null;
				if (!el || el === document.body) return '';
				return (el.getAttribute('aria-label') ?? el.innerText ?? '').replace(/\s+/g, ' ').trim();
			});
			order.push(name);
			if (name.startsWith(COPY.enterByCode)) break;
		}
		const iNew = order.findIndex((n) => n.startsWith(COPY.newSeason));
		const iCode = order.findIndex((n) => n.startsWith(COPY.enterByCode));
		expect(iNew, `초점 순서 ${order.join(' → ')}`).toBeGreaterThanOrEqual(0);
		expect(iCode, '초대 코드 카드는 새 시즌 카드 바로 다음').toBe(iNew + 1);
		// 방 안 단추(말풍선 편집)가 카드보다 먼저다(flows 접근 규칙 "초점 순서": 방 안 단추 뒤)
		const iEdit = order.findIndex((n) => n.includes('말풍선 편집'));
		if (iEdit >= 0) expect(iEdit, '말풍선 편집 단추가 카드보다 먼저').toBeLessThan(iNew);
	});

	for (const [id, keepsakes] of [
		['upcoming-only', [upcoming('2026-12-25T19:00:00+09:00')]],
		['received', [received(2025)]]
	] as const) {
		test(`start_cards_and_their_lines_are_absent_when_the_keepsake_list_is_not_empty_${id}`, async ({ page }) => {
			ON();
			await openAzit(page, { keepsakes: [...keepsakes] });
			await waitRoom(page);
			await expect(page.getByRole('listitem').first()).toBeVisible();
			await expect(newSeasonCard(page)).toHaveCount(0);
			await expect(enterCodeCard(page)).toHaveCount(0);
			await expect(page.getByText(NEW_SEASON_LINE)).toHaveCount(0);
			await expect(page.getByText(ENTER_CODE_LINE)).toHaveCount(0);
		});
	}

	test('the_season_tab_buttons_are_out_of_this_decision_and_show_no_card_lines', async ({ page }) => {
		// ❓Q11-644d 기본값 A(12/25): 시즌 탭의 같은 두 버튼은 바꾸지 않는다
		ON();
		await openAzit(page, { keepsakes: [] });
		await waitRoom(page);
		await page.goto('/seasons');
		await expect(page.getByRole('link', { name: COPY.newSeason }).or(page.getByRole('button', { name: COPY.newSeason })).first()).toBeVisible();
		await expect(page.getByText(NEW_SEASON_LINE)).toHaveCount(0);
		await expect(page.getByText(ENTER_CODE_LINE)).toHaveCount(0);
	});
});

test.describe('start cards on narrow and wide windows', () => {
	for (const [id, viewport] of [
		['w360', { width: 360, height: 640 }],
		['w1280', { width: 1280, height: 800 }]
	] as const) {
		test.describe(id, () => {
			test.use({ viewport });

			test(`start_cards_fit_the_column_and_keep_their_order_${id}`, async ({ page }) => {
				await openEmpty(page);
				if (id === 'w1280') {
					await expectInsideColumn(newSeasonCard(page), '새 시즌 만들기 카드');
					await expectInsideColumn(enterCodeCard(page), '초대 코드로 들어가기 카드');
				}
				const vw = viewport.width;
				for (const card of [newSeasonCard(page), enterCodeCard(page)]) {
					const box = await card.boundingBox();
					if (!box) throw new Error('카드 상자가 없다');
					expect(box.x, '카드가 화면 왼쪽 밖으로 나가지 않는다').toBeGreaterThanOrEqual(-0.5);
					expect(box.x + box.width, '카드가 화면 오른쪽 밖으로 나가지 않는다').toBeLessThanOrEqual(vw + 0.5);
					expect(box.height).toBeGreaterThanOrEqual(47.5);
				}
				const a = await newSeasonCard(page).boundingBox();
				const b = await enterCodeCard(page).boundingBox();
				if (!a || !b) throw new Error('상자가 없다');
				expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1);
				// 설명 한 줄이 카드 밖으로 잘리지 않는다
				for (const [card, line] of [
					[newSeasonCard(page), NEW_SEASON_LINE],
					[enterCodeCard(page), ENTER_CODE_LINE]
				] as const) {
					const t = await card.getByText(line, { exact: true }).boundingBox();
					const c = await card.boundingBox();
					if (!t || !c) throw new Error('설명 상자가 없다');
					expect(t.x + t.width, '설명이 카드 안').toBeLessThanOrEqual(c.x + c.width + 1);
				}
			});
		});
	}
});
