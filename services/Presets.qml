pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/presets.js" as P
import "../lib/defaults.js" as D
import "../lib/ai.js" as A

// Config presets in ~/.config/hoangducdt/presets/*.json ({ name, created, config }); the "ai" section
// (API keys) is never saved nor overwritten. Custom bar modules (commands) go in only with "kèm lệnh", and
// a preset bringing commands the user doesn't run yet waits in `pending` until they are confirmed (5.85).
Singleton {
    id: root

    readonly property string dir: Paths.configDir + "/presets"
    property var list: []          // [{ name, created, file }]
    property string message: ""    // last result, shown in Settings
    // a preset waiting for the user's yes / no on its commands: { name, preset, commands: [{ label, command, click }] }
    property var pending: null
    property string last: ""       // file name of the preset applied last (6.46: the bar's look chip)

    function refresh(): void { lister.rerun(); }
    // A file name not used by another preset (different names can fold to the same file);
    // saving under the same display name replaces that preset on purpose.
    function freeFile(name: string): string {
        const base = P.fileName(name).replace(/\.json$/, "");
        const taken = f => list.some(x => x.file.endsWith("/" + f) && x.name !== name);
        let f = base + ".json", n = 2;
        while (taken(f)) f = base + "-" + (n++) + ".json";
        return f;
    }
    function save(name: string, withCommands: bool): void {
        const p = P.makePreset(Config.user, name, Date.now(), Object.keys(D.DEFAULTS), { commands: withCommands, ids: Config.screenIds, home: Paths.home });
        const file = freeFile(p.name);
        writer.command = ["sh", "-c", 'mkdir -p "$1" && printf "%s\\n" "$2" > "$1/$3"', "sh", dir, JSON.stringify(p), file];
        writer.after = I18n.tr("Đã lưu preset “") + p.name + "”";
        writer.running = true;
    }
    // The whole current config (with the custom modules when asked) in one file in the home folder:
    // to move to another machine or keep as a backup. ~/sell-config-<date>.json
    function exportCurrent(withCommands: bool): void {
        const p = P.makePreset(Config.user, I18n.tr("Cấu hình ") + Qt.formatDateTime(new Date(), "dd/MM/yyyy hh:mm"), Date.now(), Object.keys(D.DEFAULTS), { commands: withCommands, ids: Config.screenIds, home: Paths.home });
        const dest = Paths.home + "/sell-config-" + Qt.formatDateTime(new Date(), "yyyyMMdd-hhmm") + ".json";
        writer.command = ["sh", "-c", 'printf "%s\\n" "$2" > "$1"', "sh", dest, JSON.stringify(p, null, 2)];
        writer.after = I18n.tr("Đã xuất ra ") + dest;
        writer.running = true;
    }
    // the answer to `pending`: with its commands, or the rest of the preset only
    function confirm(withCommands: bool): void {
        const q = pending;
        pending = null;
        if (!q) return;
        const next = P.applyPreset(Config.user, q.preset, Object.keys(D.DEFAULTS), { commands: withCommands, home: Paths.home });
        if (!next) return;
        Config.replaceUser(next);
        last = q.file;
        message = I18n.tr("Đã áp dụng preset “") + q.name + "”" + (withCommands ? "" : I18n.tr(" (không kèm lệnh)"));
    }
    function cancel(): void { pending = null; message = ""; }
    function apply(file: string): void { reader.target = file; reader.mode = "apply"; reader.running = true; }
    function importFile(path: string): void { reader.target = path.replace(/^~(?=\/)/, Paths.home); reader.mode = "import"; reader.running = true; }
    // 6.76: the file is moved aside (state dir), not deleted, so Undo can bring it back
    function remove(file: string): void {
        const kept = Paths.stateDir + "/undo/" + Date.now() + "-" + file.split("/").pop();
        writer.command = ["sh", "-c", 'mkdir -p -- "${2%/*}" && mv -f -- "$1" "$2"', "sh", file, kept];
        writer.after = I18n.tr("Đã xoá preset");
        writer.running = true;
        Undo.push(I18n.tr("Đã xoá preset %1").arg(file.split("/").pop().replace(/\.json$/, "")), () => {
            writer.command = ["mv", "-n", "--", kept, file];
            writer.after = I18n.tr("Đã khôi phục preset");
            writer.running = true;
        });
    }
    // Copies a preset next to the user's files (~/sell-preset-<name>.json) for sharing.
    function exportFile(file: string): void {
        const dest = Paths.home + "/sell-" + file.split("/").pop();
        writer.command = ["cp", "--", file, dest];
        writer.after = I18n.tr("Đã xuất ra ") + dest;
        writer.running = true;
    }

    Component.onCompleted: refresh()

    RerunProcess {
        id: lister
        command: ["sh", "-c", 'for f in "$1"/*.json; do [ -f "$f" ] && printf "%s\\t%s\\n" "$f" "$(tr -d "\\n" < "$f")"; done', "sh", root.dir]
        stdout: StdioCollector {
            onStreamFinished: {
                const out = [];
                for (const line of text.split("\n")) {
                    const i = line.indexOf("\t");
                    if (i <= 0) continue;
                    try {
                        const p = JSON.parse(line.slice(i + 1));
                        if (p && p.config) out.push({ name: p.name || line.slice(0, i).split("/").pop(), created: p.created || 0, file: line.slice(0, i) });
                    } catch (e) {}
                }
                root.list = out.sort((a, b) => b.created - a.created);
            }
        }
    }
    Process {
        id: writer
        property string after: ""
        onExited: code => { root.message = code === 0 ? after : I18n.tr("Lỗi (mã ") + code + ")"; root.refresh(); }
    }
    Process {
        id: reader
        property string target: ""
        property string mode: "apply"
        command: ["cat", "--", target]
        stdout: StdioCollector {
            onStreamFinished: {
                let p = null;
                try { p = JSON.parse(text); } catch (e) {}
                const next = P.applyPreset(Config.user, p, Object.keys(D.DEFAULTS), { home: Paths.home });
                if (!next) { root.message = I18n.tr("Tệp không phải preset hợp lệ"); return; }
                const name = p.name || reader.target.split("/").pop().replace(/\.json$/, "");
                const cmds = P.newCommands(Config.user, p, A.commandPreview);
                if (reader.mode === "import") {
                    writer.command = ["sh", "-c", 'mkdir -p "$1" && cp -- "$2" "$1/$3"', "sh", root.dir, reader.target, root.freeFile(name)];
                    writer.after = I18n.tr("Đã nhập preset “") + name + "”" + (cmds.length ? I18n.tr(" — có lệnh, sẽ hỏi lại khi áp dụng") : "");
                    writer.running = true;
                } else if (cmds.length) {
                    // never run a command the user hasn't seen: ask first (Settings shows them)
                    root.pending = { name: P.shown(name, A.commandPreview), preset: p, commands: cmds, file: reader.target.split("/").pop() };
                    root.message = "";
                } else {
                    Config.replaceUser(P.applyPreset(Config.user, p, Object.keys(D.DEFAULTS), { commands: true, home: Paths.home }));
                    root.last = reader.target.split("/").pop();
                    root.message = I18n.tr("Đã áp dụng preset “") + name + "”";
                }
            }
        }
        onExited: code => { if (code !== 0) root.message = I18n.tr("Không đọc được tệp"); }
    }
}
