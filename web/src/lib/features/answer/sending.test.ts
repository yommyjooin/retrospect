// 보내는 요청의 목록(#454): 항목마다 자기 것만 바꾸고, 로그인 뒤 표는 항목을 지운 뒤에도 남는다.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SendLedger, answerKey, type SendDone } from './sending.svelte';

let ticket = 'anon';
vi.mock('#lib/features/auth/index.js', () => ({ loginTicket: () => ticket }));

beforeEach(() => {
	ticket = 'u1';
});

describe('SendLedger(#454)', () => {
	it('키는 답이 있으면 답, 없으면 질문이다', () => {
		expect(answerKey('a1', 'q1')).toBe('a:a1');
		expect(answerKey(null, 'q1')).toBe('q:q1');
	});

	it('늦게 누른 요청이 앞 요청의 막음을 풀지 않는다', () => {
		const l = new SendLedger();
		const first = l.begin('q:1', 'leave');
		const second = l.begin('q:1', 'edit');
		first.leave();
		second.end();
		expect(l.busy('q:1')).toBe(true);
		expect(l.sending('q:1')).toBe(true);
		expect(l.kind('q:1')).toBe('leave');
		expect(l.busy('q:2')).toBe(false);
		first.end();
		expect(l.any).toBe(false);
	});

	it('응답이 온 요청은 나가 있지 않지만 막음은 남는다', () => {
		const l = new SendLedger();
		const h = l.begin('a:1', 'edit');
		h.leave();
		h.arrived();
		expect(l.sending('a:1')).toBe(false);
		expect(l.busy('a:1')).toBe(true);
	});

	it('다른 계정의 항목은 막지 않고, 로그인 전에 누른 항목은 센다', () => {
		const l = new SendLedger();
		l.begin('q:1', 'leave');
		ticket = 'u2';
		expect(l.busy('q:1')).toBe(false);
		ticket = 'anon';
		l.begin('q:2', 'leave');
		ticket = 'u2';
		expect(l.busy('q:2')).toBe(true);
	});

	it.each(['end 앞', 'end 뒤'])('로그인 전에 누른 요청의 성공은 로그인한 표로 알린다(%s)', (when) => {
		ticket = 'anon';
		const l = new SendLedger();
		const h = l.begin('q:1', 'leave');
		ticket = 'u1';
		h.rebind();
		if (when === 'end 뒤') h.end();
		h.succeeded();
		expect(l.done).toMatchObject({ n: 1, key: 'q:1', ticket: 'u1' });
		expect(h.ticket).toBe('u1');
		expect(h.sameLogin()).toBe(true);
	});

	it('성공은 듣는 쪽에 낸 화면과 함께 알리고, 그만 들으면 알리지 않는다', () => {
		const l = new SendLedger();
		const heard: SendDone[] = [];
		const owner = {};
		const stop = l.onDone((d) => heard.push(d));
		l.begin('a:1', 'edit', owner).succeeded();
		stop();
		l.begin('a:2', 'edit').succeeded();
		expect(heard.map((d) => d.key)).toEqual(['a:1']);
		expect(heard[0]?.owner).toBe(owner);
		expect(l.done?.n).toBe(2);
	});

	it('떠난 화면의 401 표시는 한 번만 읽힌다', () => {
		const l = new SendLedger();
		expect(l.takeLateUnauthorized()).toBe(false);
		l.noteLateUnauthorized();
		expect(l.takeLateUnauthorized()).toBe(true);
		expect(l.takeLateUnauthorized()).toBe(false);
	});
});
