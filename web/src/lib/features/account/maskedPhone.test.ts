import { describe, expect, it } from 'vitest';
import { formatMaskedPhone, maskedPhoneParts, spellDigits } from './maskedPhone';

describe('formatMaskedPhone', () => {
	it('서버 모양을 국내 모양으로 바꾸고 가림 글자를 받는다', () => {
		expect(formatMaskedPhone('+8210****5678', '•')).toBe('010-••••-5678');
		expect(formatMaskedPhone('+8210****5678', '*')).toBe('010-****-5678');
		expect(formatMaskedPhone('+8211****0427', '*')).toBe('011-****-0427');
	});
	it('국내 화면 모양은 계약 모양이 아니라 null(#399)', () => {
		expect(formatMaskedPhone('010-****-5678', '•')).toBeNull();
		expect(formatMaskedPhone('010-****-5678', '*')).toBeNull();
	});
	it('모양이 안 맞거나 값이 없으면 null(원문을 돌려주지 않는다)', () => {
		for (const bad of ['', '+821012345678', '01012345678', '+8210**5678', '+8210****56', '+8210****56789', '010-1234-5678', null, undefined]) {
			expect(formatMaskedPhone(bad, '•')).toBeNull();
		}
	});
});

describe('spellDigits·maskedPhoneParts(#400)', () => {
	it('0부터 9까지 한 자리씩 한글로', () => {
		expect(spellDigits('0123456789')).toBe('공일이삼사오육칠팔구');
	});
	it('010·011 예', () => {
		expect(spellDigits('010')).toBe('공일공');
		expect(spellDigits('011')).toBe('공일일');
		expect(spellDigits('5678')).toBe('오육칠팔');
	});
	it('서버 값에서 앞 세 자리와 끝 네 자리를 뽑는다', () => {
		expect(maskedPhoneParts('+8210****5678')).toEqual({ front: '010', last: '5678' });
		expect(maskedPhoneParts('+8211****4567')).toEqual({ front: '011', last: '4567' });
	});
	it('모양이 안 맞으면 null', () => {
		for (const bad of ['', '+82105551234', '010-****-5678', '+8210****56', null, undefined]) {
			expect(maskedPhoneParts(bad)).toBeNull();
		}
	});
});
