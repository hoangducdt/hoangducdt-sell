import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.config
import qs.components
import ".."
import "../../../lib/maintenance.js" as Mt
import "../../../lib/welcome.js" as Wl
import "../../../lib/nextsteps.js" as Ns
import "../../../lib/launcher.js" as L
import "../../../lib/proc.js" as Proc
import "../../../lib/machine.js" as Mc
import "../../../lib/deskinfo.js" as Di

ColumnLayout {
    id: page

    readonly property var tools: [
        { cmd: "quickshell", why: I18n.tr("Chạy shell") }, { cmd: "niri", why: "Compositor" }, { cmd: "matugen", why: I18n.tr("Màu theo hình nền") },
        { cmd: "mpvpaper", why: I18n.tr("Hình nền video") }, { cmd: "ffmpegthumbnailer", why: "Thumbnail video" }, { cmd: "cliphist", why: I18n.tr("Lịch sử clipboard") },
        { cmd: "wl-copy", why: "Clipboard" }, { cmd: "qalc", why: I18n.tr("Máy tính") }, { cmd: "cava", why: "Visualiser" },
        { cmd: "ddcutil", why: I18n.tr("Độ sáng màn hình ngoài") }, { cmd: "wlsunset", why: I18n.tr("Ánh sáng đêm") }, { cmd: "nmcli", why: I18n.tr("Mạng") },
        { cmd: "powerprofilesctl", why: I18n.tr("Chế độ năng lượng") }, { cmd: "nvidia-smi", why: I18n.tr("Thông tin GPU NVIDIA") },
        { cmd: "sensors", why: I18n.tr("Nhiệt độ CPU") }, { cmd: "secret-tool", why: I18n.tr("Lưu API key AI") }, { cmd: "curl", why: "AI chat" }
    ]
    property var found: ({})
    // Bảo trì: the dotfiles installer (update / restore, run in a terminal) and the shell's restart
    property var maint: ({ dot: "", runs: [] })
    property string confirmRun: ""          // a restore asked once: the second click runs it
    readonly property string closeText: I18n.tr("Xong — Enter để đóng cửa sổ này.")

    spacing: Theme.spacing.small

    Process {
        running: true
        command: Proc.haveArgv(page.tools.map(t => t.cmd))
        stdout: StdioCollector { onStreamFinished: page.found = Proc.present(text) }
    }

    // where the installer is (its note, else ~/dotfiles) and the install runs that can be undone
    Process {
        id: maintProbe
        running: true
        command: ["sh", "-c", 'st="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt-dot/dot-dir"; d="$(cat "$st" 2>/dev/null)"; [ -x "$d/install.sh" ] || d="$HOME/dotfiles"; [ -x "$d/install.sh" ] && printf "dot\\t%s\\n" "$d"; for r in "$HOME"/.dotfiles-backup/*/manifest.tsv; do [ -f "$r" ] && printf "run\\t%s\\n" "$(basename "$(dirname "$r")")"; done; printf "real\\t%s\\n" "$(readlink -f -- "$1")"; p=$(pacman -Qqo -- "$1/shell.qml" 2>/dev/null) && printf "pkg\\t%s\\n" "$p"; true', "probe", Quickshell.shellDir]
        stdout: StdioCollector { onStreamFinished: page.maint = Mt.parse(text) }
    }
    // Settings is above the windows: the terminal / app would open under it, unseen — closed first
    function runInTerminal(cmd) { ShellState.settingsOpen = false; Quickshell.execDetached(cmd); }

    StyledRect {
        Layout.fillWidth: true
        implicitHeight: 120
        radius: Theme.rounding.large
        color: Theme.colors.m3primaryContainer
        RowLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.extraLarge
            spacing: Theme.spacing.large
            MaterialIcon { icon: "auto_awesome"; fill: 1; font.pixelSize: 56; color: Theme.colors.m3onPrimaryContainer }
            ColumnLayout {
                spacing: 2
                StyledText { text: I18n.tr("Hoàng Đức Sell"); size: "extraLarge"; font.weight: Font.Black; color: Theme.colors.m3onPrimaryContainer }
                StyledText { text: I18n.tr("Desktop shell cho niri") + " · Quickshell · MIT"; color: Theme.colors.m3onPrimaryContainer }
                StyledText { text: Quickshell.shellDir; size: "small"; color: Theme.colors.m3onPrimaryContainer }
            }
        }
    }

    // 6.83: this machine (lib/machine.js) — read when the page opens; the host name changed with hostnamectl
    property var machine: Mc.parseInfo("")
    property string hostError: ""
    Process {
        id: machineProc
        running: true
        command: ["sh", "-c", Mc.INFO_SCRIPT]
        stdout: StdioCollector { onStreamFinished: page.machine = Mc.parseInfo(text) }
    }
    Process {
        id: hostProc
        stderr: StdioCollector { id: hostErr }
        onExited: code => {
            // pkexec / polkit: the dialog dismissed is no error
            page.hostError = code === 0 ? "" : (hostErr.text.trim().split("\n").pop() || "exit " + code);
            if (!machineProc.running) machineProc.running = true;
        }
    }
    // "Có gì mới": the shell checkout's own history since the version before the last update
    // (else the latest changes); not a git checkout → nothing to show
    property var news: []

    // the sections as tabs (6.158: one shown at a time, not one long page)
    SettingTabs {
        tabs: [{ label: I18n.tr("Máy này"), icon: "computer" }, { label: I18n.tr("Bảo trì"), icon: "build" }, { label: I18n.tr("Chẩn đoán"), icon: "troubleshoot" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Máy này" }
            StyledRect {
                Layout.fillWidth: true
                implicitHeight: infoGrid.implicitHeight + Theme.padding.large * 2
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                ColumnLayout {
                    id: infoGrid
                    anchors.fill: parent
                    anchors.margins: Theme.padding.large
                    spacing: 6
                    Repeater {
                        model: [
                            { k: I18n.tr("Hệ điều hành"), v: page.machine.os },
                            { k: "Kernel", v: page.machine.kernel },
                            { k: I18n.tr("Máy"), v: page.machine.model },
                            { k: "CPU", v: page.machine.cpu + (page.machine.threads ? I18n.tr(" · %1 luồng").arg(page.machine.threads) : "") },
                            { k: "GPU", v: page.machine.gpus.join("\n") },
                            { k: "RAM", v: page.machine.memBytes ? (Math.round(page.machine.memBytes / 1073741824 * 10) / 10) + " GiB" : "" },
                            { k: I18n.tr("Đã chạy"), v: Di.uptimeText(page.machine.uptimeSec, s => I18n.tr(s)) },
                            { k: "niri · Quickshell", v: page.machine.niri + " · " + page.machine.quickshell }
                        ].filter(r => r.v && r.v !== " · ")
                        delegate: Item {
                            id: cell
                            required property var modelData
                            required property int index
                            Layout.fillWidth: true
                            implicitHeight: Math.max(kText.implicitHeight, vText.implicitHeight)
                            StyledText { id: kText; width: 150; text: cell.modelData.k; color: Theme.colors.m3onSurfaceVariant; size: "small" }
                            StyledText { id: vText; x: 150 + Theme.spacing.large; width: parent.width - x; wrapMode: Text.Wrap; text: cell.modelData.v; textFormat: Text.PlainText }
                        }
                    }
                }
            }
            SettingRow {
                icon: "dns"; title: I18n.tr("Tên máy (hostname)")
                description: page.hostError || I18n.tr("Tên trên mạng và trong dấu nhắc terminal: chữ, số và -; đổi qua hostnamectl (có thể hỏi mật khẩu)")
                TextBox {
                    id: hostBox
                    boxWidth: 200
                    text: page.machine.host
                    placeholder: page.machine.host
                    onCommitted: hostSet.clicked()
                }
                Chip {
                    id: hostSet
                    text: I18n.tr("Đổi"); icon: "edit"
                    enabled: !hostProc.running && !!Mc.validHostname(hostBox.text) && Mc.validHostname(hostBox.text) !== page.machine.host
                    onClicked: { const a = Mc.hostnameArgv(hostBox.text); if (!a) return; page.hostError = ""; hostProc.command = a; hostProc.running = true; }
                }
            }
            SettingRow {
                icon: "content_copy"; title: I18n.tr("Sao chép thông tin máy"); description: I18n.tr("Để dán vào báo lỗi: hệ điều hành, kernel, CPU, GPU, RAM, phiên bản niri và Quickshell")
                Chip { text: I18n.tr("Sao chép"); icon: "content_copy"; onClicked: Clipboard.copyText(Mc.report(page.machine)) }
            }

            // what the installer couldn't do by itself (4.16.1, lib/nextsteps.js): do it; each one leaves
            // the list by itself once done (NextSteps.refresh: checked while Settings is open)
            SectionTitle { text: "Việc còn lại sau khi cài"; visible: NextSteps.steps.length > 0 }
            StyledText {
                // ("Do it now" only when a step has the button: one installed without the installer may not)
                visible: NextSteps.steps.some(s => Ns.command(s.id, { dot: page.maint.dot, inTerminal: Mt.inTerminal, termArgv: L.terminalArgv }) !== null)
                Layout.fillWidth: true
                text: I18n.tr("Bộ cài không tự làm được (cần trình duyệt hoặc bàn phím). Bấm Làm ngay; làm xong việc nào thì việc đó tự rời danh sách.")
                size: "small"; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant
            }
            Repeater {
                model: NextSteps.steps
                Component.onCompleted: NextSteps.refresh()
                SettingRow {
                    id: stepRow
                    required property var modelData
                    readonly property var argv: Ns.command(modelData.id, { dot: page.maint.dot, terminal: Config.terminal(), closeText: page.closeText, inTerminal: Mt.inTerminal, termArgv: L.terminalArgv })
                    icon: modelData.icon; title: I18n.tr(modelData.title); description: I18n.tr(modelData.desc)
                    Chip { visible: stepRow.argv !== null; text: I18n.tr("Làm ngay"); icon: "play_arrow"; selected: true; onClicked: page.runInTerminal(stepRow.argv) }
                    // a step nothing can check (lib/nextsteps.js manual): the person says it is done
                    Chip { visible: Ns.STEPS[modelData.id]?.manual === true; text: I18n.tr("Đã làm"); icon: "check"; onClicked: NextSteps.done(modelData.id) }
                }
            }

            Process {
                running: Welcome.ready && Welcome.head !== ""
                command: Proc.run(Wl.logArgv(Quickshell.shellDir, Welcome.prev))
                stdout: StdioCollector { onStreamFinished: page.news = Wl.parseLog(text) }
            }
            SectionTitle { text: I18n.tr("Có gì mới từ lần cập nhật trước"); visible: page.news.length > 0 && Welcome.prev !== "" }
            SectionTitle { text: I18n.tr("Thay đổi gần đây"); visible: page.news.length > 0 && Welcome.prev === "" }
            // (the project's history is written in Vietnamese — audit 4 R4#F6)
            StyledText { visible: page.news.length > 0 && I18n.lang !== "vi"; text: I18n.tr("(ghi chú thay đổi viết bằng tiếng Việt)"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            StyledText { visible: page.news.length > 0; text: I18n.tr("Phiên bản %1").arg(Welcome.head); size: "small"; color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily }
            Repeater {
                model: page.news
                RowLayout {
                    required property var modelData
                    Layout.fillWidth: true
                    spacing: Theme.spacing.normal
                    StyledText { text: modelData.date; size: "small"; color: Theme.colors.m3outline; font.family: Theme.monoFamily }
                    StyledText { Layout.fillWidth: true; text: modelData.subject; size: "small"; wrapMode: Text.Wrap }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Bảo trì" }
            SettingRow {
                icon: "restart_alt"; title: I18n.tr("Khởi động lại shell")
                description: I18n.tr("Tắt rồi mở lại shell (sau khi cập nhật, hoặc khi shell chạy không bình thường). Cửa sổ của ứng dụng không bị đóng.")
                Chip { text: I18n.tr("Khởi động lại"); icon: "restart_alt"; onClicked: page.runInTerminal(Mt.restartCmd(Paths.appName, Quickshell.shellDir)) }
            }
            SettingRow {
                visible: page.maint.dot !== ""
                icon: "system_update"; title: I18n.tr("Cập nhật")
                description: I18n.tr("Tải bản mới của bộ cài và shell, liên kết lại cấu hình, kiểm tra niri. Mở trong terminal (cần mật khẩu sudo).")
                Chip { text: I18n.tr("Cập nhật"); icon: "download"; selected: true; onClicked: page.runInTerminal(Mt.updateCmd(Config.terminal(), page.maint.dot, page.closeText, I18n.lang, L.terminalArgv)) }
            }
            SettingRow {
                visible: page.maint.dot === ""
                icon: "system_update"; title: I18n.tr("Cập nhật")
                // installed from the AUR package (/usr/share — through a link from ~/.config —, no git checkout):
                // the package manager updates it (audit 5 R1#3)
                description: Mt.installKind(page.maint) === "package" ? I18n.tr("Shell cài từ gói (AUR): cập nhật cùng hệ thống bằng paru -Syu.") : I18n.tr("Không tìm thấy bộ cài hoangducdt-dot trên máy: cập nhật shell bằng git pull trong thư mục của shell.")
            }
            SettingRow {
                visible: page.maint.dot !== ""
                icon: "history"; title: I18n.tr("Khôi phục")
                description: page.maint.runs.length ? I18n.tr("Hoàn tác một lần cài (mới nhất ở trên). Muốn lùi xa hơn: hoàn tác lần lượt từ mới đến cũ. Gói đã cài vẫn giữ.") : I18n.tr("Chưa có lần cài nào để hoàn tác.")
            }
            Repeater {
                model: page.maint.dot !== "" ? page.maint.runs : []
                StyledRect {
                    id: runRow
                    required property var modelData
                    required property int index
                    Layout.fillWidth: true
                    implicitHeight: 48
                    radius: Theme.rounding.small
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: Theme.padding.normal
                        anchors.rightMargin: Theme.padding.normal
                        spacing: Theme.spacing.small
                        MaterialIcon { icon: "inventory_2"; color: Theme.colors.m3onSurfaceVariant }
                        StyledText { text: runRow.modelData.label; font.family: Theme.monoFamily }
                        StyledText { Layout.fillWidth: true; visible: runRow.index === 0; text: I18n.tr("mới nhất"); size: "small"; color: Theme.colors.m3primary }
                        Item { Layout.fillWidth: runRow.index !== 0 }
                        Chip { text: I18n.tr("Xem trước"); icon: "visibility"; onClicked: page.runInTerminal(Mt.restoreCmd(Config.terminal(), page.maint.dot, runRow.modelData.id, true, page.closeText, I18n.lang, L.terminalArgv)) }
                        Chip {
                            readonly property bool asked: page.confirmRun === runRow.modelData.id
                            text: asked ? I18n.tr("Bấm lần nữa để khôi phục") : I18n.tr("Khôi phục")
                            icon: "undo"
                            selected: asked
                            onClicked: {
                                if (!asked) { page.confirmRun = runRow.modelData.id; return; }
                                page.confirmRun = "";
                                page.runInTerminal(Mt.restoreCmd(Config.terminal(), page.maint.dot, runRow.modelData.id, false, page.closeText, I18n.lang, L.terminalArgv));
                            }
                        }
                    }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Chẩn đoán công cụ" }
            GridLayout {
                Layout.fillWidth: true
                columns: 2
                columnSpacing: Theme.spacing.small
                rowSpacing: Theme.spacing.small
                Repeater {
                    model: page.tools
                    StyledRect {
                        required property var modelData
                        readonly property bool ok: !!page.found[modelData.cmd]
                        Layout.fillWidth: true
                        implicitHeight: 44
                        radius: Theme.rounding.small
                        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: Theme.padding.normal
                            anchors.rightMargin: Theme.padding.normal
                            MaterialIcon { icon: parent.parent.ok ? "check_circle" : "error"; fill: 1; color: parent.parent.ok ? Theme.colors.m3primary : Theme.colors.m3error }
                            StyledText { text: parent.parent.modelData.cmd; font.family: Theme.monoFamily }
                            StyledText { Layout.fillWidth: true; text: parent.parent.modelData.why; size: "small"; color: Theme.colors.m3onSurfaceVariant; horizontalAlignment: Text.AlignRight }
                        }
                    }
                }
            }
            StyledText { text: I18n.tr("Thiếu công cụ? Chạy scripts/install-deps.sh"); size: "small"; color: Theme.colors.m3outline }
        }
    }
}
