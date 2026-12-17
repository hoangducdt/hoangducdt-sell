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
// 6.155.2: the info is a drawer out of the bar (BarInfo); Claude Code shows even without numbers —
// its drawer turns its statusline hook on.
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
        claude: Config.get("aiUsage.claude", true), codex: Config.get("aiUsage.codex", true), antigravity: Config.get("aiUsage.antigravity", true) }, U.KEEP)
    readonly property var names: ({ claude: "Claude Code", codex: "Codex", antigravity: "Antigravity" })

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
    function level(used: real): string { return used >= 90 ? "high" : used >= 70 ? "warn" : "ok"; }
    // 6.155.2: the drawer's rows — a meter per window, the time left under it
    function winRows(t: string): var {
        const s = root.sums[t];
        if (!s) return [];
        return s.windows.map(w => {
            const l = leftText(w.resetsAt);
            return { label: kindName(w), value: Math.round(w.used) + " %", progress: w.used / 100, level: level(w.used),
                     note: l ? I18n.tr("đặt lại sau %1").arg(l) : "" };
        });
    }
    function body(t: string): string {
        if (root.sums[t]) {
            const at = AiUsage.usage[t]?.at;
            return at ? I18n.tr("Cập nhật lúc %1").arg(Qt.formatTime(new Date(at), "HH:mm")) : "";
        }
        // Codex without numbers (kept by U.shown): it writes its limits into a session's log
        if (t === "codex") return I18n.tr("Chưa có số liệu: Codex ghi hạn mức vào log của phiên làm việc — hạn mức hiện sau phiên Codex đầu tiên (vd hỏi trong tab AI).");
        // Claude Code without numbers (kept by U.shown): how to connect it
        if (AiUsage.hookError !== "") return I18n.tr("Không bật được statusline: %1").arg(AiUsage.hookError);
        return AiUsage.claudeHooked
            ? I18n.tr("Đã bật statusline — số liệu hiện sau lần trả lời kế tiếp của Claude Code.")
            : I18n.tr("Chưa có số liệu: hạn mức của Claude Code đọc qua statusline của nó (đang tắt).");
    }

    readonly property bool shown: tools.length > 0
    visible: shown
    flow: vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rowSpacing: Theme.spacing.small
    columnSpacing: Theme.spacing.small

    Component.onCompleted: { AiUsage.acquire(); AiUsage.checkHook(); }
    Component.onDestruction: AiUsage.release()

    Repeater {
        model: root.tools
        BarChip {
            id: chip
            required property string modelData
            readonly property var sum: root.sums[modelData]
            // the maker's icon + the percent (the name: the drawer's title)
            readonly property var ic: U.icon(modelData, n => Icons.path(n, true))
            image: ic.image
            icon: ic.fallback
            text: sum ? sum.top + "%" : "–"
            active: !!sum && sum.level !== "ok"
            color: !sum || sum.level === "ok" ? Theme.colors.m3surfaceContainerHighest : sum.level === "high" ? Theme.colors.m3error : Theme.colors.m3tertiary
            foreground: sum && sum.level === "high" ? Theme.colors.m3onError : Theme.colors.m3onTertiary
            onClicked: { if (sum) AiUsage.refresh(); else { ShellState.settingsPage = "Trợ lý AI"; ShellState.settingsOpen = true; } }
            HoverHandler { id: hover }
            BarInfo {
                target: chip
                hovered: hover.hovered
                title: root.names[chip.modelData] + (chip.sum ? " · " + chip.sum.top + " %" : "")
                text: root.body(chip.modelData)
                rows: root.winRows(chip.modelData)
                hint: chip.sum ? I18n.tr("Bấm: cập nhật") : I18n.tr("Bấm: Cài đặt → Trợ lý AI")
                actions: chip.modelData === "claude" && !chip.sum && !AiUsage.claudeHooked && !AiUsage.hookBusy ? [{ icon: "link", label: I18n.tr("Bật statusline") }] : []
                onTriggered: AiUsage.setHook(true)
            }
        }
    }
}
