// 마당에 들어온 곳(#544, flows 11 "마당 ← (12-17 #544)"). 다이어리 시즌 안 화면이나 남의 아지트 시즌 안 화면의 "마당 보기"로 연 마당만 들어온 곳이 있다.
// 아는 방법은 1-B 코드 화면과 같다: 길을 누를 때 기록 상태(`yardFrom`)를 넣어 보내고, 마당이 그 기록으로 안다.
// 마당 안 시트는 기록을 더 쌓으므로, ←가 한 번에 들어온 곳으로 돌아가려고 그 기록의 자리(몇 번째 기록인가)만 이 파일이 기억한다.
// 새로 고침·주소로 바로 엶·링크·시즌 탭 등은 기억이 비어 있어 지금 규칙(시즌 탭)이다.
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { messages } from './messages';

export type YardFrom = { kind: 'diary' } | { kind: 'azit'; nickname: string };

type Entry = { code: string; from: YardFrom; base: number };

/** 지금 마당의 들어온 곳. 문서를 다시 불러오면 비어 있다(모듈 값) */
let entry: Entry | null = null;

/** 지금 기록이 몇 번째인가. 브라우저 기록에 SvelteKit이 적어 둔 값이다. 못 읽으면 null(그러면 들어온 곳을 모르는 것으로 둔다) */
export function historyIndex(state: unknown = typeof history === 'undefined' ? null : history.state): number | null {
	const meta = (state as Record<string, { historyIndex?: unknown } | undefined> | null)?.['sveltekit:metadata'];
	return typeof meta?.historyIndex === 'number' ? meta.historyIndex : null;
}

/** 시즌 안 화면의 "마당 보기": 들어온 곳을 기록 상태에 넣어 마당으로 간다 */
export function openYardFrom(code: string, from: YardFrom): Promise<void> {
	return goto(resolve('/i/[code]', { code }), { state: { yardFrom: from } });
}

/** 마당 길 링크의 click: 보통 누름만 받아 `openYardFrom`으로 보낸다(새 탭·수정키는 브라우저에 맡긴다) */
export function yardLinkClick(e: MouseEvent, code: string, from: YardFrom): void {
	if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
	e.preventDefault();
	void openYardFrom(code, from);
}

/**
 * 마당이 화면 이동 뒤 부른다. `type`은 SvelteKit afterNavigate의 값.
 * 앱 안 이동(goto)이나 기록 되돌림(popstate)으로 들어온 기록이 `yardFrom`을 갖고 있으면 그 자리를 기억한다.
 * 그 밖의 새 이동(링크 등)과 문서 불러오기(enter)는 비운다. popstate인데 상태가 없으면(마당 안 시트 기록) 그대로 둔다.
 */
export function noteYardNavigation(
	type: string | null,
	code: string,
	yardFrom: YardFrom | undefined,
	shallow = false
): void {
	// 마당 안 시트·내 답 읽기·고치기는 shallow 이동(`goto(..., { shallow: true })`, pushState)이다. 마당이 바뀐 것이 아니고
	// 그 기록에는 yardFrom이 없을 수 있다(SvelteKit 3.5 `Navigation.shallow`). 들어온 곳은 그대로 둔다
	if (shallow) return;
	if (type === 'enter') {
		entry = null;
		return;
	}
	if (yardFrom !== undefined) {
		const base = historyIndex();
		entry = base === null ? null : { code, from: yardFrom, base };
		return;
	}
	if (type !== 'popstate') entry = null;
}

/** 로그아웃·계정이 바뀐 로그인 때 들어온 곳을 비운다 */
export function resetYardEntry(): void {
	entry = null;
}

/** 이 마당의 들어온 곳. 없으면 null */
export function yardOrigin(code: string): YardFrom | null {
	return entry !== null && entry.code === code ? entry.from : null;
}

/** ←의 화면 읽기 이름(docs/content/diary-to-madang-copy.md 6절) */
export function yardBackLabel(from: YardFrom | null): string {
	if (from === null) return messages.back;
	return from.kind === 'diary' ? messages.backToDiarySeason : messages.backToAzitSeason(from.nickname);
}

/**
 * 들어온 곳으로 돌아간다(브라우저 뒤로 가기와 같은 결과, 그 사이 시트 기록은 건너뛴다).
 * 들어온 곳이 없거나 자리를 못 읽으면 false: 부르는 쪽이 지금 규칙으로 간다.
 */
export function leaveToOrigin(code: string): boolean {
	const now = historyIndex();
	if (entry === null || entry.code !== code || now === null || now < entry.base) return false;
	history.go(entry.base - 1 - now);
	return true;
}
