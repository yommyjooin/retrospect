// 원칙 검사 틀(web-client-rules.md 1-3). design/tools/check.py와 같은 기준이다.
// 화면이 생기면 각 화면 테스트가 이 함수들을 부른다.
import type { Page } from '@playwright/test';

/** 보이는 누르는 것 중 48×48px보다 작은 것. 예외 목록은 비어 있다. */
export function findSmallTouchTargets(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const sel =
			'button, a[href], input, textarea, select, [role=button], [role=tab], [tabindex="0"]';
		const out: string[] = [];
		for (const el of document.querySelectorAll<HTMLElement>(sel)) {
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			if (!r.width || cs.visibility === 'hidden' || el.closest('[aria-hidden=true]')) continue;
			if (r.width < 47.5 || r.height < 47.5) {
				const name = (el.innerText || el.getAttribute('aria-label') || el.tagName).trim();
				out.push(`${name.slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`);
			}
		}
		return out;
	});
}

/** 보이는 글 중 13px보다 작은 것, 16px보다 작은 입력칸. */
export function findSmallText(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const out: string[] = [];
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			const text = n.textContent?.trim() ?? '';
			const el = n.parentElement;
			if (!text || !el || el.closest('svg,[aria-hidden=true]')) continue;
			const cs = getComputedStyle(el);
			if (cs.visibility === 'hidden' || cs.display === 'none') continue;
			const fs = parseFloat(cs.fontSize);
			if (fs < 12.5) out.push(`${text.slice(0, 15)} ${fs}px`);
		}
		for (const el of document.querySelectorAll<HTMLElement>('input, textarea, select')) {
			const fs = parseFloat(getComputedStyle(el).fontSize);
			if (fs < 15.5) out.push(`<${el.tagName.toLowerCase()}> ${fs}px`);
		}
		return out;
	});
}

/** 기기 저장소에 토큰·번호 모양이 없는지(web-client-rules.md 1-2). 걸린 키 이름을 돌려준다. */
export function findSecretsInStorage(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const bad = /(01[016789]-?\d{3,4}-?\d{4})|(bearer\s+\S+)|("token"\s*:)|("phone"\s*:)/i;
		const out: string[] = [];
		for (const store of [localStorage, sessionStorage]) {
			for (let i = 0; i < store.length; i += 1) {
				const k = store.key(i);
				if (k === null) continue;
				if (/token|session|phone/i.test(k) || bad.test(store.getItem(k) ?? '')) out.push(k);
			}
		}
		return out;
	});
}
