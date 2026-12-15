// 서버가 준 가린 번호(계약 auth "계정 모양" mask_phone: "+8210****5678")를 화면 글자로 바꾼다(#338).
// 서버 값에서만 만든다. 번호 원문·가운데 자리는 화면에 오지 않는다. 모양이 맞지 않으면 null(원문을 보이지 않는다).
const SERVER = /^\+82(\d{2})\*{4}(\d{4})$/;
const DOMESTIC = /^(0\d{2})-\*{4}-(\d{4})$/;

/**
 * "+8210****5678" → `010${mask}-5678` 모양(예: mask가 "*"면 "010-****-5678", "•"면 "010-••••-5678").
 * 이미 국내 모양("010-****-5678")이 와도 같은 결과. mask는 한 글자다(네 번 되풀이한다).
 */
export function formatMaskedPhone(server: string | null | undefined, mask: string): string | null {
	if (typeof server !== 'string') return null;
	const a = SERVER.exec(server);
	if (a) return `0${a[1]}-${mask.repeat(4)}-${a[2]}`;
	const b = DOMESTIC.exec(server);
	if (b) return `${b[1]}-${mask.repeat(4)}-${b[2]}`;
	return null;
}
