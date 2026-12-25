// 처리방침 화면과 링크(#120)의 손잡이. 명세: docs/design/flows/privacy-120.md
//
// 셀렉터 약속(구현이 맞춘다. data-testid·클래스 이름은 쓰지 않는다)
// - 본문은 `main` 안에 있다. 제목은 h1–h6, 목록은 li, 표는 table·th·td다.
// - 화면 이름: heading. 이름이 "개인정보 처리방침"으로 끝난다(머리와 본문에 하나씩 있어도 된다).
// - 시행일 줄: 한 요소의 글 전체가 "시행일 2026년 1월 2일" 모양이다(쌍점 없음). 화면 이름 바로 다음이다.
// - 머리 ←: 이름이 정확히 "뒤로"인 button이나 link. 화면 위 56px 안이다.
// - 링크(세 자리): `a`, 이름이 정확히 "개인정보 처리방침"(더보기 줄은 끝에 "›"가 붙어도 된다), 주소 `/privacy`.
//   시트의 링크는 읽어 주는 이름이 정확히 "개인정보 처리방침, 새 탭에서 열려요"고, 보이는 글은 "개인정보 처리방침"이다(docs/content/privacy-120-copy.md).
//   웹 첫 주소와 더보기는 같은 탭(target 없음), 로그인 시트 4-1은 새 탭(target="_blank", rel에 noreferrer 없음).
// - 14세 줄: "만 14세"가 든 글 한 줄. 문구 후보 둘이 모두 맞는다.
// - 로그인 시트는 role="dialog"다.
//
// 본문 문장은 여기에 적지 않는다. 원본 docs/legal/privacy-policy.md를 읽어서 견준다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { API_ORIGIN, installApi, type FakeApi, type FakeApiOptions } from '../flow-01c/fake-api';

export const PRIVACY = '/privacy';
export const NAME = '개인정보 처리방침';
export const DOCUMENT_TITLE = '개인정보 처리방침 · Retrospect';
/** 서울 2026-12-27 10:00. 진짜 시계에 기대지 않는다 */
export const NOW = new Date('2026-12-27T10:00:00+09:00');

export const pathOf = (p: Page) => new URL(p.url()).pathname;

// --- 화면 ---
export const main = (p: Page) => p.getByRole('main');
const TITLE_RE = /(^|\s)개인정보 처리방침$/;
export const screenTitle = (p: Page) => p.getByRole('heading', { name: TITLE_RE });
// 원본의 날짜는 게시 PR이 채울 때까지 "00일"이다. 여기서는 받고, page.e2e.ts의 시험 하나만 그것을 막는다
const DATE = String.raw`(20\d\d)년 (1[0-2]|[1-9])월 (3[01]|[12]\d|[1-9]|00)일`;
export const dateLine = (p: Page) => main(p).getByText(new RegExp(String.raw`^\s*시행일 ${DATE}\s*$`));
export const back = (p: Page) =>
	p.getByRole('button', { name: '뒤로', exact: true }).or(p.getByRole('link', { name: '뒤로', exact: true }));
export const tabBarItems = (p: Page) =>
	p
		.getByRole('link', { name: /^(시즌|다이어리|아지트|더보기)$/ })
		.or(p.getByRole('tab', { name: /^(시즌|다이어리|아지트|더보기)$/ }));

/** "2026년 12월 5일" → 20261205. 견주기용. 날짜가 없으면 null */
export function dayNumber(text: string): number | null {
	const m = new RegExp(DATE).exec(text);
	return m ? Number(m[1]) * 10_000 + Number(m[2]) * 100 + Number(m[3]) : null;
}

/** 처리방침 화면이 다 그려졌다: 화면 이름, 시행일, 본문의 마지막 절 */
export async function expectPolicy(p: Page): Promise<void> {
	await expect(screenTitle(p).first()).toBeVisible();
	await expect(dateLine(p).first()).toBeVisible();
	const last = policySource().headings.at(-1)?.text ?? '';
	await expect(main(p).getByRole('heading', { name: last, exact: true })).toBeAttached();
	expect(pathOf(p)).toBe(PRIVACY);
}

export const bodyText = async (p: Page) => squeeze((await main(p).textContent()) ?? '');

/** 빈칸을 모두 뺀다(줄바꿈과 요소 사이 빈칸은 견주지 않는다) */
export const squeeze = (s: string) => s.replace(/\s+/g, '');

// --- 링크와 14세 줄 ---
export const privacyLink = (scope: Page | Locator) => scope.getByRole('link', { name: /^개인정보 처리방침(\s*›)?$/ });
/** 로그인 시트 4-1의 링크. 새 탭으로 열리는 자리만 이름이 다르다 */
export const sheetPrivacyLink = (scope: Page | Locator) =>
	scope.getByRole('link', { name: '개인정보 처리방침, 새 탭에서 열려요', exact: true });
export const ageLine = (scope: Page | Locator) => scope.getByText(/만 14세/);
/** 동의 칸으로 볼 수 있는 것 */
export const consentControls = (p: Page) =>
	p.getByRole('checkbox').or(p.getByRole('switch')).or(p.getByRole('radio')).or(p.locator('input[type="checkbox"]'));

/** 요소의 가운데에서 위아래로 잇달아 누를 수 있는 높이(px). 가상 요소로 넓힌 영역도 센다 */
export async function pressHeight(l: Locator): Promise<number> {
	await l.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	return l.evaluate((el) => {
		const r = el.getBoundingClientRect();
		const x = r.left + r.width / 2;
		const y = r.top + r.height / 2;
		const hits = (at: number) => {
			const hit = document.elementFromPoint(x, at);
			return hit !== null && (hit === el || el.contains(hit));
		};
		if (!hits(y)) return 0;
		let up = 0;
		let down = 0;
		while (up < 60 && hits(y - up - 0.5)) up += 0.5;
		while (down < 60 && hits(y + down + 0.5)) down += 0.5;
		return up + down;
	});
}

/** 링크나 그 안의 글에 밑줄이 있다 */
export const underlined = (l: Locator) =>
	l.evaluate((el) =>
		[el, ...Array.from(el.querySelectorAll('*'))].some((x) => getComputedStyle(x).textDecorationLine.includes('underline'))
	);

export async function box(l: Locator) {
	const b = await l.boundingBox();
	if (!b) throw new Error(`상자가 없다: ${l.toString()}`);
	return { top: b.y, bottom: b.y + b.height };
}

// --- 준비 ---

/** 가짜 API(탭이 모두 나눠 씀)와 정한 시계 */
export async function install(context: BrowserContext, page: Page, o: FakeApiOptions = {}): Promise<FakeApi> {
	await context.clock.setSystemTime(NOW);
	return installApi(page, o);
}

/** 이제부터 모든 API 요청이 끊긴다 */
export const cutApi = (c: BrowserContext) => c.route(`${API_ORIGIN}/**`, (r) => r.abort('internetdisconnected'));
/** 이제부터 어떤 API 요청에도 답이 없다 */
export const freezeApi = (c: BrowserContext) => c.route(`${API_ORIGIN}/**`, () => undefined);

/** 이 탭의 주 문서가 옮겨 간 경로(화면 안 이동 포함) */
export function trackPaths(p: Page): string[] {
	const paths: string[] = [];
	p.on('framenavigated', (f) => {
		if (f === p.mainFrame()) paths.push(new URL(f.url()).pathname);
	});
	return paths;
}

/** 그리기 차례를 n번 기다린다. 시간 기다림이 아니다 */
export const frames = (p: Page, n: number) =>
	p.evaluate(async (count) => {
		for (let i = 0; i < count; i += 1) await new Promise((r) => requestAnimationFrame(r));
	}, n);

// --- 원본 ---

export interface PolicySource {
	/** `##`부터의 절 제목 */
	headings: { level: number; text: string }[];
	listItems: string[];
	paragraphs: string[];
	/** 표마다 줄, 줄마다 칸 */
	tables: string[][][];
}

const plain = (s: string) =>
	s
		.replace(/〔[^〕]*〕/g, '')
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
		.replace(/<((?:https?|mailto):[^>]+)>/g, '$1')
		.replace(/<br\s*\/?>/g, ' ')
		.replace(/\*\*|`/g, '')
		.replace(/\\([\\`*_[\]()|~-])/g, '$1')
		.trim();

/** 게시할 부분: 첫 `# ` 제목 다음부터 "본문 끝" 표시 줄 앞까지. 맨 위 시행일 줄은 따로 보므로 뺀다(dateLine) */
export function parsePolicy(raw: string): PolicySource {
	const body = /^# .*\n([\s\S]*?)^<!-- 본문 끝 -->\s*$/m.exec(raw)?.[1];
	if (body === undefined) throw new Error('처리방침 원본에서 본문의 처음이나 끝을 찾지 못했다');
	const out: PolicySource = { headings: [], listItems: [], paragraphs: [], tables: [] };
	let inTable = false;
	for (const line of body.split('\n')) {
		const row = /^\s*\|(.*)\|\s*$/.exec(line);
		if (row) {
			if (!inTable) out.tables.push([]);
			inTable = true;
			const cells = (row[1] ?? '').split(/(?<!\\)\|/).map((c) => c.trim());
			if (!cells.every((c) => /^:?-+:?$/.test(c))) out.tables.at(-1)?.push(cells.map(plain));
			continue;
		}
		inTable = false;
		const heading = /^(#{2,6})\s+(.*)$/.exec(line);
		const item = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
		if (heading) out.headings.push({ level: heading[1]?.length ?? 0, text: plain(heading[2] ?? '') });
		else if (/^(>|\s*$|-{3,}\s*$|시행일:)/.test(line)) continue;
		else if (item) out.listItems.push(plain(item[1] ?? ''));
		else out.paragraphs.push(plain(line));
	}
	return out;
}

export function policySource(): PolicySource {
	const path = join(import.meta.dirname, '..', '..', '..', '..', 'docs', 'legal', 'privacy-policy.md');
	const s = parsePolicy(readFileSync(path, 'utf8'));
	// 원본을 잘못 읽어 빈 것끼리 견주는 일을 막는다
	if (s.headings.length < 10 || s.tables.length < 2) throw new Error('처리방침 원본을 읽지 못했다');
	return s;
}

/** 아직 정하지 않은 자리표시가 든 글. 화면에는 없어야 하고(page.e2e.ts), 원본에 남은 동안은 견주지 않는다 */
export const isOpen = (s: string) => s.includes('[대표 확인');
