import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB

Item {
    id: root

    required property string here
    required property string home
    property var places: []
    signal going(string path, bool newTab)

    readonly property var names: ({ DESKTOP: I18n.tr("Màn hình nền"), DOCUMENTS: I18n.tr("Tài liệu"), DOWNLOAD: I18n.tr("Tải về"), PICTURES: I18n.tr("Ảnh"), MUSIC: I18n.tr("Nhạc"), VIDEOS: I18n.tr("Video") })
    readonly property var icons: ({ DESKTOP: "desktop_windows", DOCUMENTS: "description", DOWNLOAD: "download", PICTURES: "image", MUSIC: "music_note", VIDEOS: "movie" })
    readonly property var special: FB.specials(home, places)
    readonly property var rows: [{ icon: "home", name: I18n.tr("Thư mục nhà"), path: home }]
        .concat(places.filter(p => FB.SIDEBAR_KEYS.indexOf(p.key) >= 0).map(p => ({ icon: icons[p.key], name: names[p.key], path: p.path })))
        .concat([{ icon: "computer", name: I18n.tr("Máy tính"), path: "/" }])

    implicitWidth: 200

    Column {
        anchors { fill: parent; margins: Theme.spacing.small }
        spacing: 2
        Repeater {
            model: root.rows
            delegate: StyledRect {
                id: row
                required property var modelData
                readonly property bool on: root.here === modelData.path
                width: parent.width
                height: 36
                radius: Theme.rounding.small
                color: on ? Theme.colors.m3secondaryContainer : "transparent"
                Row {
                    anchors { fill: parent; leftMargin: Theme.padding.normal }
                    spacing: Theme.spacing.normal
                    SysIcon { anchors.verticalCenter: parent.verticalCenter; size: 20; names: FB.iconNames({ d: true, p: row.modelData.path }, root.special); fallback: row.modelData.icon; tint: row.on ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant }
                    StyledText { anchors.verticalCenter: parent.verticalCenter; text: row.modelData.name; marquee: false; color: row.on ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface }
                }
                StateLayer { onActivated: m => root.going(row.modelData.path, m.button === Qt.MiddleButton) }
            }
        }
    }
}
