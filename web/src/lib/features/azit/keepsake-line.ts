// 기념품이 빠지는 지우기 확인 줄(#513, flows 11 "기념품이 빠지는 지우기", 문구 azit-tab-copy.md 10절).
// 확인 창이 열릴 때 `GET /me/azit`을 받아 `keepsakeLostByDeleting`으로 판정한다. 같은 줄을 마당 내 답 지우기(#525)도 쓴다.
// - 설정이 꺼져 있으면(`AZIT_TAB_ON` false) `GET /me/azit`을 부르지 않고 줄이 없다.
// - 실패(오류·끊김·401)면 줄 없이 null: 확인 창과 지우기는 그대로다(지우기를 막지 않는다, PM 결정 12-17).
import { loadMyAzit } from './api';
import { keepsakeLostByDeleting, keepsakeName } from './keepsake';
import { messages } from './messages';
import { AZIT_TAB_ON } from './tab-switch';

/** 어떤 창인가: 지우기 확인 창 / 나만 보기 확인 창 */
export type KeepsakeLineKind = 'delete' | 'private';

/** 그 답을 지우면(또는 나만 보기로 바꾸면) 빠지는 기념품의 확인 줄. 없으면 null */
export async function keepsakeLine(answerId: string, kind: KeepsakeLineKind): Promise<string | null> {
	if (!AZIT_TAB_ON) return null;
	const res = await loadMyAzit().catch(() => null);
	if (res === null || res.kind !== 'ok') return null;
	const lost = keepsakeLostByDeleting(res.azit.keepsakes, answerId);
	if (lost === null) return null;
	const name = keepsakeName(lost);
	return kind === 'delete' ? messages.keepsakeLost(name) : messages.keepsakeLostPrivate(name);
}
