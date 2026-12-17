const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/gamedesk.js");

const s = (id, name, sink, muted, bin) => ({ id, sink, muted, info: { name, icon: bin || "" } });

test("isDiscord: Discord and its common clients", () => {
    for (const n of ["Discord", "discord", "Vesktop", "WebCord", "ArmCord", "Legcord"]) assert.ok(G.isDiscord({ name: n, icon: "" }), n);
    assert.ok(G.isDiscord({ name: "Chromium", icon: "com.discordapp.Discord" }));
    assert.ok(!G.isDiscord({ name: "Firefox", icon: "firefox" }));
    assert.ok(!G.isDiscord(null));
});

test("discord: its mic (capture) and sound (playback) streams, muted when all are", () => {
    const l = [s(1, "Discord", false, false), s(2, "Discord", true, true), s(3, "Firefox", true, false), s(4, "Vesktop", false, true)];
    assert.deepEqual(G.discord(l), { mic: [1, 4], out: [2], micMuted: false, outMuted: true });
    assert.deepEqual(G.discord([]), { mic: [], out: [], micMuted: false, outMuted: false });
    assert.deepEqual(G.discord([s(5, "Discord", false, true)]), { mic: [5], out: [], micMuted: true, outMuted: false });
});

test("mixer: apps sorted, Discord's mic left out, at most 8", () => {
    const l = [s(1, "Discord", false, false), s(2, "Steam", true, false), s(3, "Discord", true, false)];
    assert.deepEqual(G.mixer(l).map(x => x.id), [3, 2]);
    const many = Array.from({ length: 12 }, (_, i) => s(i, "App" + String(i).padStart(2, "0"), true, false));
    assert.equal(G.mixer(many).length, G.MAX_APPS);
});
