import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Services.Pipewire
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    id: page

    readonly property var nodes: Pipewire.nodes.values
    readonly property var sinks: nodes.filter(n => n.audio && n.isSink && !n.isStream && n.name !== "sell_eq_input")
    readonly property var sources: nodes.filter(n => n.audio && !n.isSink && !n.isStream)
    readonly property var streams: Audio.appStreams

    function label(n: var): string { return n.description || n.nickname || n.name; }

    spacing: Theme.spacing.small

    PwObjectTracker { objects: page.streams.concat(page.sinks).concat(page.sources) }

    SectionTitle { text: "Đầu ra" }
    SettingRow {
        icon: "speaker"; title: I18n.tr("Thiết bị phát")
        ChipPicker {
            // With the equaliser on, the default sink is the EQ; this picks the device it feeds.
            options: page.sinks.map((n, i) => ({ value: i, label: page.label(n), icon: /hdmi|displayport/i.test(n.name + n.description) ? "tv" : /bluez|headset|headphone/i.test(n.name + n.description) ? "headphones" : "speaker" }))
            value: Equalizer.enabled ? page.sinks.findIndex(n => n.name === (Equalizer.activeTarget || Equalizer.target)) : page.sinks.indexOf(Pipewire.defaultAudioSink)
            onPicked: i => {
                if (Equalizer.enabled) Equalizer.retarget(page.sinks[i].name);
                else Pipewire.preferredDefaultAudioSink = page.sinks[i];
            }
        }
    }
    SettingRow {
        icon: Audio.icon(); title: I18n.tr("Âm lượng")
        ValueSlider { from: 0; to: 100; suffix: "%"; value: Audio.volume * 100; onMoved: v => Audio.setVolume(v / 100) }
        StyledSwitch { checked: !Audio.muted; onToggled: Audio.toggleMute() }
    }

    SettingRow {
        icon: "equalizer"; title: I18n.tr("Equalizer 10 băng"); description: Equalizer.enabled ? "Preset: " + Equalizer.preset + I18n.tr(" · chỉnh trong trình phát nhạc (bấm bài hát trên bar)") : I18n.tr("Tắt")
        StyledSwitch { checked: Equalizer.enabled; onToggled: Equalizer.setEnabled(checked) }
    }

    SettingRow {
        icon: "lyrics"; title: I18n.tr("Lời bài hát"); description: I18n.tr("Tìm lời đồng bộ trên lrclib.net (chỉ gửi tên bài và nghệ sĩ)")
        StyledSwitch { checked: Config.get("media.lyrics", true); onToggled: Config.set("media.lyrics", checked) }
    }

    SectionTitle { text: "Đầu vào" }
    SettingRow {
        icon: "mic"; title: I18n.tr("Micro")
        ChipPicker {
            options: page.sources.map((n, i) => ({ value: i, label: page.label(n), icon: /bluez|headset/i.test(n.name + n.description) ? "headset_mic" : "mic" }))
            value: page.sources.indexOf(Pipewire.defaultAudioSource)
            onPicked: i => Pipewire.preferredDefaultAudioSource = page.sources[i]
        }
    }
    SettingRow {
        icon: Audio.micMuted ? "mic_off" : "mic"; title: I18n.tr("Âm lượng micro")
        ValueSlider { from: 0; to: 100; suffix: "%"; value: Audio.micVolume * 100; onMoved: v => Audio.setMicVolume(v / 100) }
        StyledSwitch { checked: !Audio.micMuted; onToggled: Audio.toggleMicMute() }
    }

    SectionTitle { text: "Ứng dụng" }
    StyledText { visible: page.streams.length === 0; text: I18n.tr("Không có ứng dụng nào đang phát âm thanh"); color: Theme.colors.m3onSurfaceVariant }
    Repeater {
        model: page.streams
        SettingRow {
            required property var modelData
            readonly property var app: Audio.streamApp(modelData)
            icon: "graphic_eq"
            image: app.image
            title: app.name
            description: app.media
            ValueSlider { from: 0; to: 100; suffix: "%"; value: (modelData.audio?.volume ?? 0) * 100; onMoved: v => { if (modelData.audio) modelData.audio.volume = v / 100; } }
            IconButton { icon: modelData.audio?.muted ? "volume_off" : "volume_up"; padding: 4; onClicked: modelData.audio.muted = !modelData.audio.muted }
        }
    }
}
