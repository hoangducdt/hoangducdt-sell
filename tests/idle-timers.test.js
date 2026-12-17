// I3 (2026-12-14): keep the shell idle at ~0 % CPU. Every repeating Timer and every infinite animation runs
// only under a condition (`running: <something>` — a panel open, media playing, a value changing…), never
// `running: true` or started by hand with no condition in sight: one that ticks for ever wakes the whole
// QML engine (and often the compositor) while nothing on screen changes (audit 5: 3 % CPU at idle).
// The SDDM theme (sddm/) is left out: it runs on the login screen, before the session, and its clock ticks.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const root = path.join(__dirname, "..");
const files = execSync("git ls-files '*.qml'", { cwd: root, encoding: "utf8" }).trim().split("\n").filter(f => f && !f.startsWith("sddm/"));

function skipString(s, i) { const q = s[i]; i++; while (i < s.length && s[i] !== q) { if (s[i] === "\\") i++; i++; } return i + 1; }
// the own text of each `Kind { … }` block: nested blocks cut out, strings skipped when matching braces
function blocks(src, kinds) {
    // ("NumberAnimation on rotation {" too — audit 7)
    const out = [], re = new RegExp("\\b(" + kinds + ")(?:\\s+on\\s+[\\w.]+)?\\s*\\{", "g");
    let m;
    while ((m = re.exec(src))) {
        let i = m.index + m[0].length, d = 1, own = "";
        while (i < src.length && d) {
            const c = src[i];
            if (c === '"' || c === "'" || c === "`") { const j = skipString(src, i); if (d === 1) own += src.slice(i, j); i = j; continue; }
            if (c === "{") d++; else if (c === "}") d--;
            if (d === 1 && c !== "}") own += c;
            i++;
        }
        const ancestors = ancestorsAt(src, m.index).map(a => ({ kind: a.kind, own: ownAt(src, a.brace) }));
        out.push({ kind: m[1], line: src.slice(0, m.index).split("\n").length, own, ancestors });
    }
    return out;
}
// the blocks around position `pos` (innermost last): { kind, brace } — strings and comments skipped
function ancestorsAt(src, pos) {
    const st = [];
    for (let i = 0; i < pos; i++) {
        const c = src[i];
        if (c === '"' || c === "'" || c === "`") { i = skipString(src, i) - 1; continue; }
        if (c === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i); if (i < 0) break; continue; }
        if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i) + 1; if (i <= 0) break; continue; }
        if (c === "{") st.push({ kind: (/([A-Za-z_][\w.]*)(?:\s+on\s+[\w.]+)?\s*$/.exec(src.slice(Math.max(0, i - 80), i)) || [])[1] || "", brace: i });
        else if (c === "}") st.pop();
    }
    return st;
}
// a block's own text from its "{" (nested blocks cut out)
function ownAt(src, brace) {
    let i = brace + 1, d = 1, own = "";
    while (i < src.length && d) {
        const c = src[i];
        if (c === '"' || c === "'" || c === "`") { const j = skipString(src, i); if (d === 1) own += src.slice(i, j); i = j; continue; }
        if (c === "{") d++; else if (c === "}") d--;
        if (d === 1 && c !== "}") own += c;
        i++;
    }
    return own;
}
// media that plays for ever (audit 10 R1#7): a looping Video / MediaPlayer (autoPlay), an AnimatedImage
// (playing, on by default), an AnimatedSprite (running, on by default, loops for ever by default) —
// fine under a condition of its own, or made only by a Loader whose active: is one
const MEDIA = "Video|MediaPlayer|AnimatedImage|AnimatedSprite";
function mediaProblem(b, own) {
    let repeats, on;
    if (b.kind === "Video" || b.kind === "MediaPlayer") { repeats = /\bloops\s*:[^\n;]*\bMediaPlayer\.Infinite\b/.test(own); on = /\bautoPlay\s*:\s*([^\n;]+)/.exec(own); }
    else if (b.kind === "AnimatedImage") { repeats = true; on = /\bplaying\s*:\s*([^\n;]+)/.exec(own); }
    else { repeats = !/\bloops\s*:\s*\d/.test(own); on = /\brunning\s*:\s*([^\n;]+)/.exec(own); }
    if (!repeats) return "";
    if (on && !/^\s*true\s*$/.test(on[1])) return "";
    if (on === null && (b.kind === "Video" || b.kind === "MediaPlayer")) return "";   // (started by hand: play())
    const loader = (b.ancestors || []).some(a => a.kind === "Loader" && (r => r && !/^\s*true\s*$/.test(r[1]))(/\bactive\s*:\s*([^\n;]+)/.exec(a.own.replace(/\/\/[^\n]*/g, ""))));
    return loader ? "" : (on ? "plays always" : "plays always (no condition)");
}
// what is wrong with one block, or "" when it is fine
function problem(b) {
    // (FrameAnimation: every frame while it runs)
    // (comments out first: "running: true // always" was read as a condition; Animation.Infinite anywhere
    // in loops: — "loops: c ? Animation.Infinite : 1" — counts, audit 8 R1#L2)
    const own = b.own.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    if (new RegExp("^(" + MEDIA + ")$").test(b.kind)) return mediaProblem(b, own);
    const repeats = b.kind === "Timer" ? /\brepeat\s*:\s*true\b/.test(own)
        : b.kind === "FrameAnimation" ? true : /\bloops\s*:[^\n;]*\bAnimation\.Infinite\b/.test(own);
    if (!repeats) return "";
    const r = /\brunning\s*:\s*([^\n;]+)/.exec(own);
    if (!r) return "no running: condition";
    return /^\s*true\s*$/.test(r[1]) ? "running: true" : "";
}
const KINDS = "Timer|NumberAnimation|ColorAnimation|RotationAnimation|SequentialAnimation|ParallelAnimation|PropertyAnimation"
    + "|SmoothedAnimation|SpringAnimation|PathAnimation|Vector3dAnimation"
    + "|RotationAnimator|OpacityAnimator|ScaleAnimator|XAnimator|YAnimator|UniformAnimator|FrameAnimation|" + MEDIA;

test("every repeating Timer / infinite animation of the shell runs only under a condition (I3)", () => {
    const bad = [];
    for (const f of files) for (const b of blocks(fs.readFileSync(path.join(root, f), "utf8"), KINDS)) {
        const p = problem(b);
        if (p) bad.push(f + ":" + b.line + "  " + b.kind + ": " + p);
    }
    assert.deepEqual(bad, []);
});

test("the check sees a bad one (and a nested child's running: does not count for its parent)", () => {
    const src = "Item {\n Timer { interval: 1000; repeat: true; running: true }\n Timer { repeat: true; onTriggered: x() }\n" +
        " Timer { repeat: true; running: root.visible }\n SequentialAnimation { loops: Animation.Infinite\n NumberAnimation { running: false }\n }\n" +
        " Timer { interval: 5; onTriggered: y() }\n}\n";
    const got = blocks(src, KINDS).map(problem);
    assert.deepEqual(got, ["running: true", "no running: condition", "", "no running: condition", "", ""]);
});

// audit 7 R5: the check saw only "Kind {" — "NumberAnimation on rotation {", the Animators and
// FrameAnimation (runs every frame while running) slipped past it (9 of the shell's 10 infinite
// animations were never checked)
test("the check also sees 'X on prop {', Animators and FrameAnimation (audit 7)", () => {
    const src = "Item {\n NumberAnimation on rotation { loops: Animation.Infinite; from: 0; to: 360 }\n" +
        " RotationAnimator on rotation { loops: Animation.Infinite; running: root.busy }\n" +
        " FrameAnimation { running: true }\n FrameAnimation { onTriggered: x() }\n FrameAnimation { running: root.shown }\n}\n";
    assert.deepEqual(blocks(src, KINDS).map(problem), ["no running: condition", "", "running: true", "no running: condition", ""]);
});

// audit 8 R1#L2: blind spots of the check — a comment after "running: true", loops chosen by a
// condition, SmoothedAnimation / SpringAnimation / PathAnimation not looked at
test("the check sees a comment after running: true, a conditional infinite loop and the other animation kinds", () => {
    const src = "Item {\n Timer { repeat: true; running: true // always\n }\n" +
        " NumberAnimation { loops: busy ? Animation.Infinite : 1 }\n SmoothedAnimation { loops: Animation.Infinite; running: true }\n" +
        " SpringAnimation { loops: Animation.Infinite; running: root.shown }\n}\n";
    assert.deepEqual(blocks(src, KINDS).map(problem), ["running: true", "no running: condition", "running: true", ""]);
});

// audit 10 R1#7: a looping Video playing on its own (autoPlay: true) outside a conditional Loader,
// an AnimatedImage / AnimatedSprite (on by default) were never looked at
test("the check sees a Video that loops for ever, an AnimatedImage, an AnimatedSprite (audit 10)", () => {
    const src = "Item {\n Video { loops: MediaPlayer.Infinite; autoPlay: true }\n" +
        " Loader { active: root.shown\n sourceComponent: Video { loops: MediaPlayer.Infinite; autoPlay: true }\n }\n" +
        " Loader { active: true; sourceComponent: Component {\n Video { loops: MediaPlayer.Infinite; autoPlay: true }\n }\n }\n" +
        " Video { loops: MediaPlayer.Infinite; autoPlay: !hidden }\n Video { autoPlay: true }\n" +
        " AnimatedImage { source: \"a.gif\" }\n AnimatedImage { playing: root.visible }\n" +
        " AnimatedSprite { frameCount: 4 }\n AnimatedSprite { loops: 1 }\n}\n";
    assert.deepEqual(blocks(src, KINDS).map(problem), ["plays always", "", "plays always", "", "", "plays always (no condition)", "", "plays always (no condition)", ""]);
});
