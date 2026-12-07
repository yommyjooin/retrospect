// MaskedInput: 실제 칸에서 치기·지우기·붙여넣기·한글 조합(web-client-parts.md 3-1·3-2·3-3 커서 예).
// 실제 Chromium 키 입력(userEvent)으로 본다.
import { flushSync } from 'svelte';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { afterEach, describe, expect, it } from 'vitest';
import MaskedInput from '#lib/ui/MaskedInput.svelte';
import { formatPhone } from '#lib/features/auth/phone.js';
import { formatInviteCode } from '#lib/features/season/inviteCode.js';
import { cleanupStages, paperStage, smallText } from './helpers';

afterEach(cleanupStages);

const isDigit = (ch: string) => /[0-9]/.test(ch);
const isCodeChar = (ch: string) => /[A-Za-z0-9]/.test(ch);

async function phone(value = '') {
	const target = paperStage();
	const r = await render(MaskedInput, {
		props: { format: formatPhone, isCounted: isDigit, value, 'aria-label': '휴대폰 번호', type: 'tel', inputmode: 'numeric' },
		target
	});
	flushSync();
	return r.container.querySelector('input')!;
}

async function code(value = '') {
	const target = paperStage();
	const r = await render(MaskedInput, {
		props: { format: formatInviteCode, isCounted: isCodeChar, value, 'aria-label': '초대 코드' },
		target
	});
	flushSync();
	return r.container.querySelector('input')!;
}

function caretAt(input: HTMLInputElement, i: number) {
	input.focus();
	input.setSelectionRange(i, i);
}

async function paste(input: HTMLInputElement, text: string) {
	const src = document.createElement('textarea');
	src.value = text;
	document.body.append(src);
	src.focus();
	src.select();
	await userEvent.copy();
	src.remove();
	input.focus();
	await userEvent.paste();
	flushSync();
}

describe('MaskedInput: 번호 칸', () => {
	it('typing digits shows dashes as you go', async () => {
		const input = await phone();
		await userEvent.type(input, '0101');
		expect(input.value).toBe('010-1');
		await userEvent.type(input, '2345678');
		expect(input.value).toBe('010-1234-5678');
	});

	it('typing more than 11 digits drops the extra', async () => {
		const input = await phone();
		await userEvent.type(input, '0101234567899');
		expect(input.value).toBe('010-1234-5678');
	});

	it('cursor example 1: inserting 9 after 010-12 keeps the caret after 010-129', async () => {
		const input = await phone('010-1234-5678');
		caretAt(input, '010-12'.length);
		await userEvent.keyboard('9');
		flushSync();
		expect(input.value).toBe('010-1293-4567');
		expect(input.selectionStart).toBe('010-129'.length);
		expect(input.selectionEnd).toBe('010-129'.length);
	});

	it('cursor example 2: Backspace right after the auto dash deletes the digit before it', async () => {
		const input = await phone('010-1234');
		caretAt(input, '010-'.length);
		await userEvent.keyboard('{Backspace}');
		flushSync();
		expect(input.value).toBe('011-234');
		expect(input.selectionStart).toBe(2);
	});

	it('Backspace at the end removes the last digit and its dash together', async () => {
		const input = await phone('010-1');
		caretAt(input, 5);
		await userEvent.keyboard('{Backspace}');
		flushSync();
		expect(input.value).toBe('010');
	});

	it.each([
		['plus82', '+82 10 1234 5678'],
		['parens', '(010) 1234-5678'],
		['plain', '01012345678'],
		['82_with_zero', '82 010 1234 5678']
	])('pasting %s goes through the same format', async (_id, text) => {
		const input = await phone();
		await paste(input, text);
		expect(input.value).toBe('010-1234-5678');
	});

	it('input text is at least 16px', async () => {
		const input = await phone('010-1234-5678');
		expect(parseFloat(getComputedStyle(input).fontSize)).toBeGreaterThanOrEqual(16);
		expect(smallText(input.parentElement!)).toEqual([]);
	});

	it('has no placeholder and no maxlength for the phone field', async () => {
		const input = await phone();
		expect(input.hasAttribute('placeholder')).toBe(false);
		expect(input.hasAttribute('maxlength')).toBe(false);
		expect(input.type).toBe('tel');
	});
});

describe('MaskedInput: 초대 코드 칸', () => {
	it('typing lower case shows upper case with the dash after four', async () => {
		const input = await code();
		await userEvent.type(input, 'k7mqxp2r');
		expect(input.value).toBe('K7MQ-XP2R');
	});

	it('O, I, L turn into 0, 1, 1 while typing', async () => {
		const input = await code();
		await userEvent.type(input, 'oil1');
		expect(input.value).toBe('0111');
	});

	it('Backspace right after the auto dash deletes the character before it', async () => {
		const input = await code('K7MQ-X');
		caretAt(input, 'K7MQ-'.length);
		await userEvent.keyboard('{Backspace}');
		flushSync();
		expect(input.value).toBe('K7MX');
		expect(input.selectionStart).toBe(3);
	});

	it('pasting with spaces and dashes is formatted', async () => {
		const input = await code();
		await paste(input, ' 7k3m - q9td ');
		expect(input.value).toBe('7K3M-Q9TD');
	});

	it('does not reformat during Korean IME composition, formats once at the end', async () => {
		const input = await code('7');
		input.focus();
		input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
		input.value = '7ㅋ';
		input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: 'ㅋ' }));
		flushSync();
		expect(input.value).toBe('7ㅋ');
		input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'ㅋ' }));
		flushSync();
		await expect.poll(() => input.value).toBe('7');
	});
});
