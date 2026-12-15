// 서버가 준 가린 번호(계약 auth "계정 모양" mask_phone: "+8210****5678")를 화면 글자로 바꾼다(#338, #399).
// 서버가 준 가린 번호를 보이는 곳은 모두 이 함수 하나를 거친다(로그인 시트의 maskPhone(digits)는 사람이 친 숫자를 가리는 다른 출처다). 계약 모양만 받는다: 국내 화면 모양("010-****-5678")과 그 밖의 모양은 null.
// null이면 값은 어디에도 보이지 않는다(원문·서버 값을 대신 보이지 않는다).
const SERVER = /^\+82(\d{2})\*{4}(\d{4})$/;

/** "+8210****5678" → `010${mask}-5678` 모양(mask가 "*"면 "010-****-5678", "•"면 "010-••••-5678"). mask는 한 글자다(네 번 되풀이한다) */
export function formatMaskedPhone(server: string | null | undefined, mask: string): string | null {
	if (typeof server !== 'string') return null;
	const a = SERVER.exec(server);
	return a ? `0${a[1]}-${mask.repeat(4)}-${a[2]}` : null;
}

const KO_DIGITS = ['공', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];

/** 숫자 글자를 한 자리씩 한글 이름으로("5678" → "오육칠팔", 0은 "공"). 숫자가 아닌 글자는 건너뛴다 */
export function spellDigits(digits: string): string {
	return [...digits].map((c) => KO_DIGITS[Number(c)] ?? '').join('');
}

/** 서버가 준 가린 번호에서 스크린리더 이름 재료를 뽑는다: 앞 세 자리("010")와 끝 네 자리. 모양이 안 맞으면 null(이름도 만들지 않는다, #400) */
export function maskedPhoneParts(server: string | null | undefined): { front: string; last: string } | null {
	if (typeof server !== 'string') return null;
	const a = SERVER.exec(server);
	return a?.[1] && a[2] ? { front: `0${a[1]}`, last: a[2] } : null;
}
