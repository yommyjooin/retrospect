// Playwright ariaSnapshot()의 첫 줄에서 접근 가능한 이름을 꺼낸다(playwright 1.65 ariaSnapshotRenderer 형식).
// 줄은 `- {role} "{이름}"[ 속성…][: 글]`이고 이름은 JSON.stringify 꼴이다. 키에 ": " 등 YAML이 꺼리는 글자가 있으면
// 키 전체를 작은따옴표로 감싸고 안의 '는 ''로 쓴다: `- 'img "내 사람 아이콘: 털실''s \"큰\" 얼굴"'`.
// 이름이 없는 요소(`- img`)는 ''. 형식을 알아보지 못하면 던진다(빈 이름으로 조용히 통과하지 않게).

/** 스냅샷 첫 줄의 이름. 단위 테스트: aria-name.test.ts */
export function nameFromAriaSnapshot(snapshot: string): string {
	const line = snapshot.trimStart().split('\n')[0] ?? '';
	if (!line.startsWith('- ')) throw new Error(`aria 스냅샷 형식이 아니다: ${line}`);
	const rest = line.slice(2);
	let key = rest;
	if (rest.startsWith("'")) {
		// YAML 작은따옴표 글: '' 는 ' 하나, 짝 없는 ' 에서 끝난다
		let out = '';
		let closed = false;
		for (let i = 1; i < rest.length; i += 1) {
			const ch = rest[i];
			if (ch === "'") {
				if (rest[i + 1] === "'") {
					out += "'";
					i += 1;
					continue;
				}
				closed = true;
				break;
			}
			out += ch;
		}
		if (!closed) throw new Error(`닫히지 않은 작은따옴표: ${line}`);
		key = out;
	}
	const role = /^[a-zA-Z]+/.exec(key);
	if (!role) throw new Error(`역할이 없다: ${line}`);
	const after = key.slice(role[0].length);
	if (!after.startsWith(' "')) return '';
	const quoted = /^ ("(?:[^"\\]|\\.)*")/.exec(after);
	if (!quoted?.[1]) throw new Error(`이름 따옴표가 닫히지 않았다: ${line}`);
	return JSON.parse(quoted[1]) as string;
}
