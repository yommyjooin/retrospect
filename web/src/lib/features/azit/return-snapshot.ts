// 남의 아지트 시즌 안 화면이 마당 길을 누르며 남긴 화면 그대로(#544).
// 마당 ←·브라우저 뒤로로 돌아오면 이걸로 먼저 그리고 서버에서 다시 받는다. 안 그리면 다시 받는 동안 화면이 비어 보던 스크롤 자리를 잃는다.
// 한 번 쓰면 비운다. 남긴 사람과 지금 로그인한 사람이 다르면 쓰지 않는다. 문서를 다시 불러오면 없다(모듈 값).
import type { CommentItemWire } from '#lib/api/index.js';
import type { OwnerAnswer } from './model';

export type ReturnSnapshot = {
	key: string;
	viewer: string | null;
	/** 띠의 시즌 이름·공개일 */
	season: { title: string; revealAt: string } | null;
	answers: OwnerAnswer[];
	comments: Map<string, CommentItemWire[]>;
	/** 누른 때의 스크롤 자리 */
	scrollY: number;
};

let kept: ReturnSnapshot | null = null;

/** 로그아웃·계정이 바뀐 로그인 때 남긴 화면을 비운다 */
export function dropSnapshot(): void {
	kept = null;
}

export function keepSnapshot(snapshot: ReturnSnapshot): void {
	kept = snapshot;
}

/** 이 화면(key)과 이 사람(viewer)의 것이면 꺼낸다. 어느 쪽이든 꺼낸 뒤에는 비운다 */
export function takeSnapshot(key: string, viewer: string | null): ReturnSnapshot | null {
	const found = kept;
	kept = null;
	return found !== null && found.key === key && found.viewer === viewer ? found : null;
}
