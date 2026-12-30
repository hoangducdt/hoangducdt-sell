import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Services.Pipewire
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/sounds.js" as SL
import "../../../lib/audioports.js" as AP
import "../../../lib/audiometer.js" as AM
import "../../../lib/proc.js" as Proc

ColumnLayout {
    id: page

    readonly property var nodes: Pipewire.nodes.values
    readonly property var sinks: nodes.filter(n => n.audio && n.isSink && !n.isStream && n.name !== "sell_eq_input")
    readonly property var sources: nodes.filter(n => n.audio && !n.isSink && !n.isStream && n.name !== MicClean.nodeName)
    readonly property var streams: Audio.appStreams

    function label(n: var): string { return n.description || n.nickname || n.name; }
    function meterOf(key: string): real { return levels[key] ?? 0; }
    function setDragging(active: bool): void {
        draggingCount = Math.max(0, draggingCount + (active ? 1 : -1));
        if (draggingCount === 0 && pendingRefresh) {
            pendingRefresh = false;
            refreshTimer.restart();
        }
    }
    function toggleChannels(key: string): void {
        const next = Object.assign({}, unlockedChannels);
        next[key] = !next[key];
        unlockedChannels = next;
    }
    function setEventSound(pct: int, mute: bool): void {
        eventSound = { pct, mute, channels: eventSound.channels };
        runPactl("eventsound", AP.setEventSoundArgv(pct, mute, eventSound.channels));
    }
    function runPactl(key: string, argv: var): void {
        if (!argv || !argv.length) return;
        AP.enqueueCmd(cmdQueue, key, argv);
        drainQueue();
    }
    function drainQueue(): void {
        if (pactlAct.running) return;
        const next = AP.nextCmd(cmdQueue);
        if (!next) {
            if (draggingCount > 0) pendingRefresh = true;
            else refreshTimer.restart();
            return;
        }
        pactlAct.command = Proc.run(next);
        pactlAct.running = true;
    }
    function setIfChanged(prop: string, nextVal: var): void {
        const raw = JSON.stringify(nextVal);
        if (snapCache[prop] === raw) return;
        snapCache[prop] = raw;
        page[prop] = nextVal;
    }

    spacing: Theme.spacing.small

    PwObjectTracker { objects: page.streams.concat(page.sinks).concat(page.sources) }

    property var ports: []
    property var inputPorts: []
    property var appSinks: []
    property var sinkList: []
    property var sourceList: []
    property var routes: ({})
    property var recs: []
    property var cardList: []
    property bool showMonitors: false
    property bool meterOn: true
    property var levels: ({})
    property var unlockedChannels: ({})
    property int draggingCount: 0
    property bool pendingRefresh: false
    property var cmdQueue: AP.createQueue()
    property var snapCache: ({})
    property var eventSound: AP.parseEventSound("")
    readonly property var meterTargets: AM.targetsFor(audioTabs.current, sinkList, sourceList, streams, routes, recs, showMonitors)
    onStreamsChanged: if (draggingCount === 0 && !pactlSnap.running) pactlSnap.running = true

    Timer {
        id: refreshTimer
        interval: 200
        onTriggered: if (page.draggingCount === 0 && !pactlSnap.running) pactlSnap.running = true
    }

    Process {
        id: pactlSnap
        running: true
        command: Proc.run(AP.snapshotArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                if (page.draggingCount > 0) { page.pendingRefresh = true; return; }
                const snap = AP.parseSnapshot(text);
                page.setIfChanged("ports", AP.outputs(snap.sinks));
                page.setIfChanged("inputPorts", AP.inputPorts(snap.sources));
                page.setIfChanged("appSinks", AP.sinks(snap.sinks));
                page.setIfChanged("sinkList", AP.sinkDetails(snap.sinks));
                page.setIfChanged("sourceList", AP.sourceDetails(snap.sources));
                page.setIfChanged("routes", AP.routeDetails(snap.sinks, snap.inputs));
                page.setIfChanged("recs", AP.recordings(snap.sources, snap.outputs));
                page.setIfChanged("cardList", AP.cards(snap.cards));
            }
        }
    }
    Process { id: pactlAct; onExited: page.drainQueue() }
    Process {
        id: eventRead
        running: page.visible
        command: Proc.run(AP.eventSoundArgv(Paths.stateHome))
        stdout: StdioCollector { onStreamFinished: page.eventSound = AP.parseEventSound(text) }
    }
    Process {
        id: pactlEvents
        running: page.visible
        command: Proc.guarded(AP.subscribeArgv())
        stdout: SplitParser { onRead: line => { if (AP.isAudioEvent(line)) refreshTimer.restart(); } }
    }
    Process {
        id: meterProc
        property string following: ""
        readonly property string wanted: page.visible && page.meterOn ? page.meterTargets.join("\n") : ""
        function follow(): void {
            if (running) { if (following !== wanted) running = false; return; }
            if (!wanted) return;
            following = wanted;
            page.levels = {};
            command = Proc.guarded(AM.meterArgv(Quickshell.shellDir + "/scripts/audio-meter.py", wanted.split("\n")));
            running = true;
        }
        onWantedChanged: Qt.callLater(follow)
        onExited: if (wanted !== following) Qt.callLater(follow)
        Component.onCompleted: Qt.callLater(follow)
        stdout: SplitParser {
            onRead: line => {
                const m = AM.parseLine(line);
                if (!m) return;
                const next = Object.assign({}, page.levels);
                next[m.key] = m.level;
                page.levels = next;
            }
        }
    }

    SettingTabs {
        id: audioTabs
        tabs: [
            { label: I18n.tr("Đầu ra"), icon: "speaker" },
            { label: I18n.tr("Hiệu ứng âm thanh"), icon: "graphic_eq" },
            { label: I18n.tr("Đầu vào"), icon: "mic" },
            { label: I18n.tr("Ứng dụng"), icon: "apps" },
            { label: I18n.tr("Thu âm"), icon: "radio_button_checked" },
            { label: I18n.tr("Cấu hình"), icon: "tune" }
        ]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Đầu ra" }
            SettingRow {
                icon: "speaker"; title: I18n.tr("Thiết bị phát")
                ChipPicker {
                    options: page.sinks.map((n, i) => ({ value: i, label: page.label(n), icon: /hdmi|displayport/i.test(n.name + n.description) ? "tv" : /bluez|headset|headphone/i.test(n.name + n.description) ? "headphones" : "speaker" }))
                    value: Equalizer.active ? page.sinks.findIndex(n => n.name === (Equalizer.activeTarget || Equalizer.target)) : page.sinks.indexOf(Pipewire.defaultAudioSink)
                    onPicked: i => {
                        if (Equalizer.active) Equalizer.retarget(page.sinks[i].name);
                        else Pipewire.preferredDefaultAudioSink = page.sinks[i];
                    }
                }
            }
            SettingRow {
                icon: Audio.icon(); title: I18n.tr("Âm lượng")
                ValueSlider { from: 0; to: Audio.maxVolume * 100; suffix: "%"; value: Audio.volume * 100; onMoved: v => Audio.setVolume(v / 100) }
                StyledSwitch { checked: !Audio.muted; onToggled: Audio.toggleMute() }
            }
            SettingRow {
                icon: "volume_up"; title: I18n.tr("Âm lượng tối đa")
                description: I18n.tr("Trên 100 % khuếch đại thêm (có thể méo tiếng); phím và cuộn chuột không vượt mức này")
                CfgSlider { from: 100; to: 150; stepSize: 5; suffix: "%"; key: "audio.maxPct"; def: 100 }
            }
            SettingRow {
                icon: "linear_scale"; title: I18n.tr("Bước âm lượng"); description: I18n.tr("Mỗi nấc cuộn chuột trên bar hoặc mỗi lần bấm phím âm lượng")
                CfgSlider { from: 1; to: 20; suffix: "%"; key: "audio.stepPct"; def: 5 }
            }
            SettingRow {
                icon: "swap_vert"; title: I18n.tr("Đảo chiều cuộn âm lượng"); description: I18n.tr("Cuộn xuống để tăng")
                CfgSwitch { key: "audio.invertScroll"; def: false }
            }
            SettingRow {
                icon: "graphic_eq"; title: I18n.tr("Hiện âm lượng bằng dB"); description: I18n.tr("Trên bar: 0 dB = 100 %")
                CfgSwitch { key: "audio.showDb"; def: false }
            }
            SettingRow {
                icon: "equalizer"; title: I18n.tr("Thước đo mức âm thanh"); description: I18n.tr("Hiện thanh mức tín hiệu theo thời gian thực cho thiết bị và luồng âm thanh")
                StyledSwitch { checked: page.meterOn; onToggled: page.meterOn = checked }
            }
            SettingRow {
                icon: "visibility_off"; title: I18n.tr("Thiết bị phát ẩn khỏi danh sách nhanh")
                description: I18n.tr("Bấm để ẩn / hiện ở danh sách đầu ra của bảng âm thanh và khi chuyển đầu ra nhanh")
                Flow {
                    Layout.preferredWidth: 420
                    spacing: Theme.spacing.small
                    Repeater {
                        model: page.sinks
                        Chip {
                            required property var modelData
                            readonly property var ign: Audio.prefs.ignored
                            readonly property bool hidden: ign.indexOf(modelData.name) >= 0
                            text: page.label(modelData)
                            icon: hidden ? "visibility_off" : "visibility"
                            selected: !hidden
                            onClicked: Config.set("audio.ignoredSinks", hidden ? ign.filter(x => x !== modelData.name) : ign.concat([modelData.name]))
                        }
                    }
                }
            }

            SettingRow {
                icon: "equalizer"; title: I18n.tr("Equalizer 10 băng"); description: Equalizer.enabled ? "Preset: " + Equalizer.preset + I18n.tr(" · chỉnh trong trình phát nhạc (bấm bài hát trên bar)") : I18n.tr("Tắt")
                StyledSwitch { checked: Equalizer.enabled; onToggled: Equalizer.setEnabled(checked) }
            }

            SettingRow {
                icon: "hearing"; title: I18n.tr("Âm thanh mono"); description: I18n.tr("Gộp kênh trái và phải thành một, phát như nhau ở hai bên — khi chỉ nghe được một bên tai nghe / loa")
                StyledSwitch { checked: Equalizer.mono; onToggled: Equalizer.setMono(checked) }
            }

            SettingRow {
                icon: "lyrics"; title: I18n.tr("Lời bài hát"); description: I18n.tr("Tìm lời đồng bộ trên lrclib.net (chỉ gửi tên bài và nghệ sĩ)")
                CfgSwitch { key: "media.lyrics"; def: true }
            }

            SettingRow {
                icon: "keep"; title: I18n.tr("Trình phát ưu tiên")
                description: Media.pinned !== "" ? Media.pinned + I18n.tr(" · luôn được chọn khi đang chạy") : I18n.tr("Chưa ghim trình phát nào (ghim ở tab Media của bảng điều khiển)")
                Chip { visible: Media.pinned !== ""; text: I18n.tr("Bỏ ghim"); icon: "close"; onClicked: Config.set("media.pinnedPlayer", "") }
            }

            SettingRow {
                icon: "pause_circle"; title: I18n.tr("Dừng nhạc khi khoá màn hình hoặc máy ngủ")
                description: I18n.tr("Tạm dừng mọi trình phát đang chạy lúc đó")
                CfgSwitch { key: "media.pauseOnLock"; def: false }
            }
            SettingRow {
                visible: MediaPause.on
                icon: "play_circle"; title: I18n.tr("Phát tiếp khi mở khoá")
                description: I18n.tr("Chỉ những trình phát đã bị dừng vì khoá hoặc ngủ")
                CfgSwitch { key: "media.resumeOnUnlock"; def: false }
            }

            Repeater {
                model: page.ports
                SettingRow {
                    id: portRow
                    required property var modelData
                    icon: "settings_input_hdmi"
                    title: I18n.tr("Cổng ra: ") + modelData.label
                    Repeater {
                        model: portRow.modelData.ports
                        Chip {
                            required property var modelData
                            text: modelData.label
                            icon: modelData.name === portRow.modelData.active ? "check" : ""
                            onClicked: if (modelData.name !== portRow.modelData.active) page.runPactl("port:" + portRow.modelData.sink, AP.setArgv(portRow.modelData.sink, modelData.name))
                        }
                    }
                }
            }

            Repeater {
                model: page.sinkList
                ColumnLayout {
                    id: sinkCard
                    required property var modelData
                    readonly property string chKey: "sink:" + modelData.name
                    Layout.fillWidth: true
                    spacing: 2
                    SettingRow {
                        icon: "speaker"
                        title: sinkCard.modelData.label
                        description: sinkCard.modelData.name
                        IconButton {
                            icon: sinkCard.modelData.mute ? "volume_off" : "volume_up"
                            padding: 4
                            onClicked: page.runPactl("sinkmute:" + sinkCard.modelData.name, AP.setSinkMuteArgv(sinkCard.modelData.name, !sinkCard.modelData.mute))
                        }
                    }
                    AudioMeterBar {
                        visible: page.meterOn
                        level: page.meterOf("s:" + sinkCard.modelData.monitor)
                    }
                    AudioChannelsRow {
                        channels: sinkCard.modelData.channels
                        unlocked: !!page.unlockedChannels[sinkCard.chKey]
                        onToggled: page.toggleChannels(sinkCard.chKey)
                        onDragStateChanged: active => page.setDragging(active)
                        onApplied: pcts => page.runPactl(sinkCard.chKey, AP.setSinkVolumeArgv(sinkCard.modelData.name, pcts))
                    }
                    SettingRow {
                        visible: sinkCard.modelData.digital
                        icon: "surround_sound"
                        title: I18n.tr("Truyền thẳng codec số")
                        Flow {
                            Layout.preferredWidth: 360
                            spacing: Theme.spacing.small
                            Repeater {
                                model: AP.PASSTHROUGH_FORMATS
                                Chip {
                                    required property var modelData
                                    readonly property bool on: sinkCard.modelData.formats.indexOf(modelData.id) >= 0
                                    text: modelData.label
                                    selected: on
                                    onClicked: {
                                        const cur = sinkCard.modelData.formats.filter(f => f !== "pcm");
                                        const next = on ? cur.filter(f => f !== modelData.id) : cur.concat([modelData.id]);
                                        page.runPactl("fmt:" + sinkCard.modelData.index, AP.setSinkFormatsArgv(sinkCard.modelData.index, next));
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Hiệu ứng âm thanh" }
            SettingRow {
                icon: "volume_up"; title: I18n.tr("Âm thanh giao diện"); description: I18n.tr("Tiếng click, bật/tắt, kết nối, thông báo")
                ValueSlider { from: 0; to: 100; stepSize: 5; decimals: 0; suffix: "%"; value: Config.get("sounds.volume", 0.5) * 100; onMoved: v => Config.set("sounds.volume", Math.round(v) / 100) }
                CfgSwitch { key: "sounds.enabled"; def: true }
            }
            SettingRow {
                icon: "library_music"; title: I18n.tr("Bộ âm thanh"); description: I18n.tr("Bấm để chọn và nghe thử")
                ChipPicker {
                    options: SL.PACKS.map(p => ({ value: p.id, label: I18n.tr(p.label), icon: p.icon }))
                    value: Sounds.pack
                    onPicked: v => { Config.set("sounds.pack", v); Sounds.preview("notification", v); }
                }
            }
            Repeater {
                model: SL.EVENTS
                SettingRow {
                    required property var modelData
                    readonly property string mine: (Sounds.custom || {})[modelData.id] ?? ""
                    icon: modelData.icon
                    title: I18n.tr(modelData.label)
                    description: Sounds.converting === modelData.id ? I18n.tr("Đang chuyển tệp…")
                        : Sounds.lastError !== "" && Sounds.lastError === mine ? I18n.tr("Không đọc được tệp này")
                        : mine ? SL.baseName(mine) : I18n.tr("Theo bộ âm thanh")
                    IconButton { icon: "play_arrow"; padding: 4; tooltip: I18n.tr("Nghe thử"); onClicked: Sounds.preview(modelData.id, "") }
                    Chip {
                        text: I18n.tr("Tệp riêng"); icon: "folder_open"
                        enabled: !FilePicker.busy && Sounds.converting === ""
                        onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp âm thanh"), start: mine || "~/Music",
                                                     filters: [I18n.tr("Âm thanh") + " | *.wav *.ogg *.oga *.mp3 *.flac *.opus *.m4a *.aac", I18n.tr("Mọi tệp") + " | *"] },
                                                   p => { if (p) Sounds.setCustom(modelData.id, p); })
                    }
                    IconButton { visible: mine !== ""; icon: "restart_alt"; padding: 4; tooltip: I18n.tr("Về âm của bộ"); onClicked: Sounds.clearCustom(modelData.id) }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Đầu vào" }
            SettingRow {
                icon: "mic"; title: I18n.tr("Micro")
                ChipPicker {
                    options: page.sources.map((n, i) => ({ value: i, label: page.label(n), icon: /bluez|headset/i.test(n.name + n.description) ? "headset_mic" : "mic" }))
                    value: page.sources.findIndex(n => n.name === MicClean.sourceName)
                    onPicked: i => MicClean.select(page.sources[i])
                }
            }
            SettingRow {
                icon: Audio.micMuted ? "mic_off" : "mic"; title: I18n.tr("Âm lượng micro")
                ValueSlider { from: 0; to: 150; suffix: "%"; value: Audio.micVolume * 100; onMoved: v => Audio.setMicVolume(v / 100) }
                StyledSwitch { checked: !Audio.micMuted; onToggled: Audio.toggleMicMute() }
            }
            SettingRow {
                icon: "noise_control_on"; title: I18n.tr("Khử ồn micro")
                description: MicClean.error || (MicClean.enabled && !MicClean.running ? I18n.tr("Chưa thấy micro nào — tự chạy khi cắm micro")
                    : I18n.tr("Lọc tiếng quạt, tiếng ù và tiếng ồn nền trước khi tới ứng dụng, xử lý ngay trên máy. Khi bật, ứng dụng dùng nguồn thu “Micro đã khử ồn”; tắt thì trả lại micro cũ"))
                Chip {
                    visible: MicClean.usable
                    text: MicClean.testing === "record" ? I18n.tr("Đang ghi…") : MicClean.testing === "play" ? I18n.tr("Đang phát lại…") : I18n.tr("Nghe thử")
                    tooltip: I18n.tr("Ghi 4 giây rồi phát lại")
                    icon: MicClean.testing === "record" ? "radio_button_checked" : MicClean.testing === "play" ? "volume_up" : "play_arrow"
                    selected: MicClean.testing !== ""
                    onClicked: MicClean.test()
                }
                StyledSwitch { enabled: MicClean.usable; checked: MicClean.enabled; onToggled: MicClean.setEnabled(checked) }
            }
            SettingRow {
                icon: "hearing"; title: I18n.tr("Hiện nguồn Monitor"); description: I18n.tr("Hiện cả nguồn thu âm thanh phát ra từ loa để theo dõi hoặc ghi âm hệ thống")
                StyledSwitch { checked: page.showMonitors; onToggled: page.showMonitors = checked }
            }
            Repeater {
                model: page.inputPorts
                SettingRow {
                    id: inPortRow
                    required property var modelData
                    icon: "settings_input_component"
                    title: I18n.tr("Cổng vào: ") + modelData.label
                    Repeater {
                        model: inPortRow.modelData.ports
                        Chip {
                            required property var modelData
                            text: modelData.label
                            icon: modelData.name === inPortRow.modelData.active ? "check" : ""
                            onClicked: if (modelData.name !== inPortRow.modelData.active) page.runPactl("inport:" + inPortRow.modelData.source, AP.setSourcePortArgv(inPortRow.modelData.source, modelData.name))
                        }
                    }
                }
            }
            Repeater {
                model: page.sourceList.filter(s => page.showMonitors || !s.isMonitor)
                ColumnLayout {
                    id: srcCard
                    required property var modelData
                    readonly property string chKey: "src:" + modelData.name
                    Layout.fillWidth: true
                    spacing: 2
                    SettingRow {
                        icon: srcCard.modelData.isMonitor ? "hearing" : "mic"
                        title: srcCard.modelData.label
                        description: srcCard.modelData.name
                        IconButton {
                            icon: srcCard.modelData.mute ? "mic_off" : "mic"
                            padding: 4
                            onClicked: page.runPactl("srcmute:" + srcCard.modelData.name, AP.setSourceMuteArgv(srcCard.modelData.name, !srcCard.modelData.mute))
                        }
                    }
                    AudioMeterBar {
                        visible: page.meterOn
                        level: page.meterOf("s:" + srcCard.modelData.name)
                    }
                    AudioChannelsRow {
                        channels: srcCard.modelData.channels
                        unlocked: !!page.unlockedChannels[srcCard.chKey]
                        onToggled: page.toggleChannels(srcCard.chKey)
                        onDragStateChanged: active => page.setDragging(active)
                        onApplied: pcts => page.runPactl(srcCard.chKey, AP.setSourceVolumeArgv(srcCard.modelData.name, pcts))
                    }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Ứng dụng" }
            SettingRow {
                icon: "notifications"; title: I18n.tr("Âm thanh hệ thống")
                description: I18n.tr("Tiếng thông báo và sự kiện; giữ cho mọi lần phát sau")
                ValueSlider { from: 0; to: 150; suffix: "%"; value: page.eventSound.pct; onMoved: v => page.setEventSound(Math.round(v), page.eventSound.mute) }
                StyledSwitch { checked: !page.eventSound.mute; onToggled: page.setEventSound(page.eventSound.pct, !checked) }
            }
            StyledText { visible: page.streams.length === 0; text: I18n.tr("Không có ứng dụng nào đang phát âm thanh"); color: Theme.colors.m3onSurfaceVariant }
            Repeater {
                model: page.streams
                ColumnLayout {
                  id: appItem
                  required property var modelData
                  readonly property var route: page.routes[String(modelData.id)] ?? null
                  readonly property string chKey: "app:" + String(modelData.id)
                  Layout.fillWidth: true
                  spacing: 2
                  SettingRow {
                    readonly property var modelData: appItem.modelData
                    readonly property var app: Audio.streamApp(modelData)
                    icon: "graphic_eq"
                    image: app.image
                    title: app.name
                    description: app.media
                    ValueSlider { from: 0; to: 150; suffix: "%"; value: Audio.level(modelData) * 100; onMoved: v => { Audio.put(modelData, v / 100); refreshTimer.restart(); } }
                    IconButton { icon: modelData.audio?.muted ? "volume_off" : "volume_up"; padding: 4; onClicked: modelData.audio.muted = !modelData.audio.muted }
                  }
                  AudioMeterBar {
                    visible: page.meterOn && appItem.route !== null
                    level: appItem.route ? page.meterOf("i:" + appItem.route.input) : 0
                  }
                  AudioChannelsRow {
                    channels: appItem.route ? appItem.route.channels : []
                    unlocked: !!page.unlockedChannels[appItem.chKey]
                    onToggled: page.toggleChannels(appItem.chKey)
                    onDragStateChanged: active => page.setDragging(active)
                    onApplied: pcts => { if (appItem.route) page.runPactl(appItem.chKey, AP.setSinkInputVolumeArgv(appItem.route.input, pcts)); }
                  }
                  SettingRow {
                    visible: appItem.route !== null && page.appSinks.length > 0
                    icon: "speaker_group"
                    title: I18n.tr("Phát ra")
                    Repeater {
                        model: page.appSinks
                        Chip {
                            required property var modelData
                            text: modelData.label
                            icon: appItem.route && modelData.name === appItem.route.sink ? "check" : ""
                            onClicked: if (appItem.route && modelData.name !== appItem.route.sink) page.runPactl("move:" + appItem.route.input, AP.moveArgv(appItem.route.input, modelData.name, appItem.route.pin, modelData.serial))
                        }
                    }
                  }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Thu âm" }
            SettingRow {
                icon: "refresh"; title: I18n.tr("Luồng đang thu âm")
                description: I18n.tr("Chỉnh âm lượng, tắt tiếng và chọn nguồn thu (gồm cả Monitor) cho từng ứng dụng")
                Chip { icon: "refresh"; text: I18n.tr("Làm mới"); onClicked: pactlSnap.running = true }
            }
            StyledText { visible: page.recs.length === 0; text: I18n.tr("Không có ứng dụng nào đang thu âm"); color: Theme.colors.m3onSurfaceVariant }
            Repeater {
                model: page.recs
                ColumnLayout {
                    id: recItem
                    required property var modelData
                    readonly property string chKey: "rec:" + String(modelData.index)
                    Layout.fillWidth: true
                    spacing: 2
                    SettingRow {
                        icon: "mic"
                        title: recItem.modelData.name
                        description: recItem.modelData.media
                        ValueSlider {
                            from: 0; to: 150; suffix: "%"
                            value: recItem.modelData.volume
                            onDraggingChanged: page.setDragging(dragging)
                            onMoved: v => page.runPactl("recvol:" + recItem.modelData.index, AP.setSourceOutputVolumeArgv(recItem.modelData.index, AP.balanced(recItem.modelData.channels, v)))
                        }
                        IconButton {
                            icon: recItem.modelData.mute ? "mic_off" : "mic"
                            padding: 4
                            onClicked: page.runPactl("recmute:" + recItem.modelData.index, AP.setSourceOutputMuteArgv(recItem.modelData.index, !recItem.modelData.mute))
                        }
                    }
                    AudioMeterBar {
                        visible: page.meterOn && recItem.modelData.source !== ""
                        level: page.meterOf("s:" + recItem.modelData.source)
                    }
                    AudioChannelsRow {
                        channels: recItem.modelData.channels
                        unlocked: !!page.unlockedChannels[recItem.chKey]
                        onToggled: page.toggleChannels(recItem.chKey)
                        onDragStateChanged: active => page.setDragging(active)
                        onApplied: pcts => page.runPactl(recItem.chKey, AP.setSourceOutputVolumeArgv(recItem.modelData.index, pcts))
                    }
                    SettingRow {
                        visible: page.sourceList.length > 0
                        icon: "settings_voice"
                        title: I18n.tr("Thu từ")
                        Flow {
                            Layout.preferredWidth: 400
                            spacing: Theme.spacing.small
                            Repeater {
                                model: page.sourceList
                                Chip {
                                    required property var modelData
                                    text: modelData.label
                                    icon: modelData.name === recItem.modelData.source ? "check" : (modelData.isMonitor ? "hearing" : "mic")
                                    selected: modelData.name === recItem.modelData.source
                                    onClicked: if (modelData.name !== recItem.modelData.source) page.runPactl("recmove:" + recItem.modelData.index, AP.moveSourceOutputArgv(recItem.modelData.index, modelData.name, recItem.modelData.pin, modelData.serial))
                                }
                            }
                        }
                    }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Cấu hình" }
            SettingRow {
                icon: "tune"; title: I18n.tr("Card âm thanh")
                description: I18n.tr("Chọn hồ sơ phần cứng (A2DP, HFP, 5.1, Pro Audio, Tắt) và bù độ trễ cho từng cổng")
                Chip { icon: "refresh"; text: I18n.tr("Làm mới"); onClicked: pactlSnap.running = true }
            }
            StyledText { visible: page.cardList.length === 0; text: I18n.tr("Chưa thấy card âm thanh nào"); color: Theme.colors.m3onSurfaceVariant }
            Repeater {
                model: page.cardList
                ColumnLayout {
                    id: cardItem
                    required property var modelData
                    Layout.fillWidth: true
                    spacing: 2
                    SettingRow {
                        icon: "developer_board"
                        title: cardItem.modelData.label
                        description: cardItem.modelData.name
                    }
                    SettingRow {
                        icon: "tune"
                        title: I18n.tr("Hồ sơ")
                        Flow {
                            Layout.preferredWidth: 420
                            spacing: Theme.spacing.small
                            Repeater {
                                model: cardItem.modelData.profiles
                                Chip {
                                    required property var modelData
                                    text: modelData.label
                                    icon: modelData.name === cardItem.modelData.activeProfile ? "check" : ""
                                    selected: modelData.name === cardItem.modelData.activeProfile
                                    enabled: modelData.available || modelData.name === cardItem.modelData.activeProfile
                                    onClicked: if (modelData.name !== cardItem.modelData.activeProfile) page.runPactl("prof:" + cardItem.modelData.name, AP.setCardProfileArgv(cardItem.modelData.name, modelData.name))
                                }
                            }
                        }
                    }
                    Repeater {
                        model: cardItem.modelData.ports
                        SettingRow {
                            required property var modelData
                            icon: "av_timer"
                            title: I18n.tr("Độ trễ: ") + modelData.label
                            ValueSlider {
                                from: -500
                                to: 500
                                stepSize: 5
                                decimals: 0
                                suffix: " ms"
                                value: modelData.latencyMs
                                onDraggingChanged: page.setDragging(dragging)
                                onMoved: v => page.runPactl("lat:" + cardItem.modelData.name + ":" + modelData.name, AP.setLatencyOffsetArgv(cardItem.modelData.name, modelData.name, Math.round(v)))
                            }
                        }
                    }
                }
            }
        }
    }
}
