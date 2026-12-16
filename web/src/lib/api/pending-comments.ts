// 한마디 응답 모양(계약 docs/architecture/contracts/comments.md "한마디 (`CommentItem`)", #481).
// 서버 OpenAPI에 아직 없어서 계약대로 손으로 쓴다. 서버가 올리면 `npm run api:types` 뒤 이 파일을 지우고
// wire.ts에서 `components['schemas']`로 바꾼다(frontend.md 2절). 키는 계약 그대로다.
import type { IconWire } from './wire';

export interface CommentItemWire {
	readonly id: string;
	readonly answer_id: string;
	readonly author_nickname: string;
	readonly author_icon: IconWire;
	readonly created_at: string;
	readonly body: string;
	readonly is_mine: boolean;
	/** 답 주인에게만 true/false, 그 밖에는 null(쓴 계정에게도) */
	readonly is_hidden: boolean | null;
}

/** GET /answers/{answer_id}/comments 성공 본문 */
export interface CommentListWire {
	readonly items: readonly CommentItemWire[];
}
