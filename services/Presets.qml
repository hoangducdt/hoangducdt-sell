pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/presets.js" as P
import "../lib/defaults.js" as D

// Config presets in ~/.config/hoangducdt/presets/*.json ({ name, created, config }); the "ai" section
// (API keys) is never saved nor overwritten.
Singleton {
    id: root

    readonly property string dir: Paths.configDir + "/presets"
    property var list: []          // [{ name, created, file }]
    property string message: ""    // last result, shown in Settings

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
    function save(name: string): void {
        const p = P.makePreset(Config.user, name, Date.now(), Object.keys(D.DEFAULTS));
        const file = freeFile(p.name);
        writer.command = ["sh", "-c", 'mkdir -p "$1" && printf "%s\\n" "$2" > "$1/$3"', "sh", dir, JSON.stringify(p), file];
        writer.after = I18n.tr("Đã lưu preset “") + p.name + "”";
        writer.running = true;
    }
    function apply(file: string): void { reader.target = file; reader.mode = "apply"; reader.running = true; }
    function importFile(path: string): void { reader.target = path.replace(/^~(?=\/)/, Paths.home); reader.mode = "import"; reader.running = true; }
    function remove(file: string): void {
        writer.command = ["rm", "-f", "--", file];
        writer.after = I18n.tr("Đã xoá preset");
        writer.running = true;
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
                const next = P.applyPreset(Config.user, p, Object.keys(D.DEFAULTS));
                if (!next) { root.message = I18n.tr("Tệp không phải preset hợp lệ"); return; }
                if (reader.mode === "import") {
                    const name = p.name || reader.target.split("/").pop().replace(/\.json$/, "");
                    writer.command = ["sh", "-c", 'mkdir -p "$1" && cp -- "$2" "$1/$3"', "sh", root.dir, reader.target, root.freeFile(name)];
                    writer.after = I18n.tr("Đã nhập preset “") + name + "”";
                    writer.running = true;
                } else {
                    Config.replaceUser(next);
                    root.message = I18n.tr("Đã áp dụng preset “") + (p.name || "") + "”";
                }
            }
        }
        onExited: code => { if (code !== 0) root.message = I18n.tr("Không đọc được tệp"); }
    }
}
