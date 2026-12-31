#!/bin/sh
QT_QPA_PLATFORMTHEME=generic
export QT_QPA_PLATFORMTHEME
t="$(gsettings get org.gnome.desktop.interface icon-theme 2>/dev/null | tr -d "'")"
[ -n "$t" ] && { QS_ICON_THEME="$t"; export QS_ICON_THEME; }
QT_LOGGING_RULES="qt.accessibility.atspi.warning=false${QT_LOGGING_RULES:+;$QT_LOGGING_RULES}"
export QT_LOGGING_RULES
"$(dirname "$0")/qs-prune.sh" 2>/dev/null
[ $# -gt 0 ] || (setsid "${SELL_BROWSER_LINK:-$(dirname "$0")/browser-link.sh}" >/dev/null 2>&1 &)
[ $# -gt 0 ] || (setsid "${SELL_FILE_PORTAL:-$(dirname "$0")/file-portal.sh}" auto >/dev/null 2>&1 &)
[ $# -gt 0 ] || set -- -n -c hoangducdt
exec qs "$@"
