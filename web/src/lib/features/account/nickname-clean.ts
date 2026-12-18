// 닉네임 정리(서버 `app/core/nickname.py` `clean_nickname`과 같은 규칙, 계약 answers.md "닉네임 규칙" 정리 1–4).
// 프로필 수정 화면이 "칸 값이 지금 닉네임과 같은가"를 서버와 같은 기준으로 비교할 때 쓴다(#551, Q12-542a B).
// `String.prototype.trim()`은 탭·줄바꿈까지 지워 서버(U+0020만 지움)와 어긋나므로 쓰지 않는다.

/** ① NFKC ② `Zs`를 모두 U+0020으로 ③ 앞뒤 U+0020만 지움 ④ 연속 U+0020을 하나로 */
export function cleanNickname(value: string): string {
	return value
		.normalize('NFKC')
		.replace(/\p{Zs}/gu, ' ')
		.replace(/^ +| +$/g, '')
		.replace(/ {2,}/g, ' ');
}
