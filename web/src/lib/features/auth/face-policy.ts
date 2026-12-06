// 닉네임 짓기 얼굴의 두 정책(이슈 #118). 바꿀 때는 이 파일만 고친다.
// 1. firstFailure: 처음 들어올 때 후보 요청이 실패하면(429·끊김·서버 오류·빈 목록) 무엇을 보이나.
//    'retry' = 얼굴 자리에 보조 버튼 "다시 시도하기"(12-06 5차 "한 칸만 막히면 보조 버튼"), 저장 버튼은 얼굴이 보일 때까지 꺼짐.
//    저장 버튼은 늘 보이고 닉네임이 빈 칸이어도 켜짐(얼굴이 없을 때만 꺼짐). 얼굴이 있을 때 후보 요청만 막히면 "다른 얼굴"만 꺼짐.
//    상태: 대표 결정 12-06 12차(mobile-a4.md).
// 2. keepOnReturn: 화면을 나갔다 다시 들어오면 보던 얼굴(받은 후보 묶음 + 지금 커서)을 기기에 유지하나.
//    true = 유지(iconDraft). 처음 들어올 때만 서버 후보. 저장 성공·로그아웃·다른 계정이면 지운다.
//    상태: 대표 결정 12-06 12차(mobile-a4.md).
export const facePolicy = {
	firstFailure: 'retry',
	keepOnReturn: true
} as const satisfies { firstFailure: 'retry'; keepOnReturn: boolean };
