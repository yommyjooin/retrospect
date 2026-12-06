// 번호·초대 코드·인증번호 입력 마스크(web-client-parts.md 3-2·3-3, flow-01-entry.md "입력 칸 규칙").
// 순수 함수: 문자열만 받고 돌려준다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatPhone, isMobilePhone, phoneToSend } from '#lib/features/auth/phone.js';
import { otpDigits } from '#lib/features/auth/otp.js';
import { formatInviteCode, inviteCodeToSend } from '#lib/features/season/inviteCode.js';
import { caretAfter } from '#lib/ui/caret.js';

const isDigit = (ch: string) => /[0-9]/.test(ch);
const isCodeChar = (ch: string) => /[A-Za-z0-9]/.test(ch);

describe('휴대폰 번호 마스크(3-3 표)', () => {
	const rows: [string, string, string | null][] = [
		['01012345678', '010-1234-5678', '01012345678'],
		['0101', '010-1', null],
		['0101234', '010-1234', null],
		['01012345', '010-1234-5', null],
		['+82 10 1234 5678', '010-1234-5678', '01012345678'],
		['82 010 1234 5678', '010-1234-5678', '01012345678'],
		['(010) 1234-5678', '010-1234-5678', '01012345678'],
		['0111234567', '011-123-4567', '0111234567'],
		['010123456789', '010-1234-5678', '01012345678']
	];
	const ids = [
		'plain_11',
		'four_digits',
		'seven_digits',
		'eight_digits',
		'plus82_spaces',
		'82_with_leading_zero',
		'parens_and_dash',
		'non010_ten_digits_3_3_4',
		'twelve_digits_truncated'
	];
	it.each(rows.map((r, i) => [ids[i], ...r] as const))('%s', (_id, raw, shown, send) => {
		expect(formatPhone(raw)).toBe(shown);
		if (send !== null) expect(phoneToSend(raw)).toBe(send);
	});

	it('three digits get no dash yet (dash starts at the fourth digit)', () => {
		expect(formatPhone('010')).toBe('010');
	});

	it('empty and digit-less input give an empty field', () => {
		expect(formatPhone('')).toBe('');
		expect(formatPhone('abc -()+')).toBe('');
	});

	it('a 010 number keeps 3-4-x grouping at 10 digits (3-3-4 is only for non-010)', () => {
		expect(formatPhone('0101234567')).toBe('010-1234-567');
	});

	it('a non-010 number with 11 digits uses 3-4-4', () => {
		expect(formatPhone('01112345678')).toBe('011-1234-5678');
	});

	it('already formatted value stays the same', () => {
		expect(formatPhone('010-1234-5678')).toBe('010-1234-5678');
		expect(formatPhone('011-123-4567')).toBe('011-123-4567');
	});

	it('+82 with more than 11 digits after conversion is cut to 11', () => {
		expect(formatPhone('+82 10 1234 56789')).toBe('010-1234-5678');
	});

	it('phoneToSend sends digits only', () => {
		expect(phoneToSend('010-1234-5678')).toBe('01012345678');
	});
});

describe('번호 화면 검사 isMobilePhone(01[016789] + 7–8자리)', () => {
	const ok = ['01012345678', '0101234567', '0111234567', '01612345678', '0171234567', '01812345678', '01912345678'];
	const bad = ['', '0121234567', '0131234567', '010123456', '010123456789', '02012345678', '1012345678'];
	it.each(ok)('accepts %s', (v) => {
		expect(isMobilePhone(v)).toBe(true);
	});
	it.each(bad.map((v) => [v === '' ? 'empty' : v, v]))('rejects %s', (_id, v) => {
		expect(isMobilePhone(v)).toBe(false);
	});
});

describe('초대 코드 마스크(3-3 표)', () => {
	const rows: [string, string, string, string | null][] = [
		['lower_with_space', 'k7mq xp2r', 'K7MQ-XP2R', 'K7MQ-XP2R'],
		['lower_with_dash', '7k3m-q9td', '7K3M-Q9TD', '7K3M-Q9TD'],
		['o_i_l_become_digits', 'oil1', '0111', null],
		['dash_after_fourth', '7K3MQ', '7K3M-Q', null],
		['cut_to_eight', '7K3MQ9TDXX', '7K3M-Q9TD', '7K3M-Q9TD'],
		['hangul_jamo_dropped', '7ㅋK3', '7K3', null]
	];
	it.each(rows)('%s', (_id, raw, shown, send) => {
		expect(formatInviteCode(raw)).toBe(shown);
		if (send !== null) expect(inviteCodeToSend(raw)).toBe(send);
	});

	it('letters outside the code alphabet (U) are kept, uppercased', () => {
		expect(formatInviteCode('uuuu')).toBe('UUUU');
	});

	it('exactly four characters get no dash', () => {
		expect(formatInviteCode('K7MQ')).toBe('K7MQ');
	});

	it('symbols, tabs and the user typed dash are dropped', () => {
		expect(formatInviteCode('\tK7-M.Q/X_P 2!R')).toBe('K7MQ-XP2R');
	});

	it('empty input gives empty field', () => {
		expect(formatInviteCode('')).toBe('');
	});
});

describe('인증번호(3-3 표)', () => {
	it.each([
		['with_space', '123 456', '123456'],
		['seven_digits_cut', '1234567', '123456'],
		['letters_dropped', 'a1b2c3', '123'],
		['empty', '', '']
	])('%s', (_id, raw, want) => {
		expect(otpDigits(raw)).toBe(want);
	});
});

describe('커서 caretAfter(3-3 커서 예)', () => {
	it('example 1: inserting 9 after 010-12 puts the caret after 010-129', () => {
		expect(caretAfter('010-1293-4567', 6, isDigit)).toBe('010-129'.length);
	});

	it('example 2: deleting at the auto dash leaves the caret after 01', () => {
		expect(caretAfter('011-234', 2, isDigit)).toBe(2);
	});

	it('zero counted characters puts the caret at the start', () => {
		expect(caretAfter('010-1234', 0, isDigit)).toBe(0);
	});

	it('typing at the end keeps the caret at the end', () => {
		expect(caretAfter('010-1', 4, isDigit)).toBe(5);
	});

	it('more counted characters than the value has puts the caret at the end', () => {
		expect(caretAfter('010-1', 9, isDigit)).toBe(5);
	});

	it('counts code characters, not dashes, for invite codes', () => {
		expect(caretAfter('K7MQ-XP2R', 5, isCodeChar)).toBe('K7MQ-X'.length);
	});
});

describe('마스크: 늘 참인 성질', () => {
	const phoneish = fc.stringMatching(/^[0-9 ()+\-a-z]{0,20}$/);
	const codeish = fc.string({ maxLength: 16 });

	it('formatPhone is idempotent and only has digits and single inner dashes', () => {
		fc.assert(
			fc.property(phoneish, (raw) => {
				const v = formatPhone(raw);
				expect(formatPhone(v)).toBe(v);
				expect(v).toMatch(/^([0-9]+(-[0-9]+){0,2})?$/);
				expect(v.replace(/-/g, '').length).toBeLessThanOrEqual(11);
			})
		);
	});

	it('phoneToSend equals the digits of the shown value', () => {
		fc.assert(
			fc.property(phoneish, (raw) => {
				expect(phoneToSend(raw)).toBe(formatPhone(raw).replace(/-/g, ''));
			})
		);
	});

	it('formatInviteCode is idempotent, uppercase, at most 8 chars, dash only after the fourth', () => {
		fc.assert(
			fc.property(codeish, (raw) => {
				const v = formatInviteCode(raw);
				expect(formatInviteCode(v)).toBe(v);
				expect(v).toMatch(/^[A-Z0-9]{0,4}(-[A-Z0-9]{1,4})?$/);
				expect(v).not.toMatch(/[OIL]/);
			})
		);
	});

	it('a full invite code is sent as XXXX-XXXX', () => {
		fc.assert(
			fc.property(fc.stringMatching(/^[a-zA-Z0-9]{8}$/), (raw) => {
				expect(inviteCodeToSend(raw)).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
			})
		);
	});

	it('otpDigits keeps the first six digits in order', () => {
		fc.assert(
			fc.property(fc.string({ maxLength: 20 }), (raw) => {
				expect(otpDigits(raw)).toBe(raw.replace(/[^0-9]/g, '').slice(0, 6));
			})
		);
	});

	it('caretAfter lands right after the n-th counted character', () => {
		fc.assert(
			fc.property(phoneish, fc.nat(15), (raw, n) => {
				const v = formatPhone(raw);
				const at = caretAfter(v, n, isDigit);
				const total = v.replace(/-/g, '').length;
				expect(at).toBeGreaterThanOrEqual(0);
				expect(at).toBeLessThanOrEqual(v.length);
				expect(v.slice(0, at).replace(/-/g, '').length).toBe(Math.min(n, total));
				if (n > 0 && n <= total) expect(isDigit(v.charAt(at - 1))).toBe(true);
			})
		);
	});
});
