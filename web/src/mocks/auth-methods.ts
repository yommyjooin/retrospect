// 개발용 모의 API의 GET /auth/methods(#649, web-client-auth.md 2-7 7). 기본값 {"phone": true, "kakao": true}, 키는 정확히 둘, 로그인과 상관없다.
// 시험은 `setMockAuthMethods`로 값을 바꾼다(null이면 기본값).
import { http, HttpResponse } from 'msw';
import { apiUrl } from './apiUrl';

export interface MockAuthMethods {
	phone: boolean;
	kakao: boolean;
}

const DEFAULT: MockAuthMethods = { phone: true, kakao: true };
let current: MockAuthMethods = { ...DEFAULT };

export function setMockAuthMethods(value: MockAuthMethods | null): void {
	current = value === null ? { ...DEFAULT } : { phone: value.phone, kakao: value.kakao };
}

export const authMethodsHandlers = [
	http.get(apiUrl('/auth/methods'), () => HttpResponse.json({ phone: current.phone, kakao: current.kakao }))
];
