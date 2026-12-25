// 웹 첫 주소의 로그인 토스트(flows 1-C, Q4-3 "그냥 로그인"). 화면을 옮긴 뒤 토스트(ui/notice)로 띄운다.
import { untrack } from 'svelte';
import { showNotice } from '#lib/ui/notice/notice.svelte.js';
import { messages } from './messages';

/** 로그인 토스트 글. 새 문서로 가는 길이 맡길 때 쓴다. */
export const loginNoticeText = messages.loggedIn;

/** 웹 첫 주소에서 로그인을 마쳤다: 토스트 "로그인했어요" 하나. $effect 안에서 불러도 되게 읽기를 구독하지 않는다(key += 1이 읽고 쓴다) */
export function showLoginNotice(): void {
	untrack(() => showNotice(messages.loggedIn));
}
