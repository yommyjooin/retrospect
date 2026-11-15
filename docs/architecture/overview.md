# 시스템 구조

## 구성 (예정)

- `web/` — SvelteKit 웹 클라이언트. 화면만 담당하고 데이터는 전부 API로.
- `server/` — 별도 백엔드 API 서버. 웹과 나중의 스토어 앱이 같은 API를 쓴다.
  - 인증: 휴대폰 문자 OTP, 카카오 OAuth (iOS 출시 시 Apple 로그인 요건 확인)
  - 예약 작업(워커/크론): 공개일 처리, 알림 문자 발송
- DB: 미정 (ADR로 결정)

## 데이터 모델 (초안)

- **User**: id, phone(암호화), provider(phone/kakao/apple…), created_at
- **Season**: id, title, theme, object_type(tree…), reveal_at, owner_user_id, visibility(private/link/public)
- **Question**: id, season_id, text, order
- **Answer**: id, question_id, author_nickname, user_id(nullable), guest_token, body, created_at

게스트 답은 `guest_token`으로 추적하다가 인증 시 `user_id`로 묶는다.

## 보안 원칙

- 공개일(`reveal_at`) 전에는 API가 다른 사람의 답 본문을 내려주지 않는다.
- 번호는 암호화 저장, 다른 참여자에게는 닉네임만 노출.
- 인증을 쿠키에만 의존하지 않는다 (앱 웹뷰 대비).

## 플랫폼 로드맵

1. 웹 (MVP) — 초대 링크를 누르면 설치 없이 바로 열린다.
2. PWA — 홈 화면 추가, 웹 푸시 실험.
3. 스토어 앱 — Capacitor 등으로 같은 웹 코드를 감싸 출시. FCM/APNs 푸시, 유니버설 링크.

지금부터 지킬 것: API를 화면과 분리, 초대 링크는 고정된 도메인 경로로.
