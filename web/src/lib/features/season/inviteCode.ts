// 초대 코드 칸(web-client-parts.md 3-2). 문자열만 받고 돌려준다.
// 서버 계약 normalize_invite_code가 다시 정규화한다. 글자 집합 밖(U 등)은 그대로 둔다.

const CODE_LENGTH = 8;

function charsOf(raw: string): string {
	return raw
		.replace(/[^A-Za-z0-9]/g, '')
		.toUpperCase()
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1')
		.slice(0, CODE_LENGTH);
}

/** 화면 값: 기호·공백·한글 버림, 대문자, O→0, I·L→1, 8글자, 넷째 뒤 `-`. */
export function formatInviteCode(raw: string): string {
	const c = charsOf(raw);
	return c.length <= 4 ? c : `${c.slice(0, 4)}-${c.slice(4)}`;
}

/** 서버로 보낼 값: `XXXX-XXXX`. */
export function inviteCodeToSend(raw: string): string {
	return formatInviteCode(raw);
}
