// 초대장 카드(#737, docs/design/flows/invite-card-737.md): 엽서 모양 이미지 1200×900 PNG를 캔버스로 그린다.
// 값은 화면이 이미 가진 것(시즌 이름·공개일·닫힘, 보는 사람의 닉네임·얼굴)뿐이다. 서버를 부르지 않는다.
// 질문·답·사람 수·남의 닉네임을 그리지 않는다(공개 전 답 비공개 원칙). 그림은 앱 안 그림만 쓴다(다른 출처 그림이 캔버스를 더럽히지 않게, CSP도 그대로).
import { cardFace, type CardArt } from '#lib/scene/index.js';
import { dayLabel } from '#lib/ui/day.js';
import { christmasCard, type CardTheme } from './invite-card-theme';

export const CARD_W = 1200;
export const CARD_H = 900;
/** 엽서 파일 이름. 이제 보내지 않고 시트 안 그림으로만 쓴다(#766). 그래도 시즌 이름·닉네임·초대 코드는 넣지 않는다 */
export const CARD_FILE = 'retrospect-invite.png';
/** 글꼴 기다림 상한(명세 "카드 만들기" 3). 넘으면 대체 글꼴로 그린다 */
export const FONT_WAIT_MS = 3000;

/** 카드 위 큰 문장(문구 (1) 안 A) */
export const CARD_HEADLINE = '질문에 답을 남기고, 함께 돌아봐요';

export interface CardInput {
	readonly title: string;
	/** 서버가 준 UTC 시각(ISO) */
	readonly revealAt: string;
	readonly closed: boolean;
	/** 보내는 사람. 없으면 보내는 사람 줄을 그리지 않는다(다른 이름을 대신 넣지 않는다) */
	readonly sender: { readonly nickname: string; readonly icon: unknown } | null;
	/** 지금(ms). 시험이 바꾼다 */
	readonly now?: number;
}

export interface CardPlan {
	/** 카드를 만드는 시즌인가(닫힌 시즌은 만들지 않는다) */
	readonly hasCard: boolean;
	/** 날짜 줄을 그리나(공개 후에는 그리지 않는다, ❓Q0-737b 기본값 A) */
	readonly showDate: boolean;
	readonly dateLabel: string;
	readonly dateLine: string;
	/** 우표 소인: 공개 월, 공개 해 */
	readonly stamp: readonly [string, string];
	readonly alt: string;
}

const SEOUL_OFFSET_MS = 9 * 3_600_000;

export function cardPlan(input: CardInput, theme: CardTheme = christmasCard): CardPlan {
	const now = input.now ?? Date.now();
	const reveal = Date.parse(input.revealAt);
	const showDate = reveal > now;
	const dateLabel = dayLabel(reveal, now);
	const d = new Date(reveal + SEOUL_OFFSET_MS);
	const who = input.sender ? `${input.sender.nickname}님의 초대장` : '초대장';
	return {
		hasCard: !input.closed,
		showDate,
		dateLabel,
		dateLine: `${dateLabel}에 함께 열어요`,
		stamp: theme.postmark(d.getUTCMonth() + 1, d.getUTCFullYear()),
		alt: showDate ? `${who}. ${input.title}. ${dateLabel} 공개.` : `${who}. ${input.title}.`
	};
}

type Measure = Pick<CanvasRenderingContext2D, 'measureText'>;

/**
 * 글을 폭에 맞춰 줄로 나눈다. 띄어 쓴 자리에서 먼저 끊고, 한 낱말이 폭보다 길면 글자 사이에서 끊는다.
 * maxLines를 넘으면 마지막 줄 끝을 "…"로 줄인다.
 */
export function wrapText(ctx: Measure, text: string, maxWidth: number, maxLines: number): string[] {
	const fits = (s: string) => ctx.measureText(s).width <= maxWidth;
	const lines: string[] = [];
	let rest = [...text.trim()];
	while (rest.length > 0 && lines.length < maxLines) {
		let end = rest.length;
		while (end > 1 && !fits(rest.slice(0, end).join(''))) end--;
		if (end < rest.length) {
			const space = rest.slice(0, end).lastIndexOf(' ');
			if (space > 0) end = space;
		}
		lines.push(rest.slice(0, end).join('').trimEnd());
		rest = rest.slice(end);
		while (rest[0] === ' ') rest.shift();
	}
	if (rest.length > 0 && lines.length > 0) {
		const last = [...(lines[lines.length - 1] ?? '')];
		while (last.length > 0 && !fits(`${last.join('')}…`)) last.pop();
		lines[lines.length - 1] = `${last.join('').trimEnd()}…`;
	}
	return lines;
}

const FAMILY_BODY = '"Gothic A1", "Noto Sans KR", system-ui, sans-serif';
const FAMILY_TITLE = '"Black Han Sans", "Gothic A1", sans-serif';
const INK = '#141414';
const SUB = '#4A4F57';
const META = '#565C66';

const fontHeadline = `400 64px ${FAMILY_TITLE}`;
const fontName = `700 46px ${FAMILY_BODY}`;
const fontDate = `700 36px ${FAMILY_BODY}`;
const fontSmall = `700 36px ${FAMILY_BODY}`;
const fontStamp = `700 34px ${FAMILY_BODY}`;

/** 카드에 쓰는 글꼴마다 그릴 글로 불러오고, 모두 끝나기를 기다린다. 상한(3초)을 넘으면 기다림을 그만둔다 */
export async function loadCardFonts(plan: CardPlan, input: CardInput): Promise<void> {
	const fonts = typeof document === 'undefined' ? undefined : document.fonts;
	if (!fonts) return;
	const jobs: Promise<unknown>[] = [
		fonts.load(fontHeadline, CARD_HEADLINE),
		fonts.load(fontName, input.title),
		fonts.load(fontDate, `${plan.dateLine}${input.sender ? `${input.sender.nickname}님이 초대했어요` : ''}초대장`),
		fonts.load(fontStamp, `${plan.stamp[0]}${plan.stamp[1]}`)
	];
	const loading = Promise.allSettled(jobs);
	// 상한은 명세가 정한 시간 상한이다(상태 짐작용이 아니다). 끝나면 타이머를 지운다
	const limit = new AbortController();
	const timer = setTimeout(() => limit.abort(), FONT_WAIT_MS);
	await new Promise<void>((resolve) => {
		limit.signal.addEventListener('abort', () => resolve(), { once: true });
		void loading.then(() => resolve());
	});
	clearTimeout(timer);
}

function paintArt(ctx: CanvasRenderingContext2D, art: CardArt, x: number, y: number, cell: number): void {
	for (const [cx, cy, color] of art.cells) {
		ctx.fillStyle = color;
		ctx.fillRect(x + cx * cell, y + cy * cell, cell, cell);
	}
}

/** 카드를 그린다. 캔버스는 CARD_W×CARD_H */
export function drawInviteCard(
	ctx: CanvasRenderingContext2D,
	input: CardInput,
	plan: CardPlan,
	theme: CardTheme = christmasCard
): void {
	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';

	// 엽서 바탕, 바깥 선, 안쪽 점선
	ctx.fillStyle = theme.paper;
	ctx.fillRect(0, 0, CARD_W, CARD_H);
	ctx.strokeStyle = INK;
	ctx.lineWidth = 8;
	ctx.strokeRect(4, 4, CARD_W - 8, CARD_H - 8);
	ctx.strokeStyle = theme.rule;
	ctx.lineWidth = 5;
	ctx.setLineDash([16, 12]);
	ctx.strokeRect(22, 22, CARD_W - 44, CARD_H - 44);
	ctx.setLineDash([]);

	// 머리
	ctx.fillStyle = META;
	ctx.font = fontSmall;
	ctx.fillText('초대장', 60, 92);

	// 우표(트리)와 소인
	const tree = theme.stampArt();
	const big = theme.bigArt();
	const box = { x: 950, y: 50, w: 190, h: 230 };
	ctx.fillStyle = theme.stampPaper;
	ctx.fillRect(box.x, box.y, box.w, box.h);
	ctx.strokeStyle = INK;
	ctx.lineWidth = 6;
	ctx.strokeRect(box.x, box.y, box.w, box.h);
	ctx.strokeStyle = theme.rule;
	ctx.lineWidth = 4;
	ctx.setLineDash([4, 8]);
	ctx.strokeRect(box.x - 10, box.y - 10, box.w + 20, box.h + 20);
	ctx.setLineDash([]);
	const stampCell = Math.max(2, Math.floor(Math.min((box.w - 30) / tree.w, (box.h - 30) / tree.h)));
	paintArt(
		ctx,
		tree,
		box.x + Math.round((box.w - tree.w * stampCell) / 2),
		box.y + Math.round((box.h - tree.h * stampCell) / 2),
		stampCell
	);
	ctx.save();
	ctx.translate(790, 160);
	ctx.rotate((-12 * Math.PI) / 180);
	ctx.globalAlpha = 0.8;
	ctx.strokeStyle = theme.postmarkInk;
	ctx.fillStyle = theme.postmarkInk;
	ctx.lineWidth = 5;
	ctx.beginPath();
	ctx.arc(0, 0, 68, 0, Math.PI * 2);
	ctx.stroke();
	ctx.font = fontStamp;
	ctx.textAlign = 'center';
	ctx.fillText(plan.stamp[0], 0, -4);
	ctx.fillText(plan.stamp[1], 0, 34);
	ctx.restore();
	ctx.textAlign = 'left';

	// 큰 트리
	const cell = 5;
	paintArt(ctx, big, 50, CARD_H - 50 - big.h * cell, cell);

	// 글: 큰 문장, 시즌 이름, 날짜 줄
	const textX = 340;
	const textW = CARD_W - textX - 60;
	let baseline = 350;
	ctx.fillStyle = INK;
	ctx.font = fontHeadline;
	// 쉼표 뒤에서 먼저 끊는다("질문에 답을 남기고," / "함께 돌아봐요")
	const head = CARD_HEADLINE.split(/(?<=,) /)
		.flatMap((part) => wrapText(ctx, part, textW, 2))
		.slice(0, 2);
	for (const line of head) {
		ctx.fillText(line, textX, baseline);
		baseline += 80;
	}
	baseline += 4;
	ctx.font = fontName;
	for (const line of wrapText(ctx, input.title, textW, 3)) {
		ctx.fillText(line, textX, baseline);
		baseline += 62;
	}
	if (plan.showDate) {
		ctx.fillStyle = SUB;
		ctx.font = fontDate;
		ctx.fillText(plan.dateLine, textX, baseline + 6);
	}

	// 보내는 사람 줄: 없으면 그리지 않는다
	if (input.sender) {
		const faceCell = 4;
		const faceH = 14 * faceCell;
		const top = CARD_H - 70 - faceH;
		try {
			paintArt(ctx, cardFace(input.sender.icon, theme.scarf), textX, top, faceCell);
		} catch {
			// 얼굴만 못 그리면 얼굴 없이 글만(카드 실패가 아니다)
		}
		ctx.fillStyle = INK;
		ctx.font = fontSmall;
		const x = textX + faceH + 20;
		const lines = wrapText(ctx, `${input.sender.nickname}님이 초대했어요`, CARD_W - x - 60, 2);
		const first = top + faceH / 2 + (lines.length > 1 ? -20 : 13);
		lines.forEach((line, i) => ctx.fillText(line, x, first + i * 46));
	}
}

/** 카드 PNG 파일을 만든다. 만들 수 없으면(닫힌 시즌 포함) null. 서버를 부르지 않는다 */
export async function makeInviteCard(input: CardInput, theme: CardTheme = christmasCard): Promise<File | null> {
	const plan = cardPlan(input, theme);
	if (!plan.hasCard) return null;
	try {
		await loadCardFonts(plan, input);
		const canvas = document.createElement('canvas');
		canvas.width = CARD_W;
		canvas.height = CARD_H;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		drawInviteCard(ctx, input, plan, theme);
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
		return blob ? new File([blob], CARD_FILE, { type: 'image/png' }) : null;
	} catch {
		return null;
	}
}
