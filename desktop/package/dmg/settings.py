# How the disk image looks. Used by dmgbuild.
import os

app = defines["app"]  # noqa: F821
files = [app]
symlinks = {"Applications": "/Applications"}
icon = os.path.join(app, "Contents/Resources/icon.icns")
background = os.path.join(defines["here"], "background.png")  # noqa: F821
icon_locations = {"IngUn Photos.app": (160, 170), "Applications": (440, 170)}
window_rect = ((200, 200), (600, 480))
default_view = "icon-view"
show_status_bar = show_tab_view = show_toolbar = show_pathbar = show_sidebar = False
icon_size = 112
text_size = 13
format = "ULFO"
