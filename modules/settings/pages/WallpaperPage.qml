import QtQuick
import Quickshell
import QtQuick.Effects
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/wallpaper.js" as W
import "../../../lib/wallrules.js" as R

ColumnLayout {
    spacing: Theme.spacing.small

    StyledRect {
        Layout.fillWidth: true
        Layout.preferredHeight: 240
        radius: Theme.rounding.large
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        clip: true
        VideoClipPreview {   // videos play (small preview copy)
            anchors.fill: parent
            radius: 0
            color: "transparent"
            path: Wallpaper.current
        }
        Chip {
            anchors.left: parent.left; anchors.bottom: parent.bottom; anchors.margins: Theme.padding.large
            text: I18n.tr("Chọn hình nền"); icon: "wallpaper"; selected: true
            onClicked: ShellState.toggle("wallpaper", "")
        }
        StyledRect {
            anchors.right: parent.right; anchors.bottom: parent.bottom; anchors.margins: Theme.padding.large
            implicitWidth: nm.implicitWidth + 20; implicitHeight: nm.implicitHeight + 10; radius: Theme.rounding.small
            color: Qt.alpha(Theme.colors.m3surface, 0.75)
            StyledText { id: nm; anchors.centerIn: parent; text: W.baseName(Wallpaper.current || "—"); size: "small" }
        }
    }

    SettingRow {
        icon: "wallpaper"; title: I18n.tr("Hiện hình nền"); description: I18n.tr("Tắt: shell không vẽ hình nền (để một trình hình nền khác lo)")
        CfgSwitch { key: "wallpaper.enabled"; def: true }
    }
    SectionTitle { text: "Thư viện" }
    SettingRow {
        icon: "folder"; title: I18n.tr("Thư mục hình nền"); description: I18n.tr("Mỗi thư mục cách nhau bằng dấu ; (hỗ trợ ~). ") + Wallpaper.files.length + I18n.tr(" tệp")
        TextBox { id: wdirs; boxWidth: 380; text: Config.get("wallpaper.dirs", []).join("; "); onCommitted: t => Config.set("wallpaper.dirs", t.split(";").map(s => s.trim()).filter(s => s)) }
        // add a folder with the system dialog
        IconButton {
            icon: "create_new_folder"; tooltip: I18n.tr("Thêm thư mục"); type: "tonal"; padding: 6
            enabled: !FilePicker.busy
            onClicked: FilePicker.pick({ folder: true, start: "~/Pictures" }, p => {
                const dirs = Config.get("wallpaper.dirs", []);
                if (p && dirs.indexOf(p) < 0) Config.set("wallpaper.dirs", dirs.concat([p]));
            })
        }
    }
    // 6.71: where pictures downloaded from the web go (services/OnlineWalls.qml)
    SettingRow {
        icon: "cloud_download"; title: I18n.tr("Thư mục lưu hình tải từ web")
        description: I18n.tr("Bing, Wallhaven, Wikimedia; để trống = thư mục online trong thư mục hình nền đầu tiên. Hiện: ") + OnlineWalls.dir
        TextBox { boxWidth: 380; text: Config.get("wallpaper.onlineDir", ""); onCommitted: t => Config.set("wallpaper.onlineDir", t.trim()) }
    }
    SettingRow {
        icon: "shuffle"; title: I18n.tr("Tự đổi hình nền"); description: I18n.tr("Ngẫu nhiên, không lặp lại cho tới khi hết vòng")
        CfgSlider { from: 1; to: 240; stepSize: 1; suffix: I18n.tr(" phút"); key: "wallpaper.rotate.minutes"; def: 30 }
        CfgSwitch { key: "wallpaper.rotate.enabled"; def: false }
    }
    SettingRow {
        icon: "blur_on"; title: I18n.tr("Thời gian chuyển"); description: I18n.tr("Crossfade giữa hai hình nền")
        CfgSlider { from: 0; to: 2000; stepSize: 50; suffix: " ms"; key: "wallpaper.transition"; def: 700 }
    }

    StyledText { text: I18n.tr("Hiệu ứng chuyển hình nền"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
    TilePicker {
        tileWidth: 150
        previewHeight: 76
        value: Config.get("wallpaper.transitionType", "random")
        options: [{ value: "random", label: I18n.tr("Ngẫu nhiên") }, { value: "fade", label: I18n.tr("Mờ dần") }, { value: "wipe", label: I18n.tr("Tách từ giữa") },
                  { value: "circle", label: I18n.tr("Vòng tròn") }, { value: "swipe", label: I18n.tr("Quét ngang") }, { value: "blinds", label: I18n.tr("Rèm") },
                  { value: "diagonal", label: I18n.tr("Chéo") }, { value: "clock", label: I18n.tr("Kim đồng hồ") }]
        // Looping mini preview: the "new" picture revealed over the "old" one with the real mask.
        preview: Item {
            id: tp
            width: parent.availWidth
            height: parent.availHeight
            readonly property var kinds: ["fade", "wipe", "circle", "swipe", "blinds", "diagonal", "clock"]
            property string kind: parent.optValue === "random" ? "circle" : parent.optValue
            property real k: 0
            // a new loop (k drops back toward 0 — its first frame is already past 0): "random" picks
            // another kind (a handler of the item itself, not a ScriptAction — the animation outlived
            // the page by a tick and ran that in a destroyed context: audit 6 R1#L1)
            property real lastK: 0
            onKChanged: {
                if (k < lastK && parent && parent.optValue === "random") kind = kinds[Math.floor(Math.random() * kinds.length)];
                lastK = k;
            }
            SequentialAnimation on k {
                id: sweep
                readonly property int sweepMs: 1400
                readonly property int restMs: 700
                loops: Animation.Infinite
                running: tp.visible && !Theme.calm
                NumberAnimation { from: 0; to: 1; duration: sweep.sweepMs; easing.type: Easing.InOutQuad }
                PauseAnimation { duration: sweep.restMs }
            }
            Rectangle { anchors.fill: parent; radius: 8; color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                MaterialIcon { anchors.centerIn: parent; icon: "landscape"; color: Theme.colors.m3outline; font.pixelSize: 30 } }
            Rectangle {
                id: newPic
                anchors.fill: parent
                radius: 8
                gradient: Gradient { orientation: Gradient.Horizontal; GradientStop { position: 0; color: Theme.colors.m3primary } GradientStop { position: 1; color: Theme.colors.m3tertiary } }
                opacity: tp.kind === "fade" ? tp.k : 1
                layer.enabled: tp.kind !== "fade"
                layer.effect: MultiEffect { maskEnabled: true; maskSource: tmask; maskThresholdMin: 0.5; maskSpreadAtMin: 0.1 }
                MaterialIcon { anchors.centerIn: parent; icon: "image"; color: Theme.colors.m3onPrimary; font.pixelSize: 30 }
            }
            RevealMask { id: tmask; anchors.fill: parent; visible: false; layer.enabled: true; reveal: tp.k; transition: tp.kind }
        }
        onPicked: v => Config.set("wallpaper.transitionType", v)
    }

    // a picture of another shape than the screen (a 16:9 video on a 21:9 screen): fill and crop,
    // or show it whole (lib/wallpaper.js FITS; videos: baked into the scaled copy)
    SettingRow {
        icon: "fit_screen"; title: I18n.tr("Khớp hình nền với màn hình")
        description: I18n.tr("Khi hình/video khác tỉ lệ màn hình (vd video 16:9 trên màn 21:9)")
    }
    TilePicker {
        id: fitTiles
        readonly property string src: Wallpaper.currentKind === "video" ? Thumbs.get(Wallpaper.current) : Wallpaper.current ? W.fileUrl(Wallpaper.current) : ""
        // the widest screen's shape (where it matters most)
        readonly property real aspect: Math.max.apply(null, Quickshell.screens.map(sc => sc.width / Math.max(1, sc.height)).concat([16 / 9]))
        tileWidth: 170; previewHeight: Math.round(158 / aspect)
        value: Config.get("wallpaper.fit", "cover")
        options: [{ value: "cover", label: I18n.tr("Lấp đầy (cắt bớt)") }, { value: "contain", label: I18n.tr("Vừa khung (viền đen)") }, { value: "blur", label: I18n.tr("Vừa khung, nền mờ") }]
        preview: FitPreview { fit: parent.optValue; source: fitTiles.src; width: parent.availWidth; height: parent.availHeight }
        onPicked: v => ScaledVideos.setFit([], v)
    }
    Repeater {
        model: Quickshell.screens.length > 1 ? Quickshell.screens : []
        SettingRow {
            required property var modelData
            readonly property string own: ScaledVideos.fitPerScreen[modelData.name] ?? ""
            Layout.leftMargin: Theme.padding.extraLarge
            icon: "desktop_windows"; title: modelData.name + (modelData.model ? " · " + modelData.model : "")
            description: modelData.width + "×" + modelData.height
            Segmented {
                value: W.FITS.indexOf(own) >= 0 ? own : "inherit"
                options: [{ value: "inherit", label: I18n.tr("Theo chung") }, { value: "cover", label: I18n.tr("Lấp đầy") }, { value: "contain", label: I18n.tr("Vừa khung") }, { value: "blur", label: I18n.tr("Nền mờ") }]
                onPicked: v => {
                    if (v !== "inherit") { ScaledVideos.setFit([modelData.name], v); return; }
                    const p = Object.assign({}, Config.get("wallpaper.fitPerScreen", ({})));
                    delete p[modelData.name]; delete p[Config.screenKey(modelData.name)];
                    Config.set("wallpaper.fitPerScreen", p);
                }
            }
        }
    }

    // 6.99: rules — the first that holds picks the wallpaper from its playlist (lib/wallrules.js)
    SectionTitle { text: "Quy tắc đổi hình nền" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Quy tắc đầu tiên đúng chọn hình từ danh sách của nó (Tự đổi hình nền xoay trong danh sách đó); không quy tắc nào đúng → trở lại hình trước. Mặt trời và thời tiết theo thành phố ở Cài đặt → Thời tiết.")
    }
    Repeater {
        id: wrules
        model: Wallpaper.rules
        WallRuleCard {
            required property var modelData
            rule: modelData
            count: wrules.count
        }
    }
    RowLayout {
        spacing: Theme.spacing.small
        Chip {
            text: I18n.tr("Thêm quy tắc"); icon: "add"
            onClicked: Config.set("wallpaper.rules", Wallpaper.rules.concat([{ name: "", match: "all", conds: [], walls: [] }]))
        }
        Chip {
            text: I18n.tr("Thêm bộ theo giờ trong ngày"); icon: "schedule"
            tooltip: I18n.tr("Sáng, chiều, tối, đêm — mỗi phần một danh sách hình")
            onClicked: Config.set("wallpaper.rules", Wallpaper.rules.concat(R.dayParts().map(r => Object.assign(r, { name: I18n.tr(r.name) }))))
        }
    }

    SectionTitle { text: "Video" }
    SettingRow {
        icon: "movie"; title: I18n.tr("Hình nền video")
        CfgSwitch { key: "wallpaper.video.enabled"; def: true }
    }
    SettingRow {
        icon: "volume_off"; title: I18n.tr("Tắt tiếng video nền")
        CfgSwitch { key: "wallpaper.video.muted"; def: true }
    }
    SettingRow {
        icon: "play_circle"; title: I18n.tr("Trình phát"); description: I18n.tr("mpvpaper mượt hơn và tự dừng khi bị che; Qt cho phép crossfade")
        Segmented { options: [{ value: "mpvpaper", label: "mpvpaper" }, { value: "qt", label: "Qt" }]; value: Config.get("wallpaper.video.backend", "mpvpaper"); onPicked: v => Config.set("wallpaper.video.backend", v) }
    }
    // a playing video costs the GPU every frame: pause it while it isn't being looked at
    SettingRow {
        icon: "pause_circle"; title: I18n.tr("Tạm dừng video để tiết kiệm GPU")
        description: I18n.tr("Luôn dừng khi khoá màn hình hoặc bật chế độ hiệu năng")
        Segmented {
            options: [{ value: "windows", label: I18n.tr("Khi có cửa sổ") }, { value: "fullscreen", label: I18n.tr("Khi toàn màn hình") }, { value: "never", label: I18n.tr("Không") }]
            value: Config.get("wallpaper.video.pause", "windows")
            onPicked: v => Config.set("wallpaper.video.pause", v)
        }
    }
    SettingRow {
        icon: "bedtime"; title: I18n.tr("Dừng video khi không dùng máy"); description: I18n.tr("Sau bấy nhiêu phút không có thao tác; chạm phím/chuột là chạy lại")
        Segmented {
            options: W.IDLE_PAUSE_MINUTES.map(m => ({ value: m, label: m ? m + I18n.tr(" phút") : I18n.tr("Tắt") }))
            value: Config.get("wallpaper.video.idlePauseMin", 0)
            onPicked: v => Config.set("wallpaper.video.idlePauseMin", v)
        }
    }
    // a paused mpvpaper still holds its decoder and buffers (lib/wallpaper.js videoRelease)
    SettingRow {
        icon: "memory"; title: I18n.tr("Giải phóng video đã dừng"); description: I18n.tr("Dừng lâu bấy nhiêu phút thì tắt trình phát để trả RAM/VRAM (hiện ảnh tĩnh); chạy lại khi cần")
        Segmented {
            options: W.RELEASE_MINUTES.map(m => ({ value: m, label: m ? m + I18n.tr(" phút") : I18n.tr("Không") }))
            value: Config.get("wallpaper.video.releaseAfterMin", W.RELEASE_DEFAULT)
            onPicked: v => Config.set("wallpaper.video.releaseAfterMin", v)
        }
    }
    // a 60 fps clip makes niri redraw 60 times a second: a 30 cap saves ~30% (lib/wallpaper.js mpvOptions)
    SettingRow {
        icon: "slow_motion_video"; title: I18n.tr("Số khung hình video nền"); description: I18n.tr("30 fps: GPU nhẹ hơn ~40% so với video 60 fps, mắt khó thấy khác (trình phát mpvpaper)")
        Segmented {
            options: [{ value: 0, label: I18n.tr("Gốc") }, { value: 30, label: "30 fps" }, { value: 24, label: "24 fps" }]
            value: Config.get("wallpaper.video.fps", 30)
            onPicked: v => Config.set("wallpaper.video.fps", v)
        }
    }
    SettingRow {
        id: resRow
        // the current video's real size; options it can't fill (on any screen) are locked
        readonly property var vinfo: Wallpaper.currentKind === "video" ? ScaledVideos.probe(Wallpaper.current) : null
        readonly property int maxH: {
            if (!vinfo) return 0;
            let m = 0;
            for (const sc of Quickshell.screens) m = Math.max(m, W.coverHeight(vinfo.w, vinfo.h, sc.width * (sc.devicePixelRatio || 1), sc.height * (sc.devicePixelRatio || 1)));
            return m;
        }
        icon: "aspect_ratio"; title: I18n.tr("Độ phân giải khi phát video")
        description: (ScaledVideos.working ? I18n.tr("Đang chuyển: ") + ScaledVideos.working.split("/").pop() + " · " : "")
            + (vinfo ? I18n.tr("Video hiện tại: ") + vinfo.w + "×" + vinfo.h + " · " : "")
            + I18n.tr("Tự động = đúng độ phân giải từng màn hình (nhẹ GPU nhất); không vượt quá độ phân giải thật của video")
        Segmented {
            value: ScaledVideos.choice
            options: [{ value: "auto", label: I18n.tr("Tự động") }].concat([720, 1080, 1440, 2160].map(h => ({ value: h, label: h === 2160 ? "4K" : h + "p", disabled: resRow.maxH > 0 && h > resRow.maxH * 1.1 }))).concat([{ value: "source", label: I18n.tr("Gốc") }])
            onPicked: v => ScaledVideos.setGlobal(v)
        }
    }
    // per screen: its own choice, or the one above
    Repeater {
        model: Quickshell.screens.length > 1 ? Quickshell.screens : []
        SettingRow {
            required property var modelData
            readonly property var own: ScaledVideos.perScreen[modelData.name]
            // this screen's own video at its own size: options it can't fill are locked
            readonly property string vpath: Wallpaper.currentFor(modelData.name)
            readonly property var vi: W.kind(vpath) === "video" ? ScaledVideos.probe(vpath) : null
            readonly property int maxH: vi ? W.coverHeight(vi.w, vi.h, modelData.width * (modelData.devicePixelRatio || 1), modelData.height * (modelData.devicePixelRatio || 1)) : 0
            Layout.leftMargin: Theme.padding.extraLarge
            icon: "desktop_windows"; title: modelData.name + (modelData.model ? " · " + modelData.model : "")
            description: Math.round(modelData.width * (modelData.devicePixelRatio || 1)) + "×" + Math.round(modelData.height * (modelData.devicePixelRatio || 1))
            Segmented {
                value: own === undefined || own === null ? "inherit" : W.resolutionChoice(own, true)
                options: [{ value: "inherit", label: I18n.tr("Theo chung") }, { value: "auto", label: I18n.tr("Tự động") }].concat([720, 1080, 1440, 2160].map(h => ({ value: h, label: h === 2160 ? "4K" : h + "p", disabled: maxH > 0 && h > maxH * 1.1 }))).concat([{ value: "source", label: I18n.tr("Gốc") }])
                onPicked: v => ScaledVideos.setChoice([modelData.name], v === "inherit" ? null : v)
            }
        }
    }
    SettingRow {
        icon: "gradient"; title: I18n.tr("Nền mờ khi mở overview niri"); description: I18n.tr("Cần include niri/sell.kdl (layer-rule)")
        CfgSwitch { key: "wallpaper.backdrop"; def: true }
    }
}
