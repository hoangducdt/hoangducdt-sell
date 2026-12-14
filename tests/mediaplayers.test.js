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
