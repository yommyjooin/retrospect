// 우체통 그림(#871, design/explorations/1231-871d/mailbox-values.md). 15×16칸. 색 있는 사각형 목록으로 만든다.

/** empty: 깃발 내림·편지 없음, flag: 깃발 올림, letter: 편지가 보임 */
export type MailboxLook = 'empty' | 'flag' | 'letter';

/** 우체통 부품이 밖에서 받는 것: 모습, 말, 접근 이름, 누르면 할 일. 공개 전인지 뒤인지는 부품이 정하지 않는다(#910이 다시 쓴다) */
export type MailboxView = {
	look: MailboxLook;
	/** 말풍선의 글. 없으면 말풍선이 없다 */
	words: string | null;
	label: string;
	busy: boolean;
	onpress: () => void;
};

export const MAILBOX_COLS = 15;
export const MAILBOX_ROWS = 16;

const COLORS: Readonly<Record<string, string>> = {
	K: 'var(--ink)',
	R: '#d7263d',
	D: '#8e1a2a',
	W: '#ffffff',
	Y: 'var(--gold, #f5c842)',
	P: '#6b4126',
	p: 'var(--paper)',
	S: '#c0c4e8'
};

/** 15번 줄(마지막)은 땅 그림자라 튕길 때 움직이지 않는다 */
const BOX = [
	'...WWWWW...',
	'.WWWWWWWWW.',
	'.KWWWWWWWK.',
	'KRRRRRRRRRK',
	'KRRRRRRRRRK',
	'KRKKKKKKKRK',
	'KRRRRRRRRRK',
	'KRRRRRRRRRK',
	'KRRRRRRRRRK',
	'KDDDDDDDDDK',
	'.KKKKKKKKK.',
	'....KPK....',
	'....KPK....',
	'....KPK....',
	'..WWKPKWW..',
	'.SSSSSSSSS.'
];
const FLAG_UP = { x: 11, y: 1, art: ['KKKK', 'KYYK', 'KYYK', 'KKKK', 'K...', 'K...', 'K...'] };
const FLAG_DOWN = { x: 11, y: 7, art: ['K..', 'K..', 'YY.', 'YY.', 'KK.'] };
const LETTER = { x: 2, y: 1, art: ['KKKKKKK', 'KpppppK', 'KppRppK', 'KpppppK'] };
/** 눌림: 이 두 줄을 빼고 2칸 내려 그린다 */
const SQUASHED_ROWS = [7, 12];

export type Cell = { x: number; y: number; w: number; fill: string };

function compose(look: MailboxLook): string[][] {
	const grid = Array.from({ length: MAILBOX_ROWS }, () => Array<string>(MAILBOX_COLS).fill('.'));
	const parts = [{ x: 0, y: 0, art: BOX }, look === 'flag' ? FLAG_UP : FLAG_DOWN, ...(look === 'letter' ? [LETTER] : [])];
	for (const part of parts) {
		part.art.forEach((line, r) => {
			[...line].forEach((ch, c) => {
				if (ch !== '.') grid[part.y + r]![part.x + c] = ch;
			});
		});
	}
	return grid;
}

/** 같은 색 칸은 가로로 이어 사각형 하나 */
function cells(rows: readonly string[][], top: number): Cell[] {
	const out: Cell[] = [];
	rows.forEach((row, r) => {
		for (let c = 0; c < row.length; ) {
			const ch = row[c]!;
			let end = c + 1;
			while (end < row.length && row[end] === ch) end++;
			if (ch !== '.') out.push({ x: c, y: top + r, w: end - c, fill: COLORS[ch]! });
			c = end;
		}
	});
	return out;
}

/** 쉼 모양, 눌림 모양, 고정 그림자 */
export function mailboxArt(look: MailboxLook): { rest: Cell[]; squash: Cell[]; shadow: Cell[] } {
	const grid = compose(look);
	const moving = grid.slice(0, MAILBOX_ROWS - 1);
	return {
		rest: cells(moving, 0),
		squash: cells(
			moving.filter((_, r) => !SQUASHED_ROWS.includes(r)),
			SQUASHED_ROWS.length
		),
		shadow: cells(grid.slice(MAILBOX_ROWS - 1), MAILBOX_ROWS - 1)
	};
}
