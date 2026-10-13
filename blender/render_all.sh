#!/bin/sh
# Rebuild every piece: GLB for the viewer + the full photo set. ~1-2 min per photo on an M1.
# usage: sh blender/render_all.sh [samples] [slug ...]
cd "$(dirname "$0")/.." || exit 1
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
SAMPLES="${1:-128}"
[ $# -gt 0 ] && shift
SLUGS="${*:-aurora-necklace celestine-necklace solene-ring vela-band mira-earrings stella-studs riviere-bracelet soleil-bangle heure-watch}"
for s in $SLUGS; do
  echo "== $s"
  "$BLENDER" -b --factory-startup --python-exit-code 1 -P blender/build.py -- "$s" --glb --render hero,detail,staged --samples "$SAMPLES" 2>&1 \
    | grep -E "RENDER|GLB|SIZE|Error|Traceback"
done
