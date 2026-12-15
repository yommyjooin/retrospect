// lib/platform 진입점. 시작할 때 한 번 고른다(web-client.md 5절).
import { createWebPlatform } from './web';
import type { Platform } from './types';

export type * from './types';
export { copyText } from './clipboard';

let current: Promise<Platform> | null = null;

/** Capacitor는 앱 웹뷰에 전역 Capacitor를 둔다. 웹 묶음은 @capacitor/core를 import하지 않는다. */
function isNative(): boolean {
	const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
	return cap?.isNativePlatform?.() === true;
}

export function getPlatform(): Promise<Platform> {
	current ??= isNative()
		? import('./app').then((m) => m.createAppPlatform())
		: Promise.resolve(createWebPlatform());
	return current;
}
