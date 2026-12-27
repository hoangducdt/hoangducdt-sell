import QtQuick
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB

Item {
    id: root

    required property string here
    required property string home
    property var places: []
    property var pins: []
    property var drives: []
    signal going(string path, bool newTab)
    signal unpinning(string path)

    readonly property var names: ({ DESKTOP: I18n.tr("Màn hình nền"), DOCUMENTS: I18n.tr("Tài liệu"), DOWNLOAD: I18n.tr("Tải về"), PICTURES: I18n.tr("Ảnh"), MUSIC: I18n.tr("Nhạc"), VIDEOS: I18n.tr("Video") })
    readonly property var icons: ({ DESKTOP: "desktop_windows", DOCUMENTS: "description", DOWNLOAD: "download", PICTURES: "image", MUSIC: "music_note", VIDEOS: "movie" })
    readonly property var kindIcons: ({ drive: [["drive-harddisk"], "hard_drive"], removable: [["drive-removable-media", "drive-harddisk"], "usb"], cloud: [["folder-cloud", "folder-remote"], "cloud"], network: [["folder-remote", "network-workgroup"], "lan"] })
    readonly property var special: FB.specials(home, places)
    readonly property var rows: {
        const dir = (path, name, fallback, extra) => Object.assign({ path, name, fallback, names: FB.iconNames({ d: true, p: path }, special) }, extra || {});
        const kind = d => {
            const k = d.kind === "drive" && d.path.indexOf("/run/media/") === 0 ? "removable" : d.kind;
            return { path: d.path, name: d.name, names: kindIcons[k][0], fallback: kindIcons[k][1] };
        };
        const out = [dir(home, I18n.tr("Thư mục nhà"), "home")]
            .concat(places.filter(p => FB.SIDEBAR_KEYS.indexOf(p.key) >= 0).map(p => dir(p.path, names[p.key], icons[p.key])))
            .concat(pins.map(p => dir(p, p.slice(p.lastIndexOf("/") + 1) || p, "folder", { pin: true })));
        out.push({ head: I18n.tr("Máy tính") }, { path: "/", name: I18n.tr("Hệ thống"), names: ["drive-harddisk-system", "drive-harddisk"], fallback: "computer" });
        for (const d of drives) if (d.kind === "drive") out.push(kind(d));
        const cloud = drives.filter(d => d.kind === "cloud"), net = drives.filter(d => d.kind === "network");
        if (cloud.length) out.push({ head: I18n.tr("Đám mây") });
        for (const d of cloud) out.push(kind(d));
        if (net.length) out.push({ head: I18n.tr("Mạng") });
        for (const d of net) out.push(kind(d));
        return out;
    }

    implicitWidth: 200

    Process {
        id: mounts
        command: FB.mountsArgv()
        stdout: StdioCollector { onStreamFinished: { const next = FB.drives(text); if (JSON.stringify(next) !== JSON.stringify(root.drives)) root.drives = next; } }
    }
    Timer {
        interval: 5000
        repeat: true
        running: root.visible
        triggeredOnStart: true
        onTriggered: if (!mounts.running) mounts.running = true
    }

    Flickable {
        anchors { fill: parent; margins: Theme.spacing.small }
        contentHeight: col.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        Column {
            id: col
            width: parent.width
            spacing: 2
            Repeater {
                model: root.rows
                delegate: Loader {
                    id: slot
                    required property var modelData
                    width: col.width
                    sourceComponent: modelData.head ? headRow : placeRow
                    Component {
                        id: headRow
                        Item {
                            height: 30
                            StyledText { anchors { left: parent.left; leftMargin: Theme.padding.normal; bottom: parent.bottom; bottomMargin: 4 } text: slot.modelData.head; size: "small"; marquee: false; color: Theme.colors.m3onSurfaceVariant }
                        }
                    }
                    Component {
                        id: placeRow
                        StyledRect {
                            id: row
                            readonly property var place: slot.modelData
                            readonly property bool on: root.here === place.path
                            height: 34
                            radius: Theme.rounding.small
                            color: on ? Theme.colors.m3secondaryContainer : "transparent"
                            Row {
                                anchors { fill: parent; leftMargin: Theme.padding.normal }
                                spacing: Theme.spacing.normal
                                SysIcon { anchors.verticalCenter: parent.verticalCenter; size: 20; names: row.place.names; fallback: row.place.fallback; tint: row.on ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant }
                                StyledText { anchors.verticalCenter: parent.verticalCenter; width: row.width - 70; text: row.place.name; elide: Text.ElideRight; marquee: false; color: row.on ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface }
                            }
                            MaterialIcon { anchors { right: parent.right; rightMargin: Theme.padding.small; verticalCenter: parent.verticalCenter } visible: !!row.place.pin; icon: "keep"; font.pixelSize: 14; color: Theme.colors.m3onSurfaceVariant }
                            StateLayer {
                                onActivated: m => {
                                    if (m.button === Qt.RightButton) { if (row.place.pin) root.unpinning(row.place.path); return; }
                                    root.going(row.place.path, m.button === Qt.MiddleButton);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
