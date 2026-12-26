// 미리보기용 사람 그림: web의 사람 아이콘을 읽어 칸 목록으로 바꾼다(읽기만). objects_preview.py가 부른다.
import { registerHooks } from 'node:module';
// web 코드는 확장자 없이 서로 부른다. 못 찾으면 .ts를 붙여 다시 찾는다
registerHooks({
	resolve(name, context, next) {
		try {
			return next(name, context);
		} catch {
			return next(`${name}.ts`, context);
		}
	}
});
const at = (p) => new URL(`../../web/src/lib/scene/sprites/person/${p}`, import.meta.url);
const { renderPerson } = await import(at('render.ts'));
const { ICON_KEYS, ICON_COUNTS } = await import(at('parts.ts'));
let seed = 11;
const pick = (n) => {
	seed = (seed * 1103515245 + 12345) & 0x7fffffff;
	return Math.floor((seed / 0x7fffffff) * n);
};
const cells = (icon, size) => {
	const g = renderPerson(icon, size, { scarf: false });
	const out = [];
	for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.get(x, y)) out.push([x, y, g.get(x, y)]);
	return { w: g.w, h: g.h, out };
};
const people = Array.from({ length: 24 }, () => {
	const icon = Object.fromEntries(ICON_KEYS.map((k) => [k, pick(ICON_COUNTS[k])]));
	return { face: cells(icon, 'face'), small: cells(icon, 'small') };
});
console.log(JSON.stringify(people));
