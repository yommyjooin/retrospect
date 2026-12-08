// 오류 코드 → 화면 문구(frontend.md 2절). 문구는 content-writer가 쓴다.
// 카카오 계정의 계정 삭제 다시 확인과 연결된 로그인(#30): docs/content/kakao-login-copy.md "frontend-dev가 쓸 최종 추천 표".
export const messages = {
	/** 계정 삭제 미리 보기 주 버튼(카카오 계정, 4-1-A) */
	deleteKakaoConfirm: '카카오로 확인하기',
	/** 주 버튼 위 설명 한 줄(4-2-A, 자리는 designer) */
	deleteKakaoLine: '카카오에서 확인되면 바로 지워져요.',
	/** 지워지는 것 목록의 로그인 항목(카카오 계정, 4-3-A) */
	deleteKakaoLoginItem: '카카오 로그인',
	/** 더보기 "연결된 로그인" 줄 값(카카오 계정, 4-4-B. flows는 "카카오로 로그인", 대표가 고를 것 1) */
	linkedLoginKakao: '카카오 계정',
	/** 카카오 확인 실패 전부(6-A): start 실패, 카카오 쪽 실패, invalid_state, invalid_code, 403, 503, 끊김 */
	deleteKakaoFailed: '아직 아무것도 지워지지 않았어요.',
	errors: {
		/** 5-B: 다른 카카오 계정으로 확인함 */
		'POST /me/delete/kakao kakao_mismatch': '다른 카카오 계정이라서, 지우지 않았어요.'
	}
} as const;
