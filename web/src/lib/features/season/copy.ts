// 글 복사는 lib/platform/clipboard.ts 한 곳에 있다(공유 어댑터와 같은 함수, #357). 초대 시트가 쓰는 이름만 다시 내보낸다.
export { copyText } from '#lib/platform/index.js';
