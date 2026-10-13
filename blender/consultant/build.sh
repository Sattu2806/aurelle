#!/bin/sh
# Builds the consultant with MPFB in the isolated profile (run setup.sh once first).
. "$(dirname "$0")/env.sh"
"$BLENDER" -b --python-exit-code 1 -P "$HERE/build_consultant.py" -- "$@" 2>&1 | grep -E "GLB|PREVIEW|PAINT|SHAPEKEYS Human_|RECOLOUR|Error|Traceback|rror|File \""
