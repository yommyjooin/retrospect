// 입력 마스크 커서(web-client-parts.md 3-1). 고친 값에서 "세는 글자" n개 바로 뒤 위치를 돌려준다.

/**
 * @param nextValue 고친 뒤 화면 값
 * @param countBefore 고치기 전 커서 앞에 있던 세는 글자 수
 * @param isCounted 세는 글자인지(숫자, 코드 글자). 저절로 넣은 `-`는 세지 않는다.
 */
export function caretAfter(
	nextValue: string,
	countBefore: number,
	isCounted: (ch: string) => boolean
): number {
	if (countBefore <= 0) return 0;
	let seen = 0;
	for (let i = 0; i < nextValue.length; i += 1) {
		if (isCounted(nextValue.charAt(i))) {
			seen += 1;
			if (seen === countBefore) return i + 1;
		}
	}
	return nextValue.length;
}

/** 값의 앞 `end`글자 안에서 세는 글자 수. */
export function countBefore(value: string, end: number, isCounted: (ch: string) => boolean): number {
	let n = 0;
	for (let i = 0; i < Math.min(end, value.length); i += 1) if (isCounted(value.charAt(i))) n += 1;
	return n;
}
