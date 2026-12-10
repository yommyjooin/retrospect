// 흐름 01-B 코드 입구를 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름·명세의 입력 속성과 화면에 보이는 글자만 쓴다
// (README "구현이 맞춰야 할 공개 이름"). data-testid·클래스 이름은 쓰지 않는다.
import { expect, type Page } from '@playwright/test';

/** 정한 문구(flow-01-entry.md "문구" 16, 12-06 9차) */
export const WRONG_CODE = '초대 코드를 다시 확인해 주세요.';

/** 실제 입력 하나(라벨 "초대 코드", flows 1-B "스크린리더") */
export const codeField = (p: Page) => p.getByLabel('초대 코드', { exact: true });
/** 주 버튼 "들어가기" */
export const enterButton = (p: Page) => p.getByRole('button', { name: '들어가기', exact: true });
/** 링크 오류 화면(1-4)의 주 버튼 "코드로 들어가기"(버튼이나 링크) */
export const enterByCode = (p: Page) =>
	p
		.getByRole('button', { name: '코드로 들어가기', exact: true })
		.or(p.getByRole('link', { name: '코드로 들어가기', exact: true }));
/** 마당의 트리 버튼(흐름 01과 같은 이름) */
export const tree = (p: Page) => p.getByRole('button', { name: '트리: 질문 보기' });
/** 마당을 본 뒤 끊김 토스트의 "다시 시도" 버튼(flows 1-A "토스트 + '다시 시도'". 문구는 미정이라 "다시 시도"로 시작하는 이름) */
export const retryButton = (p: Page) =>
	p.getByRole('button', { name: /^다시 시도/ }).or(p.getByRole('link', { name: /^다시 시도/ }));

/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
/** 글이 정확히 이것인 role=alert(칸 아래 오류) */
export const alertExactly = (p: Page, text: string) => p.getByRole('alert').filter({ hasText: exactly(text) });

/**
 * 첫 주소(로그인 전)를 열고 보조 링크 "코드로 들어가기"를 눌러 코드 칸이 보일 때까지.
 * 로그인 전 `/`는 웹 첫 주소 화면이고 코드 칸은 링크를 누른 뒤 같은 `/`에 열린다(flows 1-C 화면 순서 6, #211).
 */
export async function openFirstAddress(page: Page): Promise<void> {
	await page.goto('/');
	await enterByCode(page).click();
	await expect(codeField(page)).toBeVisible();
	expect(pathOf(page)).toBe('/');
}

/** 지금 주소의 경로 */
export const pathOf = (page: Page) => new URL(page.url()).pathname;

/** 고정 "-"로 쓸 수 있는 글자(하이픈, 하이픈 비슷한 대시) */
const DASHES = ['-', '‐', '‑', '–', '—', '−'];

/**
 * 코드 칸 묶음에 보이는 글자를 왼쪽부터 차례로 모은다. 칸에 든 글자와 고정 "-"는 화면에 보이는 글자(DOM 글)여야 한다
 * (flows 1-B "보이는 모양", flow-01-entry.md 7-1·7-3: 여덟 칸에 `7K3M` `-` `Q9TD`).
 * 찾는 법: 보이는 "-" 한 글자 요소를 찾고, 그와 같은 가로 띠(세로 가운데가 "-" 높이의 두 배 안)에 있는 한 글자짜리 요소를 모은다.
 * 고정 "-"는 "-"로 돌려준다. "-"가 없으면 null.
 */
export async function codeCells(page: Page): Promise<string | null> {
	return page.evaluate((dashes) => {
		type Leaf = { text: string; x: number; cy: number; h: number };
		const leaves: Leaf[] = [];
		for (const el of Array.from(document.body.querySelectorAll('*'))) {
			if (el.children.length > 0) continue;
			if (el.closest('input, textarea, script, style, button, a')) continue;
			const text = (el.textContent ?? '').trim();
			if ([...text].length !== 1) continue;
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
			leaves.push({
				text,
				x: r.left + r.width / 2,
				cy: r.top + r.height / 2,
				h: r.height
			});
		}
		const dash = leaves.find((l) => dashes.includes(l.text));
		if (!dash) return null;
		const band = leaves.filter((l) => Math.abs(l.cy - dash.cy) <= dash.h * 2);
		band.sort((a, b) => a.x - b.x);
		return band.map((l) => (dashes.includes(l.text) ? '-' : l.text)).join('');
	}, DASHES);
}

/** 클립보드에 글을 넣고 칸에 붙여넣는다(실제 붙여넣기 단축키) */
export async function pasteInto(page: Page, text: string): Promise<void> {
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.evaluate((t) => navigator.clipboard.writeText(t), text);
	await codeField(page).focus();
	await page.keyboard.press('ControlOrMeta+V');
}

/** 실제 입력의 접근 가능한 설명(aria-describedby 등) */
export async function descriptionOf(page: Page): Promise<string> {
	return codeField(page).evaluate((el) => {
		const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
		return ids
			.map((id) => document.getElementById(id)?.textContent ?? '')
			.join(' ')
			.replace(/\s+/g, ' ')
			.trim();
	});
}

export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

/** 계약 normalize_invite_code와 같은 글자 규칙(대문자, "-"·공백·기호 버림, O→0, I·L→1)을 칸 규칙으로 쓴 기대값: 8글자까지 */
export function expectedValue(raw: string): string {
	return raw
		.toUpperCase()
		.replace(/[^0-9A-Z]/g, '')
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1')
		.slice(0, 8);
}

/** 칸 값에서 보일 칸 모양: 앞 4글자 + "-" + 뒤 4글자(빈 칸은 글자가 없다) */
export function expectedCells(value: string): string {
	return `${value.slice(0, 4)}-${value.slice(4)}`;
}
