# #766 초대 글·질문 (서버 절: #768)

## 서버 (backend-dev, 12-25)

한 일
- `server/app/content/question_sets.json`의 `year_end` 질문을 계약 표(`seasons.md` `GET /season-options`)의 12개로 바꿨다. 문장은 계약 표에서 정규식으로 뽑아 JSON과 같은지 비교했다(같음). 구역은 1–5번 `past`, 6–8번 `present`, 9–12번 `future`. `reveal_question`과 다른 세트는 그대로.
- `server/app/features/seasons/api.py`: `_SET_QUESTIONS_MAX`를 10에서 `service._BEFORE_REVEAL_MAX`(30, `POST /seasons`의 공개 전 질문 상한)로 바꿨다. 같은 값을 두 곳에 두지 않는다.
- 단위 시험: `test_zone_interval_internals.py`의 구역 기대값(5·3·4)과 "넘치는 세트" 사례(11개 → 31개)를 고쳤다. `server/README.md`의 "질문 10개 이하"를 30개로 고쳤다.

결정
- DB·마이그레이션·OpenAPI 모양 변경 없음(데이터 파일과 상수만).

검사: ruff, format, mypy, 단위(`test_zone_interval_internals`, `test_season_settings_internals`, `test_openapi`), 인수(`test_season_options.py`) 통과. 전체는 CI.
