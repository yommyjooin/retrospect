// 로그인·닉네임 화면 문구(frontend.md 2절, web-client-ui.md 3-2). 상태: 임시.
// 문구는 design/current/flow-01-entry.md "문구" 표의 자리 문구를 옮겼다. 확정은 content-writer 몫이다.
// 429 기다림 문구는 lib/ui/messages.ts의 waitMessages다(기다림 종류는 wait.ts가 고른다).
export const messages = {
	/** 로그인 시트(4-1). 제목·한 줄 미정(12-04 Q4-5) */
	loginTitle: '남기기 전에 로그인해요',
	loginLine: '쓴 글은 그대로 있고, 로그인하면 바로 남겨져요.',
	loginPhone: '휴대폰 번호로 로그인',
	/** 번호 입력(4-2) */
	phoneTitle: '휴대폰 번호를 알려 주세요',
	phoneTrust: '번호는 암호화해 저장하고, 다른 사람에게는 닉네임만 보여요.',
	phoneLabel: '휴대폰 번호',
	requestCode: '인증번호 받기',
	/** 인증번호 입력(4-4) */
	otpTitle: '문자로 온 6자리를 적어 주세요',
	otpSentTo: (masked: string) => `${masked}로 보냈어요`,
	otpLabel: '인증번호',
	fixNumber: '번호 고치기',
	remaining: '남은 시간',
	resendWaiting: '다시 받기',
	resend: '인증번호 다시 받기',
	/** 닉네임 짓기(5-1). 설명·버튼은 정함(12-05, 동사 12-06 3차 "남기기") */
	nicknameTitle: '닉네임을 지어 주세요',
	nicknameLine: '다른 사람에게는 이 이름만 보이고, 나중에 바꿀 수 있어요.',
	nicknameLabel: '닉네임',
	nicknameConfirm: '이 이름으로 남기기',
	/** 얼굴(flow-01-entry.md "사람 아이콘"·5-1, 12-05). 이름 뒤는 describePerson(person-icon-parts.md 4절) */
	otherFace: '다른 얼굴',
	faceLabel: (words: string) => `내 사람 아이콘: ${words}`,
	faceNews: (words: string) => `새 얼굴: ${words}`,
	nicknameSuggestions: '닉네임 제안',
	/** 겹친 닉네임 제안의 꾸밈말(자리 값, flow-01-entry.md "문구") */
	nicknameModifiers: ['포근한', '반짝이는', '느긋한', '따끈한', '몽실한'],
	/** 오류: 엔드포인트 + 코드(web-client-ui.md 3-2) */
	errors: {
		'POST /auth/otp/request invalid_phone': '휴대폰 번호를 다시 확인해 주세요.',
		'POST /auth/otp/verify invalid_code': '문자로 온 인증번호와 같은지 다시 확인해 주세요.',
		/** 클라이언트 타이머 0:00(flows 4 오류표) */
		'otp expired': '시간이 지났으니 인증번호를 다시 받아 주세요.',
		'POST /me/profile empty': '닉네임을 적어 주세요.',
		'POST /me/profile invalid_nickname': '쓸 수 없는 닉네임이라, 다른 닉네임을 지어 주세요.',
		'POST /me/profile nickname_taken': '이미 있는 닉네임이라, 아래에서 고르거나 다른 닉네임을 지어 주세요.'
	}
} as const;
