// 초대 코드 칸의 값(flows 1-B "코드 칸 규칙" 12-06 12차, system.md 8-2). 문자열만 받고 돌려준다.
// 값은 "-" 없는 8글자까지다. "-"는 칸이 그린 글자라 값이 아니다.
// 서버 계약 normalize_invite_code가 다시 정규화한다. 글자 집합 밖(U 등)은 그대로 둔다.

export const INVITE_CODE_LENGTH = 8;
/** 칸 묶음: 4칸 + 고정 "-" + 4칸 */
export const INVITE_CODE_GROUPS = [4, 4] as const;

/** 칸 값: ASCII 글자·숫자만(한글·전각·기호·공백·"-" 버림, PM 결정 #192), 대문자, O→0, I·L→1, 8글자에서 자름. */
export function inviteCodeValue(raw: string): string {
	return raw
		.replace(/[^A-Za-z0-9]/g, '')
		.toUpperCase()
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1')
		.slice(0, INVITE_CODE_LENGTH);
}

/**
 * 붙여넣은 글에서 코드로 읽을 조각(PM 결정 #192 1). 글에 `/i/`가 있으면 그 뒤에서 다음 `/`·`?`·`#` 전까지,
 * 없으면 글 전체. 칸 규칙(inviteCodeValue)은 부르는 쪽이 붙인다.
 */
export function invitePastePiece(text: string): string {
	const at = text.indexOf('/i/');
	if (at < 0) return text;
	const rest = text.slice(at + 3);
	const end = rest.search(/[/?#]/);
	return end < 0 ? rest : rest.slice(0, end);
}

// 12-05 "칸 하나" 마스크(넷째 뒤 "-"를 넣음). 코드 입구는 12-06 12차부터 위 inviteCodeValue를 쓴다.
// 인수 테스트 tests/acceptance/ui/masks.test.ts·masked-input.test.ts가 아직 이 두 이름을 본다(#192 보고, 정리는 test-designer).

/** 12-05 화면 값: inviteCodeValue + 넷째 뒤 `-`. */
export function formatInviteCode(raw: string): string {
	const c = inviteCodeValue(raw);
	return c.length <= 4 ? c : `${c.slice(0, 4)}-${c.slice(4)}`;
}

/** 12-05 서버로 보낼 값: `XXXX-XXXX`. */
export function inviteCodeToSend(raw: string): string {
	return formatInviteCode(raw);
}
