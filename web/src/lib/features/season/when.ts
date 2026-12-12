// 공개일·전환일 시각(flows 6 "공개 시각과 시간대", system.md 8-3). 서버는 UTC로 주고 화면은 한국 시간으로 보인다(frontend.md 3절).
// 기기 선택기(<input type=date|time>)의 값은 서울 날짜·시각이다. Asia/Seoul은 서머타임이 없어 늘 +09:00이다.

const SEOUL = 'Asia/Seoul';
export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;

const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: SEOUL, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: SEOUL, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayFmt = new Intl.DateTimeFormat('ko-KR', { timeZone: SEOUL, month: 'long', day: 'numeric', weekday: 'long' });
const dayYearFmt = new Intl.DateTimeFormat('ko-KR', {
	timeZone: SEOUL,
	year: 'numeric',
	month: 'long',
	day: 'numeric',
	weekday: 'long'
});

/** 서울 날짜 YYYY-MM-DD */
export function seoulDate(ms: number): string {
	return dateFmt.format(new Date(ms));
}

/** 서울 시각 HH:MM(24시) */
export function seoulTime(ms: number): string {
	return timeFmt.format(new Date(ms));
}

/** 기기 선택기 값(서울 날짜·시각) → 시각(ms). 형식이 틀리면 NaN */
export function seoulInstant(date: string, time: string): number {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return NaN;
	return Date.parse(`${date}T${time}:00+09:00`);
}

/** 서버로 보내는 시각: 시간대가 있는 ISO 8601(계약 reveal_at "UTC 오프셋 포함") */
export function toIso(ms: number): string {
	return new Date(ms).toISOString();
}

/**
 * 기본 공개 시각: 12월 25일 저녁 7시(서울, 12-04 Q6-1). 올해 그 시각이 이미 지났으면 다음 해(PM 12-07).
 */
export function defaultRevealAt(nowMs: number, time = '19:00'): number {
	const year = Number(seoulDate(nowMs).slice(0, 4));
	const thisYear = seoulInstant(`${year}-12-25`, time);
	return thisYear > nowMs ? thisYear : seoulInstant(`${year + 1}-12-25`, time);
}

/** 날짜 선택기 범위: 오늘 ~ 오늘 + 365일(서울 날짜, 계약 seasons reveal_at ≤ 지금 + 365일) */
export function dateRange(nowMs: number): { min: string; max: string } {
	return { min: seoulDate(nowMs), max: seoulDate(nowMs + 365 * DAY_MS) };
}

/** "12월 25일 금요일". 올해가 아니면 해를 붙인다 */
export function dayLabel(ms: number, nowMs: number): string {
	const sameYear = seoulDate(ms).slice(0, 4) === seoulDate(nowMs).slice(0, 4);
	return (sameYear ? dayFmt : dayYearFmt).format(new Date(ms));
}

/** "저녁 7시", "아침 9시 30분"(시안 3-1 "시각 · 저녁 7시") */
export function timeLabel(ms: number): string {
	const [hh = '0', mm = '0'] = seoulTime(ms).split(':');
	const h = Number(hh);
	const m = Number(mm);
	const part = h < 6 ? '새벽' : h < 12 ? '아침' : h < 18 ? '낮' : '저녁';
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return m === 0 ? `${part} ${h12}시` : `${part} ${h12}시 ${m}분`;
}
