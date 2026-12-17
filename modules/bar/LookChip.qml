import QtQuick
import qs.theme
import qs.config
import qs.services
import qs.components
import "../../lib/quicklook.js" as QL
import "../../lib/palette.js" as Pal

// Bar module "theme" (6.46): click — light / dark; scroll — the next palette or saved preset of the
// quick list (bar.theme.items, empty = every built-in palette); right click — Settings → Appearance.
BarChip {
    id: root
    readonly property bool dark: Config.get("appearance.mode", "dark") !== "light"
    readonly property var list: QL.items(Config.get("bar.theme.items", []), Pal.presetNames(), Presets.list)
    readonly property int cur: QL.current(list, { colorSource: Config.get("appearance.colorSource", "wallpaper"), preset: Config.get("appearance.preset", "catppuccin") }, Presets.last)
    readonly property var item: cur >= 0 ? list[cur] : null

    icon: dark ? "dark_mode" : "light_mode"
    text: !item ? "" : item.kind === "palette" ? Pal.presetLabel(item.id, Config.get("appearance.userThemes", ({}))) : item.name
    onClicked: m => {
        if (m.button === Qt.RightButton) { ShellState.settingsPage = "Giao diện"; ShellState.settingsOpen = true; }
        else Config.set("appearance.mode", QL.toggleMode(Config.get("appearance.mode", "dark")));
    }
    WheelStepper {
        onStep: d => {
            const i = QL.step(root.list.length, root.cur, d > 0 ? -1 : 1);
            if (i < 0) return;
            const it = root.list[i];
            if (it.kind === "palette") { Config.set("appearance.colorSource", "preset"); Config.set("appearance.preset", it.id); }
            else Presets.apply(it.file);
        }
    }
    HoverHandler { id: hover }
    BarInfo {
        target: root
        hovered: hover.hovered
        title: (root.dark ? I18n.tr("Tối") : I18n.tr("Sáng")) + (root.text !== "" ? " · " + root.text : "")
        hint: I18n.tr("Bấm: sáng / tối · cuộn: bảng màu / preset kế tiếp · chuột phải: Giao diện")
    }
}
