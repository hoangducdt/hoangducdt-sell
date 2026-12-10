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

test("playingIds: the streams with an Active link group out of them (as on the real machine: pw-play → sink Active, idle quickshell → sink Init)", () => {
    const ACTIVE = 4;   // PwLinkState.Active (PW_LINK_STATE_ACTIVE)
    const g = (src, tgt, state) => ({ source: src === null ? null : { id: src }, target: { id: tgt }, state });
    assert.deepEqual(A.playingIds([g(82, 52, 0), g(88, 52, ACTIVE)], ACTIVE), [88]);
    assert.deepEqual(A.playingIds([g(88, 52, 3)], ACTIVE), []);              // Paused
    assert.deepEqual(A.playingIds([g(88, 52, -1)], ACTIVE), []);             // Unlinked (group not tracked)
    assert.deepEqual(A.playingIds([g(88, 52, ACTIVE), g(88, 60, ACTIVE)], ACTIVE), [88]);   // two sinks, once
    assert.deepEqual(A.playingIds([g(null, 52, ACTIVE)], ACTIVE), []);      // source gone
    assert.deepEqual(A.playingIds(null, ACTIVE), []);
    assert.deepEqual(A.playingIds({ length: 1, 0: g(7, 52, ACTIVE) }, ACTIVE), [7]);   // a QML list
});
