// 클라이언트 오류(error 항목): 잡는 것, 거르기, 자르기, 같은 오류는 페이지마다 한 번, 페이지마다 10개까지, 본문 크기.
// 오류를 일으킬 데모 경로가 없으므로 page.evaluate로 window에 잡히지 않은 오류를 던지거나 처리하지 않은 거절을 만든다.
// 명세: web-client-auth.md 2-6·7절(7-1 1·3·5·6), contracts/client-reports.md "요청 본문"(error)·"상한"·"거르기"(서버도 다시 거름),
// web-client-rules.md 1-2 "오류 보고".
import { expect, test } from '@playwright/test';
import {
	CODE_MARKERS,
	MAX_BODY_BYTES,
	MAX_MESSAGE,
	MAX_STACK,
	codePoints,
	expectContractShape,
	expectNoMarkers,
	installApi,
	str
} from './fake-api';
import { errorsWith, hide, openFirst, openYard, rejectUnhandled, settle, throwUncaught } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 표식: 번호(붙임·하이픈), 인증번호, 초대 코드(보여주는 형·정규형), Bearer 토큰, 20자 넘는 토큰 모양 글자 */
const PHONE = '01012345678';
const PHONE_DASH = '010-9876-5432';
const OTP = '482913';
const BEARER_VALUE = 'abcDEF.ghi-jkl';
const LONG_TOKEN = 'Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2Ji1';
const SENSITIVE_MESSAGE = `거르기확인 phone ${PHONE} dash ${PHONE_DASH} otp ${OTP} code 7K3M-Q9TD norm 7K3MQ9TD Bearer ${BEARER_VALUE} tok ${LONG_TOKEN}`;
const SENSITIVE_MARKERS = [PHONE, '9876', '5432', OTP, ...CODE_MARKERS, BEARER_VALUE, LONG_TOKEN];

const KINDS = [
	{ id: 'onerror', source: 'onerror' },
	{ id: 'unhandledrejection', source: 'unhandledrejection' }
] as const;

test.describe('client errors (#193)', () => {
	for (const k of KINDS) {
		test(`${k.id}_is_reported_with_its_source_and_the_route_template`, async ({ page }) => {
			const api = await installApi(page);
			await openYard(page);
			const marker = `잡기확인 ${k.id}`;
			if (k.source === 'onerror') await throwUncaught(page, marker);
			else await rejectUnhandled(page, marker);
			await hide(page);
			await settle(page, () => errorsWith(api, marker).length > 0, `${k.id} 오류 보고`);
			const [item] = errorsWith(api, marker);
			expect(item?.['source']).toBe(k.source);
			expect(item?.['route']).toBe('/i/[code]');
			expect(str(item?.['message'])).toContain(marker);
			for (const r of api.reports) expectContractShape(r);
		});

		test(`sensitive_values_in_an_${k.id}_message_are_filtered_before_sending`, async ({ page }) => {
			const api = await installApi(page);
			await openYard(page);
			if (k.source === 'onerror') await throwUncaught(page, SENSITIVE_MESSAGE);
			else await rejectUnhandled(page, SENSITIVE_MESSAGE);
			await hide(page);
			// 걸러도 항목은 남는다(표식 없는 앞말로 찾는다)
			await settle(page, () => errorsWith(api, '거르기확인').length > 0, '걸러진 오류 보고');
			expectNoMarkers(api, SENSITIVE_MARKERS);
			for (const r of api.reports) expectContractShape(r);
		});
	}

	test('errors_on_the_first_address_are_reported_with_route_root', async ({ page }) => {
		const api = await installApi(page);
		await openFirst(page);
		await throwUncaught(page, '첫주소 오류');
		await hide(page);
		await settle(page, () => errorsWith(api, '첫주소 오류').length > 0, '첫 주소 오류 보고');
		expect(errorsWith(api, '첫주소 오류').map((i) => i['route'])).toEqual(['/']);
	});

	test('the_same_error_is_reported_once_per_page', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		await throwUncaught(page, '같은 오류 표식', 3);
		await rejectUnhandled(page, '거절 하나');
		await throwUncaught(page, '같은 오류 표식', 2);
		await hide(page);
		await settle(page, () => errorsWith(api, '거절 하나').length > 0, '오류 보고');
		expect(errorsWith(api, '같은 오류 표식'), '다섯 번 던져도 한 번').toHaveLength(1);
	});

	test('the_same_error_is_reported_again_on_a_new_page', async ({ page }) => {
		// "페이지마다 한 번": 새로 불러온 문서에서는 다시 보낸다
		const api = await installApi(page);
		await openYard(page);
		await throwUncaught(page, '다시 불러오기 표식');
		await hide(page);
		await settle(page, () => errorsWith(api, '다시 불러오기 표식').length === 1, '첫 페이지 오류');
		// 새 문서로 다시 연다(goto)
		await openYard(page);
		await throwUncaught(page, '다시 불러오기 표식');
		await hide(page);
		await settle(page, () => errorsWith(api, '다시 불러오기 표식').length === 2, '새 페이지 오류');
		expect(errorsWith(api, '다시 불러오기 표식')).toHaveLength(2);
	});

	test('at_most_ten_errors_are_reported_per_page', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		const words = '가나다라마바사아자차카타파하거너더러'.split('');
		for (const w of words.slice(0, 15)) await throwUncaught(page, `상한확인 ${w}`);
		await hide(page);
		await settle(page, () => errorsWith(api, '상한확인').length >= 10, '오류 열 개');
		expect(api.itemsOf('error'), '페이지마다 10개까지').toHaveLength(10);
		// 다른 페이지에서는 다시 보낸다
		// 새 문서로 다시 연다(goto)
		await openYard(page);
		await throwUncaught(page, '상한 뒤 새 페이지');
		await hide(page);
		await settle(page, () => errorsWith(api, '상한 뒤 새 페이지').length > 0, '새 페이지의 오류');
	});

	test('a_long_message_is_cut_at_500_chars_not_dropped', async ({ page }) => {
		const api = await installApi(page);
		await openYard(page);
		await throwUncaught(page, `긴메시지${'가'.repeat(2000)}`);
		await hide(page);
		await settle(page, () => errorsWith(api, '긴메시지').length > 0, '긴 메시지 오류');
		const [item] = errorsWith(api, '긴메시지');
		const msg = str(item?.['message']);
		expect(codePoints(msg), '메시지 500글자 이하').toBeLessThanOrEqual(MAX_MESSAGE);
		// 500에서 자른다: 앞말("Uncaught Error: " 등)이 붙어도 450글자 넘게 남는다
		expect((msg.match(/가/g) ?? []).length, '자르고 버리지 않는다').toBeGreaterThanOrEqual(450);
	});

	test('a_message_of_exactly_500_chars_is_kept_whole_when_sent_as_is', async ({ page }) => {
		// 경계: 거른 뒤 500글자는 자르지 않는다. 웹이 메시지 앞에 무엇을 붙이면 그만큼 잘릴 수 있으므로 끝 글자로 본다.
		const api = await installApi(page);
		await openYard(page);
		const body = `경계${'나'.repeat(497)}끝`;
		expect(codePoints(body)).toBe(500);
		await throwUncaught(page, body);
		await hide(page);
		await settle(page, () => errorsWith(api, '경계').length > 0, '500글자 오류');
		const msg = str(errorsWith(api, '경계')[0]?.['message']);
		expect(codePoints(msg)).toBeLessThanOrEqual(MAX_MESSAGE);
		// 메시지를 그대로 보내면(앞말 없음) 끝 글자까지 남는다
		if (msg.startsWith('경계')) expect(msg.endsWith('끝'), '정확히 500글자는 자르지 않는다').toBe(true);
		expect((msg.match(/나/g) ?? []).length).toBeGreaterThanOrEqual(450);
	});

	test('a_long_stack_is_cut_at_4096_chars_not_dropped', async ({ page }) => {
		// V8 스택은 "Error: <메시지>"로 시작하므로 메시지가 길면 스택도 길다
		const api = await installApi(page);
		await openYard(page);
		await throwUncaught(page, `긴스택${'다'.repeat(6000)}`);
		await hide(page);
		await settle(page, () => errorsWith(api, '긴스택').length > 0, '긴 스택 오류');
		const [item] = errorsWith(api, '긴스택');
		const stack = str(item?.['stack']);
		expect(codePoints(stack), '스택 4096글자 이하').toBeLessThanOrEqual(MAX_STACK);
		expect(codePoints(stack), '스택을 보낸다(자르고 버리지 않는다)').toBeGreaterThan(1000);
	});

	test('many_long_errors_are_all_sent_with_every_request_within_16384_bytes', async ({ page }) => {
		// 긴 오류 하나가 13KB 넘을 수 있다(한글 3바이트). 여러 개면 한 요청에 다 넣을 수 없다. 서버는 16384바이트를 넘는 요청을 통째로 버린다.
		const api = await installApi(page);
		await openYard(page);
		const words = ['갑', '을', '병', '정'];
		for (const w of words) await throwUncaught(page, `크기확인${w}${'라'.repeat(6000)}`);
		await hide(page);
		await settle(page, () => words.every((w) => errorsWith(api, `크기확인${w}`).length > 0), '긴 오류 넷');
		for (const r of api.reports) {
			expect(r.bytes, `요청 ${MAX_BODY_BYTES}바이트 이하`).toBeLessThanOrEqual(MAX_BODY_BYTES);
			expectContractShape(r);
		}
	});

	test('no_error_report_contains_the_page_address_code', async ({ page }) => {
		// 스택·메시지에 페이지 주소(/i/7K3M-Q9TD)가 들어가도 보낼 때는 걸러진다
		const api = await installApi(page);
		await openYard(page);
		await page.evaluate(() => {
			setTimeout(() => {
				throw new Error(`주소확인 ${location.href}`);
			}, 0);
		});
		await hide(page);
		await settle(page, () => errorsWith(api, '주소확인').length > 0, '주소 든 오류');
		expectNoMarkers(api, CODE_MARKERS);
	});
});
