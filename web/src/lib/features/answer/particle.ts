// 닉네임 뒤 조사 "로/으로"(글쓰기 아래 줄 "털실로 남겨요"). 규칙은 flow-01-entry.md "조사 로/으로"(12-06 8차, 10차 Q3-13), 시안 ro().
// - 한글 끝: 받침 없음·ㄹ 받침 → 로, 그 밖 → 으로.
// - 숫자 끝: 숫자 읽기로. 0 영·3 삼·6 육 → 으로, 1·7·8(ㄹ)과 2·4·5·9(받침 없음) → 로.
//   끝이 0인 여러 자리 수는 자릿수 읽기의 끝 글자로(십·백·천·만·억·경 → 으로, 조 → 로). 앞의 0은 뗀다. 0만 있으면 영 → 으로.
// - 한글·숫자가 아닌 끝(영문·이모지·문장 부호): 로.

/** 한글 음절의 종성 번호(0 = 받침 없음, 8 = ㄹ). 한글 음절이 아니면 -1 */
function jong(s: string): number {
	const c = s.charCodeAt(s.length - 1);
	if (c < 0xac00 || c > 0xd7a3) return -1;
	return (c - 0xac00) % 28;
}

/** 조사만("로" 또는 "으로") */
export function ro(name: string): '로' | '으로' {
	const s = name.replace(/\s+$/, '');
	const j = jong(s);
	if (j >= 0) return j === 0 || j === 8 ? '로' : '으로';
	const m = /(\d+)$/.exec(s);
	if (!m?.[1]) return '로';
	const d = m[1];
	const last = d.charAt(d.length - 1);
	if (last !== '0') return '036'.includes(last) ? '으로' : '로';
	const n = d.replace(/^0+/, '');
	if (n === '') return '으로'; // 0, 00: 영
	const zeros = n.length - n.replace(/0+$/, '').length; // 끝의 0 개수 = 자릿수
	const unit = zeros < 4 ? ['', '십', '백', '천'][zeros] : (['만', '억', '조', '경'][Math.floor(zeros / 4) - 1] ?? '경');
	return jong(unit ?? '') === 0 ? '로' : '으로';
}

/** 닉네임 + 조사 */
export function withRo(name: string): string {
	return `${name}${ro(name)}`;
}
