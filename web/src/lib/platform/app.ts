import type { Platform } from './types';

/**
 * 앱(Capacitor 8) 구현 자리. 비어 있다(web-client.md 5절, 스토어 앱 예정).
 * 앱 작업이 @capacitor/* 플러그인으로 채운다. 세션은 Bearer + Keychain/Keystore(D-2, web-client-auth.md 3절).
 * index.ts가 동적 import()로 불러 웹 묶음에 플러그인 코드가 들어가지 않게 한다.
 */
export function createAppPlatform(): Promise<Platform> {
	return Promise.reject(new Error('app platform is not implemented yet'));
}
