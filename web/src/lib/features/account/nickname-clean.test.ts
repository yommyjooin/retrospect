import { describe, expect, it } from 'vitest';
import { cleanNickname } from './nickname-clean';

// 서버 `server/tests/unit/test_core_nickname.py`의 clean_nickname 표와 같은 값(NFKC·Zs·앞뒤 U+0020·연속 U+0020)
describe('cleanNickname', () => {
	it.each([
		['  A  b ', 'A b'],
		['　지 니', '지 니'],
		['é', 'é'],
		['❤️', '❤️'],
		['Ｇｉｎｉ', 'Gini'],
		['털실　', '털실'],
		['털실 ', '털실'],
		[' 털실', '털실'],
		['털　　실', '털 실'],
		['지  니', '지 니'],
		['', ''],
		['   ', ''],
		['　', '']
	])('%j -> %j', (raw, want) => {
		expect(cleanNickname(raw)).toBe(want);
	});

	it('탭·줄바꿈·폭 없는 공백(Zs가 아님)은 지우지 않는다(trim()과 다르다)', () => {
		expect(cleanNickname('털실\t')).toBe('털실\t');
		expect(cleanNickname('\n털실')).toBe('\n털실');
		expect(cleanNickname('털실​')).toBe('털실​');
	});

	it('대소문자는 바꾸지 않는다(비교 키가 아니다)', () => {
		expect(cleanNickname('Gini')).toBe('Gini');
		expect(cleanNickname('Gini') === cleanNickname('gini')).toBe(false);
	});
});
