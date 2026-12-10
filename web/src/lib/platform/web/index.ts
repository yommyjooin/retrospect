import type { Platform } from '../types';
import { createWebSession } from './session';
import { createWebShare } from './share';
import { createWebStorage } from './storage';
import { createWebTab } from './tab';

const reducedMotion = () =>
	typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 웹 구현(web-client.md 5절 "웹" 열). */
export function createWebPlatform(): Platform {
	return {
		info: { native: false, os: 'web' },
		session: createWebSession(),
		storage: createWebStorage(),
		tab: createWebTab(),
		share: createWebShare(),
		haptics: {
			// Android Chrome만 진동한다. iOS Safari에는 navigator.vibrate가 없다.
			// 예정: 진동 끄기 설정(11-18)은 설정 화면이 생기면 여기서 따른다.
			tick() {
				if (reducedMotion()) return;
				if (typeof navigator.vibrate === 'function') navigator.vibrate(10);
			}
		},
		deepLinks: { onOpen: () => () => {} },
		backButton: { onPress: () => () => {} },
		lifecycle: {
			onHide(listener) {
				const onVisibility = () => {
					if (document.visibilityState === 'hidden') listener();
				};
				document.addEventListener('visibilitychange', onVisibility);
				window.addEventListener('pagehide', listener);
				return () => {
					document.removeEventListener('visibilitychange', onVisibility);
					window.removeEventListener('pagehide', listener);
				};
			}
		}
	};
}
