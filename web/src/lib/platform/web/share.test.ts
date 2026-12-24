// 공유 결과 표(flows 0-15, #357): AbortError만 'cancelled', 다른 거절은 복사를 한 번 해 본다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWebShare } from './share';

const input = { text: '초대', url: 'https://retro.dogu.im/i/ABCD' };
const reject = (name: string) => () => Promise.reject(new DOMException('x', name));
const resolved = () => Promise.resolve();

function stub(share: unknown, writeText: (t: string) => Promise<void>, execOk = false) {
	vi.stubGlobal('navigator', { share, clipboard: { writeText } });
	const ta = { setAttribute: vi.fn(), select: vi.fn(), remove: vi.fn(), style: {} as Record<string, string>, value: '' };
	vi.stubGlobal('document', {
		createElement: () => ta,
		body: { append: vi.fn() },
		execCommand: vi.fn(() => execOk)
	});
}

afterEach(() => vi.unstubAllGlobals());

describe('웹 공유 어댑터', () => {
	it('공유 창 없음 → 복사', async () => {
		const writeText = vi.fn(resolved);
		stub(undefined, writeText);
		expect(await createWebShare().share(input)).toBe('copied');
		expect(writeText).toHaveBeenCalledWith(input.url);
	});

	it('AbortError → cancelled, 복사하지 않는다', async () => {
		const writeText = vi.fn(resolved);
		stub(reject('AbortError'), writeText);
		expect(await createWebShare().share(input)).toBe('cancelled');
		expect(writeText).not.toHaveBeenCalled();
	});

	it('NotAllowedError → 복사를 한 번 해 본다', async () => {
		const writeText = vi.fn(resolved);
		stub(reject('NotAllowedError'), writeText);
		expect(await createWebShare().share(input)).toBe('copied');
		expect(writeText).toHaveBeenCalledTimes(1);
	});

	it('거절 뒤 복사도 안 되면 failed, 복사 대체가 되면 copied', async () => {
		stub(undefined, reject('NotAllowedError'), false);
		expect(await createWebShare().share(input)).toBe('failed');
		stub(undefined, reject('NotAllowedError'), true);
		expect(await createWebShare().share(input)).toBe('copied');
	});

	it('파일 공유 가능: files + 글(주소를 글 끝에), url 칸 없음', async () => {
		const share = vi.fn(resolved);
		stub(share, vi.fn(resolved));
		(navigator as unknown as { canShare: unknown }).canShare = () => true;
		const file = new File(['x'], 'retrospect-invite.png', { type: 'image/png' });
		expect(await createWebShare().share({ ...input, files: [file] })).toBe('shared');
		expect(share).toHaveBeenCalledWith({ files: [file], text: `${input.text}\n${input.url}` });
	});

	it('파일 공유 불가: 파일 없이 {text, url}', async () => {
		const share = vi.fn(resolved);
		stub(share, vi.fn(resolved));
		(navigator as unknown as { canShare: unknown }).canShare = () => false;
		const file = new File(['x'], 'retrospect-invite.png', { type: 'image/png' });
		await createWebShare().share({ ...input, files: [file] });
		expect(share).toHaveBeenCalledWith({ text: input.text, url: input.url });
	});
});
