// 화면의 날짜 글자(docs/design/flows/00-common-states.md 0-16, 12-16 #459). 화면 날짜는 모두 이 한 함수를 거친다. 기능을 모른다.
// - 시간대: Asia/Seoul(서머타임 없음, UTC+9 고정). 서버는 UTC로 주고 화면이 서울 날짜로 바꾼다.
// - 기준 해: 보는 기기의 지금 시각을 서울 날짜로 바꾼 해(`now`, 기본 Date.now()).
// - 같은 해 "12월 22일", 다른 해(지난 날·앞날) "2025년 12월 24일". 요일은 같은 글자 뒤에 붙인다 "12월 25일 금요일".
// 소인 "12.25"(season `seoulStamp`)는 규칙 밖이라 여기 없다.

const SEOUL_OFFSET_MS = 9 * 3_600_000;
const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'] as const;

export type DayInput = string | number | Date;

const toMs = (t: DayInput): number => (typeof t === 'number' ? t : t instanceof Date ? t.getTime() : Date.parse(t));

function seoulParts(t: DayInput): { year: number; month: number; day: number; weekday: number } {
	const d = new Date(toMs(t) + SEOUL_OFFSET_MS);
	return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

/** 0-16 날짜 글자. `now`는 보는 기기의 지금(기본 Date.now()). `weekday`는 요일만 더한다 */
export function dayLabel(t: DayInput, now: DayInput = Date.now(), opts: { weekday?: boolean } = {}): string {
	const d = seoulParts(t);
	const base = `${d.month}월 ${d.day}일`;
	const dated = d.year === seoulParts(now).year ? base : `${d.year}년 ${base}`;
	return opts.weekday ? `${dated} ${WEEKDAYS[d.weekday] ?? ''}` : dated;
}
