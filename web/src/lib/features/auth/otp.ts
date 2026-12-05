// 인증번호 칸(web-client-parts.md 3-2). 숫자만, 6자리.

export const OTP_LENGTH = 6;

export function otpDigits(raw: string): string {
	return raw.replace(/[^0-9]/g, '').slice(0, OTP_LENGTH);
}
