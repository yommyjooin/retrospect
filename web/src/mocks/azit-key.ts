// 닉네임 조회 키(계약 azits.md "공개 이름" `nickname_lookup_key`의 모의판). 정리(NFKC → 공백 한 칸 → 앞뒤 지움)한 값이 길이 1–20,
// 보이지 않는 글자 없음이면 비교 키(소문자, 띄어쓰기 지움)를 주고 아니면 null. 모의 API 전용이다.

/** 보이지 않는 글자: 제어·서식(U+200B 등)·결합 글자·한글 채움 글자 */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Mn}\p{Me}ᅟᅠㅤﾠ]/u;

export function lookupKey(raw: string): string | null {
	const cleaned = raw.normalize('NFKC').replace(/\p{Zs}/gu, ' ').trim().replace(/ +/g, ' ');
	const length = [...cleaned].length;
	if (length < 1 || length > 20 || INVISIBLE.test(cleaned)) return null;
	const key = cleaned.toLowerCase().replace(/ /g, '');
	return key === '' ? null : key;
}
