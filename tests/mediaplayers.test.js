const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/mediaplayers.js");

const P = (key, identity, playing) => ({ key, identity, playing: !!playing });
const two = [P("org.mpris.MediaPlayer2.firefox.instance1", "Mozilla Firefox"), P("org.mpris.MediaPlayer2.spotify", "Spotify", true)];

test("pick: nothing → -1; else the playing one, else the first (the old behaviour)", () => {
    assert.equal(M.pick([], "", ""), -1);
    assert.equal(M.pick(null, "", ""), -1);
    assert.equal(M.pick(two, "", ""), 1);
    assert.equal(M.pick([P("a", "A"), P("b", "B")], "", ""), 0);
});

test("pick: a player chosen in the UI wins over the playing one while it exists", () => {
    assert.equal(M.pick(two, "org.mpris.MediaPlayer2.firefox.instance1", ""), 0);
    assert.equal(M.pick(two, "gone", ""), 1);
});

test("pick: the pinned identity (case-insensitive) wins over everything while it runs", () => {
    assert.equal(M.pick(two, "org.mpris.MediaPlayer2.spotify", "mozilla firefox"), 0);
    assert.equal(M.pick(two, "", "VLC"), 1);   // pinned app not running → normal order
});

test("cycle: next / previous key, wrapping; one player → no other", () => {
    const three = [P("a", "A"), P("b", "B"), P("c", "C")];
    assert.equal(M.cycle(three, 0, 1), "b");
    assert.equal(M.cycle(three, 2, 1), "a");
    assert.equal(M.cycle(three, 0, -1), "c");
    assert.equal(M.cycle([P("a", "A")], 0, 1), "");
    assert.equal(M.cycle(three, -1, 1), "b");
});

// audit 7 R1#M4: two players of the pinned app (two Firefox windows): the pin always took the first,
// so ‹ › and nextPlayer did nothing — a player chosen of the pinned app wins over the first one
test("pick: a chosen player of the pinned app wins over its first one (audit 7 R1#M4)", () => {
    const P = require("../lib/mediaplayers.js");
    const list = [{ key: "ff1", identity: "Mozilla Firefox" }, { key: "ff2", identity: "Mozilla Firefox" }, { key: "spot", identity: "Spotify" }];
    assert.equal(P.pick(list, "ff2", "Mozilla Firefox"), 1);
    assert.equal(P.pick(list, "spot", "Mozilla Firefox"), 0, "another app chosen: the pin still wins");
    assert.equal(P.pick(list, P.cycle(list, 0, 1), "mozilla firefox"), 1);
});

// audit 8 R4#L6: the pin could be taken off only on the Media tab with the pinned app playing
test("Settings → Audio: the pinned player can be unpinned there, whatever plays", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/settings/pages/AudioPage.qml"), "utf8");
    assert.match(s, /visible: Media\.pinned !== ""[\s\S]{0,300}onClicked: Config\.set\("media\.pinnedPlayer", ""\)/);
});
