#!/usr/bin/env bash
# 一键重新生成 Bazaar Jodi 全部素材。用法：bash build.sh [临时目录，默认 /tmp/bazaar-art]
set -e
cd "$(dirname "$0")"
TMP=${1:-/tmp/bazaar-art}
REPO=../../../..
rm -rf "$TMP/svg" "$TMP/png"
python3 art.py "$TMP/svg"
node render.cjs "$TMP/svg" "$TMP/png" ../../fonts
python3 fit.py "$TMP/png"
python3 pack.py "$TMP/png" "$REPO"
python3 sfx.py "$REPO/games/bazaar/assets/audio"
python3 ../music.py "$REPO" bazaar
node lobby.cjs "$TMP/png" ../../fonts "$TMP/lobby"
python3 pack_lobby.py "$TMP/lobby" "$REPO"
python3 preview.py "$TMP/png" "$REPO" "$TMP/preview"
