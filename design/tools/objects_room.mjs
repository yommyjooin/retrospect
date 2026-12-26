// 미리보기용 방 바탕: web의 방 그림을 읽어 SVG로 바꾼다(읽기만). objects_preview.py가 부른다.
const { roomDraws, windowDraws, ROOM_VIEW } = await import(new URL('../../web/src/lib/features/azit/room-art.ts', import.meta.url));
const rect = (r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${r.fill}"/>`;
const one = (d) => {
	if (d.kind === 'poly') return `<polygon points="${d.poly.points}" fill="${d.poly.fill}"${d.poly.stroke ? ' stroke="#2B1A3A" stroke-width="1.5"' : ''}/>`;
	if (d.kind === 'line') return `<line x1="${d.line.a[0]}" y1="${d.line.a[1]}" x2="${d.line.b[0]}" y2="${d.line.b[1]}" stroke="${d.line.color}" stroke-width="${d.line.width}"/>`;
	if (d.kind === 'window') return windowDraws('night').map(one).join('');
	if (d.kind === 'part') return d.draws.map(one).join('');
	return d.rects.map(rect).join('');
};
// 갈아 끼울 수 있게 묶음을 나눈다. 묶음의 첫 그림을 색으로 찾는다(room-art.ts의 순서 그대로).
const MARKS = [
	['trim', () => true], ['wallpaper', (d) => d.poly?.fill === '#F0CF86'], ['trim', (d) => d.poly?.fill === '#4A2E5C'], ['flooring', (d) => d.poly?.fill === '#B8743F'],
	['light', (d) => d.poly?.fill.startsWith('rgba(200')], ['rug', (d) => d.poly?.fill === '#F5C842'], ['curtain', (d) => d.line?.color === '#5E3A1C'],
	['window', (d) => d.poly?.fill === '#7A4A26'], ['curtain', (d) => d.poly?.fill === '#C8283B'], ['shelf', (d) => d.name === 'bookshelf'],
	['seat', (d) => d.poly?.fill.startsWith('rgba(70')], ['table', (d) => d.poly?.fill.startsWith('rgba(70')]
];
const groups = [];
let m = 0;
for (const d of roomDraws([])) {
	if (m < MARKS.length && MARKS[m][1](d) && !(MARKS[m][0] === 'table' && groups.at(-1).draws.length < 4)) groups.push({ name: MARKS[m++][0], draws: [] });
	groups.at(-1).draws.push(d);
}
if (m !== MARKS.length) throw new Error(`방 그림에서 ${MARKS[m][0]} 묶음을 못 찾았다. room-art.ts가 바뀌었으면 MARKS를 고친다`);
const v = ROOM_VIEW;
console.log(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" shape-rendering="crispEdges">${groups.map((g) => `<g data-g="${g.name}">${g.draws.map(one).join('')}</g>`).join('')}</svg>`);
