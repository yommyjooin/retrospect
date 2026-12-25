// 처리방침 본문(#120). 만드는 곳: web/privacy-policy.config.js (원본 docs/legal/privacy-policy.md)
declare module 'virtual:privacy-policy' {
	/** 원본의 첫 `# ` 제목 */
	export const title: string;
	/** 원본 제목 아래 "시행일: " 뒤의 글. 예: "2026년 12월 25일" */
	export const effectiveDate: string;
	/** 제목과 시행일 줄을 뺀 본문. 원본은 우리 파일뿐이고 만들 때 escape했다 */
	export const html: string;
}
