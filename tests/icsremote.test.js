// 6.24: calendars from a URL (.ics: Google / Outlook / Nextcloud), fetched every N hours, a colour each.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const R = require("../lib/icsremote.js");
const Ics = require("../lib/ics.js");

test("normalizeUrl: webcal → https; only http(s) with a host; no credentials, spaces or options", () => {
    assert.equal(R.normalizeUrl(" webcal://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics "),
        "https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics");
    assert.equal(R.normalizeUrl("webcals://a.example/c.ics"), "https://a.example/c.ics");
    assert.equal(R.normalizeUrl("https://outlook.office365.com/owa/calendar/1/2/reachcalendar.ics"), "https://outlook.office365.com/owa/calendar/1/2/reachcalendar.ics");
    assert.equal(R.normalizeUrl("http://192.168.1.5:8080/remote.php/dav/public-calendars/abc?export"), "http://192.168.1.5:8080/remote.php/dav/public-calendars/abc?export");
    for (const bad of ["", "-o /etc/x", "file:///etc/passwd", "ftp://a/b", "https://", "https://user:pw@a.example/c.ics",
                       "https://a.example/c d.ics", "https://a.example/\nx", "javascript:alert(1)", "https://" + "a".repeat(2100)])
        assert.equal(R.normalizeUrl(bad), "", bad);
});

test("sources: valid, unique, a stable file key and a colour each (palette in turn unless chosen)", () => {
    const s = R.sources([{ url: "webcal://a.example/x.ics" }, { url: "https://a.example/x.ics" }, { url: "bad" }, null,
                         { url: "https://b.example/y.ics", color: "#123abc", name: "Work" }, { url: "https://c.example/z", color: "red" }]);
    assert.equal(s.length, 3);
    assert.equal(s[0].url, "https://a.example/x.ics");
    assert.equal(s[0].name, "a.example");
    assert.equal(s[0].color, R.PALETTE[0]);
    assert.equal(s[1].color, "#123abc");
    assert.equal(s[1].name, "Work");
    assert.equal(s[2].color, R.PALETTE[2 % R.PALETTE.length]);
    assert.match(s[0].key, /^[0-9a-f]{8}$/);
    assert.equal(R.sources([{ url: "https://a.example/x.ics" }])[0].key, s[0].key);
    assert.notEqual(s[0].key, s[1].key);
    assert.deepEqual(R.sources(undefined), []);
});

test("add / remove / recolour keep the stored list clean", () => {
    let l = R.add([], "webcal://a.example/x.ics");
    assert.deepEqual(l, [{ url: "https://a.example/x.ics", color: R.PALETTE[0], name: "" }]);
    assert.equal(R.add(l, "https://a.example/x.ics").length, 1);
    assert.equal(R.add(l, "nope").length, 1);
    l = R.add(l, "https://b.example/y.ics");
    assert.equal(l[1].color, R.PALETTE[1]);
    l = R.recolor(l, "https://b.example/y.ics", R.PALETTE[4]);
    assert.equal(l[1].color, R.PALETTE[4]);
    assert.equal(R.recolor(l, "https://b.example/y.ics", "url(x)")[1].color, R.PALETTE[4]);
    assert.deepEqual(R.remove(l, "https://a.example/x.ics").map(s => s.url), ["https://b.example/y.ics"]);
});

test("hours: 1–24, default 1; due after that long", () => {
    assert.equal(R.hours(undefined), 1);
    assert.equal(R.hours(0), 1);
    assert.equal(R.hours(48), 24);
    assert.equal(R.hours(6), 6);
    assert.ok(R.due(0, 1000, 1));
    assert.ok(!R.due(1000, 1000 + 3599999, 1));
    assert.ok(R.due(1000, 1000 + 3600000, 1));
});

test("tag: events carry the source colour into their occurrences", () => {
    const ev = Ics.parse("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nSUMMARY:Họp\nDTSTART:20261215T090000\nDTEND:20261215T100000\nEND:VEVENT\nEND:VCALENDAR\n");
    const t = R.tag(ev, "#123abc");
    assert.equal(ev[0].color, undefined);
    const occ = Ics.occurrences(t, new Date(2026, 11, 15).getTime(), new Date(2026, 11, 16).getTime(), 10);
    assert.equal(occ[0].color, "#123abc");
    assert.equal(Ics.occurrences(ev, new Date(2026, 11, 15).getTime(), new Date(2026, 11, 16).getTime(), 10)[0].color, "");
});

test("fetchArgv: refuses odd files; downloads atomically, prints the copy (old one when offline)", () => {
    assert.equal(R.fetchArgv("https://a.example/x.ics", "rel/x.ics"), null);
    assert.equal(R.fetchArgv("https://a.example/x.ics", "/a/../b.ics"), null);
    assert.equal(R.fetchArgv("bad", "/a/b.ics"), null);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "icsremote-"));
    const bin = path.join(dir, "bin");
    fs.mkdirSync(bin);
    // fake curl: writes the body named by the URL's last part to the -o file, or fails ("offline")
    fs.writeFileSync(path.join(bin, "curl"), '#!/bin/sh\nout=""; while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift;; --) shift; url=$1;; esac; shift; done\n' +
        'case "$url" in *fail*) exit 6;; esac\nprintf "BEGIN:VCALENDAR\\nX:%s\\n" "${url##*/}" > "$out"\n', { mode: 0o755 });
    const file = path.join(dir, "cache/calendars/k.ics");
    const run = url => {
        const argv = R.fetchArgv(url, file);
        try { return { out: execFileSync(argv[0], argv.slice(1), { env: { PATH: bin + ":/usr/bin:/bin" }, encoding: "utf8" }), code: 0 }; }
        catch (e) { return { out: e.stdout, code: e.status }; }
    };
    let r = run("https://a.example/one.ics");
    assert.equal(r.code, 0);
    assert.deepEqual(R.parseFetch(r.out), { ok: true, body: "BEGIN:VCALENDAR\nX:one.ics\n" });
    r = run("https://a.example/fail.ics");
    assert.notEqual(r.code, 0);
    assert.deepEqual(R.parseFetch(r.out), { ok: false, body: "BEGIN:VCALENDAR\nX:one.ics\n" });
    assert.deepEqual(R.parseFetch(""), { ok: false, body: "" });
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ["k.ics"]);
    fs.rmSync(dir, { recursive: true });
});

// (CI smoke-tour: remoteKey changed while the singleton was being built, before `remote` was there —
// "Cannot call method 'some' of undefined"; the handler reads the key itself, like ensure())
test("Events.qml: onRemoteKeyChanged works before `remote` is there (start-up order)", () => {
    const src = fs.readFileSync(path.join(__dirname, "../services/Events.qml"), "utf8");
    const body = /onRemoteKeyChanged: ([^\n]+)/.exec(src)[1];
    let synced = 0;
    const run = (remoteKey, remoteParsed) => new Function("remote", "remoteKey", "remoteParsed", "syncedAt", "sync", "JSON", body)(
        undefined, remoteKey, remoteParsed, 0, () => synced++, JSON);
    run(JSON.stringify(R.sources([{ url: "https://a.example/x.ics" }])), {});
    assert.equal(synced, 1);
    run("[]", {});
    assert.equal(synced, 1);
    const events = /readonly property var events: \{([\s\S]*?)\n {4}\}/.exec(src)[1];
    assert.deepEqual(new Function("remote", "localEvents", "remoteParsed", "R", events)(undefined, [1], {}, R), [1]);
});
