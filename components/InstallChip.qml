import QtQuick
import qs.services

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
