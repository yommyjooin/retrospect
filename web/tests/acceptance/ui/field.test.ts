// Field(라벨·오류 두 글 자리, 자리표시자 없음)와 ScreenHead(제목 + 한 줄)
// web-client-ui.md 3-1, system.md 8-1·9-1·9-3, flow-01-entry.md "입력 칸 규칙".
import { flushSync } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { afterEach, describe, expect, it } from 'vitest';
import Field from '#lib/ui/Field.svelte';
import ScreenHead from '#lib/ui/ScreenHead.svelte';
import TwoFields from './TwoFields.svelte';
import { cleanupStages, contrastViolations, paperStage, smallText, smallTouchTargets, stage } from './helpers';

afterEach(cleanupStages);

const ERR = '휴대폰 번호를 다시 확인해 주세요.';

async function mountField(error = '', theme = 'theme-night') {
	const target = paperStage(theme);
	const r = await render(Field, { props: { label: '휴대폰 번호', error, value: '' }, target });
	const input = r.container.querySelector('input')!;
	return { ...r, input, target };
}

describe('Field: 라벨', () => {
	it('the label names the input (label is above, not inside)', async () => {
		const { input, container } = await mountField();
		expect(input).not.toBeNull();
		expect(input.labels?.[0]?.textContent?.trim()).toBe('휴대폰 번호');
		const label = input.labels![0]!;
		expect(label.getBoundingClientRect().bottom).toBeLessThanOrEqual(input.getBoundingClientRect().top + 0.5);
		expect(container.textContent).toContain('휴대폰 번호');
	});

	it('has no placeholder attribute', async () => {
		const { container } = await mountField();
		expect(container.querySelector('[placeholder]')).toBeNull();
	});

	it('does not accept a placeholder prop (type) and never renders one', async () => {
		const target = paperStage();
		const r = await render(Field, {
			// @ts-expect-error -- Field는 placeholder를 받지 않는다(web-client-ui.md 3-1).
			props: { label: '초대 코드', error: '', value: '', placeholder: 'XXXX-XXXX' },
			target
		});
		expect(r.container.querySelector('[placeholder]')).toBeNull();
		expect(r.container.textContent).not.toContain('XXXX-XXXX');
	});

	it('passes input attributes through (type, inputmode, autocomplete, enterkeyhint)', async () => {
		const target = paperStage();
		const r = await render(Field, {
			props: { label: '휴대폰 번호', error: '', value: '', type: 'tel', inputmode: 'numeric', autocomplete: 'tel', enterkeyhint: 'go' },
			target
		});
		const input = r.container.querySelector('input')!;
		expect(input.type).toBe('tel');
		expect(input.getAttribute('inputmode')).toBe('numeric');
		expect(input.getAttribute('autocomplete')).toBe('tel');
		expect(input.getAttribute('enterkeyhint')).toBe('go');
		expect(input.hasAttribute('maxlength')).toBe(false);
	});
});

describe('Field: 오류 자리', () => {
	it('without an error: no aria-invalid, and the error place under the input is empty', async () => {
		const { input, container } = await mountField('');
		expect(input.getAttribute('aria-invalid')).not.toBe('true');
		const alerts = [...container.querySelectorAll('[role=alert]')];
		expect(alerts.every((a) => (a.textContent ?? '').trim() === '')).toBe(true);
	});

	it('with an error: aria-invalid true, role=alert text, linked by aria-describedby', async () => {
		const { input, container } = await mountField(ERR);
		expect(input.getAttribute('aria-invalid')).toBe('true');
		const alert = [...container.querySelectorAll('[role=alert]')].find((a) => a.textContent?.includes(ERR));
		expect(alert).toBeDefined();
		const ids = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
		const described = ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
		expect(described).toContain(ERR);
	});

	it('the error is shown below the input', async () => {
		const { input, container } = await mountField(ERR);
		const alert = [...container.querySelectorAll<HTMLElement>('[role=alert]')].find((a) => a.textContent?.includes(ERR))!;
		expect(alert.getBoundingClientRect().top).toBeGreaterThanOrEqual(input.getBoundingClientRect().bottom - 0.5);
	});

	it('an error that appears later is announced and the input becomes invalid', async () => {
		const r = await mountField('');
		await r.rerender({ error: ERR });
		flushSync();
		expect(r.input.getAttribute('aria-invalid')).toBe('true');
		expect(r.container.querySelector('[role=alert]')?.textContent).toContain(ERR);
	});

	it('clearing the error removes aria-invalid and the text', async () => {
		const r = await mountField(ERR);
		await r.rerender({ error: '' });
		flushSync();
		expect(r.input.getAttribute('aria-invalid')).not.toBe('true');
		expect(r.container.textContent).not.toContain(ERR);
	});

	it('two fields on one screen get different ids (describedby does not cross)', async () => {
		const target = paperStage();
		const r = await render(TwoFields, { target });
		const [ia, ib] = [...r.container.querySelectorAll('input')];
		expect(ia!.id).not.toBe(ib!.id);
		const text = (i: HTMLInputElement) =>
			(i.getAttribute('aria-describedby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
		expect(text(ia!)).toContain('가 오류');
		expect(text(ia!)).not.toContain('나 오류');
		expect(text(ib!)).toContain('나 오류');
	});
});

/** Field 한 덩어리(무대 바로 아래에서 칸을 담은 요소)의 높이 */
function fieldHeight(target: HTMLElement): number {
	const input = target.querySelector('input')!;
	const root = [...target.children].find((c) => c.contains(input)) as HTMLElement;
	return root.getBoundingClientRect().height;
}

// #553: 기본(reserveError 생략)은 오류가 없을 때도 오류 자리를 비워 둔다(InlineNote "text가 비면 글자 줄 하나만큼 자리",
// system.md 9-4). reserveError={false}만 자리를 비우지 않는다(닉네임 칸, #542).
describe('Field: 오류 자리 예약(기본)', () => {
	it('by_default_the_error_place_is_kept_while_there_is_no_error', async () => {
		const kept = paperStage();
		await render(Field, { props: { label: '휴대폰 번호', value: '' }, target: kept });
		const notKept = paperStage();
		await render(Field, { props: { label: '휴대폰 번호', value: '', reserveError: false }, target: notKept });
		// 예약한 자리는 오류 글 한 줄(13px 이상)만큼이다
		expect(fieldHeight(kept) - fieldHeight(notKept)).toBeGreaterThanOrEqual(13);
	});

	it('by_default_an_error_appearing_does_not_push_what_is_below', async () => {
		const target = paperStage();
		const r = await render(Field, { props: { label: '휴대폰 번호', value: '' }, target });
		const before = fieldHeight(target);
		await r.rerender({ error: ERR });
		flushSync();
		expect(r.container.querySelector('[role=alert]')?.textContent).toContain(ERR);
		expect(Math.abs(fieldHeight(target) - before)).toBeLessThanOrEqual(0.5);
	});

	it('with_reserve_error_false_an_error_appearing_pushes_what_is_below', async () => {
		const target = paperStage();
		const r = await render(Field, { props: { label: '휴대폰 번호', value: '', reserveError: false }, target });
		const before = fieldHeight(target);
		await r.rerender({ error: ERR });
		flushSync();
		expect(fieldHeight(target) - before).toBeGreaterThanOrEqual(13);
	});
});

describe('Field: 크기와 대비(rules 1-3)', () => {
	it('input is at least 48px tall and its text at least 16px; other text at least 13px', async () => {
		const { container, input } = await mountField(ERR);
		expect(input.getBoundingClientRect().height).toBeGreaterThanOrEqual(47.5);
		expect(smallTouchTargets(container)).toEqual([]);
		expect(smallText(container)).toEqual([]);
	});

	it.each([['night', 'theme-night'], ['fir', 'theme-fir']])('passes AA contrast with an error on paper (%s)', async (_id, theme) => {
		const { target } = await mountField(ERR, theme);
		expect(await contrastViolations(target)).toEqual([]);
	});
});

describe('ScreenHead: 제목과 한 줄(9-1)', () => {
	it('renders the title as the page heading and the one line under it', async () => {
		const target = stage();
		const r = await render(ScreenHead, {
			props: { title: '휴대폰 번호를 알려 주세요', line: '번호는 암호화해 저장하고, 다른 사람에게는 닉네임만 보여요.' },
			target
		});
		const h = r.container.querySelector('h1');
		expect(h?.textContent?.trim()).toBe('휴대폰 번호를 알려 주세요');
		expect(r.container.textContent).toContain('번호는 암호화해 저장하고');
	});

	it('without a line, only the title is shown', async () => {
		const target = stage();
		const r = await render(ScreenHead, { props: { title: '코드로 들어가기' }, target });
		expect((r.container.textContent ?? '').trim()).toBe('코드로 들어가기');
	});

	it('title uses the screen title size (26px) and the line 16px', async () => {
		const target = stage();
		const r = await render(ScreenHead, { props: { title: '문자로 온 6자리를 적어 주세요', line: '010-****-5678로 보냈어요' }, target });
		const h = r.container.querySelector('h1')!;
		expect(getComputedStyle(h).fontSize).toBe('26px');
		const lineEl = [...r.container.querySelectorAll<HTMLElement>('*')].find(
			(e) => e !== h && !h.contains(e) && e.textContent?.trim() === '010-****-5678로 보냈어요'
		);
		expect(lineEl).toBeDefined();
		expect(getComputedStyle(lineEl!).fontSize).toBe('16px');
	});

	it.each([['night', 'theme-night'], ['fir', 'theme-fir']])('passes AA contrast on the theme surface (%s)', async (_id, theme) => {
		const target = stage(`${theme} surface-theme`);
		target.style.background = 'var(--bg)';
		await render(ScreenHead, { props: { title: '코드로 들어가기', line: '받은 초대 코드를 적어 주세요' }, target });
		expect(await contrastViolations(target)).toEqual([]);
	});
});
