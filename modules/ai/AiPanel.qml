import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/ai.js" as A
import "../../lib/proc.js" as Proc

// AI chat drawer on the right edge (full height). Enter sends, Shift+Enter = newline.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "ai"
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    // "Keep open" (pin button): the rest of the screen goes to the windows below — click, type and
    // drag files from a file manager into the panel on a single screen (5.35); off on close
    property bool kept: false
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)
    property bool showHistory: false

    function close(): void { ShellState.close(); }
    Connections {
        target: Voice
        function onTranscribed(text) {
            if (!win.open) return;
            input.insert(input.cursorPosition, (input.text && !/\s$/.test(input.text) ? " " : "") + text);
            input.forceActiveFocus();
            if (Config.get("ai.voice.autoSend", false)) win.sendInput();
        }
    }
    function sendInput(): void {
        const t = input.text.trim();
        if (!t) return;
        popupKind = "";
        // Slash commands work even while a reply is streaming.
        if (t.startsWith("/") && Ai.runSlash(t)) { input.text = ""; return; }
        // an interactive-only Claude Code command typed in full: in a terminal
        if (Ai.provider === "claude-code" && /^\/[\w:-]+/.test(t) && (Ai.cliSlash?.terminal ?? []).includes(t.slice(1).split(/\s/)[0])) { Ai.runInTerminal(t); input.text = ""; return; }
        if (Ai.streaming) return;
        // @mentions typed by hand are attached too.
        for (const m of A.mentions(t)) if (Ai.cwdFiles.indexOf(m) >= 0) Ai.attachFile(m);
        Ai.sendWhenReady(t);
        input.text = "";
    }

    // an attached picture's chip: the file's own name; a screenshot / a pasted image: a short one
    function attachName(path: var, i: int): string {
        const n = String(path ?? "").split("/").pop();
        if (n.startsWith("sell-ai-shot-clip-")) return "clipboard-" + (i + 1) + ".png";
        if (n === "" || n.startsWith("sell-ai-shot-")) return "screenshot-" + (i + 1) + ".png";
        return n;
    }
    // ── Popup state: "" | slash | mention | model | attach | folder | mode ──
    property string popupKind: ""
    property int popupIndex: 0
    property string browseDir: ""
    property var browseDirs: []
    function togglePopup(kind: string): void { popupKind = popupKind === kind ? "" : kind; popupIndex = 0; }
    function browse(dir: string): void {
        browseDir = dir;
        browseDirs = [];
        dirList.command = Proc.run(["find", dir, "-mindepth", "1", "-maxdepth", "1", "-type", "d", "-not", "-name", ".*"]);
        dirList.running = true;
    }
    readonly property var popupItems: {
        switch (popupKind) {
        case "slash": {
            // the shell's own commands, then (Claude Code) the CLI's: its commands/skills, and the
            // interactive ones that open in a terminal
            const own = A.slashCompletions(input.text.trim()).map(c => ({ label: "/" + c.cmd + (c.arg ? " " + c.arg : ""), hint: I18n.tr(c.hint), icon: "terminal", cmd: c.cmd }));
            if (Ai.provider !== "claude-code") return own;
            const cli = A.cliSlashCompletions(input.text, Ai.cliSlash, A.SLASH.map(c => c.cmd)).slice(0, 40)
                .map(c => ({ label: "/" + c.cmd, hint: c.terminal ? I18n.tr("Claude Code · mở trong terminal") : "Claude Code", icon: c.terminal ? "open_in_new" : "smart_toy", cmd: c.cmd, cli: true, terminal: c.terminal }));
            return own.concat(cli);
        }
        case "mention": {
            const q = (A.mentionQuery(input.text, input.cursorPosition) ?? "").toLowerCase();
            return Ai.cwdFiles.filter(f => f.toLowerCase().indexOf(q) >= 0).slice(0, 40).map(f => ({ label: f, icon: "description", path: f }));
        }
        case "model": {
            const out = [];
            for (const p of Ai.usableProviders) {
                const g = A.PROVIDERS[p].label;
                const list = Ai.models[p] ?? [];
                if (list.length === 0) out.push({ group: g, label: Ai.modelErrors[p] ? Ai.modelErrors[p] : I18n.tr("Đang tải…"), icon: "hourglass_empty", provider: p, model: "" });
                for (const m of list) out.push({ group: g, label: m || I18n.tr("Mặc định của CLI"), icon: (p === Ai.provider && m === Ai.model) ? "check" : "smart_toy", provider: p, model: m, pick: true });
            }
            if (Ai.usableProviders.length < Object.keys(A.PROVIDERS).length)
                out.push({ group: I18n.tr("Thêm nhà cung cấp"), label: I18n.tr("Nhập API key trong Cài đặt → Trợ lý AI"), icon: "key", settings: true });
            return out;
        }
        case "mode": return A.MODES.map(m => ({ label: I18n.tr(m.label), hint: I18n.tr(A.modeDesc(Ai.provider, m.id)), icon: m.id === Ai.mode ? "check" : m.icon, mode: m.id }));
        case "attach": return [
            { label: I18n.tr("Tải lên từ máy"), hint: I18n.tr("ảnh hoặc tệp văn bản"), icon: "upload", act: "upload" },
            { label: I18n.tr("Thêm ngữ cảnh"), hint: I18n.tr("@ tệp trong thư mục làm việc"), icon: "alternate_email", act: "context" },
            { label: I18n.tr("Duyệt web"), hint: I18n.tr("đọc một trang làm ngữ cảnh"), icon: "language", act: "web" },
            { label: I18n.tr("Ảnh màn hình"), icon: "screenshot_monitor", act: "shot" },
            { label: I18n.tr("Dán clipboard"), icon: "content_paste", act: "clip" },
            { label: Ai.cwd ? I18n.tr("File trong ") + Ai.cwd.replace(/^.*\//, "") : I18n.tr("Chọn thư mục làm việc trước"), icon: "description", act: "file" }
        ];
        case "folder": return browseDirs.map(d => ({ label: d.replace(/^.*\//, ""), icon: "folder", dir: d }));
        }
        return [];
    }
    function updateSuggestions(): void {
        if (popupKind === "model" || popupKind === "attach" || popupKind === "folder" || popupKind === "mode") return;
        const t = input.text;
        if (/^\/[\w:-]*$/.test(t.trim())) Ai.probeCliSlash();      // (Claude Code: its commands, once)
        if (/^\/[\w:-]*$/.test(t.trim()) && (A.slashCompletions(t.trim()).length
                || (Ai.provider === "claude-code" && A.cliSlashCompletions(t, Ai.cliSlash, A.SLASH.map(c => c.cmd)).length))) { popupKind = "slash"; }
        else if (Ai.cwd && A.mentionQuery(t, input.cursorPosition) !== null) { popupKind = "mention"; }
        else popupKind = "";
        popupIndex = Math.min(popupIndex, Math.max(0, popupItems.length - 1));
    }
    function pick(i: int): void {
        const it = popupItems[i];
        if (!it) return;
        switch (popupKind) {
        case "slash":
            if (it.terminal) { Ai.runInTerminal("/" + it.cmd); input.text = ""; popupKind = ""; break; }
            input.text = "/" + it.cmd + " "; input.cursorPosition = input.text.length; popupKind = ""; break;
        case "mention": {
            const before = input.text.slice(0, input.cursorPosition).replace(/@[^\s]*$/, "@" + it.path + " ");
            input.text = before + input.text.slice(input.cursorPosition);
            input.cursorPosition = before.length;
            Ai.attachFile(it.path);
            popupKind = "";
            break;
        }
        case "model":
            if (it.settings) { ShellState.settingsPage = "Trợ lý AI"; ShellState.settingsOpen = true; win.close(); break; }
            if (it.pick) { Ai.selectModel(it.provider, it.model, true); popupKind = ""; }   // ("" = a CLI's default)
            break;
        case "attach":
            popupKind = "";
            if (it.act === "upload") FilePicker.pick({ title: I18n.tr("Tải lên từ máy"), start: Ai.cwd || Paths.home }, p => { if (p) Ai.attachPath(p); });
            else if (it.act === "context") { if (Ai.cwd) input.insert(input.cursorPosition, "@"); else { browse(Paths.home); popupKind = "folder"; } }
            else if (it.act === "web") { input.text = "/web "; input.cursorPosition = input.text.length; }
            else if (it.act === "shot") Ai.attachScreenshot();
            else if (it.act === "clip") Ai.pasteClipboard(() => Ai.attachClipboard(t => { if (t) input.insert(input.cursorPosition, "```\n" + t + "\n```\n"); }));
            else if (it.act === "file") { if (Ai.cwd) { input.insert(input.cursorPosition, "@"); } else { browse(Paths.home); popupKind = "folder"; } }
            break;
        case "folder": browse(it.dir); popupIndex = 0; break;
        case "mode": Config.set("ai.mode", it.mode); popupKind = ""; break;
        }
        input.forceActiveFocus();
    }
    Process {
        id: dirList
        stdout: StdioCollector { onStreamFinished: win.browseDirs = text.split("\n").filter(l => l).sort((a, b) => a.localeCompare(b)) }
    }
    Connections {
        target: Ai
        function onUiCommand(name, arg) {
            if (name === "models") { Ai.fetchModels(); win.popupKind = "model"; }
            else if (name === "pickCwd") { win.browse(Ai.cwd || Paths.home); win.popupKind = "folder"; }
            else if (name === "history") win.showHistory = true;
            else if (name === "settings") { ShellState.settingsPage = "Trợ lý AI"; ShellState.settingsOpen = true; win.close(); }
            else if (name === "clip") Ai.pasteClipboard(() => Ai.attachClipboard(t => { if (t) input.insert(input.cursorPosition, "```\n" + t + "\n```\n"); }));
            else if (name === "help") { input.text = "/"; input.cursorPosition = 1; }
        }
    }

    onOpenChanged: if (open) {
        Sounds.play("swoosh");
        Ai.checkKeys();
        Ai.fetchModels();
        Qt.callLater(() => input.forceActiveFocus());
    } else kept = false

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-ai"
    // a file dialog open (Tải lên từ máy): under the windows and without the keyboard, so the dialog
    // can be clicked and typed into (it went behind this full-screen layer, keys came here), as Settings
    WlrLayershell.layer: FilePicker.busy ? WlrLayer.Bottom : Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top  // below the bar (bar floats over drawers)
    WlrLayershell.keyboardFocus: open && !FilePicker.busy ? (kept ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.Exclusive) : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: [card.blurShape] }   // the panel as drawn (ears, square attached corners)
    }
    anchors { top: true; bottom: true; left: true; right: true }
    // kept open: input only over the panel itself
    mask: kept ? keptMask : null
    Region { id: keptMask; item: card.panel }   // (the drawn panel: the EdgePanel itself fills the window)

    MouseArea { anchors.fill: parent; enabled: !FilePicker.busy && !win.kept; onClicked: win.close() }   // (a file dialog open: never closes)
    Shortcut { sequence: "Escape"; onActivated: win.popupKind !== "" ? win.popupKind = "" : win.showHistory ? win.showHistory = false : win.close() }

    EdgePanel {
        id: card
        // Same side as its bar button (left actions group).
        edges: ["top", "left", "bottom"]
        from: "left"
        open: win.open
        padding: Theme.padding.large
        panelWidth: Math.max(380, Math.min(width - 80, Config.get("ai.panelWidth", 640)))   // 480 hid the input chips
        panelHeight: height

        // drop images / files from a file manager: attached to the next message like the + menu's
        DropArea {
            id: drop
            anchors.fill: parent
            z: 10
            onEntered: d => { if (!d.hasUrls) d.accepted = false; }
            onDropped: d => {
                const paths = A.dropPaths(d.urls.map(u => u.toString()));
                for (const p of paths) Ai.attachPath(p);
                if (paths.length) { d.acceptProposedAction(); input.forceActiveFocus(); }
            }
            StyledRect {
                anchors.fill: parent
                visible: drop.containsDrag
                radius: Theme.rounding.large
                color: Qt.alpha(Theme.colors.m3primaryContainer, 0.85)
                border.width: 2
                border.color: Theme.colors.m3primary
                ColumnLayout {
                    anchors.centerIn: parent
                    MaterialIcon { Layout.alignment: Qt.AlignHCenter; icon: "add_photo_alternate"; font.pixelSize: 48; color: Theme.colors.m3onPrimaryContainer }
                    StyledText { Layout.alignment: Qt.AlignHCenter; text: I18n.tr("Thả ảnh hoặc tệp để đính kèm"); color: Theme.colors.m3onPrimaryContainer; font.weight: Font.DemiBold }
                }
            }
        }

        ColumnLayout {
            anchors.fill: parent
            spacing: Theme.spacing.normal

            // Header
            RowLayout {
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                MaterialIcon { icon: "smart_toy"; fill: 1; color: Theme.colors.m3primary; font.pixelSize: Theme.fontSize.extraLarge }
                // title + provider line: take what the buttons leave and elide (they sized the whole
                // panel content before, pushing the composer and buttons past the panel edge)
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.preferredWidth: 1
                    Layout.minimumWidth: 0
                    spacing: 0
                    StyledText { Layout.fillWidth: true; text: Ai.current?.title ?? "AI"; font.weight: Font.Bold; size: "larger"; elide: Text.ElideRight }
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: (A.PROVIDERS[Ai.provider]?.label ?? Ai.provider) + (Ai.model ? " · " + Ai.model : "")
                            + (A.PROVIDERS[Ai.provider]?.needsKey && !Ai.keys[Ai.provider] ? I18n.tr(" · chưa có key") : "")
                            + (!Ai.canLoad ? "" : Ai.loadError !== "" ? " · " + Ai.loadError
                               : Ai.loadBusy === "load" ? I18n.tr(" · đang nạp…") : Ai.loadBusy === "unload" ? I18n.tr(" · đang giải phóng…")
                               : Ai.currentLoaded ? I18n.tr(" · đã nạp") + (Ai.currentLoaded.vram > 0 ? " (" + (Ai.currentLoaded.vram / 1073741824).toFixed(1) + " GiB VRAM)" : "")
                               : I18n.tr(" · chưa nạp"))
                        size: "small"
                        color: (A.PROVIDERS[Ai.provider]?.needsKey && !Ai.keys[Ai.provider]) || (Ai.canLoad && Ai.loadError !== "") ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                    }
                }
                // Ollama: load the model now (no need to send a message first) / free its VRAM
                IconButton {
                    visible: Ai.canLoad
                    icon: Ai.loadBusy !== "" ? "hourglass_top" : Ai.currentLoaded ? "eject" : "memory"
                    toggled: !!Ai.currentLoaded
                    disabled: Ai.loadBusy !== "" || !Ai.model
                    padding: 6
                    tooltip: Ai.currentLoaded ? I18n.tr("Giải phóng model khỏi bộ nhớ") : I18n.tr("Nạp model vào bộ nhớ")
                    onClicked: Ai.setLoaded(!Ai.currentLoaded)
                }
                Timer { interval: 10000; repeat: true; triggeredOnStart: true; running: win.open && Ai.canLoad; onTriggered: Ai.refreshLoaded() }
                IconButton { icon: "push_pin"; tooltip: I18n.tr("Giữ mở — dùng được cửa sổ khác (kéo tệp vào đây)"); toggled: win.kept; padding: 6; onClicked: win.kept = !win.kept }
                IconButton { icon: "history"; tooltip: I18n.tr("Lịch sử trò chuyện"); toggled: win.showHistory; padding: 6; onClicked: win.showHistory = !win.showHistory }
                IconButton { icon: "add_comment"; tooltip: I18n.tr("Cuộc trò chuyện mới"); padding: 6; onClicked: { Ai.newChat(); win.showHistory = false; input.forceActiveFocus(); } }
                IconButton { icon: "settings"; padding: 6; onClicked: { win.close(); ShellState.settingsPage = "Trợ lý AI"; ShellState.settingsOpen = true; } }
            }

            // History list
            ListView {
                visible: win.showHistory
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: 2
                model: Ai.chats
                delegate: StyledRect {
                    id: hrow
                    required property var modelData
                    width: ListView.view.width
                    implicitHeight: 48
                    radius: Theme.rounding.normal
                    color: modelData.id === Ai.currentId ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
                    // row click = open; declared first so the delete button (above it) gets its own clicks
                    StateLayer { radius: hrow.radius; onActivated: { Ai.currentId = hrow.modelData.id; win.showHistory = false; } }
                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: Theme.padding.normal
                        StyledText { Layout.fillWidth: true; text: hrow.modelData.title; elide: Text.ElideRight }
                        StyledText { text: hrow.modelData.messages.length + " tin"; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                        IconButton { icon: "delete"; padding: 4; onClicked: Ai.deleteChat(hrow.modelData.id) }
                    }
                }
            }

            // Messages
            ListView {
                id: msgs
                visible: !win.showHistory
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: Theme.spacing.large
                // History changes only when a message is added; the in-flight reply is the footer,
                // so streaming never rebuilds earlier messages.
                property bool stick: true
                model: ScriptModel { values: Ai.current?.messages ?? [] }
                // Right gutter: the scrollbar lives there instead of over bubbles and code blocks.
                topMargin: Theme.spacing.small
                bottomMargin: Theme.spacing.large
                delegate: MessageView {
                    required property var modelData
                    width: ListView.view.width - 14
                    msg: modelData
                }
                footer: MessageView {
                    width: ListView.view.width - 14
                    visible: Ai.streaming && Ai.streamChatId === Ai.currentId
                    height: visible ? implicitHeight : 0
                    msg: ({ role: "assistant", text: Ai.streamText || (Ai.streamThinking ? "" : "…"), thinking: Ai.streamThinking, live: true })
                }
                onMovementEnded: stick = atYEnd
                onCountChanged: Qt.callLater(positionViewAtEnd)
                onContentHeightChanged: if (stick) Qt.callLater(positionViewAtEnd)
                ScrollBar.vertical: ScrollBar {
                    id: msgBar
                    // Thin, and only while scrolling / hovered
                    contentItem: Rectangle {
                        implicitWidth: 4; radius: 2
                        color: Qt.alpha(Theme.colors.m3onSurface, 0.35)
                        opacity: msgBar.active || msgBar.hovered ? 1 : 0
                        Behavior on opacity { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(250 * Theme.animScale) } }
                    }
                    background: null
                }

                ColumnLayout {
                    anchors.centerIn: parent
                    visible: msgs.count === 0 && !Ai.streaming
                    spacing: Theme.spacing.small
                    MaterialIcon { Layout.alignment: Qt.AlignHCenter; icon: "forum"; font.pixelSize: 56; color: Theme.colors.m3outline }
                    StyledText { Layout.alignment: Qt.AlignHCenter; text: I18n.tr("Hỏi gì cũng được"); color: Theme.colors.m3onSurfaceVariant }
                    StyledText {
                        Layout.alignment: Qt.AlignHCenter
                        visible: Ai.allowActions
                        text: I18n.tr("Có thể nhờ: “tắt wifi”, “đổi hình nền”, “âm lượng 30%”…")
                        size: "small"
                        color: Theme.colors.m3outline
                    }
                }
            }

            // Attachments
            // ── Suggestions / pickers above the input (slash, @file, model, folder) ──
            StyledRect {
                id: popup
                visible: !win.showHistory && win.popupKind !== ""
                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(320, popList.contentHeight + Theme.padding.small * 2 + (popHeader.visible ? popHeader.height : 0) + (effortRow.visible ? effortRow.implicitHeight + 6 : 0))
                radius: Theme.rounding.large
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: Theme.padding.small
                    spacing: 2
                    RowLayout {
                        id: popHeader
                        visible: win.popupKind === "folder"
                        Layout.fillWidth: true
                        IconButton { icon: "arrow_upward"; padding: 4; onClicked: win.browse(win.browseDir.replace(/\/[^\/]+$/, "") || "/") }
                        StyledText { Layout.fillWidth: true; text: win.browseDir; size: "small"; elide: Text.ElideLeft }
                        Chip { text: I18n.tr("Chọn"); selected: true; onClicked: { Ai.setCwd(win.browseDir); win.popupKind = ""; input.forceActiveFocus(); } }
                    }
                    // effort: one dot per level of this provider (Claude Code's own --effort values; the
                    // API models: off…max), the chosen one ringed; what it means / the flag below
                    ColumnLayout {
                        id: effortRow
                        visible: win.popupKind === "mode" || win.popupKind === "model"
                        Layout.fillWidth: true
                        Layout.leftMargin: Theme.padding.normal
                        Layout.rightMargin: Theme.padding.normal
                        Layout.bottomMargin: 4
                        spacing: 2
                        RowLayout {
                            Layout.fillWidth: true
                            MaterialIcon { icon: "psychology"; font.pixelSize: 16; color: Theme.colors.m3primary }
                            StyledText { text: I18n.tr("Mức suy nghĩ") + ": " + I18n.tr(Ai.effortInfo.label); font.weight: Font.DemiBold }
                            Item { Layout.fillWidth: true }
                            Row {
                                spacing: 7
                                Repeater {
                                    model: Ai.effortLevels
                                    Rectangle {
                                        required property var modelData
                                        required property int index
                                        readonly property bool cur: index === Ai.effort
                                        width: 12; height: 12; radius: 6
                                        color: index <= Ai.effort ? Theme.colors.m3primary : Theme.colors.m3surfaceContainerHigh
                                        border.width: cur ? 2 : 1
                                        border.color: cur ? Theme.colors.m3onSurface : Theme.colors.m3outlineVariant
                                        MouseArea { anchors.fill: parent; anchors.margins: -4; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: Config.set("ai.effort", parent.index) }
                                    }
                                }
                            }
                        }
                        StyledText {
                            Layout.fillWidth: true
                            wrapMode: Text.Wrap
                            size: "small"
                            color: Theme.colors.m3onSurfaceVariant
                            text: Ai.cli ? I18n.tr("Gửi cho %1: %2 · lệnh /effort <mức> · chưa chọn = mặc định của CLI").arg(A.PROVIDERS[Ai.provider]?.label ?? Ai.provider)
                                    .arg(Ai.provider === "codex" ? "-c model_reasoning_effort=" + Ai.effortInfo.id : "--effort " + Ai.effortInfo.id)
                                : I18n.tr("Model API: \"Không nghĩ\" tắt suy nghĩ, các mức khác bật (model hỗ trợ) · lệnh /effort <mức>")
                        }
                    }
                    ListView {
                        id: popList
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        clip: true
                        model: win.popupItems
                        currentIndex: win.popupIndex
                        boundsBehavior: Flickable.StopAtBounds
                        section.property: win.popupKind === "model" ? "group" : ""
                        section.delegate: StyledText {
                            required property string section
                            text: section
                            size: "small"
                            font.weight: Font.Bold
                            color: Theme.colors.m3primary
                            topPadding: 6
                            leftPadding: Theme.padding.small
                        }
                        delegate: StyledRect {
                            required property var modelData
                            required property int index
                            width: popList.width
                            implicitHeight: 32
                            radius: Theme.rounding.normal
                            color: index === win.popupIndex ? Qt.alpha(Theme.colors.m3primary, 0.16) : "transparent"
                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: Theme.padding.normal
                                anchors.rightMargin: Theme.padding.normal
                                spacing: Theme.spacing.normal
                                MaterialIcon { icon: parent.parent.modelData.icon ?? "chevron_right"; font.pixelSize: 16; color: Theme.colors.m3primary }
                                StyledText { text: parent.parent.modelData.label; font.weight: Font.DemiBold; elide: Text.ElideMiddle; Layout.maximumWidth: 260 }
                                StyledText { Layout.fillWidth: true; text: parent.parent.modelData.hint ?? ""; size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight }
                            }
                            StateLayer { radius: parent.radius; onActivated: win.pick(parent.index) }
                        }
                    }
                }
            }

            // ── Composer (Claude Code-like): attachment chips · text · toolbar ──
            StyledRect {
                visible: !win.showHistory
                Layout.fillWidth: true
                implicitHeight: composer.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.large
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                border.width: input.activeFocus ? 1 : 0
                border.color: Qt.alpha(Theme.colors.m3primary, 0.6)

                ColumnLayout {
                    id: composer
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: Theme.padding.normal
                    spacing: Theme.spacing.small

                    Flow {
                        Layout.fillWidth: true
                        visible: Ai.pendingImages.length + Ai.pendingFiles.length > 0
                        spacing: Theme.spacing.small
                        Repeater {
                            model: Ai.pendingImages.map((_, i) => ({ kind: "image", label: win.attachName(Ai.pendingImagePaths[i], i), i: i }))
                                .concat(Ai.pendingFiles.map(f => ({ kind: "file", label: f.path, path: f.path })))
                            StyledRect {
                                required property var modelData
                                implicitWidth: chipRow.implicitWidth + Theme.padding.normal * 2
                                implicitHeight: 26
                                radius: Theme.rounding.small
                                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                                border.width: 1
                                border.color: Theme.colors.m3outlineVariant
                                Row {
                                    id: chipRow
                                    anchors.centerIn: parent
                                    spacing: 4
                                    MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: parent.parent.modelData.kind === "image" ? "image" : "description"; font.pixelSize: 14; color: Theme.colors.m3primary }
                                    StyledText { anchors.verticalCenter: parent.verticalCenter; text: parent.parent.modelData.label; size: "small"; width: Math.min(implicitWidth, 200); elide: Text.ElideMiddle }
                                    MaterialIcon {
                                        anchors.verticalCenter: parent.verticalCenter
                                        icon: "close"; font.pixelSize: 14; color: Theme.colors.m3onSurfaceVariant
                                        TapHandler {
                                            onTapped: {
                                                const d = parent.parent.parent.modelData;
                                                if (d.kind === "image") { Ai.pendingImages = Ai.pendingImages.filter((_, i) => i !== d.i); Ai.pendingImagePaths = Ai.pendingImagePaths.filter((_, i) => i !== d.i); }
                                                else Ai.detachFile(d.path);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    ScrollView {
                        id: inputScroll
                        Layout.fillWidth: true
                        // never sized by the (long) placeholder: take the composer's width, wrap inside
                        Layout.preferredWidth: 1
                        Layout.minimumWidth: 0
                        Layout.preferredHeight: Math.min(180, Math.max(44, input.implicitHeight))
                        // Text wraps, so never scroll sideways: the default horizontal bar showed
                        // up on hover as a black stripe across the box.
                        contentWidth: availableWidth
                        ScrollBar.horizontal.policy: ScrollBar.AlwaysOff
                        ScrollBar.vertical: ScrollBar {
                            parent: inputScroll
                            x: inputScroll.width - width
                            height: inputScroll.availableHeight
                            policy: input.implicitHeight > inputScroll.height ? ScrollBar.AsNeeded : ScrollBar.AlwaysOff
                            contentItem: Rectangle { implicitWidth: 4; radius: 2; color: Qt.alpha(Theme.colors.m3onSurface, 0.35) }
                            background: null
                        }
                        TextArea {
                            id: input
                            wrapMode: TextEdit.Wrap
                            placeholderText: I18n.tr("Hỏi gì cũng được… (/ lệnh, @ file, Enter gửi, Shift+Enter xuống dòng)")
                            placeholderTextColor: Theme.colors.m3outline
                            color: Theme.colors.m3onSurface
                            font.family: Theme.fontFamily
                            font.pixelSize: Theme.fontSize.normal
                            background: null
                            onTextChanged: win.updateSuggestions()
                            onCursorPositionChanged: win.updateSuggestions()
                            Keys.onPressed: e => {
                                if (win.popupKind !== "" && win.popupItems.length > 0) {
                                    if (e.key === Qt.Key_Down) { win.popupIndex = (win.popupIndex + 1) % win.popupItems.length; e.accepted = true; return; }
                                    if (e.key === Qt.Key_Up) { win.popupIndex = (win.popupIndex - 1 + win.popupItems.length) % win.popupItems.length; e.accepted = true; return; }
                                    // Enter in the slash list: complete an unfinished command instead of sending "/mo".
                                    const enter = e.key === Qt.Key_Return || e.key === Qt.Key_Enter;
                                    if (e.key === Qt.Key_Tab || (enter && (win.popupKind !== "slash" || !A.parseSlash(input.text)))) { win.pick(win.popupIndex); e.accepted = true; return; }
                                    if (e.key === Qt.Key_Escape) { win.popupKind = ""; e.accepted = true; return; }
                                }
                                // Ctrl+V: an image on the clipboard is attached; text pastes as usual
                                if (e.matches(StandardKey.Paste)) {
                                    Ai.pasteClipboard(() => input.paste());
                                    e.accepted = true;
                                    return;
                                }
                                if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter) && !(e.modifiers & Qt.ShiftModifier)) {
                                    win.sendInput();
                                    e.accepted = true;
                                }
                            }
                        }
                    }

                    // the microphone while recording: a live wave of its input level
                    Item {
                        visible: Voice.state === "recording"
                        Layout.fillWidth: true
                        implicitHeight: 28
                        Row {
                            anchors.verticalCenter: parent.verticalCenter
                            anchors.right: parent.right
                            spacing: 2
                            Repeater {
                                model: 48
                                Rectangle {
                                    required property int index
                                    readonly property real v: Voice.levels[Voice.levels.length - 48 + index] ?? 0
                                    width: 3; radius: 1.5
                                    height: Math.max(3, v * 26)
                                    anchors.verticalCenter: parent.verticalCenter
                                    color: Theme.colors.m3primary
                                    opacity: 0.35 + 0.65 * (index / 47)
                                    Behavior on height { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(60 * Theme.animScale) } }
                                }
                            }
                        }
                    }
                    StyledText {
                        visible: text !== ""
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        size: "small"
                        color: Voice.error && Voice.state === "idle" ? Theme.colors.m3error : Theme.colors.m3primary
                        text: Voice.state === "recording" ? I18n.tr("● Đang nghe… bấm lại nút micro để dừng")
                            : Voice.state === "transcribing" ? I18n.tr("Đang chuyển giọng nói thành chữ…")
                            : Voice.error ? Voice.error + (Voice.engine === "local" && !Voice.hasWhisper && Voice.error.indexOf("whisper") >= 0 ? I18n.tr(" — hoặc chọn API trong Cài đặt → Trợ lý AI") : "") : ""
                    }
                    // Toolbar
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 2
                        IconButton { icon: "add"; padding: 4; onClicked: win.togglePopup("attach") }
                        IconButton { icon: "terminal"; padding: 4; onClicked: { input.insert(input.cursorPosition, "/"); input.forceActiveFocus(); } }
                        ToolChip {
                            Layout.fillWidth: false     // short labels: always whole
                            icon: "folder"
                            text: Ai.cwd ? Ai.cwd.replace(/^.*\//, "") || "/" : I18n.tr("Thư mục")
                            active: Ai.cwd !== ""
                            onClicked: { win.browse(Ai.cwd || Paths.home); win.togglePopup("folder"); }
                        }
                        // mode (Thủ công / Tự sửa / Lập kế hoạch / Tự động) + effort, as in Claude Code
                        ToolChip {
                            Layout.fillWidth: false
                            readonly property var m: A.MODES.find(x => x.id === Ai.mode) ?? A.MODES[0]
                            icon: m.icon
                            // edits / auto without a working folder only ask (it would act in the home folder)
                            // (a web page / file in the chat: Claude Code only plans — audit 4 R2#10)
                            text: I18n.tr(m.label) + (Ai.runMode === "plan" && Ai.mode !== "plan" ? I18n.tr(" · chỉ lập kế hoạch (có nội dung ngoài)") : Ai.runMode !== Ai.mode ? I18n.tr(" · cần thư mục") : "")
                            maxText: Ai.runMode !== Ai.mode ? 200 : 110
                            active: win.popupKind === "mode" || Ai.mode !== "manual"
                            onClicked: win.togglePopup("mode")
                        }
                        Item { Layout.fillWidth: true; Layout.minimumWidth: 0 }
                        // elastic: full name when there is room, elided down to ~70 px otherwise
                        ToolChip {
                            icon: "smart_toy"
                            text: Ai.model || (Ai.cli ? A.PROVIDERS[Ai.provider].label : I18n.tr("Chọn model"))
                            active: win.popupKind === "model"
                            maxText: 150
                            Layout.minimumWidth: 70
                            onClicked: { Ai.fetchModels(); win.togglePopup("model"); }
                        }
                        // effort, always in sight: this provider's levels as dots (click one), its name beside
                        StyledRect {
                            implicitWidth: effRow.implicitWidth + Theme.padding.normal * 2
                            implicitHeight: 26
                            radius: Theme.rounding.full
                            color: "transparent"
                            border.width: 1
                            border.color: Theme.colors.m3outlineVariant
                            Row {
                                id: effRow
                                anchors.centerIn: parent
                                spacing: 5
                                MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: "psychology"; font.pixelSize: 14; color: Theme.colors.m3onSurfaceVariant }
                                StyledText { anchors.verticalCenter: parent.verticalCenter; text: I18n.tr(Ai.effortInfo.label); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                                Repeater {
                                    model: Ai.effortLevels
                                    Rectangle {
                                        required property int index
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: 8; height: 8; radius: 4
                                        color: index <= Ai.effort ? Theme.colors.m3primary : Theme.colors.m3surfaceContainerHighest
                                        border.width: index === Ai.effort ? 1.5 : 1
                                        border.color: index === Ai.effort ? Theme.colors.m3onSurface : Theme.colors.m3outlineVariant
                                        MouseArea { anchors.fill: parent; anchors.margins: -4; cursorShape: Qt.PointingHandCursor; onClicked: Config.set("ai.effort", parent.index) }
                                    }
                                }
                            }
                        }
                        // Voice: click to talk, click again to stop → text lands in the box
                        IconButton {
                            id: micBtn
                            icon: Voice.state === "recording" ? "stop_circle" : Voice.state === "transcribing" ? "hourglass_top" : "mic"
                            type: Voice.state === "recording" ? "filled" : "tonal"
                            padding: 6
                            enabled: Voice.state !== "transcribing" && Voice.state !== "downloading"
                            onClicked: Voice.toggle()
                            // recording pulse: decorative (the button already shows it records), stops with Theme.calm
                            SequentialAnimation on opacity {
                                id: recPulse
                                readonly property int halfMs: 500
                                running: Voice.state === "recording" && !Theme.calm
                                loops: Animation.Infinite
                                alwaysRunToEnd: true
                                NumberAnimation { to: 0.55; duration: recPulse.halfMs }
                                NumberAnimation { to: 1; duration: recPulse.halfMs }
                            }
                        }
                        IconButton {
                            icon: Ai.streaming ? "stop" : "arrow_upward"
                            type: "filled"
                            padding: 6
                            onClicked: Ai.streaming ? Ai.stop() : win.sendInput()
                        }
                    }
                }
            }
        }
    }

    component ToolChip: StyledRect {
        id: tc
        property string icon
        property string text
        property bool active: false
        property int maxText: 110
        signal clicked
        implicitHeight: 26
        // elastic in the toolbar: shrinks (eliding its text) when space is short, never past its natural size
        Layout.fillWidth: true
        Layout.minimumWidth: 44
        Layout.maximumWidth: implicitWidth
        // natural width from the (uncut) text, so a shrunk chip can grow back
        implicitWidth: Math.ceil(18 + 4 + Math.min(tcMeasure.implicitWidth, maxText) + Theme.padding.normal * 2) + 1
        StyledText { id: tcMeasure; visible: false; text: tc.text; size: "small" }
        radius: Theme.rounding.full
        color: active ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
        border.width: active ? 0 : 1
        border.color: Theme.colors.m3outlineVariant
        Row {
            id: tcRow
            anchors.centerIn: parent
            spacing: 4
            MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: tc.icon; font.pixelSize: 14; color: tc.active ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant }
            StyledText { anchors.verticalCenter: parent.verticalCenter; text: tc.text; size: "small"; width: Math.max(0, Math.min(implicitWidth, tc.maxText, tc.width - 18 - Theme.padding.normal * 2 - 4)); elide: Text.ElideRight; color: tc.active ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant }
        }
        StateLayer { radius: tc.radius; onActivated: tc.clicked() }
    }
}
