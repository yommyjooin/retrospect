// "Title Fill" @font-face를 만든다(web-client-ui.md 1-2, system.md 1-6).
// 간판체(Black Han Sans)에 없는 글자를 Gothic A1 800으로 그린다. 시안은 local()을 쓰지만 웹은 같은 출처 파일(url)을 쓴다.
// 원본: @fontsource/gothic-a1/800.css(unicode-range 조각). 굵기 서술자를 빼야 400 자리에 800 모양이 들어간다.
// 쓰는 법: node scripts/gen-title-fill.mjs → src/lib/ui/fonts/title-fill.css. tests/rules/fonts.test.ts가 최신인지 검사한다.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function titleFillCss() {
	const src = readFileSync(
		fileURLToPath(import.meta.resolve('@fontsource/gothic-a1/800.css')),
		'utf8'
	);
	const body = src
		.replaceAll("font-family: 'Gothic A1';", "font-family: 'Title Fill';")
		.replace(/^\s*font-weight: 800;\n/gm, '')
		.replaceAll('url(./files/', 'url(@fontsource/gothic-a1/files/');
	return (
		'/* 만든 파일이다. 손으로 고치지 않는다. 다시 만들기: node scripts/gen-title-fill.mjs */\n' + body
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const out = fileURLToPath(new URL('../src/lib/ui/fonts/title-fill.css', import.meta.url));
	writeFileSync(out, titleFillCss());
	console.log(`wrote ${out}`);
}
