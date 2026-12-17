import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/ai.js" as A
import "../../lib/reveal.js" as Rv

// One chat message. Assistant text is split into markdown / code blocks / confirmable actions.
ColumnLayout {
    id: root

    property var msg
    readonly property bool mine: msg.role === "user"

    spacing: Theme.spacing.normal

    // User bubble
    StyledRect {
        visible: root.mine
        Layout.alignment: Qt.AlignRight
        Layout.maximumWidth: root.width * 0.85
        implicitWidth: userText.implicitWidth + Theme.padding.large * 2
        implicitHeight: userText.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.large
        bottomRightRadius: Theme.rounding.small / 2
        color: Qt.alpha(Theme.colors.m3primary, 0.18)
        StyledText {
            id: userText
            anchors.centerIn: parent
            width: Math.min(implicitWidth, root.width * 0.85 - Theme.padding.large * 2)
            // `shown` = what the user typed (file contents are appended only for the model)
            text: (root.msg.shown || root.msg.text) + ((root.msg.images?.length ?? 0) > 0 ? "\n🖼 " + root.msg.images.length + I18n.tr(" ảnh") : "")
                + ((root.msg.files?.length ?? 0) > 0 ? "\n📄 " + root.msg.files.join(", ") : "")
            wrapMode: Text.Wrap
            elide: Text.ElideNone
            color: Theme.colors.m3onSurface
        }
    }

    // Reasoning (thinking models): live while streaming, collapsible afterwards.
    property bool thinkingOpen: false
    readonly property bool thinkingLive: !!root.msg.live && !root.msg.text
    StyledRect {
        visible: !root.mine && !!root.msg.thinking
        Layout.fillWidth: true
        // Collapsed: a slim "thought" line, no box; expanded: a soft panel with the reasoning.
        readonly property bool expanded: root.thinkingOpen || root.thinkingLive
        implicitHeight: thinkCol.implicitHeight + (expanded ? Theme.padding.normal * 2 : 4)
        radius: Theme.rounding.normal
        color: expanded ? Qt.alpha(Theme.colors.m3surfaceContainerHigh, 0.7) : "transparent"
        ColumnLayout {
            id: thinkCol
            anchors.fill: parent
            anchors.margins: parent.expanded ? Theme.padding.normal : 2
            spacing: 4
            RowLayout {
                MaterialIcon { icon: "psychology"; font.pixelSize: Theme.fontSize.larger; color: Theme.colors.m3tertiary }
                StyledText {
                    Layout.fillWidth: true
                    text: root.thinkingLive ? I18n.tr("Đang suy nghĩ…") : (root.thinkingOpen ? I18n.tr("Ẩn suy nghĩ") : I18n.tr("Đã suy nghĩ · xem"))
                    size: "small"
                    font.weight: Font.DemiBold
                    color: Theme.colors.m3onSurfaceVariant
                }
                MaterialIcon { icon: root.thinkingOpen || root.thinkingLive ? "expand_less" : "expand_more"; font.pixelSize: Theme.fontSize.larger }
            }
            StyledText {
                visible: root.thinkingOpen || root.thinkingLive
                Layout.fillWidth: true
                text: root.msg.live ? (root.msg.thinking ?? "").slice(-600) : (root.msg.thinking ?? "")
                wrapMode: Text.Wrap
                elide: Text.ElideNone
                size: "small"
                font.italic: true
                color: Theme.colors.m3outline
            }
        }
        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: root.thinkingOpen = !root.thinkingOpen }
    }

    // Assistant. The model is a count, not the segment array: while a reply streams, msg (and so the
    // array) is new on every flush (50 ms); an array model rebuilt every block each time — the tab
    // flickered, worse the longer the reply. Now blocks stay and only their text changes; a block is
    // made again only when its kind changes (text → code when a ``` arrives).
    readonly property var segs: root.mine ? [] : A.segments(A.safeMarkdown(root.msg.text))
    Repeater {
        model: root.segs.length

        Loader {
            required property int index
            readonly property var seg: root.segs[index] ?? ({ kind: "text", text: "" })
            Layout.fillWidth: true
            sourceComponent: seg.kind === "code" ? (seg.lang === "sell-action" ? actionC : codeC) : textC
        }
    }

    Component {
        id: textC
        TextEdit {
            // Markdown headings render far too large next to body text: show them as bold lines.
            text: parent.seg.text.replace(/^#{1,6}[ \t]+(.+?)[ \t#]*$/gm, "\n**$1**\n")
            textFormat: TextEdit.MarkdownText
            wrapMode: TextEdit.Wrap
            readOnly: true
            selectByMouse: true
            color: root.msg.error ? Theme.colors.m3error : Theme.colors.m3onSurface
            selectionColor: Theme.colors.m3primary
            font.family: Theme.fontFamily
            font.pixelSize: Theme.fontSize.normal
            onLinkActivated: link => { if (/^https?:\/\//.test(link)) Qt.openUrlExternally(link); }
        }
    }
    Component {
        id: codeC
        StyledRect {
            id: cb
            implicitHeight: code.implicitHeight + bar.height + Theme.padding.normal * 2
            radius: Theme.rounding.normal
            color: Qt.alpha(Theme.colors.m3surfaceContainerLowest, 0.55)
            border.width: 1
            border.color: Qt.alpha(Theme.colors.m3onSurface, 0.08)
            clip: true
            // Header strip: language + copy
            Rectangle {
                id: bar
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                height: 30
                color: Qt.alpha(Theme.colors.m3onSurface, 0.05)
                topLeftRadius: cb.radius; topRightRadius: cb.radius
                StyledText { anchors.left: parent.left; anchors.leftMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: cb.parent.seg.lang || "code"; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                Row {
                    anchors.right: parent.right; anchors.rightMargin: 6; anchors.verticalCenter: parent.verticalCenter
                    spacing: 2
                    StyledText { visible: copied.running; anchors.verticalCenter: parent.verticalCenter; text: I18n.tr("Đã chép"); size: "small"; color: Theme.colors.m3primary }
                    IconButton {
                        icon: copied.running ? "check" : "content_copy"; padding: 3; iconSize: 15
                        onClicked: { Quickshell.execDetached(["wl-copy", "--", cb.parent.seg.text]); copied.restart(); }
                    }
                }
                Timer { id: copied; interval: 1500 }
            }
            TextEdit {
                id: code
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: bar.bottom
                anchors.margins: Theme.padding.normal
                anchors.leftMargin: 12
                text: cb.parent.seg.text
                readOnly: true
                selectByMouse: true
                wrapMode: TextEdit.WrapAnywhere
                color: Theme.colors.m3onSurface
                selectionColor: Theme.colors.m3primary
                font.family: Theme.monoFamily
                font.pixelSize: Theme.fontSize.small + 1
            }
        }
    }
    Component {
        id: actionC
        StyledRect {
            id: act
            readonly property var action: A.actions("```sell-action\n" + parent.seg.text + "\n```", { system: Ai.systemMode })[0] ?? null
            readonly property bool isRun: !!action && action.action === "run"
            // run state is kept in Ai (survives the panel closing / the card being rebuilt)
            readonly property string runKey: isRun ? Ai.runKey(Ai.currentId, action.value, root.msg.text.length) : ""
            readonly property var run: isRun ? (Ai.runs[runKey] ?? null) : null
            // (run by the composer's mode on its own: already done)
            property bool doneLocal: !!action && !!Ai.autoDone[Ai.currentId + "|" + root.msg.text.length + "|" + JSON.stringify(action)]
            readonly property bool done: isRun ? run?.state === "done" : doneLocal
            readonly property bool running: isRun && run?.state === "running"
            readonly property string output: run?.out ?? ""
            readonly property int code: run?.code ?? 0
            implicitHeight: col.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.large
            color: act.isRun && (A.isDangerous(act.action.value) || Rv.reveal(act.action.value).hidden) ? Theme.colors.m3errorContainer : Theme.colors.m3tertiaryContainer
            ColumnLayout {
                id: col
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                anchors.margins: Theme.padding.normal
                anchors.leftMargin: Theme.padding.large
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    MaterialIcon { icon: act.isRun ? "terminal" : "bolt"; fill: 1; color: Theme.colors.m3onTertiaryContainer }
                    StyledText {
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        text: !act.action ? (act.parent.seg.text.indexOf('"run"') >= 0 && !Ai.systemMode ? I18n.tr("Lệnh hệ thống (bật chế độ hệ thống trong Cài đặt → Trợ lý AI để chạy)") : I18n.tr("Hành động không hợp lệ"))
                            : act.isRun && Rv.reveal(act.action.value).hidden ? I18n.tr("⚠ Lệnh chứa ký tự ẩn (⟨U+…⟩) — có thể khác với những gì bạn đọc")
                            : act.isRun ? (A.isDangerous(act.action.value) ? I18n.tr("⚠ Lệnh có thể phá dữ liệu — đọc kỹ trước khi chạy") : (A.needsTerminal(act.action.value) ? I18n.tr("Lệnh cần quyền: sẽ mở trong terminal") : I18n.tr("Chạy lệnh")))
                            : act.action.action === "open_app" ? (Ai.resolveApp(act.action.value) ? I18n.tr("Mở ứng dụng ") + Ai.resolveApp(act.action.value).name : I18n.tr("Không tìm thấy ứng dụng “") + act.action.value + "”")
                            : A.describeAction(act.action, s => I18n.tr(s))
                        color: Theme.colors.m3onTertiaryContainer
                        font.weight: Font.DemiBold
                    }
                    Chip {
                        visible: !!act.action && Ai.allowActions && !act.done && !act.running && (act.action.action !== "open_app" || !!Ai.resolveApp(act.action.value))
                        text: act.isRun ? I18n.tr("Chạy") : I18n.tr("Thực hiện")
                        icon: act.isRun ? "play_arrow" : ""
                        selected: true
                        onClicked: {
                            if (!act.isRun) { Ai.runAction(act.action); act.doneLocal = true; return; }
                            Ai.runCommand(act.runKey, act.action.value);
                        }
                    }
                    Chip { visible: act.running; text: I18n.tr("Dừng"); icon: "stop"; onClicked: Ai.stopCommand(act.runKey) }
                    StyledText {
                        visible: act.done || act.running || !Ai.allowActions
                        text: act.running ? I18n.tr("Đang chạy…") : act.done ? (act.isRun ? (act.code === 0 ? I18n.tr("Xong ✓") : I18n.tr("Mã lỗi ") + act.code) : I18n.tr("Đã làm ✓")) : I18n.tr("Đang tắt quyền thao tác")
                        size: "small"
                        color: Theme.colors.m3onTertiaryContainer
                    }
                }
                // the exact command
                StyledRect {
                    visible: act.isRun
                    Layout.fillWidth: true
                    implicitHeight: cmdText.implicitHeight + 12
                    radius: Theme.rounding.small
                    color: Qt.alpha("#000000", 0.25)
                    TextEdit {
                        id: cmdText
                        anchors.fill: parent; anchors.margins: 6
                        text: act.isRun ? "$ " + Rv.reveal(act.action.value).text : ""   // hidden characters shown
                        readOnly: true; selectByMouse: true
                        wrapMode: TextEdit.WrapAnywhere
                        color: Theme.colors.m3onTertiaryContainer
                        font.family: Theme.monoFamily; font.pixelSize: Theme.fontSize.small + 1
                    }
                }
                // output + hand it back to the assistant
                StyledRect {
                    visible: act.done && act.isRun && act.output !== ""
                    Layout.fillWidth: true
                    Layout.maximumHeight: 220
                    implicitHeight: Math.min(220, outText.implicitHeight + 12)
                    radius: Theme.rounding.small
                    color: Qt.alpha("#000000", 0.35)
                    clip: true
                    Flickable {
                        anchors.fill: parent; anchors.margins: 6
                        contentHeight: outText.implicitHeight
                        clip: true
                        TextEdit {
                            id: outText
                            width: parent.width
                            text: act.output
                            readOnly: true; selectByMouse: true
                            wrapMode: TextEdit.WrapAnywhere
                            color: Theme.colors.m3onSurface
                            font.family: Theme.monoFamily; font.pixelSize: Theme.fontSize.small
                        }
                    }
                }
                Chip {
                    visible: act.done && act.isRun && act.output !== ""
                    text: I18n.tr("Gửi kết quả cho AI"); icon: "reply"
                    onClicked: Ai.send("Kết quả lệnh `" + act.action.value + "` (mã " + act.code + "):\n```\n" + act.output + "\n```", [])
                }
            }
        }
    }
}
