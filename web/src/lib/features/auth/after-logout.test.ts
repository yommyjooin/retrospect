// 요청의 401 뒤 어디로 갈지(web-client-auth.md 2-2 13·15): 응답이 온 때 떠 있는 화면이 정한다.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ goto: vi.fn(), page: { url: new URL('http://localhost/') } }));
vi.mock('$app/navigation', () => ({ goto: m.goto }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/state', () => ({ page: m.page }));

import { followRequestLogout, leavingForFirstAddress, setYardLogout } from './after-logout';

const at = (path: string) => (m.page.url = new URL(`http://localhost${path}`));

beforeEach(() => {
	m.goto.mockReset();
	m.goto.mockResolvedValue(undefined);
});

describe('followRequestLogout', () => {
	it.each(['/diary', '/diary/s1', '/seasons', '/seasons/new', '/more', '/more/delete', '/azit', '/azit/n/c', '/i/c/manage'])(
		'%s: 웹 첫 주소로 replace',
		async (path) => {
			at(path);
			followRequestLogout();
			expect(m.goto).toHaveBeenCalledExactlyOnceWith('/', { replaceState: true });
			await Promise.resolve();
			await Promise.resolve();
			expect(leavingForFirstAddress()).toBe(false);
		}
	);

	it.each(['/', '/privacy', '/i/c'])('%s: 마당 규칙이 걸려 있지 않으면 그대로', (path) => {
		at(path);
		followRequestLogout();
		expect(m.goto).not.toHaveBeenCalled();
	});

	it('마당이 처리하면 옮기지 않고, 마당이 사라지면 그 규칙도 사라진다', () => {
		at('/i/c');
		const take = vi.fn(() => true);
		const off = setYardLogout(take);
		followRequestLogout();
		expect(take).toHaveBeenCalledOnce();
		expect(m.goto).not.toHaveBeenCalled();
		off();
		at('/diary');
		followRequestLogout();
		expect(take).toHaveBeenCalledOnce();
		expect(m.goto).toHaveBeenCalledOnce();
	});

	it('마당이 첫 주소를 고르면 한 번만 간다', () => {
		at('/i/c');
		m.goto.mockReturnValue(new Promise(() => {}));
		const off = setYardLogout(() => false);
		followRequestLogout();
		followRequestLogout();
		expect(m.goto).toHaveBeenCalledOnce();
		expect(leavingForFirstAddress()).toBe(true);
		off();
	});
});
