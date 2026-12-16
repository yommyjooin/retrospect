// 모의 API 핸들러의 주소. API 기본 주소(config.ts API_BASE_URL)에 경로를 붙인다.
// 예전의 `*/경로`는 같은 출처의 Vite 모듈 요청(/src/routes/seasons/+page.svelte 등)도 받아 404를 냈다(#450).
import { API_BASE_URL } from '#lib/api/index.js';

export const apiUrl = (path: string): string => `${API_BASE_URL.replace(/\/+$/, '')}${path}`;
