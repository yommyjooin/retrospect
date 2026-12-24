// 질문 구역 묶음(#737 F3·Q7-737g): 질문 시트와 읽기 시트가 같은 차례·이름·그림을 쓴다.
import type { SeasonQuestion } from '#lib/features/season/index.js';
import { messages } from './messages';

export type Zone = 'past' | 'present' | 'future';
export const ZONE_ORDER: readonly Zone[] = ['past', 'present', 'future'];
export const ZONE_GLYPH = { past: 'hourglass', present: 'sun', future: 'star' } as const;
export const ZONE_NAME = { past: messages.zonePast, present: messages.zonePresent, future: messages.zoneFuture } as const;

/** 구역별 묶음(지난날 → 오늘 → 다가올 날, 안은 받은 차례 그대로). 보이는 질문이 없는 구역은 없다. 구역이 없는 질문(옛 응답)은 "오늘"로 본다 */
export function groupByZone(rows: readonly SeasonQuestion[]): { zone: Zone; rows: SeasonQuestion[] }[] {
	return ZONE_ORDER.map((zone) => ({ zone, rows: rows.filter((q) => (q.zone ?? 'present') === zone) })).filter((g) => g.rows.length > 0);
}
