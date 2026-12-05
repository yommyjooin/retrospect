# 디자인 도구

준비(한 번): `pip install playwright` (Chrome이 없으면 `python -m playwright install chromium`), `bash design/tools/fonts.sh`

점검:
```
python design/tools/check.py design/current/a4-zones.html            # 두 테마 점검
python design/tools/check.py design/current/*.html --shots /tmp/shots  # 점검 + 스크린샷(레포 밖)
```
점검 항목: 콘솔 오류, 48px 미만 터치 대상, 13px 미만 글자, WCAG AA 대비. 하나라도 있으면 종료 코드 1.
숫자로 판정되는 것만 본다. "흥미로운가, 원칙에 맞나"는 사람·에이전트가 스크린샷으로 본다.
