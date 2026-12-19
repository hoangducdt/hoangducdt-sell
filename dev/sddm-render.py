#!/usr/bin/env python3
# Render the SDDM theme (sddm/hoangducdt/Main.qml) off screen to a PNG, without SDDM: a staged theme
# folder (scripts/sddm-install.sh stage …) is loaded with its theme.conf + theme.conf.user as the
# `config` context object (no user / session models: the card shows the name field).
#   python3 dev/sddm-render.py <staged theme dir> <out.png> [width height]
# Needs PySide6 (pip install pyside6); QT_QPA_PLATFORM=offscreen is set here.
import configparser
import os
import sys
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtCore import QUrl, QTimer
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import QQmlPropertyMap
from PySide6.QtQuick import QQuickView

theme, out = sys.argv[1], sys.argv[2]
w, h = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1920, 1080)
app = QGuiApplication(sys.argv)
cfg = QQmlPropertyMap()
for f in ("theme.conf", "theme.conf.user"):
    p = configparser.ConfigParser(interpolation=None)
    p.optionxform = str
    if p.read(os.path.join(theme, f)) and p.has_section("General"):
        for k, v in p.items("General"):
            cfg.insert(k, v[1:-1].replace('\\"', '"').replace("\\\\", "\\") if len(v) > 1 and v[0] == v[-1] == '"' else v)
view = QQuickView()
view.rootContext().setContextProperty("config", cfg)
view.setResizeMode(QQuickView.SizeRootObjectToView)
view.resize(w, h)
view.setSource(QUrl.fromLocalFile(os.path.join(theme, "Main.qml")))
if view.status() == QQuickView.Error:
    for e in view.errors(): print(e.toString(), file=sys.stderr)
    sys.exit(1)
view.show()
def grab():
    view.grabWindow().save(out)
    app.quit()
QTimer.singleShot(1500, grab)
sys.exit(app.exec())
