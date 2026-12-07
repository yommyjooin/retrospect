// 닉네임 짓기 얼굴의 두 정책(이슈 #118). 바꿀 때는 이 파일만 고친다.
// 1. firstFailure: 처음 들어올 때 후보 요청이 실패하고(끊김·서버 오류·빈 목록) 기기 얼굴도 없으면 무엇을 보이나.
//    'other-face' = 얼굴 자리는 비우고(스크린리더 이름 없음), "다른 얼굴" 아래 오류 꼬리표 49(role=alert)
//    "얼굴을 받아 오지 못해서, '다른 얼굴'을 눌러 다시 받아 주세요."(까닭을 나누지 않음). "다른 얼굴"이 다시 받는다.
//    저장 버튼은 얼굴이 보일 때까지 꺼짐. 처음 요청이 429면 49 대신 기다림 안내(47·48). 자동 재시도 없음.
//    상태: 대표 결정 12-07 2차(mobile-a4.md). 12-06 12차의 임시 "다시 시도하기"를 덮었다.
// 2. keepOnReturn: 화면을 나갔다 다시 들어오면 보던 얼굴(받은 후보 묶음 + 지금 커서)을 기기에 유지하나.
//    true = 유지(iconDraft). 처음 들어올 때만 서버 후보. 저장 성공·로그아웃·다른 계정이면 지운다.
//    상태: 대표 결정 12-06 12차(mobile-a4.md).
export const facePolicy = {
	firstFailure: 'other-face',
	keepOnReturn: true
} as const satisfies { firstFailure: 'other-face'; keepOnReturn: boolean };
