import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../../lib/disks.js" as D
import "../../../lib/sysinfo.js" as Sys

Item {
    id: root

    required property var helper
    property string mode: ""
    property var targetBlock: null
    property var targetDrive: null
    property real freeOffset: 0
    property real freeMaxSize: 0
    property string scheme: "gpt"
    property string fsType: "ext4"
    property string labelText: ""
    property string partNameText: ""
    property string partTypeId: ""
    property string flagsText: "0"
    property string sizeMbText: ""
    property bool eraseZero: false
    property bool useLuks: false
    property string passText: ""
    property string newPassText: ""
    property string confirmText: ""
    property string imageFile: ""
    property var capInfo: null
    property var smartData: null

    readonly property bool open: mode !== ""
    readonly property bool needConfirm: mode === "formatDisk" || mode === "formatPart" || mode === "deletePart" || mode === "restoreImage" || mode === "benchWrite"
    readonly property bool confirmed: !needConfirm || D.confirmMatches(confirmText, targetBlock)

    visible: open
    anchors.fill: parent
    z: 60

    function close(): void {
        mode = "";
        passText = "";
        newPassText = "";
        confirmText = "";
        capInfo = null;
    }

    function openMode(m: string, blk: var, drv: var, off: real, maxSz: real): void {
        targetBlock = blk || null;
        targetDrive = drv || null;
        freeOffset = off || 0;
        freeMaxSize = maxSz || 0;
        scheme = "gpt";
        fsType = "ext4";
        labelText = blk ? (blk.idLabel || "") : "";
        partNameText = blk ? (blk.partName || "") : "";
        partTypeId = blk ? (blk.partType || "") : "";
        flagsText = blk ? String(blk.partFlags || 0) : "0";
        sizeMbText = maxSz > 0 ? String(Math.floor(maxSz / (1024 * 1024))) : (blk ? String(Math.floor((blk.size || 0) / (1024 * 1024))) : "");
        eraseZero = false;
        useLuks = false;
        passText = "";
        newPassText = "";
        confirmText = "";
        imageFile = "";
        capInfo = null;
        mode = m;
        if (m === "formatPart" || m === "createPart") checkFormatCap(fsType);
        if (m === "smart" && drv) helper.send(D.smartDetailLine(helper.nextId++, drv.path));
    }

    function checkFormatCap(fs: string): void {
        fsType = fs;
        capInfo = null;
        if (fs) helper.send(D.canFormatLine(helper.nextId++, fs));
    }

    function submit(): void {
        if (!confirmed) return;
        const id = helper.nextId++;
        if (mode === "formatDisk") {
            helper.send(D.formatDiskLine(id, targetBlock, scheme, eraseZero));
        } else if (mode === "formatPart") {
            helper.send(D.formatPartLine(id, targetBlock, fsType, labelText, useLuks, passText, eraseZero));
        } else if (mode === "createPart") {
            const bytes = Math.min(freeMaxSize, Math.max(1048576, Math.floor((Number(sizeMbText) || 0) * 1024 * 1024)));
            helper.send(D.createPartLine(id, targetBlock, freeOffset, bytes, partTypeId, partNameText, fsType, labelText, useLuks, passText, eraseZero));
        } else if (mode === "deletePart") {
            helper.send(D.deletePartLine(id, targetBlock));
        } else if (mode === "editPart") {
            helper.send(D.editPartLine(id, targetBlock.path, { name: partNameText, partType: partTypeId, flags: Number(flagsText) || 0, label: labelText }));
        } else if (mode === "resizePart") {
            const bytes = Math.max(1048576, Math.floor((Number(sizeMbText) || 0) * 1024 * 1024));
            helper.send(D.resizePartLine(id, targetBlock, bytes));
        } else if (mode === "unlock") {
            helper.send(D.unlockLine(id, targetBlock.path, passText));
        } else if (mode === "changePass") {
            helper.send(D.changePassLine(id, targetBlock.path, passText, newPassText));
        } else if (mode === "restoreImage") {
            helper.send(D.restoreLine(id, targetBlock, imageFile));
        } else if (mode === "benchWrite") {
            helper.send(D.benchmarkLine(id, targetBlock, true));
        }
        close();
    }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.4 }
    MouseArea { anchors.fill: parent; onClicked: root.close() }

    StyledRect {
        anchors.centerIn: parent
        width: Math.min(620, parent.width - Theme.spacing.large * 2)
        height: Math.min(580, dlgCol.implicitHeight + Theme.padding.large * 2)
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }

        ColumnLayout {
            id: dlgCol
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.small

            RowLayout {
                Layout.fillWidth: true
                StyledText {
                    Layout.fillWidth: true; size: "larger"; font.weight: Font.Medium
                    text: root.mode === "formatDisk" ? I18n.tr("Định dạng cả ổ đĩa")
                        : root.mode === "createPart" ? I18n.tr("Tạo phân vùng mới")
                        : root.mode === "formatPart" ? I18n.tr("Định dạng phân vùng")
                        : root.mode === "deletePart" ? I18n.tr("Xoá phân vùng")
                        : root.mode === "editPart" ? I18n.tr("Sửa thuộc tính phân vùng")
                        : root.mode === "resizePart" ? I18n.tr("Đổi cỡ phân vùng")
                        : root.mode === "unlock" ? I18n.tr("Mở khoá LUKS")
                        : root.mode === "changePass" ? I18n.tr("Đổi mật khẩu LUKS")
                        : root.mode === "restoreImage" ? I18n.tr("Phục hồi ảnh đĩa")
                        : root.mode === "benchWrite" ? I18n.tr("Đo tốc độ đọc và ghi")
                        : I18n.tr("Chi tiết SMART")
                }
                IconButton { icon: "close"; padding: 4; onClicked: root.close() }
            }

            Flow {
                visible: root.mode === "formatDisk"
                Layout.fillWidth: true; spacing: 6
                Repeater {
                    model: D.SCHEMES
                    Chip {
                        required property var modelData
                        text: I18n.tr(modelData.label)
                        selected: root.scheme === modelData.id
                        onClicked: root.scheme = modelData.id
                    }
                }
            }

            Flow {
                visible: root.mode === "formatPart" || root.mode === "createPart"
                Layout.fillWidth: true; spacing: 6
                Repeater {
                    model: D.FS_TYPES
                    Chip {
                        required property var modelData
                        text: modelData.label
                        selected: root.fsType === modelData.id
                        onClicked: root.checkFormatCap(modelData.id)
                    }
                }
            }

            StyledText {
                visible: root.capInfo !== null && !root.capInfo.available
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
                text: root.capInfo ? I18n.tr("Thiếu công cụ %1 — cần cài gói %2").arg(root.capInfo.missing || "").arg(root.capInfo.package || "") : ""
            }

            RowLayout {
                visible: root.mode === "createPart" || root.mode === "resizePart"
                Layout.fillWidth: true; spacing: 8
                StyledText { text: I18n.tr("Kích thước (MiB):"); size: "small" }
                StyledRect {
                    Layout.fillWidth: true; Layout.preferredHeight: 34; radius: Theme.rounding.small
                    color: Theme.colors.m3surfaceContainer
                    TextInput {
                        anchors.fill: parent; anchors.margins: 8; color: Theme.colors.m3onSurface
                        font.family: Theme.monoFamily; text: root.sizeMbText
                        onTextChanged: root.sizeMbText = text
                    }
                }
            }

            RowLayout {
                visible: root.mode === "formatPart" || root.mode === "createPart" || root.mode === "editPart"
                Layout.fillWidth: true; spacing: 8
                StyledText { text: I18n.tr("Nhãn phân vùng:"); size: "small" }
                StyledRect {
                    Layout.fillWidth: true; Layout.preferredHeight: 34; radius: Theme.rounding.small
                    color: Theme.colors.m3surfaceContainer
                    TextInput {
                        anchors.fill: parent; anchors.margins: 8; color: Theme.colors.m3onSurface
                        text: root.labelText; onTextChanged: root.labelText = text
                    }
                }
            }

            RowLayout {
                visible: root.mode === "editPart"
                Layout.fillWidth: true; spacing: 8
                StyledText { text: I18n.tr("Tên GPT:"); size: "small" }
                StyledRect {
                    Layout.fillWidth: true; Layout.preferredHeight: 34; radius: Theme.rounding.small
                    color: Theme.colors.m3surfaceContainer
                    TextInput {
                        anchors.fill: parent; anchors.margins: 8; color: Theme.colors.m3onSurface
                        text: root.partNameText; onTextChanged: root.partNameText = text
                    }
                }
            }

            Flow {
                visible: root.mode === "editPart"
                Layout.fillWidth: true; spacing: 6
                Repeater {
                    model: D.PART_TYPES
                    Chip {
                        required property var modelData
                        text: modelData.label
                        selected: root.partTypeId.toLowerCase() === modelData.id
                        onClicked: root.partTypeId = modelData.id
                    }
                }
            }

            RowLayout {
                visible: root.mode === "formatDisk" || root.mode === "formatPart" || root.mode === "createPart"
                Layout.fillWidth: true; spacing: 8
                Chip { text: I18n.tr("Ghi đè toàn bộ bằng 0"); selected: root.eraseZero; onClicked: root.eraseZero = !root.eraseZero }
                Chip { visible: root.mode === "formatPart" || root.mode === "createPart"; icon: "lock"; text: I18n.tr("Mã hoá LUKS2"); selected: root.useLuks; onClicked: root.useLuks = !root.useLuks }
            }

            RowLayout {
                visible: root.useLuks || root.mode === "unlock" || root.mode === "changePass"
                Layout.fillWidth: true; spacing: 8
                StyledText { text: root.mode === "changePass" ? I18n.tr("Mật khẩu cũ:") : I18n.tr("Mật khẩu LUKS:"); size: "small" }
                StyledRect {
                    Layout.fillWidth: true; Layout.preferredHeight: 34; radius: Theme.rounding.small
                    color: Theme.colors.m3surfaceContainer
                    TextInput {
                        anchors.fill: parent; anchors.margins: 8; color: Theme.colors.m3onSurface
                        echoMode: TextInput.Password; text: root.passText; onTextChanged: root.passText = text
                    }
                }
            }

            RowLayout {
                visible: root.mode === "changePass"
                Layout.fillWidth: true; spacing: 8
                StyledText { text: I18n.tr("Mật khẩu mới:"); size: "small" }
                StyledRect {
                    Layout.fillWidth: true; Layout.preferredHeight: 34; radius: Theme.rounding.small
                    color: Theme.colors.m3surfaceContainer
                    TextInput {
                        anchors.fill: parent; anchors.margins: 8; color: Theme.colors.m3onSurface
                        echoMode: TextInput.Password; text: root.newPassText; onTextChanged: root.newPassText = text
                    }
                }
            }

            RowLayout {
                visible: root.mode === "restoreImage"
                Layout.fillWidth: true; spacing: 8
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; text: root.imageFile || I18n.tr("Chưa chọn tệp ảnh") }
                Chip {
                    icon: "folder_open"; text: I18n.tr("Chọn ảnh .img")
                    onClicked: FilePicker.pick({ title: I18n.tr("Chọn ảnh đĩa để phục hồi") }, p => { if (p) root.imageFile = p; })
                }
            }

            ColumnLayout {
                visible: root.mode === "smart"
                Layout.fillWidth: true; spacing: 6
                RowLayout {
                    Layout.fillWidth: true; spacing: 6
                    StyledText {
                        Layout.fillWidth: true; size: "small"
                        text: root.smartData
                            ? (I18n.tr("Nhiệt độ: ") + (root.smartData.tempC || "—") + " °C · "
                               + I18n.tr("Giờ chạy: ") + (root.smartData.powerOnHours || 0) + " h · "
                               + (root.smartData.failing ? I18n.tr("SMART: Cảnh báo") : I18n.tr("SMART: Tốt")))
                            : I18n.tr("Đang đọc SMART…")
                    }
                    Chip { text: I18n.tr("Tự kiểm nhanh"); onClicked: if (root.targetDrive) root.helper.send(D.smartTestLine(root.helper.nextId++, root.targetDrive.path, "short")) }
                    Chip { text: I18n.tr("Tự kiểm sâu"); onClicked: if (root.targetDrive) root.helper.send(D.smartTestLine(root.helper.nextId++, root.targetDrive.path, "extended")) }
                    Chip { text: I18n.tr("Huỷ kiểm"); onClicked: if (root.targetDrive) root.helper.send(D.smartTestLine(root.helper.nextId++, root.targetDrive.path, "abort")) }
                }
                ListView {
                    Layout.fillWidth: true; Layout.preferredHeight: 260; clip: true; spacing: 2
                    model: root.smartData && root.smartData.attributes ? root.smartData.attributes : []
                    delegate: RowLayout {
                        required property var modelData
                        width: ListView.view.width; height: 24; spacing: 8
                        StyledText { Layout.fillWidth: true; elide: Text.ElideRight; size: "small"; font.family: Theme.monoFamily; text: (modelData.id ? modelData.id + " " : "") + modelData.name }
                        StyledText { size: "small"; font.family: Theme.monoFamily; color: modelData.failing ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant; text: String(modelData.pretty) }
                    }
                }
            }

            ColumnLayout {
                visible: root.needConfirm
                Layout.fillWidth: true; spacing: 4
                StyledText {
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
                    text: I18n.tr("Thao tác này sẽ ghi đè hoặc xoá dữ liệu. Gõ chính xác \"%1\" để xác nhận:").arg(D.confirmTarget(root.targetBlock))
                }
                StyledRect {
                    Layout.fillWidth: true; Layout.preferredHeight: 34; radius: Theme.rounding.small
                    color: Theme.colors.m3surfaceContainer
                    TextInput {
                        anchors.fill: parent; anchors.margins: 8; color: Theme.colors.m3onSurface
                        font.family: Theme.monoFamily; text: root.confirmText; onTextChanged: root.confirmText = text
                    }
                }
            }

            RowLayout {
                visible: root.mode !== "smart"
                Layout.fillWidth: true; spacing: 8
                Item { Layout.fillWidth: true }
                Chip { text: I18n.tr("Huỷ"); onClicked: root.close() }
                Chip {
                    text: I18n.tr("Thực hiện")
                    selected: root.confirmed
                    enabled: root.confirmed && (root.capInfo === null || root.capInfo.available)
                    onClicked: root.submit()
                }
            }
        }
    }
}
