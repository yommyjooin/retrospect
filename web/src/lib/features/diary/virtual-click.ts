/*
 * 누름 없는 click(키보드 Enter·Space, 화면 읽기의 가상 커서, element.click())을 가르는 함수.
 * 원문: React Aria `isVirtualClick` — adobe/react-spectrum `packages/react-aria/src/utils/isVirtualEvent.ts`
 * (main, 마지막 변경 커밋 052ac7bc, 2026-06-25에 가져옴), `isAndroid`는 같은 폴더 `platform.ts`.
 * Copyright 2022 Adobe. Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0).
 * 원문의 갈래와 순서를 그대로 옮겼고 타입 이름만 이 앱에 맞췄다. 원문 안내는 아래 주석에 옮겨 둔다.
 *
 * Keyboards, Assistive Technologies, and element.click() all produce a "virtual" click event.
 * Every browser except IE 11 only sets a zero value of "detail" for click events that are "virtual".
 */

function testUserAgent(re: RegExp): boolean {
	if (typeof window === 'undefined' || window.navigator == null) return false;
	const brands = (window.navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } })
		.userAgentData?.brands;
	return (
		(Array.isArray(brands) && brands.some((b) => re.test(b.brand))) ||
		re.test(window.navigator.userAgent)
	);
}

export const isAndroid = (): boolean => testUserAgent(/Android/i);

export function isVirtualClick(event: MouseEvent | PointerEvent): boolean {
	// JAWS/NVDA with Firefox.
	if ((event as PointerEvent).pointerType === '' && event.isTrusted) {
		return true;
	}

	// Android TalkBack's detail value varies depending on the event listener providing the event so we have specific logic here instead.
	// If pointerType is defined, event is from a click listener. For events from mousedown listener, detail === 0 is a sufficient check
	// to detect TalkBack virtual clicks.
	if (isAndroid() && (event as PointerEvent).pointerType) {
		return event.type === 'click' && event.buttons === 1;
	}

	return event.detail === 0 && !(event as PointerEvent).pointerType;
}
