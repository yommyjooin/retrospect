import { describe, expect, it } from 'vitest';
import { inviteCodeValue, invitePastePiece } from './inviteCode';

describe('inviteCodeValue', () => {
	it.each([
		['7k3m q9td', '7K3MQ9TD'],
		['7K3M-Q9TD', '7K3MQ9TD'],
		[' \t7k3m - q9td \n', '7K3MQ9TD'],
		['O0oO', '0000'],
		['IiLl', '1111'],
		['7k3mq9tu', '7K3MQ9TU'],
		['7K3MQ9TDX', '7K3MQ9TD'],
		['7-K-3-M-Q9TD', '7K3MQ9TD'],
		['7ㅋK3', '7K3'],
		['7가K3', '7K3'],
		['7ＫK3', '7K3'],
		['7éK3', '7K3'],
		['', '']
	])('%j → %j', (raw, want) => {
		expect(inviteCodeValue(raw)).toBe(want);
	});
});

describe('invitePastePiece', () => {
	it.each([
		['https://retro.dogu.im/i/7k3m-q9td?x=1', '7k3m-q9td'],
		['https://retro.dogu.im/i/7K3MQ9TD#top', '7K3MQ9TD'],
		['retro.dogu.im/i/7k3m q9td/', '7k3m q9td'],
		['/i/7K3M-Q9TD', '7K3M-Q9TD'],
		['7k3m q9td', '7k3m q9td']
	])('%j → %j', (text, want) => {
		expect(invitePastePiece(text)).toBe(want);
	});

	it('link piece then value rule gives the eight characters', () => {
		expect(inviteCodeValue(invitePastePiece('https://retro.dogu.im/i/7k3m-q9td?x=1'))).toBe('7K3MQ9TD');
	});
});
