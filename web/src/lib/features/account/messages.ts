// 계정 화면 문구(frontend.md 2절). 정한 문구는 docs/design/flows.md 12절 "계정 삭제 흐름"(12-06 6차·12차, 12-07),
// 4절 오류 표(흐름 01과 같은 문장). 나머지(제목·목록·끝 토스트)는 추천, content-writer가 다듬는다.
// 카카오 계정의 다시 확인과 연결된 로그인(#30): docs/content/kakao-login-copy.md "frontend-dev가 쓸 최종 추천 표".
export const messages = {
	/** 미리 보기 */
	previewTitle: '계정을 지우기 전에 확인해 주세요',
	previewLine: '인증번호를 적으면 바로 지워지고, 되돌릴 수 없어요.',
	goneLabel: '지워지는 것',
	gone: [
		'휴대폰 번호(로그인 정보)',
		'닉네임과 사람 아이콘',
		'내가 남긴 답 모두(나만 보는 답 포함)',
		'내가 남의 답에 쓴 한마디'
	],
	/** "지워지는 것"의 마지막 줄(늘 있다, #737). 시즌에 하나뿐인 질문의 예외는 "지워지지 않는 것" 첫 항목이 말한다 */
	goneContributed: '내가 추가한 질문 중 답이 없는 것',
	/** 접힌 목록(#737, docs/content/737-participant-and-delete-copy.md). 항목 순서: 질문 → 내 시즌(있을 때만) → 초대장 → 이미지 */
	keptLabel: '지워지지 않는 것',
	keptContributed: '내가 추가한 질문 중 답이 달린 것과, 시즌에 남은 하나뿐인 질문은 닉네임 없이 시즌에 남아요.',
	keptOwnerSeasons: '남의 답이 있는 내 시즌은 이름과 질문, 남의 답이 남아요. 위의 "주인 없이 남는 시즌"이에요.',
	keptInvites: '이미 보낸 초대장은 받은 사람에게 남아요. 그림에 든 내 닉네임과 얼굴도 그대로예요. 이미 나간 것이라 지울 수 없어요.',
	keptImages: '이미 내려받거나 보낸 단체 사진과 공유 이미지는 그대로 남아요. 이미 나간 것이라 지울 수 없어요.',
	/** "내 답 모두" 줄 다음에 더하는 줄(#552, azit-bubble-copy.md 8절). 개수를 적지 않는다. 숨김 판이면 더하지 않는다 */
	goneBubble: '아지트 말풍선',
	deletedSeasonsLabel: '함께 지워지는 시즌',
	deletedSeasonsLine: '나 말고 아무도 답을 남기지 않은 내 시즌이에요.',
	keptSeasonsLabel: '주인 없이 남는 시즌',
	keptSeasonsLine: '다른 사람의 답이 있어 남고, 공개일은 그대로 와요. 관리는 멈춰요.',
	/** 정함(flows 12) */
	getCode: '인증번호 받기',
	giveUp: '그만두기',
	/** 머리 ←의 스크린리더 이름. 어느 단계에서나 계정 삭제를 그만둔다(logout-sheet-copy.md 2절, #338) */
	back: '계정 삭제 그만두기',
	loading: '지울 것을 확인하고 있어요',
	/** 인증번호 */
	codeTitle: '문자로 온 6자리를 적어 주세요',
	sentTo: (masked: string) => `${masked}로 보냈어요`,
	/** 정함(12-06 12차): 받기 503 */
	notSent: (masked: string) => `${masked}로 문자를 보내지 못했을 수 있어요`,
	codeLabel: '인증번호',
	remaining: '남은 시간',
	resend: '인증번호 다시 받기',
	resent: '인증번호를 다시 보냈어요',
	/** 정함(12-07): 확인 503 */
	notDeleted: '아직 아무것도 지워지지 않았어요.',
	confirmAgain: '다시 확인',
	/** 4절 오류 표(흐름 01과 같은 문장) */
	wrongCode: '문자로 온 인증번호와 같은지 다시 확인해 주세요.',
	expired: '인증번호를 다시 받아 주세요.',
	/** 끝 토스트 */
	done: '계정을 지웠어요',
	/** 계정 삭제 미리 보기 주 버튼(카카오 계정, 4-1-A) */
	deleteKakaoConfirm: '카카오로 확인하기',
	/**
	 * 카카오 계정 미리 보기 한 줄(previewLine 대신, PM 12-09 추천: 4-2-A 설명 한 줄과 합침. 대표가 고를 것).
	 * 같은 뜻이 두 번 보이지 않게 주 버튼 위 설명 한 줄(옛 deleteKakaoLine)은 두지 않는다
	 */
	previewLineKakao: '카카오에서 확인되면 바로 지워지고, 되돌릴 수 없어요.',
	/** 지워지는 것 목록의 로그인 항목(카카오 계정, 4-3-A) */
	deleteKakaoLoginItem: '카카오 로그인',
	/** 더보기 "연결된 로그인" 줄 값(카카오 계정, 4-4-B. flows는 "카카오로 로그인", 대표가 고를 것 1) */
	linkedLoginKakao: '카카오 계정',
	/** 더보기 "연결된 로그인" 가린 번호의 스크린리더 이름(키 linkedLogin.phoneAria, docs/content/linked-login-copy.md 1절). front·last는 한글 숫자 이름 */
	linkedLoginPhoneAria: (front: string, last: string) => `휴대폰 번호 ${front}, 가운데 가림, 끝 ${last}, 나에게만 보여요`,
	/** 카카오 확인 실패 전부(6-A): start 실패, 카카오 쪽 실패, invalid_state, invalid_code, 403, 503, 끊김 */
	deleteKakaoFailed: '아직 아무것도 지워지지 않았어요.',
	/** 로그아웃 확인 시트와 끝 토스트(docs/content/logout-sheet-copy.md 1절, solo-season-logout-copy.md 4절, #338) */
	logout: {
		title: '로그아웃할까요?',
		line: '이 기기에 쓰던 글은 지워져요.',
		confirm: '로그아웃',
		keep: '그대로 두기',
		done: '로그아웃했어요'
	},
	errors: {
		/** 5-B: 다른 카카오 계정으로 확인함 */
		'POST /me/delete/kakao kakao_mismatch': '다른 카카오 계정이라서, 지우지 않았어요.'
	}
} as const;
