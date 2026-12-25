// 개인정보 처리방침 본문(#120). 원본은 docs/legal/privacy-policy.md 하나다. 손으로 옮겨 적지 않는다.
// 빌드·개발 서버가 원본을 읽어 HTML 한 덩어리로 바꾸고, 가상 모듈 `virtual:privacy-policy`로 `/privacy` 화면에만 준다.
// 원본은 우리 파일뿐이라 화면이 {@html}로 그려도 바깥 글이 섞이지 않는다. 글자는 모두 여기서 escape한다.
// 범위: 첫 `# ` 제목부터 `<!-- 본문 끝 -->` 줄 앞까지. 그 뒤(확인 필요 목록, 대표용)는 읽지도 않고 묶음에도 들어가지 않는다.
// 마크다운 도구를 더하지 않는다: 원본이 쓰는 모양(제목 ## ###, 문단, 목록(중첩), 표, **굵게**, `코드`, 링크, 가로줄)만 읽는다.
// 모르는 모양(줄머리 `>`, 코드 울타리 등)은 조용히 넘기지 않고 던진다. 빌드가 멈추고 줄 번호를 알린다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const POLICY_PATH = resolve(import.meta.dirname, '..', 'docs', 'legal', 'privacy-policy.md');
export const VIRTUAL_ID = 'virtual:privacy-policy';

const END_MARK = /^<!-- 본문 끝 -->\s*$/m;

/** @param {string} s */
const escapeHtml = (s) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 바깥 주소(http, https)만 새 탭. 메일은 메일 앱. 그 밖의 주소는 링크로 만들지 않고 글로 둔다 */
/** @param {string} text @param {string} url */
function anchor(text, url) {
	if (/^https?:\/\//.test(url)) return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${text}</a>`;
	if (/^mailto:/.test(url)) return `<a href="${escapeHtml(url)}">${text}</a>`;
	throw new Error(`읽지 않는 링크 주소다(http, https, mailto만): ${url}`);
}

/**
 * 한 줄 안의 모양: `코드`, **굵게**, [글](주소), <주소>, <br>, \이스케이프.
 * 코드는 먼저 떼어 두어 그 안의 글자가 다른 모양으로 읽히지 않게 한다.
 * @param {string} src
 */
export function inline(src) {
	/** @type {string[]} */
	const held = [];
	const hold = (/** @type {string} */ html) => `\uE000${held.push(html) - 1}\uE000`;
	let s = src
		.replace(/\\([\\`*_[\]()|~<>#-])/g, (_, c) => hold(escapeHtml(c)))
		.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${escapeHtml(c)}</code>`))
		.replace(/<br\s*\/?>/g, () => hold('<br>'))
		.replace(/<((?:https?|mailto):[^>\s]+)>/g, (_, u) => hold(anchor(escapeHtml(u.replace(/^mailto:/, '')), u)))
		.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => hold(anchor(escapeHtml(t), u)));
	// 글 속 메일 주소는 메일 앱을 연다(privacy-120.md "바깥 링크")
	s = escapeHtml(s)
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => anchor(m, `mailto:${m}`));
	if (/!\[/.test(src)) throw new Error(`그림은 읽지 않는다 (${src.slice(0, 30)})`);
	// 읽지 않는 마크다운 기호가 남았다: 기호째 화면에 나오지 않게 멈춘다
	const left = /\*|~~|`|\[[^\]]*\]\[|(?:^|[\s(])_[^_\s]|__/.exec(s.replace(/<strong>|<\/strong>/g, '').replace(/<a [^>]*>|<\/a>/g, ''));
	if (left) throw new Error(`읽지 않는 글 모양이다: ${left[0].trim() || '_'} (${src.slice(0, 30)})`);
	return s.replace(/\uE000(\d+)\uE000/g, (_, i) => held[Number(i)] ?? '');
}

/** 제목·문단의 글 모양을 걷어 낸 글(표 이름용) */
/** @param {string} s */
const plainText = (s) => s.replace(/\\(.)/g, '$1').replace(/\*\*|`/g, '').trim();

/** 표 한 줄 `| a | b |`을 칸으로. 이스케이프한 \| 는 칸 나눔이 아니다 */
/** @param {string} line */
const cells = (line) =>
	line
		.trim()
		.replace(/^\|/, '')
		.replace(/\|$/, '')
		.split(/(?<!\\)\|/)
		.map((c) => c.trim());

/**
 * 원본 전체를 읽어 화면에 줄 것을 만든다.
 * @param {string} raw 원본 파일의 글
 * @returns {{ title: string, effectiveDate: string, html: string }}
 *   title: 첫 `# ` 제목, effectiveDate: 제목 바로 아래 "시행일: …"의 값(없으면 던진다), html: 제목을 뺀 본문
 */
export function renderPolicy(raw) {
	const end = END_MARK.exec(raw);
	if (!end) throw new Error('처리방침 원본에 "<!-- 본문 끝 -->" 줄이 없다');
	const cut = raw.slice(0, end.index);
	const start = /^# (.+)$/m.exec(cut);
	if (!start) throw new Error('처리방침 원본에 첫 "# " 제목이 없다');
	const title = start[1] ?? '';
	const firstLine = cut.slice(0, start.index).split('\n').length; // 본문 첫 줄 번호 계산용(제목 앞 줄 수 + 1)
	const lines = cut.slice(start.index + start[0].length).split('\n');
	/** @type {string[]} */
	const out = [];
	let effectiveDate = '';
	/** 열린 목록 단계: 들여쓰기 칸 수 */
	/** @type {number[]} */
	const open = [];
	const closeLists = (/** @type {number} */ to) => {
		while (open.length > to) {
			open.pop();
			out.push('</li></ul>');
		}
	};
	const fail = (/** @type {number} */ i, /** @type {string} */ why) => {
		throw new Error(`처리방침 원본 ${firstLine + i}줄: ${why}`);
	};
	/** 줄 번호를 붙여 글 모양을 읽는다 */
	const il = (/** @type {string} */ text, /** @type {number} */ i) => {
		try {
			return inline(text);
		} catch (e) {
			return fail(i, e instanceof Error ? e.message : String(e));
		}
	};
	/** 표를 감싸는 칸의 이름: 그 표 위의 제목. 같은 이름이 또 나오면 바로 위 문단의 글을 붙여 가른다 */
	const tableNames = new Set();
	let lastHeading = '';
	let lastPara = '';
	const tableName = () => {
		let n = lastHeading;
		if (tableNames.has(n)) n = `${n}, ${lastPara}`;
		tableNames.add(n);
		return n;
	};

	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i] ?? '';
		const date = /^시행일:\s*(.+)$/.exec(line);
		const heading = /^(#{2,4})\s+(.+)$/.exec(line);
		if (/^#{5,}\s/.test(line)) fail(i, '제목은 ####까지만 읽는다');
		const item = /^(\s*)[-*]\s+(.*)$/.exec(line);
		if (date && effectiveDate === '' && out.length === 0) {
			effectiveDate = (date[1] ?? '').trim();
			continue;
		}
		if (line.trim() === '') {
			continue; // 목록 사이 빈 줄은 목록을 끊지 않는다. 다음 줄이 목록이 아닐 때 닫는다
		}
		if (/^\t/.test(line)) fail(i, '탭으로 들여쓴 줄은 읽지 않는다(칸 두 개로 들여쓴다)');
		if (item) {
			if ((item[1] ?? '').length % 2 !== 0) fail(i, '목록은 두 칸씩 들여쓴다');
			const indent = Math.floor((item[1] ?? '').length / 2);
			if (indent > open.length) fail(i, '목록이 두 단계 이상 한꺼번에 들어갔다');
			if (indent === open.length) {
				out.push('<ul><li>');
				open.push(indent);
			} else {
				closeLists(indent + 1);
				out.push('</li><li>');
			}
			out.push(il(item[2] ?? '', i));
			continue;
		}
		if (/^\s/.test(line)) fail(i, '들여쓴 글은 목록 줄만 읽는다');
		closeLists(0);
		if (heading) {
			const level = heading[1]?.length ?? 2;
			out.push(`<h${level}>${il(heading[2] ?? '', i)}</h${level}>`);
			lastHeading = plainText(heading[2] ?? '');
			lastPara = '';
		} else if (/^---+\s*$/.test(line)) {
			out.push('<hr>');
		} else if (/^\|/.test(line)) {
			const rows = [];
			const startAt = i;
			while (i < lines.length && /^\|/.test(lines[i] ?? '')) rows.push(cells(lines[i++] ?? ''));
			i -= 1;
			const sep = rows[1];
			if (!sep || !sep.every((c) => /^:?-+:?$/.test(c))) fail(i, '표의 둘째 줄은 |---| 구분줄이어야 한다');
			const [head = [], , ...body] = rows;
			const row = (/** @type {string[]} */ r, /** @type {string} */ tag) =>
				`<tr>${r.map((c) => `<${tag}>${il(c, startAt)}</${tag}>`).join('')}</tr>`;
			// 칸 수가 넷 이상이면 칸마다 읽을 폭을 지키고 옆으로 민다(wide). 그 밖은 화면 폭에 맞춘다
			// 스크롤 상자는 키보드가 닿고(tabindex) 이름이 있다(region + 그 표 위 제목)
			out.push(
				`<div class="table" tabindex="0" role="region" aria-label="${escapeHtml(tableName())}"><table${head.length >= 4 ? ' class="wide"' : ''}><thead>${row(head, 'th')}</thead><tbody>${body.map((r) => row(r, 'td')).join('')}</tbody></table></div>`
			);
		} else if (/^(>|```|<|\+\s)/.test(line) || /^\d+[.)]\s/.test(line)) {
			fail(i, `읽지 않는 모양이다: ${line.slice(0, 20)}`);
		} else {
			out.push(`<p>${il(line, i)}</p>`);
			lastPara = plainText(line);
		}
	}
	closeLists(0);
	if (effectiveDate === '') throw new Error('처리방침 원본 제목 아래에 "시행일: …" 줄이 없다');
	return { title, effectiveDate, html: out.join('') };
}

/** Vite 플러그인: `virtual:privacy-policy`를 원본에서 만든다. 원본을 고치면 개발 서버가 다시 읽는다 */
export function privacyPolicy() {
	const resolved = `\0${VIRTUAL_ID}`;
	return {
		name: 'privacy-policy',
		/** @param {string} id */
		resolveId(id) {
			return id === VIRTUAL_ID ? resolved : undefined;
		},
		/** @this {import('vite').Rollup.PluginContext} @param {string} id */
		load(id) {
			if (id !== resolved) return undefined;
			this.addWatchFile(POLICY_PATH);
			const { title, effectiveDate, html } = renderPolicy(readFileSync(POLICY_PATH, 'utf8'));
			return `export const title = ${JSON.stringify(title)};\nexport const effectiveDate = ${JSON.stringify(effectiveDate)};\nexport const html = ${JSON.stringify(html)};\n`;
		}
	};
}
