// API 주소. 빌드 환경 변수 VITE_API_BASE_URL에서만 온다. 코드에 운영 주소를 두지 않는다(#658).
// 운영 빌드는 값이 없거나 https가 아니면 실패한다(vite.config.ts). 개발은 .env.development.
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? '';
