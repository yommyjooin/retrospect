// 컴퓨터 달력·시각 목록의 계산(#461, flows 10 "날짜·시각 고르기"). 화면 없이 날짜와 시각만 다룬다.
// 날짜는 서울 날짜 문자열 YYYY-MM-DD, 시각은 ms. 서울은 서머타임이 없어 날짜 셈은 UTC 달력으로 해도 된다.
import { seoulDate, seoulInstant, seoulTime } from './when';

/** 터치 기기가 아닌 컴퓨터인가(마우스 + 호버). 화면이 열릴 때 한 번만 묻는다(flows 10 "판단하는 때") */
export function isFinePointer(): boolean {
	return typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
}

function parts(ymd: string): [number, number, number] {
	const [y = 1970, m = 1, d = 1] = ymd.split('-').map(Number);
	return [y, m, d];
}

function fmt(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(ymd: string, n: number): string {
	const [y, m, d] = parts(ymd);
	return fmt(Date.UTC(y, m - 1, d + n));
}

/** 같은 날짜의 n달 뒤. 그 달에 없는 날이면 그 달의 마지막 날 */
export function addMonths(ymd: string, n: number): string {
	const [y, m, d] = parts(ymd);
	const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
	return fmt(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}

/** 0 = 일요일 */
export function weekday(ymd: string): number {
	const [y, m, d] = parts(ymd);
	return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function clampDate(ymd: string, min: string, max: string): string {
	return ymd < min ? min : ymd > max ? max : ymd;
}

export type MonthCell = { ymd: string; day: number } | null;

/** 한 달의 주 목록(일요일 시작). 다른 달의 날은 null(빈 칸) */
export function monthWeeks(year: number, month: number): MonthCell[][] {
	const first = new Date(Date.UTC(year, month - 1, 1));
	const lead = first.getUTCDay();
	const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const cells: MonthCell[] = Array.from({ length: lead }, () => null);
	for (let d = 1; d <= days; d++) cells.push({ ymd: fmt(Date.UTC(year, month - 1, d)), day: d });
	while (cells.length % 7 !== 0) cells.push(null);
	const weeks: MonthCell[][] = [];
	for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
	return weeks;
}

/** 키보드로 옮길 다음 날짜. 범위 안으로 당긴다(시안: 범위 밖으로 포커스가 가지 않는다) */
export function moveFocus(ymd: string, key: string, min: string, max: string): string | null {
	let next: string;
	switch (key) {
		case 'ArrowLeft':
			next = addDays(ymd, -1);
			break;
		case 'ArrowRight':
			next = addDays(ymd, 1);
			break;
		case 'ArrowUp':
			next = addDays(ymd, -7);
			break;
		case 'ArrowDown':
			next = addDays(ymd, 7);
			break;
		case 'PageUp':
			next = addMonths(ymd, -1);
			break;
		case 'PageDown':
			next = addMonths(ymd, 1);
			break;
		case 'Home':
			next = addDays(ymd, -weekday(ymd));
			break;
		case 'End':
			next = addDays(ymd, 6 - weekday(ymd));
			break;
		default:
			return null;
	}
	return clampDate(next, min, max);
}

export type TimeSlot = { time: string; at: number };

/**
 * 시각 목록 줄: 00:00–23:30 30분 간격 48줄(Q10-461a A). 지금 값이 격자에 없으면 시간 순서 자리에 한 줄 더 넣는다.
 * `at`은 고른 서울 날짜의 그 시각(ms)이다. 범위 검사에 쓴다.
 */
export function timeSlots(valueMs: number, dateYmd: string): TimeSlot[] {
	const times: string[] = [];
	for (let i = 0; i < 48; i++) {
		times.push(`${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`);
	}
	const current = seoulTime(valueMs);
	if (!times.includes(current)) {
		times.push(current);
		times.sort();
	}
	return times.map((time) => ({ time, at: seoulInstant(dateYmd, time) }));
}

export function dateOf(ms: number): string {
	return seoulDate(ms);
}
