// 초대 코드로 들어가기: "들어가기"·Enter, 맞는 코드 → 마당, 틀린 코드·혼자 시즌·짧은 코드 → 칸 아래 한 문장, 끊김 → 토스트 + 다시 시도,
// 429 → 기다림 꼬리표, 링크 오류 화면의 "코드로 들어가기"도 같은 칸.
// 명세: docs/design/flows.md 1-A(링크 오류 1-4, "마당을 본 뒤 네트워크 끊김")·1-B 분기표·코드 칸 규칙, 0-13,
// design/current/flow-01-entry.md 1-4·7-1·7-2·"문구" 16·30·31, docs/design/system.md 9-1·9-4,
// contracts/seasons.md GET /invites/{code}(형식 틀림·없는 코드·private → 404 not_found 하나), docs/architecture/web-client.md 1-2.
import { expect, test, type Page } from '@playwright/test';
import { CODE, CODE_NORMAL, installApi, type FakeApi } from './fake-api';
import {
	WRONG_CODE,
	alertExactly,
	codeCells,
	codeField,
	descriptionOf,
	enterButton,
	enterByCode,
	openFirstAddress,
	pathOf,
	retryButton,
	tree,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LOAD_FAILED_TITLE = '마당을 불러오지 못했어요';
const LINK_ERROR_TITLE = '이 링크로는 마당을 찾지 못했어요';

/** 칸 아래에 틀린 코드 문장 하나가 보이고, 칸 내용·주소는 그대로다 */
async function expectWrongCode(page: Page, value: string): Promise<void> {
	await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
	await expect(page.getByText(WRONG_CODE, { exact: true })).toHaveCount(1);
	await expect(codeField(page)).toHaveValue(value);
	expect(pathOf(page)).toBe('/');
	await expect(tree(page)).toHaveCount(0);
	await expect(page.getByText(LINK_ERROR_TITLE)).toHaveCount(0);
}

/** 눈에 보이는 글만: 1px 이하로 가린 요소(화면 낭독 전용, 예: 라우터의 이동 알림 "untitled page")는 뺀다 */
async function seenText(page: Page): Promise<string> {
	return page.evaluate(() => {
		const hidden: { el: HTMLElement; display: string }[] = [];
		for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
			const r = el.getBoundingClientRect();
			if (r.width <= 1 && r.height <= 1 && (el.textContent ?? '').trim() !== '') {
				hidden.push({ el, display: el.style.display });
				el.style.display = 'none';
			}
		}
		const text = document.body.innerText;
		for (const h of hidden) h.el.style.display = h.display;
		return text;
	});
}

test.describe('right code', () => {
	test('right_code_with_enter_button_opens_the_yard_at_the_invite_path', async ({ page }) => {
		const api = await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7k3m q9td');
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe(`/i/${CODE}`);
		expect(api.inviteCodesAsked()).toContain(CODE_NORMAL);
	});

	test('enter_key_works_like_the_enter_button', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await codeField(page).press('Enter');
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe(`/i/${CODE}`);
	});

	test('code_with_O_I_L_typed_for_digits_opens_the_same_season', async ({ page }) => {
		// 계약: O → 0, I·L → 1. 맞는 코드에 0·1이 있는 시즌으로 본다
		const api = await installApi(page);
		api.on('GET /invites/{code}', (call, a) =>
			call.path.endsWith('/ABC01D1E') || call.path.endsWith('/ABC0-1D1E')
				? {
						status: 200,
						body: { season: { ...a.season(), invite_code: 'ABC0-1D1E' } }
					}
				: { status: 404, body: { error: 'not_found' } }
		);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('abcoidle');
		await expect(codeField(page)).toHaveValue('ABC01D1E');
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => pathOf(page)).toBe('/i/ABC0-1D1E');
	});

	test('first_screen_after_entering_by_code_is_the_same_as_opening_the_invite_link', async ({ browser }) => {
		// 추천 행(flows 1-B 화면 순서 3): 초대 링크로 들어온 것과 같은 첫 진입. 초대 말풍선이 있으면 같은 글, 없으면 둘 다 없다.
		// PM 결정(#192): 주인 줄 글자는 직접 보지 않는다(마당 말풍선은 #188 몫). 말풍선은 기기에 처음 한 번이라 기기(컨텍스트)를 따로 쓴다.
		const firstScreen = async (byCode: boolean): Promise<{ text: string; statuses: string[] }> => {
			const context = await browser.newContext({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
			const page = await context.newPage();
			try {
				await installApi(page);
				if (byCode) {
					await openFirstAddress(page);
					await codeField(page).pressSequentially('7K3MQ9TD');
					await enterButton(page).click();
				} else {
					await page.goto(`/i/${CODE}`);
				}
				await expect(tree(page)).toBeVisible();
				await expect.poll(() => pathOf(page)).toBe(`/i/${CODE}`);
				// 말풍선·안내가 뜰 틈을 준다
				await page.waitForTimeout(800);
				const statuses = (await page.getByRole('status').allInnerTexts())
					.map((t) => t.replace(/\s+/g, ' ').trim())
					.filter((t) => t !== '');
				return { text: (await seenText(page)).replace(/\s+/g, ' ').trim(), statuses };
			} finally {
				await context.close();
			}
		};
		const byLink = await firstScreen(false);
		const byCode = await firstScreen(true);
		expect(byCode.statuses).toEqual(byLink.statuses);
		expect(byCode.text).toBe(byLink.text);
	});

	test('after_a_wrong_code_fixing_the_field_and_entering_opens_the_yard', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('ZZZZZZZZ');
		await enterButton(page).click();
		await expectWrongCode(page, 'ZZZZZZZZ');
		for (let i = 0; i < 8; i += 1) await codeField(page).press('Backspace');
		await codeField(page).pressSequentially('7K3MQ9TD');
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
	});
});

test.describe('wrong code', () => {
	test('unknown_code_404_shows_one_sentence_under_the_field_and_keeps_it', async ({ page }) => {
		const api = await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('zzzz zzzz');
		await enterButton(page).click();
		await expectWrongCode(page, 'ZZZZZZZZ');
		await expect.poll(() => codeCells(page)).toBe('ZZZZ-ZZZZ');
		expect(api.inviteCodesAsked()).toContain('ZZZZZZZZ');
	});

	test('private_season_404_looks_exactly_like_an_unknown_code', async ({ page }) => {
		// 혼자 시즌(private)도 계약상 같은 404다. 화면이 구분하지 않는다
		const api = await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('ZZZZZZZZ');
		await enterButton(page).click();
		await expectWrongCode(page, 'ZZZZZZZZ');

		api.on('GET /invites/{code}', () => ({
			status: 404,
			body: { error: 'not_found' }
		}));
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await enterButton(page).click();
		await expectWrongCode(page, '7K3MQ9TD');
	});

	test('code_with_U_shows_the_same_sentence_and_keeps_the_U', async ({ page }) => {
		// U는 글자 집합 밖: 칸에 그대로 두고 "들어가기"에서 404 → 같은 문장
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7k3mq9tu');
		await enterButton(page).click();
		await expectWrongCode(page, '7K3MQ9TU');
	});

	test('wrong_code_error_is_the_inputs_description', async ({ page }) => {
		// flow-01-entry.md "입력 칸 규칙 · 초대 코드": 칸 aria-describedby = 오류 자리
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('ZZZZZZZZ');
		await enterButton(page).click();
		await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
		await expect.poll(() => descriptionOf(page)).toBe(WRONG_CODE);
	});

	test('wrong_code_does_not_open_the_link_error_screen_or_the_load_failed_screen', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('ZZZZZZZZ');
		await codeField(page).press('Enter');
		await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
		await expect(page.getByText(LINK_ERROR_TITLE)).toHaveCount(0);
		await expect(page.getByText(LOAD_FAILED_TITLE)).toHaveCount(0);
		await expect(enterByCode(page)).toHaveCount(0);
	});
});

test.describe('error goes away', () => {
	test('typing_again_after_the_error_removes_the_error_sentence', async ({ page }) => {
		// PM 결정(#192) 6: 오류 뒤 다시 치면 오류가 사라진다
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('ZZZZZZZZ');
		await enterButton(page).click();
		await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
		await codeField(page).press('Backspace');
		await expect(page.getByText(WRONG_CODE)).toHaveCount(0);
		await expect.poll(() => descriptionOf(page)).not.toBe(WRONG_CODE);
	});

	test('typing_again_after_the_short_code_error_removes_the_error_sentence', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3');
		await enterButton(page).click();
		await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
		await codeField(page).press('M');
		await expect(page.getByText(WRONG_CODE)).toHaveCount(0);
	});
});

test.describe('shorter than eight', () => {
	for (const [id, typed] of [
		['empty', ''],
		['one', '7'],
		['four', '7K3M'],
		['seven', '7K3MQ9T']
	] as const) {
		test(`enter_with_${id}_characters_sends_nothing_and_shows_the_sentence`, async ({ page }) => {
			// 추천 행(flows 1-B 분기표): 서버에 보내지 않고 같은 문장
			const api = await installApi(page);
			await openFirstAddress(page);
			if (typed !== '') await codeField(page).pressSequentially(typed);
			const before = api.callsTo('GET /invites/{code}').length;
			await enterButton(page).click();
			await expectWrongCode(page, typed);
			await page.waitForTimeout(300);
			expect(api.callsTo('GET /invites/{code}').length).toBe(before);
		});
	}

	test('enter_key_with_seven_characters_sends_nothing_and_shows_the_sentence', async ({ page }) => {
		const api = await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9T');
		await codeField(page).press('Enter');
		await expectWrongCode(page, '7K3MQ9T');
		expect(api.callsTo('GET /invites/{code}')).toHaveLength(0);
	});

	test('short_code_keeps_empty_boxes_visible', async ({ page }) => {
		await installApi(page);
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ');
		await enterButton(page).click();
		await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
		await expect.poll(() => codeCells(page)).toBe('7K3M-Q');
	});
});

test.describe('network cut', () => {
	test('network_cut_keeps_the_screen_shows_a_toast_with_retry_and_keeps_the_field', async ({ page }) => {
		// 추천 행(flows 1-B 분기표 "네트워크 끊김"): 화면 그대로, 토스트 + 다시 시도, 칸 내용 그대로. 토스트 글은 정해지지 않아 보지 않는다
		const api = await installApi(page);
		let cut = true;
		api.on('GET /invites/{code}', () => (cut ? { status: 0, abort: true } : undefined));
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await enterButton(page).click();
		await expect(retryButton(page)).toBeVisible();
		// PM 결정(#192) 3: 흐름 01 27번(끊김) 문구. 정확 비교는 하지 않는다
		await expect(page.getByRole('status').filter({ hasText: /와이파이나 데이터/ })).not.toHaveCount(0);
		await expect(codeField(page)).toHaveValue('7K3MQ9TD');
		expect(pathOf(page)).toBe('/');
		// 틀린 코드 문장, 링크 오류·처음 불러오기 실패 화면이 아니다
		await expect(page.getByText(WRONG_CODE)).toHaveCount(0);
		await expect(page.getByText(LINK_ERROR_TITLE)).toHaveCount(0);
		await expect(page.getByText(LOAD_FAILED_TITLE)).toHaveCount(0);

		cut = false;
		const asked = api.callsTo('GET /invites/{code}').length;
		await retryButton(page).first().click();
		await expect(tree(page)).toBeVisible();
		expect(api.callsTo('GET /invites/{code}').length).toBeGreaterThan(asked);
		await expect.poll(() => pathOf(page)).toBe(`/i/${CODE}`);
	});
});

test.describe('server errors', () => {
	for (const [id, status] of [
		['503', 503],
		['500', 500],
		['other_4xx', 400]
	] as const) {
		test(`server_${id}_keeps_the_screen_shows_retry_and_keeps_the_field`, async ({ page }) => {
			// PM 결정(#192) 3: 5xx·그 밖 4xx는 흐름 01 28번 문구. 끊김과 같이 화면 그대로 + 다시 시도. 정확 비교는 하지 않는다
			const api = await installApi(page);
			let failing = true;
			api.on('GET /invites/{code}', () =>
				failing ? { status, body: { error: status === 503 ? 'unavailable' : 'bad_request' } } : undefined
			);
			await openFirstAddress(page);
			await codeField(page).pressSequentially('7K3MQ9TD');
			await enterButton(page).click();
			await expect(retryButton(page)).toBeVisible();
			await expect(page.getByRole('status').filter({ hasText: /잠시 뒤에/ })).not.toHaveCount(0);
			await expect(codeField(page)).toHaveValue('7K3MQ9TD');
			expect(pathOf(page)).toBe('/');
			await expect(page.getByText(WRONG_CODE)).toHaveCount(0);
			await expect(page.getByText(LINK_ERROR_TITLE)).toHaveCount(0);
			await expect(page.getByText(LOAD_FAILED_TITLE)).toHaveCount(0);
			failing = false;
			await retryButton(page).first().click();
			await expect(tree(page)).toBeVisible();
		});
	}
});

test.describe('too many tries (429)', () => {
	async function hit429(page: Page, retryAfter: string | null): Promise<FakeApi> {
		const api = await installApi(page);
		api.on('GET /invites/{code}', () => ({
			status: 429,
			body: { error: 'rate_limited' },
			headers: retryAfter === null ? undefined : { 'retry-after': retryAfter }
		}));
		await openFirstAddress(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await enterButton(page).click();
		return api;
	}

	for (const [id, retryAfter] of [
		['short_wait', '30'],
		['long_wait', '1800'],
		['no_retry_after', null]
	] as const) {
		test(`rate_limit_${id}_shows_a_wait_tag_in_the_error_spot_without_a_clock_time`, async ({ page }) => {
			// 가정 행(flows 1-B "너무 많이 틀림"): 기다림 꼬리표 "잠시 뒤 다시 해 주세요" 류, 시각 없음. 문구는 구조로만 본다
			const api = await hit429(page, retryAfter);
			// 기다림은 오류 자리(칸 아래, 칸의 설명)에 둔다(flows 0-13, system.md 9-1·9-4)
			await expect.poll(() => descriptionOf(page)).not.toBe('');
			const wait = await descriptionOf(page);
			expect(wait).not.toBe(WRONG_CODE);
			await expect(page.getByText(WRONG_CODE)).toHaveCount(0);
			// 시각("오후 5시 41분부터")을 쓰지 않는다
			const text = `${wait}\n${await visibleText(page)}`;
			expect(text).not.toMatch(/오전|오후/);
			expect(text).not.toMatch(/\d{1,2}시(\s*\d{1,2}분)?\s*(부터|에|까지|이후)/);
			// 칸·주소 그대로, 링크 오류 화면이 아니다
			await expect(codeField(page)).toHaveValue('7K3MQ9TD');
			expect(pathOf(page)).toBe('/');
			await expect(page.getByText(LINK_ERROR_TITLE)).toHaveCount(0);
			await expect(page.getByText(LOAD_FAILED_TITLE)).toHaveCount(0);
			// PM 결정(#192) 4: 기다리는 동안에도 "들어가기"는 끄지 않는다
			await expect(enterButton(page)).toBeEnabled();
			// 저절로 다시 보내지 않는다
			const asked = api.callsTo('GET /invites/{code}').length;
			await page.waitForTimeout(1_500);
			expect(api.callsTo('GET /invites/{code}').length).toBe(asked);
		});
	}
});

test.describe('from the link error screen', () => {
	for (const [id, path] of [
		['unknown_code_link', '/i/ZZZZ-ZZZZ'],
		['unknown_path', '/nope/where']
	] as const) {
		test(`enter_by_code_on_${id}_opens_the_same_code_field`, async ({ page }) => {
			await installApi(page);
			await page.goto(path);
			await enterByCode(page).click();
			await expect(codeField(page)).toBeVisible();
			// PM 결정(#192) 5: 첫 주소 `/`로 옮긴다
			await expect.poll(() => pathOf(page)).toBe('/');
			await expect(codeField(page)).toHaveAttribute('autocapitalize', 'characters');
			expect(await codeField(page).getAttribute('maxlength')).toBeNull();
			expect(await page.locator('[placeholder]').count()).toBe(0);
			await expect.poll(() => codeCells(page)).toBe('-');
			await codeField(page).pressSequentially('7k3m q9td');
			await expect(codeField(page)).toHaveValue('7K3MQ9TD');
			await expect.poll(() => codeCells(page)).toBe('7K3M-Q9TD');
			await codeField(page).press('Enter');
			await expect(tree(page)).toBeVisible();
			await expect.poll(() => pathOf(page)).toBe(`/i/${CODE}`);
		});
	}

	test('wrong_code_after_link_error_shows_the_sentence_not_the_link_error_screen', async ({ page }) => {
		await installApi(page);
		await page.goto('/i/ZZZZ-ZZZZ');
		await enterByCode(page).click();
		await expect(codeField(page)).toBeVisible();
		await codeField(page).pressSequentially('AAAA AAAA');
		await enterButton(page).click();
		await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
		await expect(codeField(page)).toHaveValue('AAAAAAAA');
		await expect(page.getByText(LINK_ERROR_TITLE)).toHaveCount(0);
	});

	test('short_code_after_link_error_sends_nothing', async ({ page }) => {
		const api = await installApi(page);
		await page.goto('/i/ZZZZ-ZZZZ');
		await enterByCode(page).click();
		await expect(codeField(page)).toBeVisible();
		const before = api.callsTo('GET /invites/{code}').length;
		await codeField(page).pressSequentially('7K3');
		await enterButton(page).click();
		await expect(alertExactly(page, WRONG_CODE)).toBeVisible();
		await page.waitForTimeout(300);
		expect(api.callsTo('GET /invites/{code}').length).toBe(before);
	});
});
