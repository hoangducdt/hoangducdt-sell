// AI chat helpers: provider requests, streaming parsers, markdown segments, safe actions.

const PROVIDERS = {
    ollama: { label: "Ollama (local)", endpoint: "http://localhost:11434", model: "llama3.2", needsKey: false },
    openai: { label: "OpenAI-compatible", endpoint: "https://api.openai.com/v1", model: "gpt-4o-mini", needsKey: true },
    anthropic: { label: "Anthropic (Claude)", endpoint: "https://api.anthropic.com", model: "claude-sonnet-5-5", needsKey: true },
    gemini: { label: "Google Gemini", endpoint: "https://generativelanguage.googleapis.com", model: "gemini-2.5-flash", needsKey: true },
    // Coding agents run as CLIs (their own login, tools and session history); model "" = the CLI's default
    "claude-code": { label: "Claude Code (CLI)", endpoint: "", model: "", needsKey: false, cli: "claude" },
    codex: { label: "Codex (CLI)", endpoint: "", model: "", needsKey: false, cli: "codex" },
    antigravity: { label: "Antigravity (CLI)", endpoint: "", model: "", needsKey: false, cli: "agy" }
};

function isCli(provider) { return !!(PROVIDERS[provider] && PROVIDERS[provider].cli); }
// Models offered in the picker for a CLI ("" = the CLI's own default)
// The model a turn uses: Ollama's configured one when it is pulled ("x" = "x:latest"), else the first
// model pulled (the default llama3.2 is often not there — audit 4 R4#F2); no list yet, none pulled or
// another provider: as configured
// What the picker shows for a CLI's model ids: { id: { name, note (e.g. "Requires usage credits"),
// more (Claude Code's "other models") } } — from the same files as cliModels
function cliModelInfo(provider, cache) {
    const j = _json(String(cache || "")), out = {};
    const put = (id, name, note, more) => { out[id] = { name: String(name || id), note: String(note || ""), more: !!more }; };
    if (provider === "claude-code") for (const m of _claudeCatalog(j) || []) put(m.id, m.name, m.badge && m.badge.message, m.section === "overflow");
    if (provider === "codex" && j && Array.isArray(j.models))
        for (const m of j.models) if (m && m.slug && m.visibility === "list") put(m.slug, m.display_name, "", false);
    if (provider === "antigravity") for (const m of _agyModels(cache)) put(m.id, m.name, "", false);
    return out;
}
// "/model <x>": the provider and model whose id is x, or whose shown name is (any case); null if none
function findModel(models, info, x) {
    const want = String(x || "").toLowerCase();
    for (const p of Object.keys(models || {})) for (const m of models[p] || []) {
        const name = info && info[p] && info[p][m] ? String(info[p][m].name || "").toLowerCase() : "";
        if (m && (m === x || name === want)) return { provider: p, model: m };
    }
    return null;
}
function effectiveModel(provider, configured, installed) {
    const list = Array.isArray(installed) ? installed : [];
    if (provider !== "ollama" || !list.length || !configured) return configured || list[0] || "";
    const has = id => id === configured || id === configured + ":latest";
    return list.some(has) ? configured : list[0];
}
// cache: the CLI's own file, as text. Claude Code: the model catalog its picker shows
// (~/.claude/cache/model-catalog/<…>-cc.json: main models, then the "other models"), or without
// one its aliases plus ~/.claude.json additionalModelOptionsCache (e.g. Fable); Codex: the models
// its models_cache.json lists (all refreshed by the CLI for the signed-in account); unreadable →
// the aliases / only the default
function _claudeCatalog(j) {
    const list = j && j.catalog && j.catalog.config && Array.isArray(j.catalog.config.models) ? j.catalog.config.models : null;
    if (!list) return null;
    const ok = list.filter(m => m && typeof m.id === "string" && m.id);
    return ok.filter(m => m.section !== "overflow").concat(ok.filter(m => m.section === "overflow"));
}
// Antigravity: what `agy models` prints for the signed-in account, one "id<TAB>name" a line (its
// "Fetching…" line has no tab)
function _agyModels(text) {
    return String(text || "").split("\n").map(l => l.split("\t")).filter(x => x.length >= 2 && /^[\w.:-]+$/.test(x[0].trim()))
        .map(x => ({ id: x[0].trim(), name: x[1].trim() }));
}
function cliModels(provider, cache) {
    if (provider === "antigravity") return [""].concat(_agyModels(cache).map(m => m.id));
    const j = _json(String(cache || ""));
    if (provider === "claude-code") {
        const cat = _claudeCatalog(j);
        if (cat && cat.length) return [""].concat(cat.map(m => m.id));
        const own = ["", "opus", "sonnet", "haiku"];
        const extra = j && Array.isArray(j.additionalModelOptionsCache) ? j.additionalModelOptionsCache : [];
        return own.concat(extra.map(m => m && m.value ? String(m.value) : "").filter((v, k, a) => v && own.indexOf(v) < 0 && a.indexOf(v) === k));
    }
    if (provider !== "codex") return [];
    const list = j && Array.isArray(j.models) ? j.models : [];
    return [""].concat(list.filter(m => m && m.slug && m.visibility === "list").map(m => String(m.slug)));
}

// argv for one turn. o: { model, session (resume it), system (claude: appended system prompt), cwd (codex -C),
// mode, effort, images (codex: picture files) }
// The composer's modes (as Claude Code names them) and effort levels (0 = no extra thinking)
// desc: what the mode means for the shell's own proposed actions (API providers); cliDesc: what
// Claude Code itself does with that --permission-mode under `claude -p` (no one to ask: what
// needs a permission is refused) — audit 3 R2#5; codex / codexDesc: the same for `codex exec`
// (its sandbox; an approval it would ask for is refused — --approve-for-me has one reviewed
// automatically instead, and takes no -s); agy / agyDesc: `agy --print` (agy 1.5.30 with no --mode
// writes files unasked, so manual is its read-only plan mode; accept-edits refuses shell commands)
const MODES = [
    { id: "manual", label: "Thủ công", icon: "pan_tool", desc: "Hỏi trước mỗi hành động", cli: "manual",
      cliDesc: "Claude Code chỉ đọc và tìm; sửa tệp, lệnh shell bị từ chối (khung chat không hỏi được)",
      codex: ["-s", "read-only"], codexDesc: "Codex chỉ đọc và tìm; sửa tệp, lệnh ghi bị chặn (khung chat không hỏi được)",
      agy: ["--mode", "plan"], agyDesc: "Antigravity chỉ đọc và khảo sát; sửa tệp, lệnh shell bị chặn (khung chat không hỏi được)" },
    { id: "edits", label: "Tự sửa", icon: "edit_note", desc: "Tự áp dụng thay đổi cài đặt; lệnh vẫn hỏi", cli: "acceptEdits",
      cliDesc: "Claude Code tự sửa mọi tệp trong thư mục làm việc (cả lệnh tạo/chuyển tệp như touch, mkdir, mv); lệnh shell khác bị từ chối",
      codex: ["-s", "workspace-write"], codexDesc: "Codex tự sửa tệp và chạy lệnh trong hộp cát của thư mục làm việc; việc vượt ra ngoài hộp cát bị từ chối",
      agy: ["--mode", "accept-edits"], agyDesc: "Antigravity tự sửa tệp trong thư mục làm việc; lệnh shell bị từ chối" },
    { id: "plan", label: "Lập kế hoạch", icon: "checklist", desc: "Chỉ khảo sát và đề xuất kế hoạch, không làm gì", cli: "plan",
      cliDesc: "Claude Code chỉ khảo sát và đề xuất kế hoạch, không sửa gì",
      codex: ["-s", "read-only"], codexDesc: "Codex chỉ khảo sát và đề xuất kế hoạch, không sửa gì",
      agy: ["--mode", "plan"], agyDesc: "Antigravity chỉ khảo sát và đề xuất kế hoạch, không sửa gì" },
    { id: "auto", label: "Tự động", icon: "bolt", desc: "Tự thực hiện thao tác cài đặt; lệnh shell luôn hỏi", cli: "auto",
      cliDesc: "⚠ Claude Code tự chạy công cụ — cả sửa tệp và lệnh shell — sau một bước kiểm an toàn tự động, không hỏi từng lệnh",
      codex: ["--approve-for-me"], codexDesc: "⚠ Codex tự sửa tệp và chạy lệnh; việc vượt ra ngoài hộp cát được một bước kiểm an toàn tự động duyệt, không hỏi từng lệnh",
      agy: ["--mode", "auto"], agyDesc: "⚠ Antigravity tự sửa tệp và chạy lệnh shell, không hỏi từng lệnh" }
];
// the description of a mode for this provider ("" for an unknown mode)
function modeDesc(provider, id) {
    const m = MODES.find(x => x.id === id);
    return !m ? "" : provider === "claude-code" ? m.cliDesc : provider === "codex" ? m.codexDesc : provider === "antigravity" ? m.agyDesc : m.desc;
}
// Effort levels per provider (the composer's dots, index 0…n-1): the CLIs' own values; the API
// models: 0 = no extra thinking, otherwise thinking on.
const EFFORT_LEVELS = {
    "claude-code": [{ id: "low", label: "Thấp" }, { id: "medium", label: "Vừa" }, { id: "high", label: "Cao" }, { id: "xhigh", label: "Rất cao" }, { id: "max", label: "Tối đa" }],
        // (codex 0.177: what every listed model takes; "minimal" is refused, "ultra" only some have)
    codex: [{ id: "low", label: "Thấp" }, { id: "medium", label: "Vừa" }, { id: "high", label: "Cao" }, { id: "xhigh", label: "Rất cao" }, { id: "max", label: "Tối đa" }],
    antigravity: [{ id: "low", label: "Thấp" }, { id: "medium", label: "Vừa" }, { id: "high", label: "Cao" }, { id: "xhigh", label: "Rất cao" }, { id: "max", label: "Tối đa" }],
    api: [{ id: "off", label: "Không nghĩ" }, { id: "low", label: "Thấp" }, { id: "medium", label: "Vừa" }, { id: "high", label: "Cao" }, { id: "max", label: "Tối đa" }]
};
function effortLevels(provider) { return EFFORT_LEVELS[provider] || EFFORT_LEVELS.api; }
// the level a stored index means for this provider (clamped to its scale)
function effortLevel(provider, i) { const l = effortLevels(provider); return l[Math.max(0, Math.min(l.length - 1, i))]; }

// The mode a CLI turn really runs in: a coding agent changing files / acting by itself needs a working
// folder — without one it would do so in the home folder, so it only asks (manual) until one is set.
const WRITING_MODES = ["edits", "auto"];
// untrusted: the turn carries a web page / file / picture — text that may hold instructions: the
// agent then only plans, whatever the mode (audit 4 R2#10)
function cliMode(provider, mode, cwd, untrusted) {
    if (isCli(provider) && untrusted && WRITING_MODES.indexOf(mode) >= 0) return "plan";
    if (isCli(provider) && !cwd && WRITING_MODES.indexOf(mode) >= 0) return "manual";
    return mode;
}

// claude -p skips Claude Code's folder-trust prompt: --setting-sources user keeps a picked folder's
// own .claude/settings*.json (its hooks) from running unasked (audit 6 R2#L5)
function cliCommand(provider, o) {
    o = o || {};
    if (provider === "claude-code") {
        const mode = MODES.find(m => m.id === o.mode);
        return ["claude", "-p", "--setting-sources", "user", "--output-format", "stream-json", "--verbose", "--include-partial-messages"]
            .concat(o.model ? ["--model", o.model] : [], o.session ? ["--resume", o.session] : [], o.system ? ["--append-system-prompt", o.system] : [],
                mode ? ["--permission-mode", mode.cli] : [], typeof o.effort === "number" ? ["--effort", effortLevel(provider, o.effort).id] : []);
    }
    if (provider === "codex") {
        // every exec option before "resume" (it applies to the resumed turn too); --image=<file>:
        // the bare -i takes all the arguments after it as files, the "-" too
        const mode = MODES.find(m => m.id === o.mode);
        return ["codex", "exec", "--json", "--skip-git-repo-check"]
            .concat(mode ? mode.codex : [], (o.images || []).map(p => "--image=" + p), typeof o.effort === "number" ? ["-c", "model_reasoning_effort=" + effortLevel(provider, o.effort).id] : [], o.cwd && !o.session ? ["-C", o.cwd] : [], o.model ? ["-m", o.model] : [], o.session ? ["resume", o.session] : [], ["-"]);
    }
    if (provider === "antigravity") {
        // the prompt on stdin as stream-json (cliStdin): never in argv; "--print=": a bare -p takes the
        // next argument as the prompt. No mode = agy's own default, which writes files: plan then.
        const mode = MODES.find(m => m.id === o.mode) || MODES.find(m => m.id === "plan");
        return ["agy", "--input-format", "stream-json", "--output-format", "stream-json", "--print="]
            .concat(mode.agy, typeof o.effort === "number" ? ["--effort", effortLevel(provider, o.effort).id] : [], o.model ? ["--model", o.model] : [], o.session ? ["--conversation", o.session] : []);
    }
    return [];
}

// What a CLI reads on stdin for the prompt text: agy takes one stream-json "user" line, the others the text
function cliStdin(provider, text) {
    return provider === "antigravity" ? JSON.stringify({ event: "user", message: { role: "user", content: String(text) } }) + "\n" : String(text);
}

// The session id to resume, or "" to start fresh. session: { id, cwd, n } saved after a reply
// (n = messages in the chat then). Claude keeps sessions per project directory, and turns made
// with another provider since aren't in the session: both mean a fresh start with a transcript.
function cliResume(session, cwd, msgCount) {
    if (!session || typeof session !== "object" || !session.id) return "";
    if ((session.cwd || "") !== (cwd || "")) return "";
    return session.n === msgCount - 1 ? session.id : "";
}

// The prompt sent on stdin: a resumed session already has the conversation, so only the new
// message; otherwise the earlier turns as a transcript (e.g. a chat started with another
// provider). Codex and Antigravity have no system-prompt flag: it goes first.
function cliPrompt(provider, msgs, resumed, system) {
    const m = (msgs || []).filter(x => !x.error);
    const last = m.length ? String(m[m.length - 1].text || "") : "";
    if (resumed) return last;
    const earlier = m.slice(0, -1).map(x => (x.role === "user" ? "User: " : "Assistant: ") + String(x.text || "")).join("\n");
    const body = earlier ? "Earlier in this conversation:\n" + earlier + "\n\nNow:\n" + last : last;
    return (provider === "codex" || provider === "antigravity") && system ? system + "\n\n" + body : body;
}

// The only things the assistant may ask the shell to do (each needs user confirmation).
const ACTIONS = [
    { id: "wifi", desc: '{"action":"wifi","value":true|false}' },
    { id: "bluetooth", desc: '{"action":"bluetooth","value":true|false}' },
    { id: "volume", desc: '{"action":"volume","value":0-100}' },
    { id: "mute", desc: '{"action":"mute","value":true|false}' },
    { id: "wallpaper_next", desc: '{"action":"wallpaper_next"}' },
    { id: "mode", desc: '{"action":"mode","value":"dark"|"light"}' },
    { id: "style", desc: '{"action":"style","value":"floating"|"framed"|"flat"|"glass"|"compact"}' },
    { id: "dnd", desc: '{"action":"dnd","value":true|false}' },
    { id: "nightlight", desc: '{"action":"nightlight","value":true|false}' },
    { id: "open_app", desc: '{"action":"open_app","value":"<app name>"}' }
];

function _trim(s) { return String(s || "").replace(/\/+$/, ""); }

function _openaiMsg(m) {
    if (!m.images || m.images.length === 0) return { role: m.role, content: m.text };
    return { role: m.role, content: [{ type: "text", text: m.text }].concat(m.images.map(b => ({ type: "image_url", image_url: { url: "data:image/png;base64," + b } }))) };
}

// cfg: { endpoint, model }, msgs: [{ role: user|assistant, text, images: [base64 png] }]
// → { url, auth: {header, prefix} | null, headers: [extra], body }
function buildRequest(provider, cfg, system, msgs) {
    const base = _trim(cfg.endpoint || PROVIDERS[provider].endpoint);
    const model = cfg.model || PROVIDERS[provider].model;
    switch (provider) {
    case "anthropic":
        return {
            url: base + "/v1/messages", auth: { header: "x-api-key", prefix: "" }, headers: ["anthropic-version: 2023-06-01"],
            body: JSON.stringify({
                model, max_tokens: 4096, stream: true, system,
                messages: msgs.map(m => ({
                    role: m.role,
                    content: (m.images || []).map(b => ({ type: "image", source: { type: "base64", media_type: "image/png", data: b } })).concat([{ type: "text", text: m.text }])
                }))
            })
        };
    case "gemini":
        return {
            url: base + "/v1beta/models/" + model + ":streamGenerateContent?alt=sse", auth: { header: "x-goog-api-key", prefix: "" }, headers: [],
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: system }] },
                contents: msgs.map(m => ({
                    role: m.role === "assistant" ? "model" : "user",
                    parts: [{ text: m.text }].concat((m.images || []).map(b => ({ inline_data: { mime_type: "image/png", data: b } })))
                }))
            })
        };
    case "ollama":
        return {
            url: base + "/api/chat", auth: null, headers: [],
            body: JSON.stringify(Object.assign({ model, stream: true, keep_alive: _keepAlive(cfg) }, typeof cfg.think === "boolean" ? { think: cfg.think } : {}, {
                messages: [{ role: "system", content: system }].concat(msgs.map(m => {
                    const o = { role: m.role, content: m.text };
                    if (m.images && m.images.length) o.images = m.images;
                    return o;
                }))
            }))
        };
    default: // openai-compatible
        return {
            url: base + "/chat/completions", auth: { header: "Authorization", prefix: "Bearer " }, headers: [],
            body: JSON.stringify({ model, stream: true, messages: [{ role: "system", content: system }].concat(msgs.map(_openaiMsg)) })
        };
    }
}

function _json(s) {
    try { return JSON.parse(s); } catch (e) { return null; }
}

// codex passes an API error on as the JSON text of the response: its own message
function _apiError(msg) {
    const j = String(msg).startsWith("{") ? _json(msg) : null;
    return (j && j.error && j.error.message) || msg;
}

// One line of the HTTP stream → { text, done } | { error } | null
function _parseCli(provider, j) {
    const R = (o) => Object.assign({ text: "", thinking: "", done: false }, o);
    if (j.type === "error") return R({ error: _apiError(j.message || "error") });     // (also scripts/ai-cli.sh)
    if (provider === "claude-code") {
        if (j.type === "system" && j.subtype === "init") return R({ session: j.session_id || "" });
        if (j.type === "stream_event" && j.event) {
            if (j.parent_tool_use_id) return null;     // a sub-agent's own stream
            const e = j.event;
            // a new text block after the first (e.g. after a tool call): a paragraph break
            if (e.type === "content_block_start" && e.content_block && e.content_block.type === "text")
                return e.index > 0 ? R({ text: "\n\n" }) : null;
            if (e.type === "content_block_delta" && e.delta) {
                if (e.delta.type === "text_delta") return R({ text: e.delta.text });
                if (e.delta.type === "thinking_delta") return R({ thinking: e.delta.thinking });
            }
            if (e.type === "content_block_start" && e.content_block && e.content_block.type === "tool_use")
                return R({ thinking: "\n⚙ " + e.content_block.name + "\n" });
            return null;
        }
        if (j.type === "result") {
            if (j.is_error) return R({ error: String(j.result || j.subtype || "error"), session: j.session_id || "" });
            return R({ done: true, session: j.session_id || "" });
        }
        return null;   // the full "assistant" message repeats the deltas
    }
    if (provider === "antigravity") {
        if (j.event === "init") return R({ session: j.conversation_id || "" });
        if (j.event === "result" && j.result) {
            if (j.result.status === "SUCCESS") return R({ done: true, session: j.result.conversation_id || "" });
            return R({ error: String(j.result.error || j.result.status || "error"), session: j.result.conversation_id || "" });
        }
        const u = j.event === "step_update" ? j.step_update : null;
        if (!u) return null;
        // a response's last delta: a paragraph break before what comes next (a tool, another response)
        if (u.step_type === "agent_response") return u.state === "DONE" ? R({ text: "\n\n" }) : (u.text_delta ? R({ text: u.text_delta }) : null);
        if (u.step_type === "tool" && u.state === "ACTIVE") return R({ thinking: "\n⚙ " + (u.tool_name || "tool") + "\n" });
        return null;
    }
    // codex exec --json
    if (j.type === "thread.started") return R({ session: j.thread_id || "" });
    if (j.type === "turn.completed") return R({ done: true });
    if (j.type === "turn.failed") return R({ error: _apiError((j.error && j.error.message) || "turn failed") });
    const it = j.item;
    if (!it) return null;
    if (j.type === "item.completed" && it.type === "agent_message") return R({ text: (it.text || "") + "\n\n" });
    if (j.type === "item.completed" && it.type === "reasoning") return R({ thinking: (it.text || "") + "\n" });
    if (j.type === "item.started" && it.type === "command_execution") return R({ thinking: "\n⚙ " + (it.command || "") + "\n" });
    return null;
}

function parseLine(provider, line) {
    line = String(line).trim();
    if (!line) return null;
    if (isCli(provider)) {
        const j = line.startsWith("{") ? _json(line) : null;
        return j ? _parseCli(provider, j) : null;
    }
    let payload = line;
    if (provider !== "ollama") {
        if (line.startsWith("data:")) payload = line.slice(5).trim();
        else if (!line.startsWith("{")) return null;
    }
    if (payload === "[DONE]") return { text: "", thinking: "", done: true };
    const j = _json(payload);
    if (!j) return null;
    if (j.error) return { error: typeof j.error === "string" ? j.error : (j.error.message || JSON.stringify(j.error)) };
    const R = (text, thinking, done) => ({ text: text || "", thinking: thinking || "", done: !!done });
    switch (provider) {
    case "anthropic":
        if (j.type === "content_block_delta" && j.delta) {
            if (j.delta.type === "text_delta") return R(j.delta.text, "", false);
            if (j.delta.type === "thinking_delta") return R("", j.delta.thinking, false);
        }
        if (j.type === "message_stop") return R("", "", true);
        return null;
    case "gemini": {
        const parts = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts;
        if (!parts) return null;
        return R(parts.filter(p => !p.thought).map(p => p.text || "").join(""), parts.filter(p => p.thought).map(p => p.text || "").join(""), false);
    }
    case "ollama":
        return R(j.message && j.message.content, j.message && j.message.thinking, j.done);
    default: {
        const d = j.choices && j.choices[0] && j.choices[0].delta;
        return d ? R(d.content, d.reasoning_content || d.reasoning, false) : null;
    }
    }
}

// Untrusted model output → markdown that never loads remote resources on render:
// images become plain links (any `![` form), and outside code every "<" that starts a tag is shown as
// text ("&lt;") unless it is one of a few attribute-less formatting tags or an autolink. A whitelist, not
// a list of bad attributes: `<p title=">" style="background:url(…)">` once got past an attribute regex
// and Qt's MarkdownText loaded the URL (audit 6 R2#H2).
const MD_SAFE_TAG = /^<\/?(?:b|i|em|strong|u|s|del|code|br|hr|p|sub|sup|kbd|ul|ol|li|blockquote|h[1-6])\s*\/?>/i;
const MD_AUTOLINK = /^<[a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>"']*>/;
function safeMarkdown(md) {
    // repeated until nothing changes: one pass could join the pieces around a removed tag into a new one
    let s = String(md), prev;
    do { prev = s; s = _mdOutsideCode(s, _safeMarkdownPass); } while (s !== prev);
    return s;
}
// One reading of a backtick fence for safeMarkdown and segments(), CommonMark's: at most 3 spaces of
// indent, 3+ backticks, an info string with no backtick; it closes on a line of as many backticks or
// more and nothing else. The two read fences differently once ("```js```" was a fence to one, text to
// the other) and an image after it reached Qt's MarkdownText unfiltered (audit 7 R2#H3).
function _fenceOpen(l) {
    const m = /^ {0,3}(`{3,})([^`]*)$/.exec(l);
    return m ? { ticks: m[1].length, lang: (/^\s*([\w+-]*)/.exec(m[2]) || [])[1] || "" } : null;
}
const _fenceClose = (l, ticks) => { const m = /^ {0,3}(`{3,})\s*$/.exec(l); return !!m && m[1].length >= ticks; };
// The line-by-line fence reader both use: "open" (lang, ticks) | "close" | "code" | "text". A fence opened
// inside a list item ends where the item does — a non-blank line indented less than the item's text — as
// in md4c; read on to the end, an image after the list stayed unfiltered (audit 11 R2#8). The item is
// forgotten once a blank line is followed by a line less indented than it (the list ended there).
function _fenceReader() {
    let fence = null, item = 0, blank = false;
    return l => {
        const ind = /^ */.exec(l)[0].length;
        if (fence && fence.within && l.trim() && ind < fence.within) fence = null;
        if (fence) {
            if (_fenceClose(l.slice(Math.min(ind, fence.within)), fence.ticks)) { fence = null; return { kind: "close" }; }
            return { kind: "code" };
        }
        const m = /^( {0,3})([-+*]|\d{1,9}[.)])( {1,4})(?=\S)/.exec(l);
        if (m) item = m[0].length;
        else if (l.trim() && blank && ind < item) item = 0;
        blank = !l.trim();
        const o = _fenceOpen(l);
        if (!o) return { kind: "text" };
        fence = { ticks: o.ticks, within: item && ind >= item ? item : 0 };
        return { kind: "open", lang: o.lang, ticks: o.ticks };
    };
}
// f applied to the text outside fenced blocks and inline code spans (code is shown as written)
function _mdOutsideCode(md, f) {
    const out = [];
    const read = _fenceReader();
    let buf = [];
    const flush = () => { if (buf.length) out.push(_mdOutsideSpans(buf.join("\n"), f)); buf = []; };
    for (const l of md.split("\n")) {
        const r = read(l);
        if (r.kind === "text") { buf.push(l); continue; }
        if (r.kind === "open") flush();
        out.push(l);
    }
    flush();
    return out.join("\n");
}
function _mdOutsideSpans(t, f) {
    let out = "", i = 0, plain = "";
    while (i < t.length) {
        // a backslash-escaped backtick opens no code span (CommonMark): it stays text (audit 7 R2#H3)
        if (t[i] === "\\" && i + 1 < t.length) { plain += t[i] + t[i + 1]; i += 2; continue; }
        if (t[i] !== "`") { plain += t[i++]; continue; }
        let n = 0; while (t[i + n] === "`") n++;
        const run = "`".repeat(n), end = t.indexOf(run, i + n);
        // a closing run of the same length (not part of a longer one) ends the span
        let e = end;
        while (e >= 0 && (t[e + n] === "`" || t[e - 1] === "`")) e = t.indexOf(run, e + 1);
        if (e < 0) { plain += run; i += n; continue; }
        out += f(plain) + run + _spanInert(t.slice(i + n, e)) + run; plain = ""; i = e + n;
    }
    return out + f(plain);
}
// Inside an inline code span: no image and no tag can start — a zero-width space after "!" before "[" and
// after "<" before a name (the text shows the same). Where the span is read differently from md4c (a
// span across a blank line, a heading, a list item… is no span there) its inside is still inert: an
// image after such a "span" reached Qt unfiltered (audit 10 R2#1).
function _spanInert(s) { return s.replace(/!(?=\\?\[)/g, "!\u200b").replace(/<(?=[A-Za-z/!?])/g, "<\u200b"); }
function _safeMarkdownPass(md) {
    const s = md
        .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, "[🖼 $1]($2)")
        // every other image form (inline, reference, shortcut, nested brackets): no `![` survives, so an
        // image can only be a link the user clicks
        .replace(/!(\\?)\[/g, "🖼$1[");
    // a tag outside the whitelist is shown as text, not cut out: only its "<" becomes "&lt;" — one
    // character can't be put back together from the pieces around it (CodeQL js/incomplete-multi-character-sanitization)
    let out = "";
    for (let i = 0; i < s.length; i++) {
        if (s[i] !== "<" || !/[A-Za-z/!?<]/.test(s[i + 1] || "")) { out += s[i]; continue; }
        const rest = s.slice(i), m = MD_SAFE_TAG.exec(rest) || MD_AUTOLINK.exec(rest);
        if (m) { out += m[0]; i += m[0].length - 1; } else out += "&lt;";
    }
    return out;
}

// Markdown → [{kind:"text",text} | {kind:"code",lang,text}]
function segments(md) {
    const out = [];
    const lines = String(md).split("\n");
    const read = _fenceReader();
    let buf = [], code = null;
    // (only blank lines trimmed: an indent is meaning — "    ```" is an indented code line, not a fence)
    const flushText = () => { const t = buf.join("\n").replace(/^(\s*\n)+|\s+$/g, ""); if (t.trim()) out.push({ kind: "text", text: t }); buf = []; };
    const endCode = () => { out.push({ kind: "code", lang: code.lang, text: code.lines.join("\n") }); code = null; };
    for (const l of lines) {
        const r = read(l);
        if (r.kind === "open") { if (code) endCode(); flushText(); code = { lang: r.lang, lines: [] }; continue; }
        if (r.kind === "close") { endCode(); continue; }
        if (r.kind === "code") { code.lines.push(l); continue; }
        if (code) endCode();   // (the list item it was in ended)
        buf.push(l);
    }
    if (code) out.push({ kind: "code", lang: code.lang, text: code.lines.join("\n") });
    flushText();
    return out;
}

// System mode adds "run" (any shell command; always confirmed by the user first).
const RUN = { id: "run", desc: '{"action":"run","value":"<lệnh shell>"}' };
function actions(text, opts) {
    const ok = ACTIONS.concat(opts && opts.system ? [RUN] : []);
    return segments(text).filter(s => s.kind === "code" && s.lang === "sell-action")
        .map(s => _json(s.text)).filter(a => a && ok.some(x => x.id === a.action) && (a.action !== "run" || typeof a.value === "string" && a.value.trim()));
}
function isDangerous(cmd) {
    return /\brm\s+-[a-z]*[rf]|\bdd\s+if=|\bmkfs|\bwipefs|\bshred\b|:\(\)\s*\{|\bchmod\s+-R\s+[0-7]*\s+\/|\b(shutdown|reboot|poweroff)\b|>\s*\/dev\/sd|\bpacman\s+-R|\bfind\b[^|;&]*\s-delete\b|\bgit\s+(clean\s+-[a-z]*f|reset\s+--hard|push\s+(-f|--force))|(^|[;&|]\s*)>\s*[^\s&|]|\btruncate\b|\bmv\s+\S+\s+\/dev\/null/.test(String(cmd));
}
// sudo / su / interactive tools need a terminal (password prompts happen there, never here)
function needsTerminal(cmd) {
    // (an assignment's name has no "=": each "a==b" splits one way only — no exponential backtracking)
    return /(^|[;&|(]\s*|\benv\s+([^\s=]+=\S*\s+)*)(sudo|su|doas|pkexec|yay|paru|pacman\s+-S)\b/.test(String(cmd).trim());
}

// tr: the UI translator (I18n.tr in QML); identity in node tests
// A provider's error in words the user can act on (audit 3 R4#2: Ollama running without the chosen
// model gave only the API's English "model 'x' not found"). Unknown errors stay as they are.
const EXPLAIN_STRINGS = ["Ollama chưa có model này. Tải về: ", " — hoặc chọn model khác trong Cài đặt → Trợ lý AI.",
    "Ollama chưa chạy. Bật: ", " (hoặc đổi địa chỉ trong Cài đặt → Trợ lý AI)."];
function explainError(provider, msg, tr) {
    tr = tr || (x => x);
    msg = String(msg ?? "");
    if (provider !== "ollama") return msg;
    const m = /model ['"]([^'"]+)['"] not found/i.exec(msg);
    if (m) return tr(EXPLAIN_STRINGS[0]) + "ollama pull " + m[1] + tr(EXPLAIN_STRINGS[1]);
    if (/Không kết nối được|connection refused|couldn't connect/i.test(msg))
        return tr(EXPLAIN_STRINGS[2]) + "sudo systemctl enable --now ollama" + tr(EXPLAIN_STRINGS[3]);
    return msg;
}

function describeAction(a, tr) {
    tr = tr || (x => x);
    const on = a.value === true || a.value === "on";
    switch (a.action) {
    case "wifi": return tr(on ? "Bật Wi-Fi" : "Tắt Wi-Fi");
    case "bluetooth": return tr(on ? "Bật Bluetooth" : "Tắt Bluetooth");
    case "volume": return tr("Đặt âm lượng ") + Math.round(Number(a.value)) + "%";
    case "mute": return tr(on ? "Tắt tiếng" : "Bật tiếng");
    case "wallpaper_next": return tr("Đổi hình nền tiếp theo");
    case "mode": return tr(a.value === "light" ? "Chuyển chế độ sáng" : "Chuyển chế độ tối");
    case "style": return tr("Đổi style sang ") + a.value;
    case "dnd": return tr(on ? "Bật Không làm phiền" : "Tắt Không làm phiền");
    case "nightlight": return tr(on ? "Bật ánh sáng đêm" : "Tắt ánh sáng đêm");
    case "open_app": return tr("Mở ứng dụng ") + a.value;
    case "run": return tr("Chạy lệnh: ") + a.value;
    default: return a.action;
    }
}

// Which proposed action runs without a click: "edits" the settings ones (Wi-Fi, volume…), "auto"
// those and shell commands — never a dangerous command; "manual" and "plan" none.
function autoRun(mode, action, untrustedContext) {
    // a shell command is never run without a click (a denylist can't make arbitrary commands
    // safe); nothing runs by itself on a turn that carried a web page or an uploaded file (text
    // that may tell the model what to propose)
    if (!action || untrustedContext || action.action === "run") return false;
    return mode === "edits" || mode === "auto";
}

// A command as shown before it runs (audit 3 R2#17): lib/reveal.js — the same function for every text
// someone else wrote that is shown where the person agrees (QML imports reveal.js itself).
const commandPreview = (typeof require !== "undefined") ? require("./reveal.js").reveal : null;

// Untrusted text in what the model is sent (audit 3 R2#14): a web page or an uploaded file (absolute
// path / URL — not an @file of the working folder) or a picture in ANY message of the request, not
// only the newest: an instruction planted two turns ago is still read by the model. Also a message
// marked `untrusted` (text to translate from the launcher, 5.44).
function untrustedIn(messages) {
    return (messages || []).some(m => m && m.role === "user"
        && (m.untrusted === true || (m.files || []).some(f => /^(https?:\/\/|\/)/.test(String(f))) || (m.images || []).length > 0));
}

function systemPrompt(allowActions, cwd, system, mode) {
    let p = "Bạn là trợ lý AI tích hợp trong desktop shell \"sell\" (Linux, niri, Wayland). Trả lời ngắn gọn, dùng Markdown; trả lời bằng ngôn ngữ của người dùng.";
    if (mode === "plan") {
        p += "\nChế độ lập kế hoạch: chỉ khảo sát và đưa ra kế hoạch từng bước cho người dùng duyệt; không đề xuất hành động nào để chạy.";
        allowActions = false;
    }
    if (cwd)
        p += "\nThư mục làm việc của người dùng: " + cwd + ". Nội dung các file người dùng đính kèm (bằng @đường-dẫn) nằm cuối tin nhắn trong khối <file>.";
    if (allowActions)
        p += "\nKhi người dùng muốn điều khiển máy, bạn có thể đề xuất hành động bằng một khối code có ngôn ngữ `sell-action` chứa đúng một JSON. Người dùng sẽ bấm xác nhận trước khi chạy. Chỉ dùng các hành động sau:\n"
            + ACTIONS.concat(system ? [RUN] : []).map(a => "- " + a.desc).join("\n");
    if (allowActions && system)
        p += "\nChế độ hệ thống đang bật: dùng \"run\" để chạy lệnh shell khi cần (xem thông tin máy, cài đặt, sửa file…). Mỗi khối chỉ một lệnh; người dùng xác nhận trước khi chạy và có thể gửi lại kết quả cho bạn. Lệnh cần sudo sẽ mở trong terminal để người dùng tự nhập mật khẩu. Tránh lệnh phá huỷ dữ liệu nếu người dùng không yêu cầu rõ.";
    return p;
}

function title(text) {
    const t = String(text).trim().replace(/\s+/g, " ");
    if (t.length <= 40) return t;
    const cut = t.slice(0, 40);
    return cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : 40) + "…";
}

// ── Model lists ──
function modelsRequest(provider, cfg) {
    if (isCli(provider)) return null;
    const base = _trim((cfg && cfg.endpoint) || PROVIDERS[provider].endpoint);
    switch (provider) {
    case "ollama": return { url: base + "/api/tags", auth: null, headers: [] };
    case "openai": return { url: base + "/models", auth: { header: "Authorization", prefix: "Bearer " }, headers: [] };
    case "anthropic": return { url: base + "/v1/models?limit=1000", auth: { header: "x-api-key", prefix: "" }, headers: ["anthropic-version: 2023-06-01"] };
    case "gemini": return { url: base + "/v1beta/models?pageSize=1000", auth: { header: "x-goog-api-key", prefix: "" }, headers: [] };
    }
    return null;
}

// ── Ollama: load / unload a model on demand (an empty generate request with keep_alive) ──
const KEEP_ALIVE = "30m";
function _keepAlive(cfg) { return (cfg && cfg.keepAlive) || KEEP_ALIVE; }
function loadRequest(cfg, load) {
    const base = _trim((cfg && cfg.endpoint) || PROVIDERS.ollama.endpoint);
    return { url: base + "/api/generate", body: JSON.stringify({ model: (cfg && cfg.model) || PROVIDERS.ollama.model, keep_alive: load ? _keepAlive(cfg) : 0 }) };
}
function psRequest(cfg) { return { url: _trim((cfg && cfg.endpoint) || PROVIDERS.ollama.endpoint) + "/api/ps" }; }
// [{ name, vram (bytes) }] from /api/ps
function parseLoaded(text) {
    const j = _json(text);
    return ((j && j.models) || []).map(m => ({ name: String(m.name || m.model || ""), vram: Number(m.size_vram) || 0 })).filter(m => m.name);
}
function isLoaded(list, model) {
    const full = n => (String(n).indexOf(":") < 0 ? n + ":latest" : String(n));
    return (list || []).some(m => full(m.name) === full(model));
}

// `wl-paste --list-types` output → the image type to paste (PNG first; then JPEG / WebP / GIF), or ""
function clipImageType(types) {
    const t = String(types || "").split("\n").map(x => x.trim());
    for (const want of ["image/png", "image/jpeg", "image/webp", "image/gif"]) if (t.indexOf(want) >= 0) return want;
    return "";
}
// URLs dropped on the panel → local file paths (file:///… only; a remote host or a bad escape: skipped)
function dropPaths(urls) {
    const out = [];
    for (const u of urls || []) {
        const m = /^file:\/\/(\/[^?#]*)$/.exec(String(u));
        if (!m) continue;
        try { out.push(decodeURIComponent(m[1])); } catch (e) { /* malformed: skip */ }
    }
    return out;
}

function parseModels(provider, text) {
    const j = _json(text);
    if (!j) return [];
    let ids = [];
    if (provider === "ollama") ids = (j.models || []).map(m => m.name || m.model);
    else if (provider === "gemini") ids = (j.models || [])
        .filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.indexOf("generateContent") >= 0)
        .map(m => String(m.name || "").replace(/^models\//, ""));
    else ids = (j.data || []).map(m => m.id);
    return ids.filter(x => typeof x === "string" && x).filter((x, i, a) => a.indexOf(x) === i).sort();
}

// ── Slash commands ──
const SLASH = [
    { cmd: "new", hint: "Cuộc trò chuyện mới" },
    { cmd: "clear", hint: "Xoá tin nhắn của cuộc này" },
    { cmd: "model", arg: "<tên>", hint: "Đổi model (hoặc mở danh sách)" },
    { cmd: "provider", arg: "<ollama|openai|anthropic|gemini|claude-code|codex|antigravity>", hint: "Đổi nhà cung cấp" },
    { cmd: "cwd", arg: "<thư mục|off>", hint: "Đặt thư mục làm việc (trống = chọn, off = bỏ)" },
    { cmd: "file", arg: "<đường dẫn>", hint: "Đính kèm file trong thư mục làm việc" },
    { cmd: "screenshot", hint: "Đính kèm ảnh màn hình" },
    { cmd: "web", arg: "<url>", hint: "Đọc một trang web làm ngữ cảnh" },
    { cmd: "effort", arg: "<low|medium|high|xhigh|max|off>", hint: "Mức suy nghĩ (theo nhà cung cấp)" },
    { cmd: "mode", arg: "<manual|edits|plan|auto>", hint: "Chế độ: thủ công / tự sửa / kế hoạch / tự động" },
    { cmd: "clip", hint: "Dán clipboard vào tin nhắn" },
    { cmd: "think", arg: "<on|off>", hint: "Bật/tắt suy nghĩ (model hỗ trợ)" },
    { cmd: "retry", hint: "Gửi lại câu hỏi cuối" },
    { cmd: "copy", hint: "Copy câu trả lời cuối" },
    { cmd: "export", hint: "Lưu cuộc trò chuyện ra Markdown" },
    { cmd: "history", hint: "Danh sách cuộc trò chuyện" },
    { cmd: "settings", hint: "Mở Cài đặt → Trợ lý AI" },
    { cmd: "help", hint: "Các lệnh" }
];

function parseSlash(text) {
    const m = /^\/([a-z]+)(?:\s+([\s\S]*))?$/.exec(String(text).trim());
    if (!m || !SLASH.some(c => c.cmd === m[1])) return null;
    return { cmd: m[1], arg: (m[2] || "").trim() };
}

function slashCompletions(text) {
    const t = String(text);
    if (!/^\/[a-z]*$/.test(t)) return [];
    const q = t.slice(1);
    return SLASH.filter(c => c.cmd.indexOf(q) === 0);
}

// ── @file mentions ──
function mentions(text) {
    const out = [];
    const re = /(^|\s)@([^\s,;]+)/g;
    let m;
    while ((m = re.exec(String(text))) !== null) {
        const p = m[2].replace(/[.)]+$/, "");
        if (p && out.indexOf(p) < 0) out.push(p);
    }
    return out;
}

// The @token being typed right before the cursor, or null.
function mentionQuery(text, cursor) {
    const before = String(text).slice(0, cursor);
    const m = /(^|\s)@([^\s]*)$/.exec(before);
    if (!m) return null;
    const after = String(text).slice(cursor);
    if (after && !/^\s/.test(after)) return null;
    return m[2];
}

function withContext(text, files) {
    if (!files || files.length === 0) return text;
    return text + "\n\n" + files.map(f => "<file path=\"" + f.path + "\">\n" + f.content + "\n</file>").join("\n");
}

// whisper.cpp models for voice input: one fixed revision of the model repository, each file checked
// against its sha256 before it is used (a model file is parsed by native code)
const WHISPER = {
    rev: "5359861c739e955e79d9a303bcbc70fb988958b1",
    sha256: {
        tiny: "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21",
        base: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
        small: "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b"
    }
};
function whisperUrl(model) { return "https://huggingface.co/ggerganov/whisper.cpp/resolve/" + WHISPER.rev + "/ggml-" + model + ".bin"; }

// Claude Code's slash commands: the ones its init event lists (they work in -p mode: commands,
// skills, plugins), and the interactive-only ones (opened in a terminal running `claude "/cmd"`).
const CLAUDE_INTERACTIVE = ["remote-control", "login", "logout", "resume", "continue", "status", "permissions", "hooks",
    "memory", "ide", "add-dir", "statusline", "terminal-setup", "vim", "cost", "release-notes", "bug", "feedback",
    "plugin", "install-github-app", "privacy-settings", "export", "rewind", "upgrade", "migrate-installer"];
function parseCliInit(line) {
    let j;
    try { j = JSON.parse(line); } catch (e) { return null; }
    if (!j || j.type !== "system" || j.subtype !== "init") return null;
    const term = (j.terminal_slash_commands || []).concat(CLAUDE_INTERACTIVE);
    return { commands: (j.slash_commands || []).filter(c => !c.startsWith("__")), terminal: term.filter((c, k) => term.indexOf(c) === k) };
}
// "/rem" → the CLI's commands starting with it ({ cmd, terminal }), none the shell already has
function cliSlashCompletions(text, cli, shellCmds) {
    const m = /^\/([^\s]*)$/.exec(String(text || "").trim());
    if (!m || !cli) return [];
    const q = m[1].toLowerCase(), own = shellCmds || [];
    const out = [];
    for (const c of cli.commands || []) if (c.toLowerCase().indexOf(q) === 0 && own.indexOf(c) < 0) out.push({ cmd: c, terminal: false });
    for (const c of cli.terminal || []) if (c.toLowerCase().indexOf(q) === 0 && own.indexOf(c) < 0 && !out.some(x => x.cmd === c)) out.push({ cmd: c, terminal: true });
    return out;
}

// What ai.json keeps: at most 50 chats; no screenshots, and attached file / web contents only by
// name (a message with attachments is saved as what the user typed, not the text with the files).
function slimChats(chats) {
    return (chats || []).slice(0, 50).map(c => ({ id: c.id, title: c.title, sessions: c.sessions || {}, messages: (c.messages || []).map(m => {
        const files = m.files || [];
        return { role: m.role, text: files.length > 0 && m.shown ? m.shown : m.text, shown: m.shown || "", files, thinking: m.thinking || "", error: m.error || false, images: [] };
    }) }));
}

// a chat saved as Markdown (it comes on stdin: a long one would pass the argv limit) to dir/name, then
// a notification — the path when saved; an error one (exit ≠ 0, no half-written file) when the folder
// can't be made or the disk is full (audit 10 R1#11: it failed silently)
function exportArgv(dir, name, okTitle, failTitle, app) {
    return ["sh", "-c", 'f="$1/$2"; if mkdir -p "$1" && cat > "$f"; then notify-send -a "$5" -- "$3" "$f"; '
        + 'else rm -f "$f" 2>/dev/null; notify-send -u critical -a "$5" -- "$4" "$f"; exit 1; fi',
        "sh", String(dir), String(name), String(okTitle), String(failTitle), String(app)];
}

if (typeof module !== "undefined")
    module.exports = { exportArgv, effectiveModel, commandPreview, untrustedIn, explainError, EXPLAIN_STRINGS, modeDesc, clipImageType, dropPaths, KEEP_ALIVE, loadRequest, psRequest, parseLoaded, isLoaded, cliMode, CLAUDE_INTERACTIVE, parseCliInit, cliSlashCompletions, MODES, EFFORT_LEVELS, effortLevels, effortLevel, autoRun, WHISPER, whisperUrl, PROVIDERS, cliResume, isCli, cliModels, cliModelInfo, findModel, cliCommand, cliStdin, cliPrompt, ACTIONS, RUN, isDangerous, needsTerminal, buildRequest, parseLine, safeMarkdown, segments, actions, describeAction, systemPrompt, title,
                       modelsRequest, parseModels, SLASH, parseSlash, slashCompletions, mentions, mentionQuery, withContext, slimChats };
