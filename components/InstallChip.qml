import QtQuick
import qs.services

// 5.96.1: the Install button of a feature that needs repo packages (docs/5.96-settings-no-dev-notes.md):
// Software.installPackages (pkexec pacman, the password asked in a dialog, the log in Settings → Phần mềm),
// "Đang cài…" while that job runs, "Thử lại" after it failed; installed() once pacman ended well, for the
// feature to look again (its own check).
Chip {
    id: root
    property var packages: []
    signal installed()

    readonly property bool mine: !!Software.job?.packages && Software.job.packages.join(" ") === packages.join(" ")
    text: mine && Software.job.running ? I18n.tr("Đang cài…") : mine && Software.job.code !== 0 ? I18n.tr("Thử lại") : I18n.tr("Cài")
    icon: mine && Software.job.running ? "hourglass_top" : "download"
    selected: true
    enabled: !Software.busy
    onClicked: Software.installPackages(packages)

    Connections {
        target: Software
        function onPackagesInstalled(names: var): void { if (names.join(" ") === root.packages.join(" ")) root.installed(); }
    }
}
