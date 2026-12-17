import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/todos.js" as Todo
import "../../lib/undo.js" as Un

// Scratch notes, autosaved to ~/.local/state/hoangducdt/notes.md
ColumnLayout {
    id: notesRoot
    spacing: Theme.spacing.small

    // one source for every notes editor (services/Notes.qml): a change elsewhere shows here unless
    // this one is being typed in
    // 6.118.1: the selected tab's text (Notes.shown); a tab switched or read replaces it even while typing here
    Component.onCompleted: area.text = Notes.shown
    Connections {
        target: Notes
        function onShownChanged() { if (area.text !== Notes.shown && !area.activeFocus) area.text = Notes.shown; }
        function onSwapRevChanged() { if (area.text !== Notes.shown) area.text = Notes.shown; }
    }

    // 6.118.1: the tabs — a click selects, a click on the selected one renames it; + adds one; the bin
    // removes the selected one (not the first: Undo brings it back)
    property string renaming: ""
    property bool inWindow: false         // 6.118.2: the notes window's own editor (no pop-out button)
    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Flickable {
            Layout.fillWidth: true
            implicitHeight: tabRow.implicitHeight
            contentWidth: tabRow.implicitWidth
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            visible: notesRoot.renaming === ""
            Row {
                id: tabRow
                spacing: 4
                Repeater {
                    model: Notes.tabs
                    Chip {
                        required property var modelData
                        text: modelData.title || I18n.tr("(không tên)")
                        maxWidth: 160
                        selected: Notes.current === modelData.id
                        tooltip: selected && modelData.id !== "main" ? I18n.tr("Bấm lần nữa để đổi tên") : ""
                        onClicked: {
                            if (!selected) Notes.select(modelData.id);
                            else if (modelData.id !== "main") { notesRoot.renaming = modelData.id; renameBox.text = modelData.title; renameBox.focusInput(); }
                        }
                    }
                }
            }
        }
        TextBox {
            id: renameBox
            visible: notesRoot.renaming !== ""
            Layout.fillWidth: true
            boxWidth: 0
            placeholder: I18n.tr("Tên tab")
            // (Enter or a click elsewhere: an empty name keeps the old one)
            onCommitted: t => { if (notesRoot.renaming !== "") Notes.renameTab(notesRoot.renaming, t); notesRoot.renaming = ""; }
        }
        IconButton { icon: "add"; padding: 2; tooltip: I18n.tr("Thêm tab ghi chú"); onClicked: Notes.addTab("") }
        IconButton { visible: Notes.current !== "main"; icon: "delete"; padding: 2; tooltip: I18n.tr("Xoá tab này"); onClicked: Notes.removeCurrent() }
        // 6.118.2: the notes in a window of their own (the panel / game desk it was in closes)
        IconButton {
            visible: !notesRoot.inWindow
            icon: "open_in_new"; padding: 2; tooltip: I18n.tr("Tách ra cửa sổ")
            onClicked: { Notes.popout(); GameHud.deskOpen = false; ShellState.close(); }
        }
    }

    StyledRect {
        Layout.fillWidth: true
        Layout.fillHeight: true
        radius: Theme.rounding.large
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        ScrollView {
            anchors.fill: parent
            anchors.margins: Theme.padding.normal
            TextArea {
                id: area
                Keys.onPressed: e => EmacsKeys.handle(area, e, [], false)   // 6.106
                wrapMode: TextEdit.Wrap
                color: Theme.colors.m3onSurface
                selectionColor: Theme.colors.m3primary
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                placeholderText: I18n.tr("Ghi chú nhanh… (tự lưu)")
                placeholderTextColor: Theme.colors.m3outline
                background: null
                onTextChanged: Notes.setShown(text)
            }
        }
    }
    // task lines (5.45): "- [ ] …" in the notes → a checkbox here; a click flips that line in the text
    readonly property var todos: Todo.parse(Notes.text)
    ColumnLayout {
        Layout.fillWidth: true
        visible: notesRoot.todos.length > 0 && Notes.current === "main"   // (6.118.1: the first tab's)
        spacing: 2
        StyledText {
            text: I18n.tr("Việc cần làm · %1/%2 xong").arg(notesRoot.todos.filter(t => t.done).length).arg(notesRoot.todos.length)
            size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3onSurfaceVariant
        }
        Repeater {
            model: Todo.sorted(notesRoot.todos).slice(0, 8)
            RowLayout {
                id: todo
                required property var modelData
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                IconButton {
                    icon: todo.modelData.done ? "check_box" : "check_box_outline_blank"
                    padding: 2
                    onClicked: { const t = Todo.toggle(area.text, todo.modelData.line); area.text = t; Notes.set(t); }
                }
                // 6.35: "!".."!!!" = priority, "@date time" = due (lib/todos.js meta)
                readonly property var m: Todo.meta(todo.modelData.text)
                readonly property var dl: todo.m.due ? Todo.dueLabel(todo.m.due, todo.m.allDay, Date.now()) : null
                MaterialIcon { visible: todo.m.prio > 0; icon: "priority_high"; font.pixelSize: 16; color: todo.m.prio >= 3 ? Theme.colors.m3error : todo.m.prio === 2 ? Theme.colors.m3tertiary : Theme.colors.m3primary }
                StyledText {
                    Layout.fillWidth: true
                    text: todo.m.title
                    elide: Text.ElideRight
                    font.strikeout: todo.modelData.done
                    color: todo.modelData.done ? Theme.colors.m3outline : Theme.colors.m3onSurface
                }
                StyledText {
                    visible: todo.dl !== null && !todo.modelData.done
                    text: todo.dl ? todo.dl.text : ""
                    size: "small"
                    color: todo.dl && todo.dl.overdue ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                }
                // 6.76: delete the task's line (Undo puts it back where it was, if the notes still have it)
                IconButton {
                    icon: "close"
                    padding: 2
                    onClicked: {
                        const r = Un.cutLine(area.text, todo.modelData.line);
                        if (!r) return;
                        const at = todo.modelData.line;
                        area.text = r.text; Notes.set(r.text);
                        Undo.push(I18n.tr("Đã xoá việc “%1”").arg(todo.m.title), () => {
                            const t = Un.putLine(Notes.text, at, r.line);
                            Notes.set(t);
                            if (!area.activeFocus && Notes.current === "main") area.text = t;
                        });
                    }
                }
            }
        }
    }
    // 6.35: quick add — "in 5d at 15:00 > task", "tomorrow 9:30 > task", "!! task"
    TextBox {
        id: quickAdd
        visible: Notes.current === "main"
        Layout.fillWidth: true
        boxWidth: 0
        placeholder: I18n.tr("Thêm việc: in 5d at 15:00 > việc · mai 9:00 > việc · !! việc gấp")
        onCommitted: t => {
            const line = Todo.quick(t, Date.now());
            if (!line) return;
            const cur = area.text;
            const next = cur + (cur === "" || cur.endsWith("\n") ? "" : "\n") + line + "\n";
            area.text = next; Notes.set(next); quickAdd.text = "";
        }
    }
    StyledText { text: area.text.length + I18n.tr(" ký tự · tự lưu"); size: "small"; color: Theme.colors.m3outline }
}
