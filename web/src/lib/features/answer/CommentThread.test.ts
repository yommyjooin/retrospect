// 한마디 구역의 "볼 수 없음" 한 줄(GET 403·404, system.md 8-5): role="status", 다시 시도하기 없음.
import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { AccountBinding } from '#lib/api/index.js';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

import CommentThread from './CommentThread.svelte';
import { CardComments } from './comments.svelte';
import { messages } from './messages';

describe('CommentThread gone 줄', () => {
	it('role_status_한_줄이고_다시_시도하기가_없다', () => {
		const c = new CardComments('a1', false, vi.fn(), new AccountBinding('u-1'));
		c.status = 'gone';
		const { body } = render(CommentThread, { props: { c } });
		expect(body).toMatch(new RegExp(`<p[^>]*role="status"[^>]*>${messages.commentClosed}</p>`));
		expect(body).not.toContain('btn');
	});
});
