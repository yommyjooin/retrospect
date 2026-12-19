// 시즌 안 화면의 답 하나(남의 아지트·다이어리가 같은 부품에 넘기는 모양, #568). 화면을 모른다.
export type ListAnswer = {
	readonly id: string;
	readonly questionText: string;
	readonly body: string;
	readonly createdAt: string;
	/** 나만 보는 답: 점선 테두리 */
	readonly isPrivate: boolean;
	/** 날짜 줄·종이 머리 줄의 상태 표시 글("나만 보는 답", "시즌에서 보관된 질문" 등). 부르는 쪽이 정한다 */
	readonly tags: readonly string[];
	/** 한마디를 부르는 답인가(flows 11 "한마디를 부르는 답"). 아니면 미리보기·한마디 자리·입력 줄이 없다 */
	readonly commentable: boolean;
	/** 내 답(다이어리): 입력 줄 자리표시 "내 답에 한마디", 남이 쓴 한마디에 숨기기 */
	readonly isMine: boolean;
	/** 입력 줄 자리표시에 들어갈 답 쓴 사람의 닉네임(내 답이면 쓰지 않는다) */
	readonly authorNickname: string;
};
