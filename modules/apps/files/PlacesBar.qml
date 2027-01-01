import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/localsend.js" as LS
import "../../../lib/drives.js" as D
import "../../../lib/proc.js" as P
import "../../../lib/clipboard.js" as C

Item {
    id: root

    required property string here
    required property string home
    property var places: []
    property var pins: []
    property var drives: []
    property var volumes: []
    property var space: ({})
    property bool hidden: false
    property var can: null
    property var open: ({})
    property var kids: ({})
    property var pending: []
    readonly property var shownRows: FB.treeRows(rows, open, kids)
    function toggle(path: string): void {
        const next = Object.assign({}, open);
        if (next[path]) delete next[path];
        else { next[path] = true; if (!kids[path]) want(path); }
        open = next;
    }
    function want(path: string): void { if (pending.indexOf(path) < 0) pending = pending.concat([path]); pump(); }
    function pump(): void {
        if (lister.running || !pending.length) return;
        lister.base = pending[0];
        pending = pending.slice(1);
        lister.command = FB.subdirsArgv(lister.base);
        lister.running = true;
    }
    onHiddenChanged: { kids = {}; for (const p in open) want(p); }
    readonly property var spacePaths: ["/"].concat(drives.map(d => d.path))
    function measure(): void {
        if (spaceProc.running) { spaceProc.again = true; return; }
        spaceProc.again = false;
        spaceProc.command = FB.spaceArgv(spacePaths);
        spaceProc.running = true;
    }
    onSpacePathsChanged: measure()
    signal going(string path, bool newTab)
    signal unpinning(string path)
    signal menu(var place, point at)
    function visit(place: var, newTab: bool): void { if (place.dev) mount(place, newTab); else going(place.path, newTab); }
    function run(key: string, place: var): void {
        if (key === "open" || key === "tab") visit(place, key === "tab");
        else if (key === "unpin") unpinning(place.path);
        else if (key === "eject") eject(place);
        else if (key === "copy") {
            const c = C.copyTextCmd(FB.realPath(place.path));
            Quickshell.execDetached({ command: c.command, environment: c.environment });
        }
    }
    signal dropped(var urls, string dir)
    signal ejected(string path, string name)
    signal said(string text)
    function eject(place: var): void {
        const a = FB.ejectArgv({ path: place.raw, eject: place.eject });
        if (!a || ejector.running) return;
        ejector.place = place;
        ejector.command = a;
        ejector.running = true;
    }

    function look(): void {
        if (!mounts.running) mounts.running = true;
        plugged.rerun();
    }
    function mount(place: var, newTab: bool): void {
        const a = D.mountArgv(place.dev);
        if (!a || mounter.running) return;
        mounter.place = place;
        mounter.newTab = newTab;
        mounter.command = a;
        mounter.running = true;
    }

    readonly property var names: ({ DESKTOP: I18n.tr("Màn hình nền"), DOCUMENTS: I18n.tr("Tài liệu"), DOWNLOAD: I18n.tr("Tải về"), PICTURES: I18n.tr("Ảnh"), MUSIC: I18n.tr("Nhạc"), VIDEOS: I18n.tr("Video") })
    readonly property var icons: ({ DESKTOP: "desktop_windows", DOCUMENTS: "description", DOWNLOAD: "download", PICTURES: "image", MUSIC: "music_note", VIDEOS: "movie" })
    readonly property var kindIcons: ({ drive: [["drive-harddisk"], "hard_drive"], removable: [["drive-removable-media", "drive-harddisk"], "usb"], cloud: [["folder-cloud", "folder-remote"], "cloud"], network: [["folder-remote", "network-workgroup"], "lan"] })
    readonly property var special: FB.specials(home, places)
    readonly property var rows: {
        const dir = (path, name, fallback, extra) => Object.assign({ path, name, fallback, names: FB.iconNames({ d: true, p: path }, special) }, extra || {});
        const kind = d => {
            const k = d.kind === "drive" && d.path.indexOf("/run/media/") === 0 ? "removable" : d.kind;
            return { path: FB.encode(d.path), raw: d.path, name: d.name, names: kindIcons[k][0], fallback: kindIcons[k][1], disk: true, eject: d.eject };
        };
        const out = [dir(home, I18n.tr("Thư mục nhà"), "home")]
            .concat(places.filter(p => FB.SIDEBAR_KEYS.indexOf(p.key) >= 0).map(p => dir(p.path, names[p.key], icons[p.key])))
            .concat(pins.map(p => dir(p, FB.pinName(p), "folder", { pin: true })));
        if (can) out.push({ path: FB.TRASH, name: I18n.tr("Thùng rác"), names: [root.can.count > 0 ? "user-trash-full" : "user-trash", "user-trash"], fallback: "delete", flat: true });
        out.push({ head: I18n.tr("Máy tính này") }, { path: "/", name: I18n.tr("Hệ thống"), names: ["drive-harddisk-system", "drive-harddisk"], fallback: "computer", disk: true });
        for (const d of drives) if (d.kind === "drive") out.push(kind(d));
        for (const v of D.unmounted(volumes)) out.push({ path: "volume:" + v.path, dev: v.path, name: v.name, names: kindIcons.removable[0], fallback: kindIcons.removable[1] });
        const cloud = drives.filter(d => d.kind === "cloud"), net = drives.filter(d => d.kind === "network");
        if (cloud.length) out.push({ head: I18n.tr("Đám mây") });
        for (const d of cloud) out.push(kind(d));
        if (net.length) out.push({ head: I18n.tr("Mạng") });
        for (const d of net) out.push(kind(d));
        return out;
    }

    implicitWidth: 220

    Process {
        id: mounts
        command: FB.mountsArgv()
        stdout: StdioCollector { onStreamFinished: { const next = FB.drives(text); if (JSON.stringify(next) !== JSON.stringify(root.drives)) root.drives = next; } }
    }
    RerunProcess {
        id: plugged
        command: P.run(D.LIST_ARGV)
        stdout: StdioCollector { onStreamFinished: { const next = D.parse(text); if (JSON.stringify(next) !== JSON.stringify(root.volumes)) root.volumes = next; } }
    }
    Process {
        id: watcher
        running: true
        command: P.guarded(["gdbus", "monitor", "--system", "--dest", "org.freedesktop.UDisks2"])
        stdout: SplitParser { onRead: line => { if (D.isChange(line)) settle.restart(); } }
    }
    Timer { id: settle; interval: 400; onTriggered: root.look() }
    Process {
        id: mounter
        property var place: null
        property bool newTab: false
        stdout: StdioCollector { id: mountOut }
        stderr: StdioCollector { id: mountErr }
        onExited: code => {
            const at = code === 0 ? D.mountedAt(mountOut.text) : "";
            root.look();
            if (at) root.going(FB.encode(at), mounter.newTab);
            else root.said(I18n.tr("Chưa gắn được %1: %2").arg(mounter.place.name).arg(D.errorKind(mountErr.text) === "auth" ? I18n.tr("Không có quyền") : mountErr.text.trim().split("\n").pop() || I18n.tr("Lỗi không rõ")));
        }
    }
    Process {
        id: ejector
        property var place: null
        onExited: code => {
            const p = ejector.place;
            if (code === 0) { root.ejected(p.raw, p.name); root.look(); }
            else root.said(I18n.tr("Chưa tháo được %1: còn ứng dụng đang dùng hoặc cần quyền quản trị").arg(p.name));
        }
    }
    Process {
        id: lister
        property string base: ""
        stdout: StdioCollector {
            onStreamFinished: {
                root.kids = Object.assign({}, root.kids, { [lister.base]: FB.parseSubdirs(text, lister.base, root.hidden).map(k => Object.assign(k, { names: FB.iconNames({ d: true, p: k.path }, root.special), fallback: "folder" })) });
                Qt.callLater(root.pump);
            }
        }
    }
    Process {
        id: spaceProc
        property bool again: false
        stdout: StdioCollector { onStreamFinished: root.space = FB.parseSpace(text) }
        onExited: if (again) Qt.callLater(root.measure)
    }
    Timer {
        interval: 30000
        repeat: true
        running: root.visible
        onTriggered: root.measure()
    }
    Timer {
        interval: 5000
        repeat: true
        running: root.visible
        triggeredOnStart: true
        onTriggered: { if (!mounts.running) mounts.running = true; if (!watcher.running || !root.volumes.length) plugged.rerun(); }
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
                model: root.shownRows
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
                            readonly property var sp: place.disk ? root.space[place.raw || place.path] || null : null
                            readonly property var share: FB.spaceShare(sp)
                            readonly property color ink: on ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface
                            height: share ? 52 : 34
                            radius: Theme.rounding.small
                            color: on ? Theme.colors.m3secondaryContainer : "transparent"
                            readonly property real indent: (place.depth || 0) * 14
                            MaterialIcon {
                                id: chevron
                                visible: !row.place.dev && !row.place.flat
                                x: 2 + row.indent
                                y: row.share ? 10 : (row.height - height) / 2
                                icon: row.place.loading ? "progress_activity" : row.place.open ? "expand_more" : "chevron_right"
                                font.pixelSize: 16
                                color: Theme.colors.m3onSurfaceVariant
                                opacity: chevronArea.containsMouse || row.place.open ? 1 : 0.55
                                z: 2
                                MouseArea { id: chevronArea; anchors { fill: parent; margins: -4 } hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.toggle(row.place.path) }
                            }
                            SysIcon { id: glyph; x: chevron.x + 18; y: row.share ? 8 : (row.height - height) / 2; size: 20; names: row.place.names; fallback: row.place.fallback; tint: row.on ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant }
                            StyledText { id: label; anchors { left: glyph.right; leftMargin: Theme.spacing.normal; right: parent.right; rightMargin: 24 } y: row.share ? 8 : (row.height - height) / 2; text: row.place.name; elide: Text.ElideRight; marquee: false; color: row.ink }
                            Rectangle {
                                id: track
                                visible: !!row.share
                                anchors { left: label.left; right: parent.right; rightMargin: Theme.padding.normal; top: label.bottom; topMargin: 4 }
                                height: 4
                                radius: 2
                                color: Theme.colors.m3surfaceContainerHighest
                                Rectangle { width: parent.width * (row.share ? row.share.used : 0); height: parent.height; radius: 2; color: row.share && row.share.warn ? Theme.colors.m3error : Theme.colors.m3primary }
                            }
                            StyledText { visible: !!row.share; anchors { left: label.left; right: parent.right; rightMargin: Theme.padding.normal; top: track.bottom; topMargin: 2 } text: row.sp ? I18n.tr("%1 trống / %2").arg(LS.sizeText(row.sp.avail)).arg(LS.sizeText(row.sp.size)) : ""; size: "small"; elide: Text.ElideRight; marquee: false; color: Theme.colors.m3onSurfaceVariant }
                            MaterialIcon { anchors { right: parent.right; rightMargin: Theme.padding.small; verticalCenter: parent.verticalCenter } visible: !!row.place.pin; icon: "keep"; font.pixelSize: 14; color: Theme.colors.m3onSurfaceVariant }
                            StateLayer {
                                acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                                onActivated: m => {
                                    if (m.button === Qt.RightButton) root.menu(row.place, mapToItem(null, m.x, m.y));
                                    else root.visit(row.place, m.button === Qt.MiddleButton);
                                }
                            }
                            EntryDrop { enabled: row.place.path.charAt(0) === "/" || row.place.path === FB.TRASH; dir: row.place.path; onTook: (urls, dir) => root.dropped(urls, dir) }
                            IconButton {
                                anchors { right: parent.right; rightMargin: 2; top: parent.top; topMargin: row.share ? 4 : (row.height - height) / 2 }
                                visible: !!row.place.eject && !row.place.dev
                                icon: ejector.running && ejector.place && ejector.place.path === row.place.path ? "progress_activity" : "eject"
                                tooltip: I18n.tr("Tháo ổ")
                                onClicked: root.eject(row.place)
                            }
                        }
                    }
                }
            }
            Chip {
                width: parent.width
                icon: "hard_drive"
                text: I18n.tr("Quản lý ổ đĩa")
                onClicked: Quickshell.execDetached(FB.unpicked([Quickshell.shellPath("scripts/app.sh"), "disks"]))
            }
        }
    }
}
