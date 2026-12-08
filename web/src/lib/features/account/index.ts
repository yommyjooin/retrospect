// features/account: 다른 기능과 routes가 쓰는 이름만 여기서 내보낸다(web-client.md 2-1).
export {
	deleteWithKakao,
	finishKakaoDelete,
	linkedLoginLabel,
	setDeleteHandoff,
	takeDeleteHandoff
} from './kakaoDelete';
export type { KakaoDeleteOutcome, KakaoDeleteResult } from './kakaoDelete';
export { default as KakaoDeleteConfirm } from './KakaoDeleteConfirm.svelte';
export { messages as accountMessages } from './messages';
