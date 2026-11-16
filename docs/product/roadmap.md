# 로드맵 (지금 유효한 계획)

> 독자: 사람과 에이전트. 상태: 확정. 계획이 바뀌면 이 파일만 고친다(`docs/engineering/tasks.md` "계획이 바뀔 때").
> 갱신: 2026-11-16

## 목표

- 12월 초 첫 모임에서 웹으로 시즌을 만들고, 초대하고, 답을 건다.
- 12월 25일에 트리를 함께 연다.

## 순서

| # | 작업 | 기능(features.json) | 상태 |
|---|---|---|---|
| 0 | 서버 기반, 번호 암호화(Tink) | — | 완료 (#3, #5) |
| 1 | 인증: 문자 OTP + 세션 (카카오 제외) | `auth-otp`, `auth-otp-limits`, `session` | 다음 (#7) |
| 2 | 시즌 생성, 초대 링크 API | `season-create` | 대기 |
| 3 | 게스트 답 작성, 트리 조회 API | `guest-answer`, `reveal-hidden`, `tree-view` | 대기 |
| 4 | 게스트 답 → 계정 연결 API | `guest-claim` | 대기 |
| 5 | 이름·브랜드·화면 디자인 | — | 대기 (4 전에 끝나야 6이 막히지 않음) |
| 6 | 웹 화면 (SvelteKit) | 위 기능들의 화면 | 대기 (1의 API 명세 이후 병렬 가능) |
| 7 | 인프라: GCP, Cloud Run, Cloud SQL, KMS·Secret Manager, `tink[gcpkms]`, KMS 통합 테스트 | — | 대기 (첫 모임 1주 전까지, 대표 승인) |
| 8 | 공개일 예약 작업, 알림 문자 | `reveal-notify` | 대기 (12/25 전까지) |
| 9 | 카카오 로그인 | `kakao-login` | 첫 모임 이후 |

## 대표가 미리 할 일

- 솔라피 발신번호 등록 (시간이 걸림)
- GCP 프로젝트 준비 (7 전에)
