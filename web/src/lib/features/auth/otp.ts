// 인증번호 칸(web-client-parts.md 3-2). 숫자만, 6자리.

export const OTP_LENGTH = 6;

export function otpDigits(raw: string): string {
	return raw.replace(/[^0-9]/g, '').slice(0, OTP_LENGTH);
}

/** 0:00 뒤에는 6자리가 차도 확인 요청을 보내지 않는다(flows 04 "0:00에 저절로 확인 멈춤"). 로그인 시트와 계정 삭제가 같이 쓴다. */
export function canAutoVerify(expiry: { expired(): boolean } | null): boolean {
	return !(expiry?.expired() ?? false);
}

/** 0:00에 칸 아래에 보일 오류. 잠금 중이면 잠금 꼬리표만 보이므로 빈 문자열(Q4-362a B, 12-15) */
export function expiredLine(locked: boolean, line: string): string {
	return locked ? '' : line;
}
