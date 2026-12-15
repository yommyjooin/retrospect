import { describe, expect, it } from 'vitest';
import { formatMaskedPhone } from './maskedPhone';

describe('formatMaskedPhone', () => {
	it('서버 모양을 국내 모양으로 바꾸고 가림 글자를 받는다', () => {
		expect(formatMaskedPhone('+8210****5678', '•')).toBe('010-••••-5678');
		expect(formatMaskedPhone('+8210****5678', '*')).toBe('010-****-5678');
		expect(formatMaskedPhone('+8211****0427', '*')).toBe('011-****-0427');
	});
	it('이미 국내 모양이면 같은 결과', () => {
		expect(formatMaskedPhone('010-****-5678', '•')).toBe('010-••••-5678');
		expect(formatMaskedPhone('010-****-5678', '*')).toBe('010-****-5678');
	});
	it('모양이 안 맞거나 값이 없으면 null(원문을 돌려주지 않는다)', () => {
		for (const bad of ['', '+821012345678', '01012345678', '+8210**5678', '+8210****56', '+8210****56789', '010-1234-5678', null, undefined]) {
			expect(formatMaskedPhone(bad, '•')).toBeNull();
		}
	});
});
