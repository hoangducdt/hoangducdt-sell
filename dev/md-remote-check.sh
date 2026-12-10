#!/usr/bin/env bash
# md-remote-check.sh — does Qt's MarkdownText (the AI panel's renderer) load any URL from model text once it
# went through lib/ai.js safeMarkdown? (audit 6 R2#H2). Renders each payload, filtered, in an offscreen
# TextEdit next to a local http server; prints the requests the server got. Expected: only "control-*".
#   dev/md-remote-check.sh            (needs qt6-declarative's `qml`, python3)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
w="$(mktemp -d)"; trap 'kill "$srv" 2>/dev/null || true; rm -rf "$w"' EXIT
port=$((20000 + RANDOM % 20000)) u="http://127.0.0.1:$port"
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$w" 2>"$w/http.log" >/dev/null & srv=$!
cat > "$w/t.qml" <<EOF
import QtQuick
import "file://$here/lib/ai.js" as A
Item { width: 600; height: 2000
  readonly property var payloads: [
    '<img src="$u/img.png">',
    '<table title=">" background="$u/tq.png"><tr><td>q</td></tr></table>',
    'text <td title=">" background="$u/td.png">x</td> more',
    '<p title=">" style="background-image:url($u/pstyle.png)">s</p>',
    '<span title=">"\nstyle="background:url($u/span.png)">x</span>',
    '<<img src=$u/nest.png>img src=b>',
    '![x]($u/mdimg.png)'
  ]
  Column { width: 600
    Repeater { model: payloads.length
      TextEdit { required property int index; width: 600; textFormat: TextEdit.MarkdownText; readOnly: true; text: A.safeMarkdown(payloads[index]) } }
    // control: unfiltered, must be fetched (proves the check can see a load)
    TextEdit { width: 600; textFormat: TextEdit.MarkdownText; readOnly: true; text: '<table background="$u/control-raw.png"><tr><td>x</td></tr></table>' }
  }
  Timer { interval: 4000; running: true; onTriggered: Qt.quit() }
}
EOF
sleep 0.5
QT_QPA_PLATFORM=offscreen /usr/lib/qt6/bin/qml "$w/t.qml" >/dev/null 2>&1 || true
got="$(grep -o 'GET /[^ ]*' "$w/http.log" | sort -u || true)"
printf '%s\n' "${got:-(no request)}"
grep -q control-raw <<<"$got" || { echo "md-remote-check: the control wasn't fetched — check not valid" >&2; exit 2; }
if grep -q GET < <(grep -v control- <<<"$got"); then echo "md-remote-check: FAIL — filtered text loaded a URL" >&2; exit 1; fi
echo "md-remote-check: ok"
