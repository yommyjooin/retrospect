#!/usr/bin/env bash
# Galmuri14를 짧은 도장 글자(web-client-ui.md 1-2)에 쓰는 글자만 남겨 static/fonts에 둔다.
# 글자 목록: scripts/galmuri-chars.txt(ASCII 인쇄 문자는 늘 넣는다). 도장 글자를 더하면 목록에 넣고 다시 돌린다.
# 필요: pyftsubset(fonttools). brotli 없이 되게 woff(zlib)로 만든다. 글자가 적어 크기 차이는 작다(약 9KB).
# 결과 파일은 커밋한다. CI는 이 스크립트를 돌리지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
src=node_modules/galmuri/dist/Galmuri14.ttf
out=static/fonts/galmuri14-stamp.woff
pyftsubset "$src" \
	--text-file=scripts/galmuri-chars.txt \
	--unicodes="U+0020-007E,U+00B7" \
	--layout-features='*' \
	--flavor=woff \
	--output-file="$out"
cp node_modules/galmuri/dist/LICENSE.txt static/fonts/Galmuri-OFL.txt
ls -l "$out"
