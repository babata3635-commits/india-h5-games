#!/usr/bin/env bash
# Shaadi Sajao 美术/音效/音乐一键重跑。用法：bash build.sh [临时目录，默认 /tmp/shaadi-art] [自检图输出目录，可省]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
TMP="${1:-/tmp/shaadi-art}"
CHECK="${2:-}"
FONT="$REPO/content/art/fonts/Baloo2-Variable.woff2"
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
cd "$HERE"
rm -rf "$TMP/svg" "$TMP/png"
python3 art.py "$TMP/svg"                                  # 代码绘制全部 SVG + layout.json
node render.cjs "$TMP/svg" "$TMP/png" "$FONT"              # Playwright 批量渲染 PNG
python3 pack.py "$TMP/png" "$TMP/svg" "$REPO"              # 图集 / 背景 WebP / layout.json → games/shaadi/assets
python3 sfx.py "$REPO/games/shaadi/assets/audio"           # 音效
python3 music.py "$REPO"                                   # 背景音乐 music / music_venue
python3 compose.py "$TMP/png" "$TMP/svg" "$TMP/comp" mix   # 场景摆满效果图（封面要用）
node lobby.cjs "$TMP/png" "$TMP/comp" "$FONT" "$TMP/lobby" # 大厅封面/横幅/海报
for k in cover:covers banner:banners poster:posters; do
  python3 -c "from PIL import Image; import sys; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], 'WEBP', quality=84, method=6)" \
    "$TMP/lobby/${k%%:*}.png" "$REPO/apps/lobby/public/${k##*:}/shaadi.webp"
done
if [ -n "$CHECK" ]; then python3 check.py "$TMP" "$CHECK"; fi  # 自检总览图
echo done
