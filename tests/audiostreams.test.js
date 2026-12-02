const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/audiostreams.js");

test("streamInfo: the shell's own streams and the equalizer's output aren't apps", () => {
    assert.equal(A.streamInfo({ "node.name": "sell_eq_output", "media.name": "Equalizer (sell)" }, "sell_eq_output").hidden, true);
    assert.equal(A.streamInfo({ "application.name": "quickshell", "application.process.binary": "quickshell", "node.name": "quickshell" }, "quickshell").hidden, true);
    assert.equal(A.streamInfo({ "node.name": "quickshell", "media.name": "quickshell" }, "quickshell").hidden, true);
    assert.equal(A.streamInfo({ "application.name": "Firefox", "application.process.binary": "firefox" }, "Firefox").hidden, false);
});

test("streamInfo: real app names and icon keys, generic names replaced by the process", () => {
    let i = A.streamInfo({ "application.name": "Firefox", "application.icon_name": "firefox", "application.process.binary": "firefox", "media.name": "YouTube" }, "Firefox");
    assert.deepEqual([i.name, i.icon, i.media], ["Firefox", "firefox", "YouTube"]);
    // Chromium-based browsers / Electron report a generic name: the binary tells the real app
    i = A.streamInfo({ "application.name": "Chromium", "application.process.binary": "brave", "media.name": "Playback" }, "Chromium");
    assert.deepEqual([i.name, i.icon], ["Brave", "brave"]);
    i = A.streamInfo({ "application.name": "WEBRTC VoiceEngine", "application.process.binary": "Discord" }, "x");
    assert.deepEqual([i.name, i.icon], ["Discord", "discord"]);
    i = A.streamInfo({ "application.name": "ALSA plug-in [spotify]", "application.process.binary": "spotify" }, "x");
    assert.deepEqual([i.name, i.icon], ["Spotify", "spotify"]);
    // Flatpak: the portal app id is the best icon key
    i = A.streamInfo({ "application.name": "Chromium", "pipewire.access.portal.app_id": "com.spotify.Client", "application.process.binary": "spotify" }, "x");
    assert.equal(i.icon, "com.spotify.Client");
    // nothing but the node: its description / name
    i = A.streamInfo({ "node.description": "Music Player", "node.name": "mp" }, "mp");
    assert.equal(i.name, "Music Player");
    // media.name equal to the app name isn't repeated
    i = A.streamInfo({ "application.name": "mpv", "media.name": "mpv" }, "mpv");
    assert.equal(i.media, "");
});

test("playing: a stream is playing only while one of its links is Active (paused / corked / idle → no wire)", () => {
    const ACTIVE = 6;   // PwLinkState.Active
    assert.equal(A.playing([2, ACTIVE], ACTIVE), true);
    assert.equal(A.playing([2], ACTIVE), false);          // Init: idle stream (pw-dump: node idle, link init)
    assert.equal(A.playing([5], ACTIVE), false);          // Paused
    assert.equal(A.playing([], ACTIVE), false);
    assert.equal(A.playing(null, ACTIVE), false);
    assert.equal(A.playing({ length: 1, 0: ACTIVE }, ACTIVE), true);   // a QML list
});
