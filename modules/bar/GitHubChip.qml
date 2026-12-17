import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

// 6.149: bar module "github" — the user's open pull requests (services/GitHub.qml): their number, red
// when a PR's checks fail or it has open code-scanning alerts, amber while checks run. Tooltip: each PR.
// Click: the PR to look at (a red one: its checks page), else the PR list; right click: ask again now.
BarChip {
    id: chip
    readonly property var s: GitHub.sum
    readonly property bool shown: GitHub.ready
    visible: shown
    icon: "merge"
    text: String(s.count)
    active: s.level === "fail" || s.level === "running"
    color: s.level === "fail" ? Theme.colors.m3error : s.level === "running" ? Theme.colors.m3tertiary : Theme.colors.m3surfaceContainerHighest
    foreground: s.level === "fail" ? Theme.colors.m3onError : Theme.colors.m3onTertiary

    Component.onCompleted: GitHub.acquire()
    Component.onDestruction: GitHub.release()

    function mark(p: var): string {
        const a = GitHub.alerts[p.repo + "#" + p.number] ?? 0;
        const c = p.checks === "fail" ? "✗" : p.checks === "running" ? "…" : p.checks === "ok" ? "✓" : "·";
        return c + " " + p.repo + "#" + p.number + (p.draft ? " (" + I18n.tr("nháp") + ")" : "") + " — " + p.title
            + (a > 0 ? " · " + I18n.tr("%1 cảnh báo code scanning").arg(a) : "");
    }
    onClicked: m => {
        if (m.button === Qt.RightButton) { GitHub.refresh(); return; }
        const f = s.first;
        Qt.openUrlExternally(f ? f.url + (f.checks === "fail" ? "/checks" : "") : "https://github.com/pulls");
    }
    HoverHandler { id: hover }
    BarInfo {
        target: chip
        hovered: hover.hovered
        title: GitHub.prs.length ? "GitHub · " + GitHub.prs.length + " PR" : I18n.tr("Không có PR nào đang mở")
        text: GitHub.prs.map(p => chip.mark(p)).join("\n")
              + (GitHub.at ? (GitHub.prs.length ? "\n" : "") + I18n.tr("Cập nhật lúc %1").arg(Qt.formatTime(new Date(GitHub.at), "HH:mm")) : "")
        hint: I18n.tr("Bấm: mở PR cần xem · chuột phải: cập nhật")
    }
}
