import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/playengine.js" as E
import "../../../lib/player.js" as P
import "../../../lib/playconvert.js" as C
import "../../../lib/viewer.js" as V
import "../../../lib/datefmt.js" as Df
import "../../../lib/proc.js" as Proc
import "../../../lib/playlan.js" as L
import "../../../lib/firewall.js" as F

FloatingWindow {
    id: win

    required property Engine engine
    property var eq: ({ gains: [] })
    property var handlers: []
    property string section: "open"
    property string problem: ""
    readonly property string file: engine.s.path
    readonly property bool local: file.startsWith("/")
    property var marks: []
    property bool mixed: false
    signal eqAsked(var e)
    signal marksAsked(var list)
    signal queueAsked(string what, var a, var b)
    signal addressAsked(string text)
    signal fileAsked
    signal jumpAsked(real ms)
    signal appAsked(string id)

    readonly property var sections: [["open", "public", I18n.tr("Mở")], ["sound", "equalizer", I18n.tr("Âm thanh")], ["picture", "palette", I18n.tr("Hình ảnh")], ["convert", "transform", I18n.tr("Chuyển đổi")], ["cast", "cast", I18n.tr("Phát lên TV")], ["queue", "queue_music", I18n.tr("Danh sách phát")], ["marks", "bookmark", I18n.tr("Dấu trang")], ["sync", "timer", I18n.tr("Độ trễ, bảng mã")], ["info", "info", I18n.tr("Thông tin")]]
    function show(name: string): void { problem = ""; section = name; visible = true; if (name === "sync" || name === "info") engine.learn(); if (name === "open") { address.field.forceActiveFocus(); looker.running = true; } else if (name === "jump") when.field.forceActiveFocus(); else if (name === "picture") reread(); else if (name === "convert") limits(); else if (name === "cast") { Firewall.watching = true; if (!lan.devices.length && !lan.searching) lan.find(); } }
    readonly property var door: F.PRESETS.find(p => p.id === "tv")
    readonly property bool shut: section === "cast" && Firewall.on && Firewall.readable && !F.presetOn(Firewall.rules, door)
    LanLink { id: lan }

    visible: false
    title: I18n.tr("Trình phát")
    implicitWidth: 700
    implicitHeight: 580
    minimumSize: Qt.size(700, 580)
    maximumSize: Qt.size(700, 580)
    color: Theme.colors.m3surface

    readonly property var pictureNames: [["brightness", I18n.tr("Độ sáng")], ["contrast", I18n.tr("Tương phản")], ["saturation", I18n.tr("Độ đậm màu")], ["gamma", "Gamma"], ["hue", I18n.tr("Sắc độ")]]
    property var picture: ({})
    function reread(): void { picture = Object.assign({}, picture); }
    function tint(name: string, v: int): void { picture = Object.assign({}, picture, { [name]: v }); engine.put(name, v); }

    property var cameras: []
    Process { id: looker; command: Proc.run(E.camerasArgv()); stdout: StdioCollector { onStreamFinished: win.cameras = E.cameras(text) } }
    Timer { interval: 1000; repeat: true; running: win.visible && (win.section === "info" || win.section === "sync"); onTriggered: win.engine.learn() }
    function late(name: string, text: string): void {
        const v = E.delay(text);
        if (v === null) { problem = I18n.tr("Nhập số mili giây, ví dụ -250"); return; }
        problem = "";
        engine.put(name, v);
        engine.learn();
    }
    function mark(): void { marksAsked(P.markAt(marks, engine.now(), markName.text)); markName.text = ""; }

    property string kind: "h264"
    property int size: 0
    property string dir: ""
    property real part: -1
    property string made: ""
    function limits(): void { if (!dir) dir = local ? V.dirOf(file) : engine.videos; }
    function convert(): void {
        const from = E.moment(fromBox.text), to = E.moment(toBox.text);
        if ((fromBox.text && from < 0) || (toBox.text && to < 0) || (from >= 0 && to >= 0 && to <= from)) { problem = I18n.tr("Thời điểm chưa đúng, ví dụ 1:02:30"); return; }
        const end = to >= 0 ? to : engine.s.length / 1000, start = Math.max(0, from), ranged = from >= 0 || to >= 0;
        const a = C.argv({ file, kind, size, dir, from: ranged ? start : -1, to: ranged ? end : -1 });
        if (!a) return;
        problem = "";
        made = "";
        part = 0;
        job.seconds = end - start;
        job.command = Proc.guarded(a);
        job.running = true;
    }
    Process {
        id: job
        property real seconds: 0
        property bool stopped: false
        onStarted: stopped = false
        stdout: SplitParser { onRead: line => { const p = C.progress(line, job.seconds); if (p?.out) win.made = p.out; else if (p) win.part = p.part; } }
        stderr: StdioCollector { id: jobErr }
        onExited: code => { win.part = -1; if (code !== 0 && !stopped) win.problem = I18n.tr("Không chuyển đổi được") + ": " + jobErr.text.trim().split("\n").pop(); }
    }

    Item {
        anchors.fill: parent
        focus: true
        Keys.onEscapePressed: win.visible = false
        ColumnLayout {
            anchors { fill: parent; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            Flow {
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                Repeater {
                    model: win.sections
                    Chip { required property var modelData; icon: modelData[1]; text: modelData[2]; selected: win.section === modelData[0]; onClicked: win.show(modelData[0]) }
                }
            }
            StyledText { visible: text !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; text: win.problem || lan.problem || (win.section === "cast" ? Firewall.error : ""); color: Theme.colors.m3error }

            ColumnLayout {
                visible: win.section === "open"
                Layout.fillWidth: true
                spacing: Theme.spacing.normal
                StyledText { text: I18n.tr("Địa chỉ video, nhạc, danh sách kênh (http, rtsp, rtmp, srt, udp, smb, sftp…)"); Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant }
                RowLayout {
                    spacing: Theme.spacing.small
                    InputPill { id: address; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: "https://…"; onAccepted: win.addressAsked(text) }
                    Chip { icon: "play_arrow"; text: I18n.tr("Phát"); enabled: address.text.trim() !== ""; onClicked: win.addressAsked(address.text) }
                }
                StyledText { text: I18n.tr("Đĩa trong ổ"); color: Theme.colors.m3onSurfaceVariant }
                Flow {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Chip { icon: "album"; text: "DVD"; onClicked: win.addressAsked("dvd://") }
                    Chip { icon: "album"; text: "Blu-ray"; onClicked: win.addressAsked("bd://") }
                    Chip { icon: "album"; text: I18n.tr("CD nhạc"); onClicked: win.addressAsked("cdda://") }
                    Chip { icon: "folder_open"; text: I18n.tr("Chọn video hoặc nhạc"); onClicked: win.fileAsked() }
                    Repeater {
                        model: win.cameras
                        Chip { required property var modelData; icon: "videocam"; text: modelData.name; onClicked: win.addressAsked(modelData.address) }
                    }
                    Chip { visible: win.file.startsWith("av://"); icon: "mic"; text: I18n.tr("Kèm tiếng micrô"); onClicked: win.engine.run(["audio-add", "av://pulse:default", "select"]) }
                }
            }

            ColumnLayout {
                visible: win.section === "open"
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: Theme.spacing.small
                RowLayout {
                    spacing: Theme.spacing.small
                    IconButton { visible: lan.trail.length > 0; icon: "arrow_upward"; tooltip: I18n.tr("Thư mục cha"); onClicked: lan.up() }
                    StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: lan.trail.length ? lan.trail.map(t => t.title).join(" / ") : I18n.tr("Máy chủ phim, nhạc trong mạng"); color: Theme.colors.m3onSurfaceVariant }
                    Chip { visible: lan.trail.length === 0; icon: "search"; text: lan.searching ? I18n.tr("Đang tìm…") : I18n.tr("Tìm"); enabled: !lan.searching; onClicked: { Firewall.watching = true; lan.find(); } }
                }
                ListView {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    Layout.minimumHeight: 90
                    clip: true
                    boundsBehavior: Flickable.StopAtBounds
                    model: lan.trail.length ? lan.items : lan.devices.filter(d => d.kind === "server").map(d => ({ id: d.id, title: d.name, server: true, folder: true }))
                    delegate: StyledRect {
                        id: entry
                        required property var modelData
                        width: ListView.view.width
                        height: 34
                        radius: Theme.rounding.small
                        color: "transparent"
                        RowLayout {
                            anchors { fill: parent; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal }
                            spacing: Theme.spacing.small
                            MaterialIcon { icon: entry.modelData.server ? "dns" : entry.modelData.folder ? "folder" : (entry.modelData.mime || "").startsWith("audio/") ? "music_note" : "movie"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
                            StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: entry.modelData.title }
                            StyledText { visible: !!entry.modelData.length; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: Df.duration((entry.modelData.length || 0) / 1000) }
                        }
                        StateLayer {
                            onActivated: {
                                const m = entry.modelData;
                                if (m.server) lan.enter(m.id, "0", m.title);
                                else if (m.folder) lan.enter(lan.trail[lan.trail.length - 1].id, m.id, m.title);
                                else win.addressAsked(m.url);
                            }
                        }
                    }
                }
            }

            ColumnLayout {
                visible: win.section === "cast"
                Layout.fillWidth: true
                spacing: Theme.spacing.normal
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: win.file ? (win.local ? V.nameOf(win.file) : win.file) : I18n.tr("Mở một tệp trước rồi chọn thiết bị") }
                Flow {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Repeater {
                        model: lan.devices.filter(d => d.kind !== "server")
                        Chip { required property var modelData; icon: L.KINDS[modelData.kind]; text: modelData.name; enabled: L.castable(win.file); selected: lan.casting && lan.cast.id === modelData.id; onClicked: { win.engine.put("pause", true); lan.play(modelData.id, win.file, win.engine.s.title || V.nameOf(win.file), win.engine.now()); } }
                    }
                    Chip { icon: "search"; text: lan.searching ? I18n.tr("Đang tìm…") : I18n.tr("Tìm"); enabled: !lan.searching; onClicked: lan.find() }
                }
                StyledText { visible: !lan.searching && !lan.devices.some(d => d.kind !== "server"); Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr("Chưa thấy TV hay loa nào. Bật thiết bị và để chung mạng với máy này") }
                RowLayout {
                    visible: win.shut
                    spacing: Theme.spacing.small
                    StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; text: I18n.tr("Tường lửa đang chặn: TV không lấy được tệp từ máy này") }
                    Chip { icon: "shield"; text: I18n.tr("Cho phép trong mạng nhà"); enabled: !Firewall.busy; onClicked: win.problem = Firewall.run("add", win.door.specs) }
                }
                RowLayout {
                    visible: lan.casting
                    spacing: Theme.spacing.small
                    IconButton { icon: lan.cast.state === "playing" ? "pause" : "play_arrow"; type: "tonal"; disabled: lan.cast.state === "loading"; onClicked: lan.send({ op: lan.cast.state === "playing" ? "pause" : "play" }) }
                    StyledText { text: Df.duration((lan.cast.position || 0) / 1000) }
                    StyledSlider { id: remote; Layout.fillWidth: true; to: Math.max(1, lan.cast.length || 1); Binding on value { when: !remote.pressed; value: lan.cast.position || 0 } onPressedChanged: if (!pressed) lan.send({ op: "seek", to: value }) }
                    StyledText { text: Df.duration((lan.cast.length || 0) / 1000) }
                    MaterialIcon { icon: "volume_up"; font.pixelSize: 18 }
                    StyledSlider { Layout.preferredWidth: 90; value: 0.5; onPressedChanged: if (!pressed) lan.send({ op: "volume", to: value }) }
                    IconButton { icon: "stop"; tooltip: I18n.tr("Dừng"); onClicked: lan.stop() }
                }
            }

            RowLayout {
                visible: win.section === "jump"
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                InputPill { id: when; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: "1:02:30"; onAccepted: go.clicked() }
                Chip { id: go; icon: "schedule"; text: I18n.tr("Tới thời điểm…"); onClicked: { const t = E.moment(when.text); if (t < 0) win.problem = I18n.tr("Thời điểm chưa đúng, ví dụ 1:02:30"); else win.jumpAsked(t * 1000); } }
            }

            Flow {
                visible: win.section === "with"
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                Repeater {
                    model: win.section === "with" ? win.handlers.filter(h => (h.id || h).toString().indexOf("dev.hoangducdt.sell.play") < 0) : []
                    Chip { required property var modelData; icon: "open_in_new"; text: modelData.name || modelData.id; onClicked: win.appAsked(modelData.id) }
                }
            }

            ColumnLayout {
                visible: win.section === "sound"
                Layout.fillWidth: true
                spacing: Theme.spacing.normal
                Flow {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Chip { icon: "equalizer"; text: I18n.tr("Bật"); selected: win.eq.on; onClicked: win.eqAsked(Object.assign({}, win.eq, { on: !win.eq.on })) }
                    Repeater {
                        model: E.PRESETS
                        Chip { required property var modelData; text: I18n.tr(modelData.label); selected: win.eq.on && modelData.gains.every((g, i) => g === win.eq.gains[i]); onClicked: win.eqAsked(Object.assign({}, win.eq, { on: true, gains: modelData.gains.slice() })) }
                    }
                }
                RowLayout {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 190
                    Repeater {
                        model: 11
                        ColumnLayout {
                            id: band
                            required property int index
                            readonly property real level: index === 0 ? win.eq.pre : win.eq.gains[index - 1] ?? 0
                            Layout.fillWidth: true
                            Layout.preferredWidth: 1
                            Layout.fillHeight: true
                            StyledText { Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; size: "small"; text: (band.level > 0 ? "+" : "") + band.level }
                            VSlider {
                                Layout.alignment: Qt.AlignHCenter
                                Layout.fillHeight: true
                                from: -E.GAIN; to: E.GAIN; stepSize: 1
                                value: band.level
                                onMoved: v => { const g = win.eq.gains.slice(); if (band.index) g[band.index - 1] = v; win.eqAsked(Object.assign({}, win.eq, { on: true, pre: band.index ? win.eq.pre : v, gains: g })); }
                            }
                            StyledText { Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: band.index === 0 ? I18n.tr("Tổng") : E.BANDS[band.index - 1] >= 1000 ? E.BANDS[band.index - 1] / 1000 + "k" : E.BANDS[band.index - 1] }
                        }
                    }
                }
                Flow {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Repeater {
                        model: [["level", I18n.tr("Giữ âm lượng đều")], ["squeeze", I18n.tr("Nén tiếng to nhỏ")], ["wide", I18n.tr("Mở rộng âm trường")]]
                        Chip { required property var modelData; text: modelData[1]; selected: win.eq[modelData[0]] === true; onClicked: win.eqAsked(Object.assign({}, win.eq, { [modelData[0]]: !win.eq[modelData[0]] })) }
                    }
                }
            }

            GridLayout {
                visible: win.section === "picture"
                Layout.fillWidth: true
                columns: 3
                columnSpacing: Theme.spacing.normal
                Repeater {
                    model: win.pictureNames
                    StyledText { required property var modelData; required property int index; Layout.row: index; Layout.column: 0; text: modelData[1] }
                }
                Repeater {
                    model: win.pictureNames
                    StyledSlider { required property var modelData; required property int index; Layout.row: index; Layout.column: 1; Layout.fillWidth: true; from: -100; to: 100; stepSize: 1; value: win.picture[modelData[0]] ?? 0; onMoved: win.tint(modelData[0], Math.round(value)) }
                }
                Repeater {
                    model: win.pictureNames
                    StyledText { required property var modelData; required property int index; Layout.row: index; Layout.column: 2; Layout.preferredWidth: 40; horizontalAlignment: Text.AlignRight; text: win.picture[modelData[0]] ?? 0 }
                }
                Chip { Layout.row: 5; Layout.column: 1; icon: "restart_alt"; text: I18n.tr("Về mặc định"); onClicked: { for (const p of win.pictureNames) win.tint(p[0], 0); } }
            }

            ColumnLayout {
                visible: win.section === "convert"
                Layout.fillWidth: true
                spacing: Theme.spacing.normal
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: win.local ? V.nameOf(win.file) : I18n.tr("Chỉ chuyển đổi được tệp trên máy; luồng mạng thì dùng Ghi luồng đang phát") }
                Flow {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Repeater {
                        model: C.KINDS
                        Chip { required property var modelData; text: I18n.tr(modelData.label); selected: win.kind === modelData.id; onClicked: win.kind = modelData.id }
                    }
                }
                Flow {
                    visible: C.takesSize(win.kind)
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Repeater {
                        model: C.SIZES
                        Chip { required property int modelData; text: modelData ? modelData + "p" : I18n.tr("Cỡ gốc"); selected: win.size === modelData; onClicked: win.size = modelData }
                    }
                }
                RowLayout {
                    spacing: Theme.spacing.small
                    StyledText { text: I18n.tr("Từ") }
                    InputPill { id: fromBox; Layout.preferredWidth: 120; implicitHeight: 36; fontSize: Theme.fontSize.normal; placeholder: "0:00" }
                    StyledText { text: I18n.tr("đến") }
                    InputPill { id: toBox; Layout.preferredWidth: 120; implicitHeight: 36; fontSize: Theme.fontSize.normal; placeholder: Df.duration(win.engine.s.length / 1000) }
                    Item { Layout.fillWidth: true }
                    Chip { visible: win.part < 0; enabled: win.local; icon: "transform"; text: I18n.tr("Chuyển đổi"); onClicked: win.convert() }
                    Chip { visible: win.part >= 0; icon: "close"; text: I18n.tr("Dừng") + " · " + Math.round(win.part * 100) + "%"; onClicked: { job.stopped = true; job.running = false; } }
                }
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; visible: win.made !== ""; text: I18n.tr("Đã lưu vào") + " " + win.made }
            }
            QueuePanel {
                visible: win.section === "queue"
                Layout.fillWidth: true
                Layout.fillHeight: true
                entries: win.engine.s.list
                current: win.engine.s.index
                mixed: win.mixed
                onPicked: i => win.queueAsked("pick", i, null)
                onDropped: i => win.queueAsked("drop", i, null)
                onMoved: (from, delta) => win.queueAsked("move", from, delta)
                onAdded: paths => win.queueAsked("append", paths, null)
                onAdding: win.queueAsked("add", null, null)
                onAddingFolder: win.queueAsked("folder", null, null)
                onShuffling: win.queueAsked("shuffle", null, null)
                onSaving: win.queueAsked("save", null, null)
                onClearing: win.queueAsked("clear", null, null)
            }

            RowLayout {
                visible: win.section === "marks"
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                InputPill { id: markName; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: I18n.tr("Tên, không bắt buộc"); onAccepted: win.mark() }
                Chip { icon: "bookmark_add"; text: I18n.tr("Đánh dấu chỗ này"); enabled: win.file !== ""; onClicked: win.mark() }
            }
            ListView {
                visible: win.section === "marks"
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                model: win.marks
                delegate: StyledRect {
                    id: spot
                    required property var modelData
                    required property int index
                    width: ListView.view.width
                    height: 40
                    radius: Theme.rounding.small
                    color: "transparent"
                    StateLayer { onActivated: win.engine.seek(spot.modelData[0]) }
                    RowLayout {
                        anchors { fill: parent; leftMargin: Theme.padding.normal }
                        spacing: Theme.spacing.normal
                        StyledText { text: Df.duration(spot.modelData[0] / 1000); color: Theme.colors.m3primary; font.family: Theme.monoFamily }
                        StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: spot.modelData[1] || I18n.tr("Dấu %1").arg(spot.index + 1) }
                        IconButton { padding: 4; iconSize: 18; icon: "close"; tooltip: I18n.tr("Xoá dấu này"); onClicked: win.marksAsked(win.marks.filter((x, i) => i !== spot.index)) }
                    }
                }
            }

            GridLayout {
                visible: win.section === "sync"
                Layout.fillWidth: true
                columns: 3
                columnSpacing: Theme.spacing.normal
                rowSpacing: Theme.spacing.normal
                StyledText { text: I18n.tr("Tiếng chậm hơn hình (ms)") }
                InputPill { id: soundLate; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: String(Math.round((win.engine.facts["audio-delay"] || 0) * 1000)); onAccepted: { win.late("audio-delay", text); text = ""; } }
                Chip { text: I18n.tr("Đặt"); onClicked: soundLate.accepted() }
                StyledText { text: I18n.tr("Phụ đề chậm hơn hình (ms)") }
                InputPill { id: textLate; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: String(Math.round((win.engine.facts["sub-delay"] || 0) * 1000)); onAccepted: { win.late("sub-delay", text); text = ""; } }
                Chip { text: I18n.tr("Đặt"); onClicked: textLate.accepted() }
            }
            StyledText { visible: win.section === "sync"; Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr("Số âm là sớm hơn. Mở tệp khác thì về 0.") }
            StyledText { visible: win.section === "sync"; text: I18n.tr("Bảng mã chữ của phụ đề") }
            Flow {
                visible: win.section === "sync"
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                Repeater {
                    model: E.CODEPAGES
                    Chip { required property var modelData; text: I18n.tr(modelData[0]); selected: win.engine.facts["sub-codepage"] === modelData[1]; onClicked: { win.engine.put("sub-codepage", modelData[1]); win.engine.run(["sub-reload"]); win.engine.learn(); } }
                }
            }

            Flickable {
                visible: win.section === "info"
                Layout.fillWidth: true
                Layout.fillHeight: true
                contentHeight: factRows.implicitHeight
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                Column {
                    id: factRows
                    width: parent.width
                    spacing: Theme.spacing.small
                    StyledText { width: parent.width; elide: Text.ElideMiddle; font.weight: Font.Medium; text: win.file || I18n.tr("Chưa mở tệp nào") }
                    Repeater {
                        model: win.section === "info" && win.file ? E.details(win.engine.facts) : []
                        Row {
                            required property var modelData
                            width: factRows.width
                            spacing: Theme.spacing.normal
                            StyledText { width: 150; text: I18n.tr(parent.modelData[0]); color: Theme.colors.m3onSurfaceVariant }
                            StyledText { width: parent.width - 150 - parent.spacing; wrapMode: Text.Wrap; text: parent.modelData[1] }
                        }
                    }
                }
            }
            Item { visible: ["open", "queue", "marks", "info"].indexOf(win.section) < 0; Layout.fillHeight: true }
        }
    }
}
