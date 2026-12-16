// 화면 날짜 규칙(docs/design/flows/00-common-states.md 0-16, 12-16 #459)의 기대값 계산기. 구현을 흉내 내지 않고 명세 표만 옮긴다.
// - 시간대: Asia/Seoul(한국은 일광 절약 시간이 없어 UTC+9 고정이다).
// - 기준 해: 보는 기기의 지금 시각을 서울 날짜로 바꾼 해.
// - 같은 해: "12월 22일". 다른 해(지난 날·앞날 모두): "2025년 12월 24일".
// - 요일이 붙는 곳: 같은 연도 규칙에 요일만 붙인다 "12월 25일 금요일", "2027년 1월 1일 금요일".
// 이 파일이 틀리면 e2e 기대도 틀린다. date-label.test.ts가 이 계산을 본다.

const SEOUL_OFFSET_MS = 9 * 3_600_000;
const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'] as const;

export interface SeoulDate {
	year: number;
	month: number;
	day: number;
	/** 0 = 일요일 */
	weekday: number;
}

const toMs = (t: string | number | Date): number =>
	typeof t === 'number' ? t : t instanceof Date ? t.getTime() : Date.parse(t);

/** 한 순간의 서울 날짜 */
export function seoulDate(t: string | number | Date): SeoulDate {
	const d = new Date(toMs(t) + SEOUL_OFFSET_MS);
	return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

/** 0-16 날짜 글자. now는 보는 기기의 지금 */
export function dayLabel(t: string | number | Date, now: string | number | Date, opts: { weekday?: boolean } = {}): string {
	const d = seoulDate(t);
	const n = seoulDate(now);
	const base = `${d.month}월 ${d.day}일`;
	const withYear = d.year === n.year ? base : `${d.year}년 ${base}`;
	return opts.weekday ? `${withYear} ${WEEKDAYS[d.weekday] ?? ''}` : withYear;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 글 안에 그 날짜 글자가 "그 모양 그대로" 있는가. 연도 없는 글자("1월 1일")는 앞에 "YYYY년"이 붙은 자리("2026년 1월 1일")를 세지 않는다.
 * 글자 사이 빈칸은 하나 이상이어도 된다.
 */
export function hasDayLabel(text: string, label: string): boolean {
	const flexible = escapeRe(label).replace(/ /g, '\\s+');
	const re = new RegExp(flexible, 'g');
	const flat = text.replace(/\s+/g, ' ');
	for (let m = re.exec(flat); m; m = re.exec(flat)) {
		const before = flat.slice(0, m.index);
		const after = flat.slice(m.index + m[0].length);
		// 같은 해 글자: 바로 앞이 "YYYY년"이면 다른 모양이다
		if (!label.includes('년') && /\d{4}\s*년\s*$/.test(before)) continue;
		// "1월 1일"이 "11월 1일"·"1월 10일"의 일부로 걸리지 않게
		if (/\d$/.test(before) || /^\d/.test(after)) continue;
		return true;
	}
	return false;
}
