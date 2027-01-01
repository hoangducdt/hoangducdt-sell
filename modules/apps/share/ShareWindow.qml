import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/shareask.js" as S

FloatingWindow {
    id: win

    readonly property var ask: S.request(Quickshell.env("SELL_SHARE") || "")
    readonly property string mode: ask ? ask.mode : ""
    readonly property var entry: S.entryOf(ask ? ask.app : "", DesktopEntries.applications.values)
    readonly property string who: entry ? entry.name : ask && ask.app ? ask.app : I18n.tr("Một ứng dụng")
    readonly property var screensList: S.ofKind(ask, S.MONITOR)
    readonly property var windowsList: S.ofKind(ask, S.WINDOW)
    readonly property var usbList: S.ofKind(ask, S.USB)
    readonly property string heading: mode === "cast" ? I18n.tr("Chia sẻ màn hình") : mode === "shot" ? I18n.tr("Chụp màn hình") : mode === "wallpaper" ? I18n.tr("Đặt hình nền") : I18n.tr("Dùng thiết bị USB")
    readonly property string said: mode === "cast" ? I18n.tr("%1 muốn xem màn hình của bạn. Chọn thứ được chia sẻ.").arg(who)
        : mode === "shot" ? I18n.tr("%1 muốn chụp màn hình. Chọn phần cần chụp.").arg(who)
        : mode === "wallpaper" ? I18n.tr("%1 muốn đặt ảnh này làm hình nền.").arg(who)
        : I18n.tr("%1 muốn dùng các thiết bị dưới đây.").arg(who)
    readonly property string doIt: mode === "cast" ? I18n.tr("Chia sẻ") : mode === "shot" ? I18n.tr("Chụp") : mode === "wallpaper" ? I18n.tr("Đặt làm hình nền") : I18n.tr("Cho phép")
    property var keys: S.first(ask)
    property bool keep: false
    property bool settled: false

    title: heading
    implicitWidth: 680
    implicitHeight: 600
    minimumSize: Qt.size(680, 600)
    maximumSize: Qt.size(680, 600)
    color: Theme.colors.m3surface
    onClosed: Qt.quit()
    Component.onCompleted: if (!ask) Qt.quit()

    function pick(key: string): void { keys = S.toggle(keys, key, ask.multiple || mode === "usb"); }
    function accept(): void {
        if (!settled || !S.ready(ask, keys)) return;
        out.setText(S.answer(keys, keep));
        out.waitForJob();
        Qt.quit();
    }

    Timer { interval: 700; running: true; onTriggered: win.settled = true }
    FileView {
        id: out
        path: Quickshell.env("SELL_SHARE_OUT") || ""
        blockWrites: true
        atomicWrites: true
        printErrors: false
    }

    Item {
        anchors.fill: parent
        focus: true
        FocusKeeper {}
        Keys.onEscapePressed: Qt.quit()
        Keys.onReturnPressed: e => { if (!e.isAutoRepeat) win.accept(); }
        Keys.onEnterPressed: e => { if (!e.isAutoRepeat) win.accept(); }

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large * 1.5
            spacing: Theme.spacing.normal

            StyledText { text: win.heading; font.pixelSize: Theme.fontSize.larger * 1.3; font.weight: 600 }
            StyledText { Layout.fillWidth: true; text: win.said; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant }

            Flickable {
                Layout.fillWidth: true
                Layout.fillHeight: true
                contentHeight: list.implicitHeight
                clip: true
                boundsBehavior: Flickable.StopAtBounds

                ColumnLayout {
                    id: list
                    width: parent.width
                    spacing: Theme.spacing.small

                    Image {
                        visible: win.mode === "wallpaper"
                        Layout.fillWidth: true
                        Layout.preferredHeight: 380
                        source: visible && win.ask.image ? "file://" + win.ask.image.split("/").map(encodeURIComponent).join("/") : ""
                        sourceSize: Qt.size(1280, 760)
                        fillMode: Image.PreserveAspectFit
                        asynchronous: true
                    }
                    RowLayout {
                        visible: win.mode === "shot"
                        spacing: Theme.spacing.small
                        Chip { icon: "desktop_windows"; text: I18n.tr("Mọi màn hình"); selected: win.keys[0] === "all"; onClicked: win.pick("all") }
                        Chip { visible: win.ask !== null && win.ask.area; icon: "crop"; text: I18n.tr("Kéo chọn vùng"); selected: win.keys[0] === "area"; onClicked: win.pick("area") }
                    }
                    StyledText { visible: win.screensList.length > 0; text: I18n.tr("Màn hình"); font.weight: 600 }
                    GridLayout {
                        Layout.fillWidth: true
                        columns: 2
                        columnSpacing: Theme.spacing.small
                        rowSpacing: Theme.spacing.small
                        Repeater {
                            model: win.screensList
                            ScreenCard {
                                required property var modelData
                                Layout.fillWidth: true
                                source: modelData
                                selected: win.keys.indexOf(modelData.key) >= 0
                                onClicked: win.pick(modelData.key)
                            }
                        }
                    }
                    StyledText { visible: win.windowsList.length > 0; Layout.topMargin: Theme.spacing.small; text: I18n.tr("Cửa sổ"); font.weight: 600 }
                    Repeater {
                        model: win.windowsList.concat(win.usbList)
                        SourceRow {
                            required property var modelData
                            Layout.fillWidth: true
                            source: modelData
                            selected: win.keys.indexOf(modelData.key) >= 0
                            onClicked: win.pick(modelData.key)
                        }
                    }
                }
            }

            RowLayout {
                visible: win.ask !== null && win.ask.keep
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; text: I18n.tr("Nhớ lựa chọn này cho lần sau"); wrapMode: Text.Wrap }
                StyledSwitch { real: win.keep; onToggled: win.keep = checked }
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                Item { Layout.fillWidth: true }
                Chip { text: I18n.tr("Từ chối"); onClicked: Qt.quit() }
                Chip { text: win.doIt; icon: "check"; selected: true; enabled: win.settled && S.ready(win.ask, win.keys); opacity: enabled ? 1 : 0.4; onClicked: win.accept() }
            }
        }
    }
}
