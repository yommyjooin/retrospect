// 휴대폰 번호 칸(web-client-parts.md 3-2, flow-01-entry.md "입력 칸 규칙"). 문자열만 받고 돌려준다.

const MAX_DIGITS = 11;

/** 숫자만 남기고, `+82`·`82`로 시작하는 11자리 이상이면 `82`를 `0`으로(0이 겹치면 하나), 11자리로 자른다. */
function digitsOf(raw: string): string {
	let d = raw.replace(/[^0-9]/g, '');
	if (d.length >= 11 && d.startsWith('82')) {
		const rest = d.slice(2);
		d = rest.startsWith('0') ? rest : `0${rest}`;
	}
	return d.slice(0, MAX_DIGITS);
}

/** 화면 값: 11자리 3-4-4, `010`이 아닌 10자리 3-3-4, 그 밖은 넷째 숫자부터 3-4-나머지. */
export function formatPhone(raw: string): string {
	const d = digitsOf(raw);
	if (d.length <= 3) return d;
	if (d.length === 10 && !d.startsWith('010')) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
	if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
	return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

/** 서버로 보낼 값: 숫자만(계약 normalize_phone이 받는 형식). */
export function phoneToSend(raw: string): string {
	return digitsOf(raw);
}

/**
 * 화면 검사: `01[016789]` + 7–8자리. 숫자만 받는다(`phoneToSend`의 결과). 서버보다 넓다.
 * 화면을 통과한 값을 서버가 `400 invalid_phone`으로 거절하면 같은 문구를 같은 자리에 보인다.
 */
export function isMobilePhone(digits: string): boolean {
	return /^01[016789][0-9]{7,8}$/.test(digits);
}
