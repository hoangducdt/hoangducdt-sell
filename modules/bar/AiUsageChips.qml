import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.config
import qs.services
import qs.components
import "../../lib/aiusage.js" as U

// 6.139.3: bar module "aiusage" — a chip per AI coding tool that is installed, switched on (Settings →
// AI) and has numbers: the percent of its tightest window, tinted by level (70 % / 90 %). Tooltip: each
// window (5 hours, week, per model group) and the time left before it resets. Click: read again.
GridLayout {
    id: root
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property bool vertical: Theme.barVerticalFor(barScreen)
    // tool → lib/aiusage.js summary (AiUsage.now: a reset passing shows at once)
    readonly property var sums: {
        const n = AiUsage.now, out = {};
        for (const t of ["claude", "codex", "antigravity"]) out[t] = U.summary(AiUsage.usage[t] ?? null, n);
        return out;
    }
    readonly property var tools: U.shown(sums, AiUsage.have, {
        claude: Config.get("aiUsage.claude", true), codex: Config.get("aiUsage.codex", true), antigravity: Config.get("aiUsage.antigravity", true) })
    readonly property var names: ({ claude: "Claude", codex: "Codex", antigravity: "Antigravity" })

    function kindName(w: var): string {
        const k = w.kind === "5h" ? I18n.tr("5 giờ") : w.kind === "week" ? I18n.tr("Tuần") : w.kind;
        return w.group ? k + " (" + w.group + ")" : k;
    }
    function leftText(ms: real): string {
        const l = U.left(ms, AiUsage.now);
        if (!l) return "";
        return l.d > 0 ? I18n.tr("%1 ngày %2 giờ").arg(l.d).arg(l.h)
             : l.h > 0 ? I18n.tr("%1 giờ %2 phút").arg(l.h).arg(l.m)
             : I18n.tr("%1 phút").arg(l.m);
    }
    function tip(t: string): string {
        const s = root.sums[t];
        if (!s) return "";
        const lines = [names[t]];
        for (const w of s.windows) {
            const l = leftText(w.resetsAt);
            lines.push(kindName(w) + ": " + Math.round(w.used) + "%" + (l ? " · " + I18n.tr("đặt lại sau %1").arg(l) : ""));
        }
        const at = AiUsage.usage[t]?.at;
        if (at) lines.push(I18n.tr("Cập nhật lúc %1").arg(Qt.formatTime(new Date(at), "HH:mm")));
        return lines.join("\n") + "\n" + I18n.tr("Bấm: cập nhật");
    }

    visible: tools.length > 0
    flow: vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rowSpacing: Theme.spacing.small
    columnSpacing: Theme.spacing.small

    Component.onCompleted: AiUsage.acquire()
    Component.onDestruction: AiUsage.release()

    Repeater {
        model: root.tools
        BarChip {
            id: chip
            required property string modelData
            readonly property var sum: root.sums[modelData]
            icon: "data_usage"
            text: (root.vertical ? "" : root.names[modelData] + " ") + (sum ? sum.top : 0) + "%"
            active: !!sum && sum.level !== "ok"
            color: !sum || sum.level === "ok" ? Theme.colors.m3surfaceContainerHighest : sum.level === "high" ? Theme.colors.m3error : Theme.colors.m3tertiary
            foreground: sum && sum.level === "high" ? Theme.colors.m3onError : Theme.colors.m3onTertiary
            onClicked: AiUsage.refresh()
            HoverHandler { id: hover }
            Tooltip {
                target: chip
                hovered: hover.hovered
                text: root.tip(chip.modelData)
            }
        }
    }
}
