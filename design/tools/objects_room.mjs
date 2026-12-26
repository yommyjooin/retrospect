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
const v = ROOM_VIEW;
console.log(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" shape-rendering="crispEdges">${roomDraws([]).map(one).join('')}</svg>`);
