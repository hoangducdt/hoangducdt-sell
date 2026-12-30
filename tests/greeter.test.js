const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const G = require("../lib/greeter.js");
const LL = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../sddm/hoangducdt/layout.js"), "utf8").replace(/^\.pragma.*$/m, ""), LL);

test("password: opens the talk, answers the first question with it, ends", () => {
    let r = G.submit(G.START, "an", "niri", "mk");
    assert.deepEqual([r.open, r.send, r.st.phase], [true, ["an", "niri"], "waiting"]);
    r = G.line(r.st, "secret Password: ");
    assert.deepEqual(r.send, ["mk"]);
    assert.equal(r.st.answer, null, "the password is not kept");
    r = G.line(r.st, "done 7");
    assert.deepEqual([r.end, r.st], ["done", G.START]);
});

test("more questions are shown: an expired password, a code", () => {
    let st = G.line(G.submit(G.START, "an", "niri", "mk").st, "secret Password:").st;
    st = G.line(st, "info Your password has expired").st;
    let r = G.line(st, "secret New password:");
    assert.deepEqual([r.send, r.st.phase, r.st.prompt, r.st.hidden, r.st.note], [[], "prompt", "New password:", true, "Your password has expired"]);
    r = G.submit(r.st, "an", "niri", "moi");
    assert.deepEqual([r.open, r.send, r.st.phase, r.st.answer], [false, ["moi"], "waiting", null]);
    r = G.line(r.st, "ask Code:");
    assert.equal(r.st.hidden, false);
});

test("failure: the reason and the last note come out, a late line changes nothing", () => {
    let st = G.submit(G.START, "an", "niri", "x").st;
    st = G.line(st, "error The account is locked").st;
    const r = G.line(st, "failed Authentication failure");
    assert.deepEqual([r.end, G.reason(r.reason), r.note, r.st], ["failed", "wrong", "The account is locked", G.START]);
    assert.deepEqual(G.line(r.st, "secret Password:").send, []);
    assert.equal(G.reason("something new"), "other");
    assert.equal(G.closed(st).end, "lost");
    assert.equal(G.closed(G.START).end, "");
});

test("nothing that breaks a line of the protocol is sent", () => {
    for (const bad of ["a\nb", "a\0", "x".repeat(1001), "ế".repeat(400)]) assert.equal(G.submit(G.START, "an", "niri", bad).open, false);
    assert.equal(G.submit(G.START, "", "niri", "x").open, false);
    assert.equal(G.submit(G.START, "an", "niri", "").open, true, "an empty password is PAM's business");
    const busy = G.submit(G.START, "an", "niri", "x").st;
    assert.deepEqual(G.submit(busy, "an", "niri", "y").send, []);
});

const S = { type: "state", users: [{ name: "an", full: "An" }, { name: "binh" }], sessions: [{ id: "sell-safe", name: "Safe" }, { id: "gnome" }, { id: "niri", name: "Niri" }],
            last: { user: "binh", sessions: { binh: "gnome", an: "gone" } } };

test("who and what is chosen first", () => {
    const s = G.parseState(JSON.stringify(S));
    assert.equal(G.pickUser(s, ""), "binh");
    assert.equal(G.pickUser(s, "an"), "an");
    assert.equal(G.pickUser(Object.assign({}, s, { prefer: "an" }), "binh"), "an");
    assert.equal(G.pickUser(Object.assign({}, s, { last: {} }), "none"), "an");
    assert.equal(G.pickUser({}, "x"), "");
    assert.equal(G.pickSession(s, "binh"), "gnome");
    assert.equal(G.pickSession(s, "an"), "niri");
    assert.equal(G.pickSession({ sessions: [{ id: "sell-safe" }, { id: "x" }] }, "an"), "x");
    assert.equal(G.pickSession({ sessions: [{ id: "sell-safe" }] }, "an"), "sell-safe");
    assert.equal(G.step(["a", "b"], "b", 1), "a");
    assert.equal(G.step(["a", "b"], "a", -1), "b");
});

test("a damaged state is refused, missing parts get defaults", () => {
    assert.equal(G.parseState("{"), null);
    assert.equal(G.parseState("{\"type\":\"x\"}"), null);
    const s = G.parseState("{\"type\":\"state\",\"users\":[null,{\"name\":\"an\"}]}");
    assert.deepEqual([s.users, s.sessions, s.mode, s.canLeave], [[{ name: "an", full: "an", icon: "", signedIn: false }], [], "full", false]);
});

test("the layout keeps only what needs no signed-in user", () => {
    const l = { widgets: [{ type: "clock" }, { type: "notifs" }, { type: "media" }, { type: "weather" }, { type: "card" }] };
    assert.deepEqual(G.layoutFor(l, LL.SDDM_TYPES).widgets.map(w => w.type), ["clock", "card"]);
    assert.deepEqual(G.layoutFor(null, LL.SDDM_TYPES), { widgets: [] });
});

test("a question that shows what is typed waits for the user; the password typed up front only answers a hidden question", () => {
    let r = G.submit(G.START, "u", "niri", "pw");
    assert.deepEqual(r.send, ["u", "niri"]);
    let st = r.st;
    r = G.line(st, "ask Token code:");
    assert.deepEqual(r.send, []);
    assert.equal(r.st.phase, "prompt");
    assert.equal(r.st.hidden, false);
    assert.equal(r.st.prompt, "Token code:");
    r = G.submit(r.st, "u", "niri", "123456");
    assert.deepEqual(r.send, ["123456"]);
    r = G.line(r.st, "secret Password:");
    assert.deepEqual(r.send, ["pw"]);
    r = G.line(r.st, "secret Password again:");
    assert.deepEqual(r.send, []);
    assert.equal(r.st.phase, "prompt");
});
