import { copyText } from '../clipboard';
import type { ShareAdapter, ShareInput, ShareResult } from '../types';

/**
 * 웹 공유(web-client.md 5절, flows 0-15 공유 결과 표): navigator.share가 있으면 그것, 없으면 주소 복사.
 * AbortError는 'cancelled'(복사하지 않음). 그 밖의 거절은 복사를 한 번 해 본다.
 */
export function createWebShare(): ShareAdapter {
	async function share(input: ShareInput): Promise<ShareResult> {
		if (typeof navigator.share === 'function') {
			try {
				await navigator.share(input);
				return 'shared';
			} catch (e) {
				if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
			}
		}
		return (await copyText(input.url)) ? 'copied' : 'failed';
	}

	async function saveImage(image: Blob, name: string): Promise<ShareResult | 'downloaded'> {
		const file = new File([image], name, { type: image.type });
		if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
			try {
				await navigator.share({ files: [file] });
				return 'shared';
			} catch (e) {
				return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed';
			}
		}
		const url = URL.createObjectURL(image);
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		a.click();
		URL.revokeObjectURL(url);
		return 'downloaded';
	}

	return { share, saveImage };
}
