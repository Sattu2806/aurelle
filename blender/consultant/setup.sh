#!/bin/sh
. "$(dirname "$0")/env.sh"
mkdir -p "$BLENDER_USER_CONFIG" "$BLENDER_USER_SCRIPTS" "$BLENDER_USER_EXTENSIONS" "$BLENDER_USER_DATAFILES"
"$BLENDER" -b --python-exit-code 1 -P "$HERE/setup_mpfb.py" 2>&1 | grep -E "MPFB|Error|Traceback|rror"
