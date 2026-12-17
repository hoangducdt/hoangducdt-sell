import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/niriopts.js" as O
import "../../../lib/kdl.js" as Kdl

// The options of one niri config file (layout / misc) drawn from lib/niriopts.js: grouped rows with
// a switch and a visual control each; the environment block as a variable list. Edits are made in
// place (comments stay) and written through scripts/niri-cfg-write.sh (backup, niri validates).
ColumnLayout {
    id: page

    property string fileKey: "misc"                 // NiriCfg.files key: layout · input · misc
    property string title: ""
    property string intro: ""
    readonly property var schema: fileKey === "layout" ? O.LAYOUT : fileKey === "input" ? O.INPUT : O.MISC
    readonly property string rel: NiriCfg.files[fileKey] ?? ("cfg/" + fileKey + ".kdl")
    // the file as NiriCfg holds it, with the edits not yet written on top: one per option (a slider
    // drag is one edit), sent once they rest and kept shown until NiriCfg has written them
    property var pending: ({})                      // key → fn(text) → text
    property var inflight: []
    readonly property bool loaded: NiriCfg.texts[fileKey] !== undefined
    readonly property string text: {
        let t = NiriCfg.text(fileKey);
        for (const f of inflight) t = f(t);
        for (const k in pending) t = pending[k](t);
        return t;
    }
    readonly property var values: loaded ? O.read(text, schema, Kdl) : ({})
    readonly property var env: values.environment ?? []
    readonly property var groups: schema.map(i => i.group).filter((g, i, a) => a.indexOf(g) === i)
    function edit(key: string, fn: var): void { const p = Object.assign({}, pending); p[key] = fn; pending = p; flush.restart(); }
    // what was sent is in NiriCfg's text once its job is done (or it was dropped): stop re-applying it
    Connections { target: NiriCfg; function onJobDone(key: string) { if (key === page.fileKey && !NiriCfg.queue.some(j => j.key === page.fileKey)) page.inflight = []; } }

    spacing: Theme.spacing.small
    Timer {
        id: flush
        interval: 450
        onTriggered: {
            const fns = Object.keys(page.pending).map(k => page.pending[k]);
            page.inflight = page.inflight.concat(fns);
            page.pending = ({});
            NiriCfg.edit(page.fileKey, t => fns.reduce((x, f) => f(x), t));
        }
    }

    SectionTitle { text: page.title }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: page.intro + I18n.tr(" Lưu vào ~/.config/niri/") + page.rel + I18n.tr(" — giữ nguyên chú thích, có sao lưu, niri kiểm tra trước khi giữ.")
    }
    StyledText { visible: NiriCfg.message !== ""; text: NiriCfg.message; size: "small"; color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error; Layout.fillWidth: true; wrapMode: Text.Wrap }

    Repeater {
        model: page.loaded ? page.groups : []
        ColumnLayout {
            id: grp
            required property string modelData
            Layout.fillWidth: true
            spacing: 4
            StyledText { text: I18n.tr(grp.modelData); size: "small"; font.weight: Font.Bold; color: Theme.colors.m3primary; Layout.topMargin: 6 }
            Repeater {
                model: page.schema.filter(i => i.group === grp.modelData)
                Loader {
                    id: ld
                    required property var modelData
                    Layout.fillWidth: true
                    sourceComponent: modelData.kind === "env" ? envC : optC
                    Component {
                        id: optC
                        OptRow { item: ld.modelData; value: page.values[ld.modelData.key]; onChanged: v => { const it = ld.modelData; page.edit(it.key, t => O.write(t, it, v, Kdl)); } }
                    }
                }
            }
        }
    }

    // the environment block: one row per variable (value, or unset for the apps), add one
    Component {
        id: envC
        ColumnLayout {
            spacing: 4
            // (a model of the count, each row reading its variable: a model of the list rebuilt every
            // row on each edit — the value box clicked next lost what was typed in it; 6.138)
            Repeater {
                model: page.env.length
                RowLayout {
                    id: er
                    required property int index
                    readonly property var modelData: page.env[index] ?? ["", ""]
                    Layout.fillWidth: true
                    StyledText { text: er.modelData[0]; font.family: Theme.monoFamily; Layout.preferredWidth: 300; elide: Text.ElideRight }
                    TextBox {
                        Layout.fillWidth: true; boxWidth: 260
                        visible: er.modelData[1] !== null
                        text: er.modelData[1] ?? ""
                        onCommitted: t => { const n = er.modelData[0]; page.edit("env:" + n, x => O.envSet(x, n, t, Kdl)); }
                    }
                    StyledText { visible: er.modelData[1] === null; Layout.fillWidth: true; text: I18n.tr("(bỏ biến này cho các app)"); size: "small"; color: Theme.colors.m3outline }
                    Segmented {
                        options: [{ value: true, label: I18n.tr("Đặt") }, { value: false, label: I18n.tr("Bỏ") }]
                        value: er.modelData[1] !== null
                        onPicked: v => { const n = er.modelData[0]; page.edit("env:" + n, x => O.envSet(x, n, v ? "" : null, Kdl)); }
                    }
                    IconButton { icon: "delete"; padding: 4; onClicked: { const n = er.modelData[0]; page.edit("env:" + n, x => O.envRemove(x, n, Kdl)); } }
                }
            }
            RowLayout {
                Layout.fillWidth: true
                TextBox { id: envName; boxWidth: 260; placeholder: I18n.tr("TÊN_BIẾN") }
                TextBox { id: envVal; Layout.fillWidth: true; boxWidth: 260; placeholder: I18n.tr("giá trị") }
                Chip {
                    text: I18n.tr("Thêm biến"); icon: "add"
                    onClicked: {
                        const n = envName.text.trim();
                        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) return;
                        const v = envVal.text;
                        page.edit("env:" + n, x => O.envSet(x, n, v, Kdl));
                        envName.text = ""; envVal.text = "";
                    }
                }
            }
        }
    }
}
