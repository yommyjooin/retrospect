// 세션 세대 읽기(web-client-auth.md 2-2 15). `features/auth`가 앱 시작 때 자기 `sessionEpoch`를 건다(api는 features를 import하지 않는다).
// `send`는 요청을 보내기 전에 값을 잡았다가, 401이 오면 값이 바뀌었는지(그 사이 새 세션) 본다.
let read: () => number = () => 0;

export function setSessionEpochReader(fn: () => number): void {
	read = fn;
}

export const currentSessionEpoch = (): number => read();
