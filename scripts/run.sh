#!/bin/sh
# Start the shell: qs with Qt's own platform theme and the icon theme the user picked.
#   scripts/run.sh [<qs arguments>]          (none: -n -c hoangducdt)
# QT_QPA_PLATFORMTHEME=gtk3 (set for the session's apps) loads GTK into the shell, and GTK crashes
# the whole shell when monitors are turned off / on in quick succession (4.16 M#2). Qt's built-in
# theme doesn't load GTK — but then Qt doesn't know the icon theme: it is passed here, from
# gsettings (Quickshell reads QS_ICON_THEME once, at start; a theme picked later: services/Icons.qml).
QT_QPA_PLATFORMTHEME=generic
export QT_QPA_PLATFORMTHEME
t="$(gsettings get org.gnome.desktop.interface icon-theme 2>/dev/null | tr -d "'")"
[ -n "$t" ] && { QS_ICON_THEME="$t"; export QS_ICON_THEME; }
# without Qt's AT-SPI "Subscription string not handled" warning: twice a minute when accessibility is
# on (the bridge itself stays, for screen readers). A rule of the person's own comes after and wins.
# (Most of the instance log's growth — FileView's debug lines, the lock-key LEDs read every 400 ms — is
# Quickshell's own category: written to the file whatever the rules say; audit 5 R5#4.)
QT_LOGGING_RULES="qt.accessibility.atspi.warning=false${QT_LOGGING_RULES:+;$QT_LOGGING_RULES}"
export QT_LOGGING_RULES
# what dead instances left in the runtime dir (audit 3 R5#5)
"$(dirname "$0")/qs-prune.sh" 2>/dev/null
[ $# -gt 0 ] || set -- -n -c hoangducdt
exec qs "$@"
