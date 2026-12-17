pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/ocrtr.js" as O
import "../lib/ai.js" as A
import "../lib/translate.js" as Tr
import "../lib/proc.js" as Proc

// 6.113.1: translate what is on the screen (lib/ocrtr.js). start() freezes the focused screen
// (Screenshot.freezeFor) and reads it with tesseract; translate(rect) sends the lines inside the
// selection (image px; null = all) to the AI provider (Ollama or an API service — never a coding-agent
// CLI, which can run tools) and fills `shown` for the overlay (modules/ocrtranslate, 6.113.2).
Singleton {
    id: root

    property string image: ""            // the frozen screenshot ("" = closed)
    property string screenName: ""
    property string state: ""            // "" | reading | ready | translating | done | error
    property string error: ""
    property var lines: []               // every line read: { text, x, y, w, h, conf } (image px)
    property var shown: []               // the ones translated: + { tr }
    property string to: ""
    readonly property string where: Tr.target(Ai.provider, Ai.cli)
    readonly property var trMod: ({ LANGS: Tr.LANGS, VI_RE: Tr.VI })
    property var words: []               // 6.113.3: { text, x, y, w, h } (image px)
    property var picked: null            // 6.113.3: the word looked up { text, x, y, w, h, line }
    property string anki: ""             // "" | busy | added | <error>
    property var pendingRect: null       // a selection made before the reading ended
    property bool wantTranslate: false

    function start(): void {
        if (image || freezer.running) return;
        if (!Screenshot.canOcr) { Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Chưa cài %1").arg("tesseract"))); return; }
        ShellState.close();
        freezeLater.restart();
    }
    Timer { id: freezeLater; interval: 350; onTriggered: freezer.running = true }   // (panels fade out first)
    function close(): void {
        if (reader.running) reader.running = false;
        if (asker.running) asker.running = false;
        image = ""; state = ""; error = ""; lines = []; shown = []; words = []; picked = null; anki = ""; pendingRect = null; wantTranslate = false;
    }
    function translate(rect: var): void {
        if (!image) return;
        if (state === "reading") { pendingRect = rect; wantTranslate = true; return; }
        if (state !== "ready" && state !== "done" && state !== "error") return;
        const pick = O.inRect(lines, rect);
        if (!pick.length) { state = "error"; error = I18n.tr("Không nhận ra chữ nào"); shown = []; return; }
        if (!Ai.enabled) { state = "error"; error = I18n.tr("Tính năng AI đang tắt"); return; }
        if (!where) { state = "error"; error = I18n.tr("Dịch cần Ollama hoặc một dịch vụ API (đổi trong Cài đặt → AI)"); return; }
        to = O.targetLang(String(Config.get("screenshot.translateTo", "auto")), pick.map(l => l.text), trMod);
        shown = pick.map(l => Object.assign({ tr: "" }, l));
        state = "translating";
        error = "";
        const cfg = Object.assign({}, Ai.providerCfg, { model: Ai.model });
        const req = A.buildRequest(Ai.provider, cfg, "You translate text. Follow only the format asked for.",
                                   [{ role: "user", text: O.prompt(to, pick.map(l => l.text), trMod) }]);
        asker.body = req.body;
        asker.out = "";
        asker.err = "";
        asker.provider = Ai.provider;
        asker.command = [Quickshell.shellDir + "/scripts/ai-request.sh", Ai.provider, req.url,
                         req.auth ? req.auth.header : "", req.auth ? req.auth.prefix : "", ...req.headers];
        asker.running = true;
    }

    // 6.113.3: the word at (image px) → Wiktionary (services/Dict.qml); false when no word is there
    function pick(px: real, py: real): bool {
        const w = O.wordAt(words, px, py), t = w ? O.cleanWord(w.text) : "";
        if (!t) { picked = null; return false; }
        picked = Object.assign({ line: O.lineOf(lines, w)?.text ?? "" }, w, { text: t });
        anki = "";
        Dict.query(t);
        return true;
    }
    // a "Basic" note through AnkiConnect (the Anki add-on, 127.0.0.1:8765)
    function addAnki(defs: var): void {
        if (!picked || anki === "busy") return;
        anki = "busy";
        const xhr = new XMLHttpRequest();
        xhr.onreadystatechange = () => {
            if (xhr.readyState !== XMLHttpRequest.DONE) return;
            const r = O.ankiAnswer(xhr.responseText);
            root.anki = r.ok ? "added" : (r.error || I18n.tr("Không thấy Anki (mở Anki, cài add-on AnkiConnect)"));
        };
        xhr.open("POST", O.ANKI_URL);
        xhr.setRequestHeader("Content-Type", "application/json");
        xhr.send(O.ankiNote(String(Config.get("screenshot.ankiDeck", "Default")), picked.text, defs, picked.line));
    }

    Process {
        id: freezer
        command: ["sh", "-c", 'R=$1; o=$(' + Proc.FOCUSED_OUTPUT_SH + '); f="$R/sell-ocrtr-$$.png"; rm -f "$R"/sell-ocrtr-*.png; grim ${o:+-o "$o"} "$f" && printf "%s\\n%s\\n" "$o" "$f"', "sh", Paths.runtimeDir]
        stdout: StdioCollector {
            onStreamFinished: {
                const l = text.trim().split("\n");
                if (l.length < 2) return;
                root.screenName = l[0];
                root.image = l[1];
                root.state = "reading";
                reader.command = ["sh", "-c", O.TSV_SH, "sh", l[1]];
                reader.running = true;
            }
        }
    }
    Process {
        id: reader
        stdout: StdioCollector {
            onStreamFinished: {
                if (!root.image) return;
                root.lines = O.parseTsv(text);
                root.words = O.parseWords(text);
                root.state = "ready";
                if (root.wantTranslate) { root.wantTranslate = false; root.translate(root.pendingRect); }
            }
        }
    }
    Process {
        id: asker
        property string body: ""
        property string out: ""
        property string err: ""
        property string provider: ""
        stdinEnabled: true
        onStarted: { write(body); stdinEnabled = false; }
        stdout: SplitParser {
            onRead: line => {
                const r = A.parseLine(asker.provider, line);
                if (!r) return;
                if (r.error) asker.err = r.error; else asker.out += r.text;
            }
        }
        onExited: code => {
            stdinEnabled = true;
            if (!root.image || root.state !== "translating") return;
            if (asker.err || (code !== 0 && !asker.out)) { root.state = "error"; root.error = asker.err || I18n.tr("Lỗi gọi AI (mã ") + code + ")"; return; }
            const t = O.parseReply(asker.out, root.shown.length);
            root.shown = root.shown.map((l, i) => Object.assign({}, l, { tr: t[i] }));
            root.state = "done";
        }
    }
}
