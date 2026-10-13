"""One-off: install the MPFB extension into the isolated profile and point it at the asset packs."""
import os
import shutil

import bpy

src = os.environ["AURELLE_MPFB_SRC"]
data = os.environ["AURELLE_MPFB_DATA"]
ext_root = bpy.utils.user_resource("EXTENSIONS", path="user_default", create=True)
target = os.path.join(ext_root, "mpfb")
if not os.path.isdir(target):
    shutil.copytree(src, target)
print("MPFB installed at", target)
bpy.ops.extensions.repo_refresh_all()
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
prefs = bpy.context.preferences.addons["bl_ext.user_default.mpfb"].preferences
prefs.mpfb_user_data = data
bpy.context.preferences.use_preferences_save = True
bpy.ops.wm.save_userpref()
print("MPFB user data ->", prefs.mpfb_user_data)
