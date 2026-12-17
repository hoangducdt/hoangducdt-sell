pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Bluetooth
import qs.config
import "../lib/ai.js" as A
import "../lib/proc.js" as Proc
import "../lib/launcher.js" as L
import "../lib/styles.js" as Styles
import "../lib/translate.js" as Tr
import "../lib/features.js" as F

// AI chat: providers from config, streaming via curl (scripts/ai-request.sh), chat history in
// ~/.local/state/hoangducdt/ai.json (images are not stored), API keys in the keyring (secret-tool).
Singleton {
    id: root

    readonly property string provider: Config.get("ai.provider", "ollama")
    readonly property var providerCfg: Config.get("ai.providers." + provider, ({}))
    // (Ollama: an installed model when the one set isn't pulled — lib/ai.js effectiveModel)
    readonly property string model: A.effectiveModel(provider, providerCfg.model || A.PROVIDERS[provider]?.model || "", models[provider])
    readonly property bool allowActions: Config.get("ai.allowActions", false)
    // Advanced: the assistant may propose shell commands ("run"), each confirmed by the user.
    readonly property bool systemMode: allowActions && Config.get("ai.systemMode", false)
    // Thinking: null = model default, true/false forced (Ollama `think`).
    // the composer's mode (lib/ai.js MODES) and effort 0–4 (0 = no extra thinking); the effort
    // decides thinking for the API models too (the old think switch counts until it is set)
    readonly property string mode: Config.get("ai.mode", "manual")
    // what a CLI turn really runs in: Claude Code's edits / auto wait for a working folder (lib/ai.js cliMode)
    readonly property string runMode: A.cliMode(provider, mode, cwd, lastTurnUntrusted)
    readonly property var effortSet: Config.get("ai.effort", null)
    // levels of this provider (lib/ai.js EFFORT_LEVELS): Claude Code low…max, Codex low…max,
    // API models off…max; the stored index is clamped to the scale
    readonly property var effortLevels: A.effortLevels(provider)
    readonly property int effort: Math.min(effortLevels.length - 1, effortSet === null ? (Config.get("ai.think", null) === false ? 0 : 2) : effortSet)
    readonly property var effortInfo: effortLevels[effort]
    readonly property var think: effortSet === null ? Config.get("ai.think", null) : effortInfo.id !== "off"
    property var autoDone: ({})
    // Claude Code's own slash commands (lib/ai.js parseCliInit): from every run's init event, kept in
    // the cache; read once with a short probe (stopped right after init: no model call) if none yet
    property var cliSlash: null
    function setCliSlash(c: var): void {
        if (!c) return;
        cliSlash = c;
        cliSlashFile.setText(JSON.stringify(c));
    }
    function probeCliSlash(): void {
        if (provider !== "claude-code" || cliSlash || cliProbe.running) return;
        cliProbe.running = true;
    }
    FileView {
        id: cliSlashFile
        path: Paths.cacheDir + "/claude-slash.json"
        printErrors: false
        onLoaded: { try { root.cliSlash = JSON.parse(text()); } catch (e) {} }
    }
    Process {
        id: cliProbe
        workingDirectory: root.cwd || Paths.home
        command: Proc.guarded(["sh", "-c", 'printf hi | timeout 30 claude -p --output-format stream-json --verbose 2>/dev/null | head -n 1'])
        stdout: StdioCollector { onStreamFinished: root.setCliSlash(A.parseCliInit(text.trim())) }
    }
    // an interactive-only Claude Code command: in a terminal, in the working folder
    function runInTerminal(cmdLine: string): void {
        Quickshell.execDetached({ command: L.terminalArgv(Config.terminal(), ["claude", cmdLine]), workingDirectory: cwd || Paths.home });
    }
    property bool lastTurnUntrusted: false   // the request carries a web page / uploaded file / picture (any turn)       // actions run by the mode on their own (MessageView shows them done)

    // ── Models of every configured provider (shown in the chat's model picker) ──
    // Settings → Features: AI off — no way in sends anything (IPC aiAsk, quick translate, voice — audit 5 R4#1)
    readonly property bool enabled: F.on(Config.get("features", ({})), "ai")
    property var afterModels: null     // a send waiting for the provider's model list (audit 5 R4#2)
    property var models: ({})          // provider → [model ids]
    property var modelErrors: ({})     // provider → message
    property var modelQueue: []
    // CLI providers count once their command is found (cliFound); API ones once they have a key
    property var cliFound: ({})
    readonly property var usableProviders: Object.keys(A.PROVIDERS).filter(p => A.isCli(p) ? cliFound[p] : (!A.PROVIDERS[p].needsKey || keys[p]))
    readonly property bool cli: A.isCli(provider)
    // the models Codex lists for the signed-in account (it refreshes this cache itself)
    FileView {
        id: codexModelsFile
        path: (Quickshell.env("CODEX_HOME") || Paths.home + "/.codex") + "/models_cache.json"
        printErrors: false
        onLoaded: root.cliModelsLoaded("codex", text())
        // no cache yet (signed in, no session run): Codex writes it on its first turn — ask it now
        onLoadFailed: if (!codexDebugModelsProc.running) codexDebugModelsProc.running = true
    }
    // the same catalog straight from Codex (`codex debug models`: one JSON object, the cache's shape;
    // capped, ends with the shell — it asks the network)
    Process {
        id: codexDebugModelsProc
        command: Proc.guarded(Proc.run(["timeout", "30", "codex", "debug", "models"]))
        stdout: StdioCollector { onStreamFinished: root.cliModelsLoaded("codex", text) }
    }
    // Claude Code: the newest model catalog its picker shows (one file per account), else its
    // config (the extra models offered, e.g. Fable) — lib/ai.js cliModels
    Process {
        id: claudeModelsProc
        command: ["sh", "-c", 'h="${CLAUDE_CONFIG_DIR:-$HOME}"; d="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; '
            + 'f=$(ls -t "$d"/cache/model-catalog/*-cc.json 2>/dev/null | head -n 1); cat "${f:-$h/.claude.json}" 2>/dev/null']
        stdout: StdioCollector { onStreamFinished: root.cliModelsLoaded("claude-code", text) }
    }
    // Antigravity: the models `agy models` lists for the signed-in account (it asks its server)
    Process {
        id: agyModelsProc
        // (capped, ends with the shell: it waits on the network or the keyring — a hang kept it running and
        // the list was never asked again, audit 8 R1#L6)
        command: Proc.guarded(Proc.run(["timeout", "20", "agy", "models"]))
        stdout: StdioCollector { onStreamFinished: root.cliModelsLoaded("antigravity", text) }
    }
    // provider → { model id → { name, note, more } } (lib/ai.js cliModelInfo): what the picker shows
    property var modelInfo: ({})
    function cliModelsLoaded(p: string, text: string): void {
        if (root.models[p] === undefined) return;   // listed once the panel asks (nextModels)
        const m = Object.assign({}, root.models); m[p] = A.cliModels(p, text); root.models = m;
        const i = Object.assign({}, root.modelInfo); i[p] = A.cliModelInfo(p, text); root.modelInfo = i;
    }
    function fetchModels(): void {
        // Queue only providers not already queued/in flight.
        const busy = modelsProc.running ? [modelsProc.provider] : [];
        modelQueue = modelQueue.concat(usableProviders.filter(p => modelQueue.indexOf(p) < 0 && busy.indexOf(p) < 0));
        nextModels();
    }
    function nextModels(): void {
        if (modelsProc.running || modelQueue.length === 0) return;
        const p = modelQueue[0];
        modelQueue = modelQueue.slice(1);
        if (A.isCli(p)) {   // from the CLIs' own files ("" = the CLI's default)
            if (models[p] === undefined) { const m = Object.assign({}, models); m[p] = A.cliModels(p, ""); models = m; }
            // re-read: the CLIs refresh these files for the signed-in account
            if (p === "codex") codexModelsFile.reload();
            else if (p === "antigravity") { if (!agyModelsProc.running) agyModelsProc.running = true; }
            else if (!claudeModelsProc.running) claudeModelsProc.running = true;
            Qt.callLater(nextModels);
            return;
        }
        const r = A.modelsRequest(p, Config.get("ai.providers." + p, ({})));
        modelsProc.provider = p;
        modelsProc.command = [Quickshell.shellDir + "/scripts/ai-models.sh", p, r.url, r.auth ? r.auth.header : "", r.auth ? r.auth.prefix : "", ...r.headers];
        modelsProc.running = true;
    }
    // explicit: picked from the model list ("" there = a CLI's default; /provider keeps the model)
    function selectModel(p: string, m: string, explicit: bool): void {
        if (!A.PROVIDERS[p]) return;
        Config.set("ai.provider", p);
        if (m || (explicit && A.isCli(p))) Config.set("ai.providers." + p + ".model", m);
    }

    // ── Working directory + attached files ──
    property string cwd: ""
    property var cwdFiles: []           // relative paths for @ completion
    property var pendingFiles: []       // [{ path, content }]
    function setCwd(dir: string): void {
        dir = String(dir).replace(/^file:\/\//, "").replace(/^~(?=\/|$)/, Paths.home).replace(/\/+$/, "");
        cwd = dir;
        cwdFiles = [];
        pendingFiles = [];
        if (dir) { filesList.command = [Quickshell.shellDir + "/scripts/ai-files.sh", "list", dir]; filesList.running = true; }
        save();
    }
    property int readsPending: 0
    property var queuedSend: null      // { text } sent once all file reads finished
    function attachFile(rel: string): void {
        if (!cwd || !rel || pendingFiles.some(f => f.path === rel)) return;
        readsPending++;
        const pr = fileReadC.createObject(root, { rel: rel, dir: cwd });
        pr.running = true;
    }
    // Send now, or right after the @file reads in flight complete (so they go with THIS message).
    function sendWhenReady(text: string): void {
        if (readsPending > 0) queuedSend = { text: text };
        else send(text);
    }
    function readDone(): void {
        readsPending = Math.max(0, readsPending - 1);
        if (readsPending === 0 && queuedSend) { const q = queuedSend; queuedSend = null; send(q.text); }
    }
    function detachFile(rel: string): void { pendingFiles = pendingFiles.filter(f => f.path !== rel); }
    Component {
        id: fileReadC
        Process {
            id: fr
            property string rel: ""
            property string dir: ""
            property int code: -1
            command: [Quickshell.shellDir + "/scripts/ai-files.sh", "read", dir, rel]
            // Result handled when the output is complete (not on exit, which may come first).
            stdout: StdioCollector {
                onStreamFinished: {
                    // Ignore reads from a folder the user has since left; failed reads are not attached.
                    if (fr.dir === root.cwd && !root.pendingFiles.some(f => f.path === fr.rel)) {
                        if (text.startsWith("SELL_AI_FILE_ERROR:")) console.warn("ai file:", fr.rel, text.trim());
                        else root.pendingFiles = root.pendingFiles.concat([{ path: fr.rel, content: text }]);
                    }
                    root.readDone();
                    fr.destroy();
                }
            }
        }
    }

    // ── Slash commands. Returns true when handled locally. cb(name, arg) for UI-only commands. ──
    signal uiCommand(string name, string arg)
    function runSlash(text: string): bool {
        const s = A.parseSlash(text);
        if (!s) return false;
        switch (s.cmd) {
        case "new": newChat(); break;
        case "clear": if (current) { if (streaming) stop(); updateCurrent(c => { c.messages = []; c.sessions = {}; return c; }); save(); } break;
        case "model":
            if (!s.arg) { uiCommand("models", ""); break; }
            { const f = A.findModel(models, modelInfo, s.arg); if (f) { selectModel(f.provider, f.model, false); return true; } }
            selectModel(provider, s.arg, false);
            break;
        case "provider": selectModel(s.arg, "", false); break;
        case "cwd": if (s.arg === "off") setCwd(""); else if (s.arg) setCwd(s.arg); else uiCommand("pickCwd", ""); break;
        case "file": attachFile(s.arg); break;
        case "screenshot": attachScreenshot(); break;
        case "web": if (s.arg) fetchWeb(s.arg); break;
        case "effort": { const i = effortLevels.findIndex(l => l.id === s.arg); if (i >= 0) Config.set("ai.effort", i); break; }
        case "mode": if (A.MODES.some(m => m.id === s.arg)) Config.set("ai.mode", s.arg); break;
        case "think": Config.set("ai.think", s.arg === "on" ? true : s.arg === "off" ? false : null); break;
        case "retry": {
            if (streaming) break;
            const last = (current?.messages ?? []).filter(m => m.role === "user").slice(-1)[0];
            // Resend what the user typed with the same files (contents re-attached, not duplicated).
            if (!last) break;
            // After a restart the file contents are gone (ai.json keeps names only): resend the text.
            // (a translation: its request again, still untrusted — never the shown line alone, 5.44)
            if (last.untrusted) send(last.text, [], { untrusted: true, shown: last.shown });
            else send(last.shown || last.text, last.fileData ?? []);
            break;
        }
        case "copy": {
            const a = (current?.messages ?? []).filter(m => m.role === "assistant" && !m.error).slice(-1)[0];
            if (a) Clipboard.copyText(a.text);
            break;
        }
        case "export": exportChat(); break;
        default: uiCommand(s.cmd, s.arg);   // clip, history, settings, help
        }
        return true;
    }
    function exportChat(): void {
        if (!current) return;
        const md = "# " + current.title + "\n\n" + current.messages.map(m => "## " + (m.role === "user" ? I18n.tr("Bạn") : "AI") + "\n\n" + m.text).join("\n\n") + "\n";
        const dir = Paths.home + "/Documents";
        // the chat through stdin (a long one would pass the argv limit)
        exporter.content = md;
        exporter.command = A.exportArgv(dir, "sell-chat-" + current.id + ".md", I18n.tr("Đã lưu"), I18n.tr("Không lưu được cuộc trò chuyện"), Proc.APP);
        exporter.stdinEnabled = true;
        exporter.running = true;
    }

    property var chats: []            // [{ id, title, messages: [{ role, text, images?, error? }] }]
    property string currentId: ""
    readonly property var current: chats.find(c => c.id === currentId) ?? null
    property bool streaming: false
    property string streamText: ""    // in-flight assistant reply
    property string streamThinking: "" // in-flight reasoning (thinking models)
    property var keys: ({})           // provider → has key
    property var pendingImages: []    // base64 PNGs attached to the next message
    property var pendingImagePaths: [] // the same screenshots as files (for the CLI providers)
    property bool loaded: false
    property string streamChatId: ""   // chat the in-flight reply belongs to
    property bool userStopped: false
    property string pendingText: ""    // tokens buffered between UI flushes
    property string pendingThinking: ""

    function newChat(): void {
        const id = String(Date.now());
        chats = [{ id, title: I18n.tr("Cuộc trò chuyện mới"), messages: [] }].concat(chats);
        currentId = id;
        save();
    }
    function deleteChat(id: string): void {
        chats = chats.filter(c => c.id !== id);
        if (currentId === id) currentId = chats[0]?.id ?? "";
        save();
    }
    function updateCurrent(fn: var): void {
        updateChat(currentId, fn);
    }
    function updateChat(id: string, fn: var): void {
        chats = chats.map(c => c.id === id ? fn(Object.assign({}, c, { messages: c.messages.slice() })) : c);
    }

    // Quick translation (launcher "!", 5.44): a new chat, the text marked untrusted (nothing runs by
    // itself, Claude Code only plans); not with a coding-agent CLI (it can run tools)
    function translate(text: string, to: string): void {
        if (!enabled || cli || streaming || !text.trim()) return;
        newChat();
        send(Tr.prompt(to, text), null, { untrusted: true, shown: I18n.tr("Dịch sang %1:").arg(Tr.NAMES[to] ?? to) + "\n" + text.trim() });
    }
    function send(text: string, files0: var, opts: var): void {
        text = text.trim();
        if (!text || streaming || !enabled) return;
        // the provider's models not fetched yet (the panel never opened: aiAsk, quick translate): fetch
        // first, so the model sent is one the provider has — not the built-in default (audit 5 R4#2)
        if (!cli && models[provider] === undefined && usableProviders.indexOf(provider) >= 0) {
            afterModels = { text, files0, opts };
            fetchModels();
            return;
        }
        if (files0) pendingFiles = files0;
        if (!current) newChat();
        const images = pendingImages;
        pendingImages = [];
        const imagePaths = pendingImagePaths;
        pendingImagePaths = [];
        const files = pendingFiles;
        pendingFiles = [];
        updateCurrent(c => {
            if (c.messages.length === 0) c.title = A.title(opts?.shown ?? text);
            c.messages.push({ role: "user", text: A.withContext(text, files), shown: opts?.shown ?? text, files: files.map(f => f.path), fileData: files, images, untrusted: opts?.untrusted === true });
            return c;
        });
        save(); // persist the question right away
        // Only the newest message keeps its screenshots (keeps requests small).
        const hist = current.messages.filter(m => !m.error).slice(-Config.get("ai.historyMessages", 20))
            .map((m, i, arr) => i === arr.length - 1 ? m : Object.assign({}, m, { images: [] }));
        // a web page / an uploaded file / a picture anywhere in what the model reads: nothing runs by
        // itself this turn (A.untrustedIn — earlier turns count too)
        lastTurnUntrusted = A.untrustedIn(current.messages.filter(m => !m.error).slice(-Config.get("ai.historyMessages", 20)));
        streamText = "";
        streamThinking = "";
        pendingText = "";
        pendingThinking = "";
        streamChatId = currentId;
        userStopped = false;
        streaming = true;
        proc.raw = "";
        proc.provider = provider;
        const system = A.systemPrompt(allowActions, cwd, systemMode, runMode);
        proc.session = "";
        proc.started_ = false;
        proc.finished = false;
        if (cli) {
            // a coding-agent CLI: it keeps the conversation itself (resumed by session id), runs
            // in the working directory, and uses its own login. Its own process group (setsid),
            // so Stop also ends the commands it runs.
            const session = A.cliResume(current.sessions?.[provider], cwd, current.messages.length);
            // no inline images: Codex takes the screenshot files (--image), Claude Code / Antigravity are pointed at them
            // (agy: the text as one stream-json line on stdin — A.cliStdin)
            proc.body = A.cliStdin(provider, A.cliPrompt(provider, hist, session !== "", system) + (provider === "codex" ? "" : imagePaths.map(p => "\n\n[Screenshot attached — read this image file: " + p + "]").join("")));
            proc.workingDirectory = cwd || Paths.home;
            proc.cwdUsed = cwd;
            proc.command = Proc.guarded(["setsid", Quickshell.shellDir + "/scripts/ai-cli.sh"]).concat(A.cliCommand(provider, { model: providerCfg.model || "", session, system: provider === "claude-code" ? system : "", cwd, mode: root.runMode, effort: root.effortSet === null ? undefined : root.effort, images: provider === "codex" ? imagePaths : [] }));
        } else {
            const cfg = Object.assign({}, providerCfg, { model: root.model }, think === null ? {} : { think: think });
            const req = A.buildRequest(provider, cfg, system, hist);
            proc.body = req.body;
            proc.workingDirectory = Paths.home;
            proc.command = [Quickshell.shellDir + "/scripts/ai-request.sh", provider, req.url,
                            req.auth ? req.auth.header : "", req.auth ? req.auth.prefix : "", ...req.headers];
        }
        proc.running = true;
    }
    // the CLI session a chat continues with (per provider); "" forgets it (a failed resume
    // starts fresh next time, with the conversation as a transcript)
    // session: { id, cwd, n } (n = messages once the reply is in) or null to forget it
    function setSession(chatId: string, p: string, session: var): void {
        updateChat(chatId, x => { x.sessions = Object.assign({}, x.sessions ?? {}); if (session) x.sessions[p] = session; else delete x.sessions[p]; return x; });
    }
    function stop(): void {
        if (proc.running && A.isCli(proc.provider) && proc.processId > 0)
            Quickshell.execDetached(["kill", "-TERM", "--", "-" + proc.processId]);   // the whole group
        userStopped = true;
        if (proc.running) proc.running = false;
    }
    function flushPending(): void {
        if (pendingText) { streamText += pendingText; pendingText = ""; }
        if (pendingThinking) { streamThinking += pendingThinking; pendingThinking = ""; }
    }
    // Applies to the chat the request was sent from (even if the user switched chats meanwhile).
    function finish(error: string): void {
        flushPending();
        const reply = streamText.trim(), thinking = streamThinking;
        streaming = false;
        streamText = "";
        streamThinking = "";
        updateChat(streamChatId, c => {
            if (reply || thinking) c.messages.push({ role: "assistant", text: reply, thinking });
            if (error) c.messages.push({ role: "assistant", text: error, error: true });
            return c;
        });
        save();
        // the mode runs what it allows by itself (only this new reply's actions, never old ones)
        if (reply && allowActions && mode !== "manual" && mode !== "plan") {
            const done = Object.assign({}, autoDone);
            for (const a of A.actions(reply, { system: systemMode })) {
                if (!A.autoRun(mode, a, root.lastTurnUntrusted)) continue;
                if (a.action === "run") runCommand(runKey(streamChatId, a.value, reply.length), a.value);
                else { runAction(a); done[streamChatId + "|" + reply.length + "|" + JSON.stringify(a)] = true; }
            }
            autoDone = done;
        }
    }
    function save(): void {
        if (!loaded) return; // never overwrite history we have not read yet
        store.setText(JSON.stringify({ currentId, cwd, chats: A.slimChats(chats) }));
    }

    // Attachments
    function attachClipboard(cb: var): void {
        clip.cb = cb;
        clip.running = true;
    }
    // Paste: an image on the clipboard is attached as a picture; otherwise `noImage()` runs (the
    // input pastes the text as usual)
    function pasteClipboard(noImage: var): void {
        if (clipTypes.running || clipImage.running) return;
        clipTypes.noImage = noImage;
        clipTypes.running = true;
    }
    Process {
        id: clipTypes
        property var noImage: null
        command: Proc.run(["wl-paste", "--list-types"])
        stdout: StdioCollector {
            onStreamFinished: {
                const t = A.clipImageType(text);
                if (t === "") { if (clipTypes.noImage) clipTypes.noImage(); return; }
                // PNG as is; other types converted to PNG when ImageMagick is there (the API
                // providers are told image/png)
                clipImage.command = ["sh", "-c", 'R=$1; T=$2; k="$R/sell-ai-shot-clip-$(date +%s%N).png"; if [ "$T" = image/png ] || ! command -v magick >/dev/null; then wl-paste --type "$T" > "$k"; else wl-paste --type "$T" | magick - "png:$k"; fi; [ -s "$k" ] && [ "$(stat -c %s -- "$k")" -le 10485760 ] || { rm -f "$k"; exit 1; }; echo "PATH:$k"; base64 -w0 -- "$k"', "sh", Paths.runtimeDir, t];
                clipImage.running = true;
            }
        }
    }
    Process {
        id: clipImage
        stdout: StdioCollector {
            onStreamFinished: {
                const nl = text.indexOf("\n");
                if (nl < 0 || !text.startsWith("PATH:")) return;
                const b64 = text.slice(nl + 1).trim();
                if (b64.length < 100) return;
                root.pendingImages = root.pendingImages.concat([b64]);
                root.pendingImagePaths = root.pendingImagePaths.concat([text.slice(5, nl).trim()]);
            }
        }
    }
    // A file from the computer: an image as a picture (like a screenshot), anything else as text
    // context (first 200 KB)
    function attachPath(path: string): void {
        if (!path) return;
        readsPending++;
        const pr = pathReaderC.createObject(root, { target: path });
        pr.command = ["sh", "-c", 'case "$(printf %s "$1" | tr A-Z a-z)" in *.png|*.jpg|*.jpeg|*.webp|*.gif) [ "$(stat -c %s -- "$1")" -le 10485760 ] || { echo TXT; echo "$2"; exit 0; }; echo IMG; base64 -w0 -- "$1";; *) echo TXT; head -c 204800 -- "$1";; esac', "sh", path, I18n.tr("(ảnh quá 10 MB — không gửi)")];
        pr.running = true;
    }
    // A web page as text context: fetched, HTML stripped (python stdlib, no shell parsing of it)
    function fetchWeb(url: string): void {
        url = String(url).trim();
        if (!/^https?:\/\//.test(url)) url = "https://" + url;
        readsPending++;
        const pr = webReaderC.createObject(root, { target: url });
        // public addresses only (scripts/web-read.py: no localhost / LAN, redirects checked too)
        pr.command = ["python3", "-I", Quickshell.shellDir + "/scripts/web-read.py", url];
        pr.running = true;
    }
    // one reader per attachment (each keeps its own target; a second one never retargets the
    // first): the result lands when the output is complete, then the reader goes
    Component {
        id: pathReaderC
        Process {
            id: prd
            property string target: ""
            property bool finished: false
            function finish(): void { if (finished) return; finished = true; root.readDone(); prd.destroy(); }
            stdout: StdioCollector {
                onStreamFinished: {
                    const nl = text.indexOf("\n");
                    if (nl >= 0 && text.startsWith("IMG")) {
                        const b64 = text.slice(nl + 1).trim();
                        if (b64.length > 100) { root.pendingImages = root.pendingImages.concat([b64]); root.pendingImagePaths = root.pendingImagePaths.concat([prd.target]); }
                    } else if (nl >= 0 && !root.pendingFiles.some(f => f.path === prd.target))
                        root.pendingFiles = root.pendingFiles.concat([{ path: prd.target, content: text.slice(nl + 1) }]);
                    prd.finish();
                }
            }
            // (output may come after the exit; a process that never started has none: done anyway)
            onRunningChanged: if (!running) prdLate.restart()
            property Timer late: Timer { id: prdLate; interval: 2000; onTriggered: prd.finish() }
        }
    }
    Component {
        id: webReaderC
        Process {
            id: wrd
            property string target: ""
            property bool finished: false
            function finish(): void { if (finished) return; finished = true; root.readDone(); wrd.destroy(); }
            stdout: StdioCollector {
                onStreamFinished: {
                    if (text.trim() && !root.pendingFiles.some(f => f.path === wrd.target))
                        root.pendingFiles = root.pendingFiles.concat([{ path: wrd.target, content: text }]);
                    wrd.finish();
                }
            }
            // (fetching failed: said in the chat as the attachment's text — never silent, audit 4 R1#L2)
            stderr: StdioCollector {
                onStreamFinished: {
                    const why = text.trim().split("\n").pop();
                    if (!why) return;
                    console.warn("[sell] web:", why);
                    if (!root.pendingFiles.some(f => f.path === wrd.target))
                        root.pendingFiles = root.pendingFiles.concat([{ path: wrd.target, content: I18n.tr("[Không đọc được trang: ") + why + "]" }]);
                }
            }
            // (output may come after the exit; a process that never started has none: done anyway)
            onRunningChanged: if (!running) wrdLate.restart()
            property Timer late: Timer { id: wrdLate; interval: 2000; onTriggered: wrd.finish() }
        }
    }

    function attachScreenshot(): void {
        shot.running = true;
    }

    // API keys
    function saveKey(p: string, key: string): void {
        keyStore.key = key;
        keyStore.command = ["secret-tool", "store", "--label=sell AI (" + p + ")", "service", "sell-ai", "provider", p];
        keyStore.running = true;
    }
    function checkKeys(): void {
        keyCheck.running = true;
    }

    // The app an open_app action would launch (shown in the confirm chip); null if no good match.
    function resolveApp(name: var): var {
        const q = String(name ?? "").trim().toLowerCase();
        if (!q) return null;
        return Apps.list.find(x => x.name.toLowerCase() === q) ?? Apps.list.find(x => x.name.toLowerCase().includes(q) || x.id.toLowerCase().includes(q)) ?? null;
    }

    // System mode: run a confirmed shell command. Runs in its own process group (setsid) so
    // "Dừng" stops it and its children; time-limited; output capped while it streams.
    // sudo/AUR helpers open in the terminal instead, so passwords are typed there.
    // State lives here (not in the chat card) so a reopened panel shows what already ran.
    property var runs: ({})            // key → { state: "running"|"done", code, out, pid }
    function runKey(chatId: string, cmd: string, nth: int): string { return chatId + "|" + nth + "|" + cmd; }
    function setRun(key: string, v: var): void { const r = Object.assign({}, runs); r[key] = Object.assign({}, r[key] ?? {}, v); runs = r; }
    function runCommand(key: string, cmd: string): void {
        if (runs[key]?.state === "running") return;
        const dir = cwd || Paths.home;
        if (A.needsTerminal(cmd)) {
            Quickshell.execDetached({ command: L.terminalArgv(Config.terminal(), ["sh", "-c", 'sh -c "$1"\necho\nprintf "[%s] " "$2"; read _', "sh", cmd, I18n.tr("Enter để đóng")]), workingDirectory: dir });
            setRun(key, { state: "done", code: 0, out: I18n.tr("(đã mở trong terminal)") });
            return;
        }
        const limit = Config.get("ai.commandTimeout", 120);
        const p = cmdProc.createObject(root, {
            command: Proc.guarded(["setsid", "sh", "-c", 'timeout -k 5 "$2" sh -c "$1" 2>&1 | head -c 16000', "sh", cmd, String(limit)]),
            workingDirectory: dir
        });
        setRun(key, { state: "running", code: 0, out: "" });
        p.done.connect((code, out) => {
            try { setRun(key, { state: "done", code, out: code === 124 ? out + I18n.tr("\n… (dừng sau ") + limit + I18n.tr(" giây)") : out, pid: 0 }); }
            finally { p.destroy(); }
        });
        p.started.connect(() => setRun(key, { pid: p.processId ?? 0 }));
        p.running = true;
    }
    function stopCommand(key: string): void {
        const pid = runs[key]?.pid ?? 0;
        if (pid > 0) Quickshell.execDetached(["kill", "-TERM", "--", "-" + pid]);   // the whole group
    }
    Component {
        id: cmdProc
        Process {
            id: cp
            signal done(int code, string out)
            property bool finished: false
            stdout: StdioCollector { id: so }
            onExited: code => { finished = true; cp.done(code, so.text.trim()); }
            onRunningChanged: if (!running && !finished) { finished = true; cp.done(127, I18n.tr("Không chạy được lệnh (thư mục làm việc không tồn tại?)")); }
        }
    }

    // Confirmed actions (only the fixed list in lib/ai.js)
    function runAction(a: var): void {
        const on = a.value === true || a.value === "on";
        switch (a.action) {
        case "wifi": Network.setWifi(on); break;
        case "bluetooth": if (Bluetooth.defaultAdapter) Bluetooth.defaultAdapter.enabled = on; break;
        case "volume": if (isFinite(Number(a.value))) Audio.setVolume(Math.max(0, Math.min(100, Number(a.value))) / 100); break;
        case "mute": if (Audio.muted !== on) Audio.toggleMute(); break;
        case "wallpaper_next": Wallpaper.next(); break;
        case "mode": Config.set("appearance.mode", a.value === "light" ? "light" : "dark"); break;
        case "style": if (Styles.names().includes(a.value)) Config.set("appearance.style", a.value); break;
        case "dnd": if (Notifs.dnd !== on) Notifs.toggleDnd(); break;
        case "nightlight": if (NightLight.enabled !== on) NightLight.toggle(); break;
        case "open_app": {
            const app = resolveApp(a.value);
            if (app) Apps.launch(app);
            break;
        }
        }
    }

    Process {
        id: proc

        property string body: ""
        property string raw: ""
        property string provider: ""
        property string session: ""        // CLI session id seen in this run
        property string cwdUsed: ""
        property bool started_: false
        property bool finished: false
        stdinEnabled: true
        // a process that never starts (e.g. its working directory is gone) emits no `exited`:
        // end the turn here, or the panel would stay "streaming" for good
        onRunningChanged: if (running) started_ = true; else if (!started_ && !finished && root.streaming) { finished = true; stdinEnabled = true; root.finish("⚠ " + I18n.tr("Không chạy được (thư mục làm việc không tồn tại?)")); }
        onStarted: {
            write(body);
            stdinEnabled = false; // EOF → curl sends the request
        }
        stdout: SplitParser {
            onRead: line => {
                proc.raw += line + "\n";
                if (proc.provider === "claude-code" && line.indexOf('"subtype":"init"') >= 0) root.setCliSlash(A.parseCliInit(line));
                const r = A.parseLine(proc.provider, line);
                if (!r) return;
                if (r.session) proc.session = r.session;
                if (r.error) { proc.err = r.error; return; }
                // Buffered; flushed to the UI every 50 ms (one re-render per frame batch, not per token).
                root.pendingText += r.text;
                root.pendingThinking += r.thinking;
            }
        }
        stderr: StdioCollector { id: procErr }
        property string err: ""
        onExited: (code, status) => {
            finished = true;
            stdinEnabled = true;
            let e = err;
            err = "";
            root.flushPending();
            if (!e && code !== 0 && !root.streamText && !root.userStopped) {
                // Non-streamed error body (e.g. pretty-printed JSON) or connection failure.
                try {
                    const j = JSON.parse(raw);
                    e = j.error?.message ?? (typeof j.error === "string" ? j.error : JSON.stringify(j.error ?? j));
                } catch (x) {}
                if (!e && A.isCli(proc.provider)) e = procErr.text.trim().split("\n").slice(-3).join(" ") || I18n.tr("Lỗi gọi AI (mã ") + code + ")";
                if (!e) e = code === 7 ? I18n.tr("Không kết nối được tới ") + root.provider + " (" + (root.providerCfg.endpoint || "") + ")" : I18n.tr("Lỗi gọi AI (mã ") + code + ")";
            }
            if (e) e = A.explainError(proc.provider, e, x => I18n.tr(x));   // (what to do, e.g. ollama pull)
            // CLI: keep the session for the next message, or forget it after a failure (a stale
            // resume would fail on every message)
            if (A.isCli(provider)) {
                const ok = !e && code === 0 && session !== "";
                root.finish(e ? "⚠ " + e : "");
                const c = root.chats.find(x => x.id === root.streamChatId);
                root.setSession(root.streamChatId, provider, ok && c ? { id: session, cwd: cwdUsed, n: c.messages.length } : null);
                root.save();
                return;
            }
            root.finish(e ? "⚠ " + e : "");
        }
    }

    Timer {
        interval: 50
        repeat: true
        running: root.streaming
        onTriggered: root.flushPending()
    }

    // ── Ollama: which models sit in (V)RAM; load / unload the current one without chatting ──
    property var loadedModels: []          // [{ name, vram }] from /api/ps
    property string loadBusy: ""           // "load" | "unload" while a request runs
    property string loadError: ""
    readonly property bool canLoad: provider === "ollama"
    readonly property var currentLoaded: loadedModels.find(m => A.isLoaded([m], model)) ?? null
    function refreshLoaded(): void {
        if (!canLoad || psProc.running) return;
        psProc.command = ["curl", "-sS", "-m", "5", A.psRequest(providerCfg).url];
        psProc.running = true;
    }
    function setLoaded(load: bool): void {
        if (!canLoad || loadProc.running) return;
        const r = A.loadRequest(Object.assign({}, providerCfg, { model: model }), load);
        loadBusy = load ? "load" : "unload";
        loadError = "";
        loadProc.command = ["curl", "-sS", "-f", "-m", "300", "-H", "Content-Type: application/json", "-d", r.body, r.url];
        loadProc.running = true;
    }
    Process {
        id: psProc
        stdout: StdioCollector { onStreamFinished: root.loadedModels = A.parseLoaded(text) }
        onExited: code => { if (code !== 0) root.loadedModels = []; }
    }
    Process {
        id: loadProc
        stderr: StdioCollector { id: loadErr }
        onExited: code => {
            if (code !== 0) root.loadError = (root.loadBusy === "load" ? I18n.tr("Không nạp được model: ") : I18n.tr("Không giải phóng được model: ")) + (loadErr.text.trim().split("\n").pop() || code);
            root.loadBusy = "";
            root.refreshLoaded();
        }
    }

    Process {
        id: clip
        property var cb: null
        command: Proc.run(["wl-paste", "--no-newline", "--type", "text"])
        stdout: StdioCollector { onStreamFinished: if (clip.cb) clip.cb(text) }
    }
    Process {
        id: shot
        // Focused output only; scaled down to keep requests small.
        command: ["sh", "-c", 'R=$1; o=$(' + Proc.FOCUSED_OUTPUT_SH + '); f="$R/sell-ai-shot.png"; k="$R/sell-ai-shot-$(date +%s%N).png"; grim ${o:+-o "$o"} -s 0.5 "$f" && cp "$f" "$k" && echo "PATH:$k" && base64 -w0 "$f"; rm -f "$f"', "sh", Paths.runtimeDir]
        // the base64 for API providers; a kept copy (PATH:) for the CLIs, which read image files
        stdout: StdioCollector {
            onStreamFinished: {
                const nl = text.indexOf("\n");
                if (nl < 0 || !text.startsWith("PATH:")) return;
                const b64 = text.slice(nl + 1).trim();
                if (b64.length < 100) return;
                root.pendingImages = root.pendingImages.concat([b64]);
                root.pendingImagePaths = root.pendingImagePaths.concat([text.slice(5, nl).trim()]);
            }
        }
    }
    Process {
        id: keyStore
        property string key: ""
        stdinEnabled: true
        onStarted: {
            write(key);
            key = "";
            stdinEnabled = false;
        }
        onExited: { stdinEnabled = true; root.checkKeys(); }
    }
    Process {
        id: keyCheck
        command: ["sh", "-c", 'for p in openai anthropic gemini; do secret-tool lookup service sell-ai provider "$p" >/dev/null 2>&1 && echo "$p"; done']
        stdout: StdioCollector {
            onStreamFinished: {
                const k = {};
                for (const l of text.split("\n")) if (l) k[l] = true;
                root.keys = k;
            }
        }
    }

    FileView {
        id: store
        path: Paths.stateDir + "/ai.json"
        printErrors: false
        atomicWrites: true
        onLoaded: {
            try {
                const d = JSON.parse(text());
                root.chats = Array.isArray(d.chats) ? d.chats : [];
                root.currentId = d.currentId ?? root.chats[0]?.id ?? "";
                root.loaded = true;
                if (typeof d.cwd === "string" && d.cwd) root.setCwd(d.cwd);
            } catch (e) {
                // Leave loaded=false: never overwrite a history file we could not read.
                console.warn("[sell] ai.json lỗi, không ghi đè:", e);
            }
        }
        // no file yet: a fresh history; any other error: not loaded, so a save never overwrites it
        onLoadFailed: err => { if (err === FileViewError.FileNotFound) root.loaded = true; else console.warn("[sell] AI history unreadable:", err); }
    }

    Process {
        id: modelsProc
        property string provider: ""
        stdout: StdioCollector {
            onStreamFinished: {
                Qt.callLater(root.nextModels);   // chain from the output, not from exit (ordering)
                const ids = A.parseModels(modelsProc.provider, text);
                const m = Object.assign({}, root.models); m[modelsProc.provider] = ids; root.models = m;
                const e = Object.assign({}, root.modelErrors);
                if (ids.length) delete e[modelsProc.provider]; else e[modelsProc.provider] = I18n.tr("Không lấy được danh sách model");
                root.modelErrors = e;
                if (root.afterModels && modelsProc.provider === root.provider) {
                    const a = root.afterModels;
                    root.afterModels = null;
                    Qt.callLater(() => root.send(a.text, a.files0, a.opts));
                }
            }
        }
        onExited: Qt.callLater(root.nextModels)
    }
    Process {
        id: filesList
        stdout: StdioCollector { onStreamFinished: root.cwdFiles = text.split("\n").filter(l => l) }
    }
    Process { id: exporter; property string content: ""; onStarted: { write(content); stdinEnabled = false; } }

    Process {
        id: cliCheck
        command: Proc.haveArgv(["claude", "codex", "agy"])
        stdout: StdioCollector {
            onStreamFinished: {
                const f = {}, have = Proc.present(text);
                for (const p of Object.keys(A.PROVIDERS)) if (A.isCli(p)) f[p] = !!have[A.PROVIDERS[p].cli];
                root.cliFound = f;
            }
        }
    }
    Component.onCompleted: {
        checkKeys();
        cliCheck.running = true;
        // screenshot copies left from earlier sessions (kept only for the CLIs to read)
        Quickshell.execDetached(["sh", "-c", 'R=$1; rm -f "$R"/sell-ai-shot-*.png', "sh", Paths.runtimeDir]);
    }
}
