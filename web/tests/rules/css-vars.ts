// 아주 작은 CSS 읽기 도구: 선택자 블록마다 사용자 정의 속성(--x)을 모은다. 토큰 맞춤 테스트 전용.
export type VarMap = Map<string, string>;

/** 값 비교용: 공백을 줄이고 `/`·`,` 옆 공백을 지우고 16진 색을 소문자로 바꾼다. */
export function normalizeValue(value: string): string {
	return value
		.trim()
		.replace(/\s+/g, ' ')
		.replace(/\s*([/,])\s*/g, '$1')
		.replace(/#[0-9a-fA-F]{3,8}\b/g, (hex) => hex.toLowerCase());
}

/** 선택자 목록(쉼표로 나눈 각 선택자) → 그 블록의 변수들. 같은 선택자가 여러 번 나오면 합친다. */
export function readVars(css: string): Map<string, VarMap> {
	const out = new Map<string, VarMap>();
	const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
	const block = /([^{}@]+)\{([^{}]*)\}/g;
	for (const m of noComments.matchAll(block)) {
		const selectors = (m[1] ?? '').split(',').map((s) => s.trim().replace(/\s+/g, ' '));
		const decls = m[2] ?? '';
		const vars: VarMap = new Map();
		for (const d of decls.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) {
			vars.set(d[1] ?? '', normalizeValue(d[2] ?? ''));
		}
		if (vars.size === 0) continue;
		for (const sel of selectors) {
			const prev = out.get(sel) ?? new Map<string, string>();
			for (const [k, v] of vars) prev.set(k, v);
			out.set(sel, prev);
		}
	}
	return out;
}
