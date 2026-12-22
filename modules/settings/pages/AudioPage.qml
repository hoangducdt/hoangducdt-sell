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
import "../../../lib/proc.js" as Proc

ColumnLayout {
    id: page

    readonly property var nodes: Pipewire.nodes.values
    readonly property var sinks: nodes.filter(n => n.audio && n.isSink && !n.isStream && n.name !== "sell_eq_input")
    readonly property var sources: nodes.filter(n => n.audio && !n.isSink && !n.isStream && n.name !== MicClean.nodeName)
    readonly property var streams: Audio.appStreams

    function label(n: var): string { return n.description || n.nickname || n.name; }

    spacing: Theme.spacing.small

    PwObjectTracker { objects: page.streams.concat(page.sinks).concat(page.sources) }

    property var ports: []
    property var appSinks: []
    property string sinksJson: ""
    property var routes: ({})
    onStreamsChanged: if (!portsRead.running) portsRead.running = true

    SettingTabs {
        tabs: [{ label: I18n.tr("Đầu ra"), icon: "speaker" }, { label: I18n.tr("Hiệu ứng âm thanh"), icon: "graphic_eq" }, { label: I18n.tr("Đầu vào"), icon: "mic" }, { label: I18n.tr("Ứng dụng"), icon: "apps" }]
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

            Process {
                id: portsRead
                running: true
                command: Proc.run(AP.listArgv())
                stdout: StdioCollector {
                    onStreamFinished: {
                        page.ports = AP.outputs(text);
                        page.appSinks = AP.sinks(text);
                        page.sinksJson = text;
                        inputsRead.running = true;
                    }
                }
            }
            Process { id: portSet; onExited: portsRead.running = true }
            Process {
                id: inputsRead
                command: Proc.run(AP.inputsArgv())
                stdout: StdioCollector { onStreamFinished: page.routes = AP.routes(page.sinksJson, text) }
            }
            Process { id: appMove; onExited: portsRead.running = true }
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
                            onClicked: if (!portSet.running && modelData.name !== portRow.modelData.active) {
                                portSet.command = AP.setArgv(portRow.modelData.sink, modelData.name);
                                portSet.running = true;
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
                ValueSlider { from: 0; to: 100; suffix: "%"; value: Audio.micVolume * 100; onMoved: v => Audio.setMicVolume(v / 100) }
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
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Ứng dụng" }
            StyledText { visible: page.streams.length === 0; text: I18n.tr("Không có ứng dụng nào đang phát âm thanh"); color: Theme.colors.m3onSurfaceVariant }
            Repeater {
                model: page.streams
                ColumnLayout {
                  id: appItem
                  required property var modelData
                  readonly property var route: page.routes[String(modelData.id)] ?? null
                  Layout.fillWidth: true
                  spacing: 0
                  SettingRow {
                    readonly property var modelData: appItem.modelData
                    readonly property var app: Audio.streamApp(modelData)
                    icon: "graphic_eq"
                    image: app.image
                    title: app.name
                    description: app.media
                    ValueSlider { from: 0; to: 100; suffix: "%"; value: (modelData.audio?.volume ?? 0) * 100; onMoved: v => { if (modelData.audio) modelData.audio.volume = v / 100; } }
                    IconButton { icon: modelData.audio?.muted ? "volume_off" : "volume_up"; padding: 4; onClicked: modelData.audio.muted = !modelData.audio.muted }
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
                            onClicked: if (!appMove.running && appItem.route && modelData.name !== appItem.route.sink) {
                                appMove.command = AP.moveArgv(appItem.route.input, modelData.name);
                                appMove.running = true;
                            }
                        }
                    }
                  }
                }
            }
        }
    }
}
