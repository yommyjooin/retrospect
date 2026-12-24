import { copyText } from '../clipboard';
import type { ShareAdapter, ShareInput, ShareResult } from '../types';

/**
 * 웹 공유(web-client.md 5절, flows 0-15 공유 결과 표): navigator.share가 있으면 그것, 없으면 주소 복사.
 * AbortError는 'cancelled'(복사하지 않음). 그 밖의 거절은 복사를 한 번 해 본다.
 */
function canShareFiles(files: readonly File[]): boolean {
	try {
		return typeof navigator.canShare === 'function' && navigator.canShare({ files: [...files] });
	} catch {
		return false;
	}
}

export function createWebShare(): ShareAdapter {
	async function share(input: ShareInput): Promise<ShareResult> {
		if (typeof navigator.share === 'function') {
			try {
				const { files, ...plain } = input;
				if (files && files.length > 0 && canShareFiles(files)) {
					// 파일과 함께면 `url` 칸을 버리는 앱이 있어 주소를 글에 넣는다(#737 Q0-737c)
					const text = input.text ? `${input.text}\n${input.url}` : input.url;
					await navigator.share({ files: [...files], text });
				} else {
					await navigator.share(plain);
				}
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
