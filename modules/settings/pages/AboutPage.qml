import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import ".."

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

    spacing: Theme.spacing.small

    Process {
        running: true
        command: ["sh", "-c", 'for c in "$@"; do command -v "$c" >/dev/null && echo "$c"; done', "sh", ...page.tools.map(t => t.cmd)]
        stdout: StdioCollector {
            onStreamFinished: {
                const f = {};
                for (const l of text.split("\n")) if (l) f[l] = true;
                page.found = f;
            }
        }
    }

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
                StyledText { text: "Desktop shell cho niri · Quickshell · AGPL-3.0"; color: Theme.colors.m3onPrimaryContainer }
                StyledText { text: Quickshell.shellDir; size: "small"; color: Theme.colors.m3onPrimaryContainer }
            }
        }
    }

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
