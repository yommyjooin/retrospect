// web/src/routes 폴더 이름만 읽어 주소 틀을 만든다(#787). 파일 내용은 읽지 않는다. 새 라우트는 저절로 든다.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * 비콘을 실어도 되는 경로(이슈 #787, PM 확정 12-26). 값이 들어가지 않는 고정 경로만이다.
 * 여기에 줄을 더하는 것은 "이 주소를 밖으로 보내도 된다"는 결정이다. 매개변수가 든 경로는 넣지 않는다.
 */
export const ALLOWED_PATHS = [
	'/',
	'/seasons',
	'/seasons/new',
	'/azit',
	'/diary',
	'/more',
	'/more/profile',
	'/more/delete',
	'/privacy'
] as const;

const ROUTES_DIR = fileURLToPath(new URL('../../../src/routes', import.meta.url));

/** 화면이 있는 라우트의 폴더 조각들. 예: ['azit', '[nickname]', '[code]']. 괄호 묶음 폴더 `(이름)`은 주소에 없어 뺀다 */
function routeSegments(): string[][] {
	return readdirSync(ROUTES_DIR, { recursive: true, encoding: 'utf8' })
		.map((f) => f.split(/[/\\]/))
		.filter((parts) => /^\+page(@.*)?\.svelte$/.test(parts.at(-1) ?? ''))
		.map((parts) => parts.slice(0, -1).filter((s) => !/^\(.*\)$/.test(s)));
}

export interface RouteShape {
	/** 주소 틀. 예: /azit/[nickname]/[code] */
	id: string;
	hasParam: boolean;
	/** 매개변수 자리에 값을 넣은 주소 */
	fill: (value: string) => string;
}

export function allRoutes(): RouteShape[] {
	return routeSegments().map((segments) => ({
		id: `/${segments.join('/')}`,
		hasParam: segments.some((s) => s.includes('[')),
		fill: (value) => `/${segments.map((s) => s.replace(/\[+[^\]]*\]+/g, () => value)).join('/')}`
	}));
}
