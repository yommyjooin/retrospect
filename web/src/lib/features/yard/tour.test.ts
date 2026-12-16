import { describe, expect, it } from 'vitest';
import { afterSteps, beforeSteps, pickTarget, type Target } from './tour';

const tree = { left: 100, top: 40, width: 150, height: 300 };
const person = (id: string, cx: number, top: number, isMe = false): Target => ({ id, cx, top, bottom: top + 60, isMe });

describe('둘러보기 차례(#462)', () => {
	it('차례 2는 내가 아닌 앞줄 사람 중 가운데에 가장 가까운 사람', () => {
	  const list = [person('a', 50, 300), person('b', 190, 300, true), person('c', 170, 300), person('d', 180, 200)];
	  expect(pickTarget(list, 180)?.id).toBe('c');
	  expect(pickTarget([person('m', 10, 300, true)], 180)).toBeNull();
	  expect(pickTarget([], 180)).toBeNull();
	});
	it('앞줄에 내가 아닌 사람이 없으면 뒷줄에서 고른다', () => {
	  expect(pickTarget([person('me', 180, 300, true), person('back', 100, 200)], 180)?.id).toBe('back');
	});
	it('공개 전 판은 트리·사람·칩, 사람이 없으면 둘', () => {
	  const chip = { cx: 80, bottom: 100 };
	  expect(beforeSteps({ tree, person: { cx: 1, top: 2, named: true }, chip }).map((s) => s.key)).toEqual(['tree', 'person', 'chip']);
	  expect(beforeSteps({ tree, person: null, chip }).map((s) => s.key)).toEqual(['tree', 'chip']);
	  const back = beforeSteps({ tree, person: { cx: 1, top: 2, named: false }, chip });
	  expect(back[1]?.text).toBe('답을 하나 남기면 누구인지 보여요');
	});
	it('공개 후 판은 트리·얼굴 하나, 칩 말풍선 없음, 읽는 사람과 아닌 사람 문구가 다르다', () => {
	  const reader = afterSteps({ tree, face: { cx: 1, top: 2 }, reader: true });
	  expect(reader.map((s) => s.key)).toEqual(['tree', 'face']);
	  expect(afterSteps({ tree, face: null, reader: false })).toHaveLength(1);
	  expect(afterSteps({ tree, face: null, reader: false })[0]?.text).toBe('트리를 누르고 하나 남기면 모두의 답이 열려요');
	});
});
