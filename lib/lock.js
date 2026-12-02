// Lock screen: the wait after repeated wrong passwords (layout: sddm/hoangducdt/layout.js).
function failDelay(fails) {
    return fails < 3 ? 0 : Math.min(60, (fails - 2) * 5);
}

// Which video a lock surface plays: "scaled" (the copy at the screen's size, on the lock screen and
// its preview), "clip" (Settings' small picture, while Settings is open) or "" (none). Nothing while
// the surface is not on screen or not laid out yet: the hidden preview window is 0×0, and a copy
// "at 0×0" meant the original file, decoded unseen.
function videoPlay(o) {
    if (o.kind !== "video" || !o.shown) return "";
    if (o.interactive) return o.w > 0 && o.h > 0 ? "scaled" : "";
    return o.settingsOpen ? "clip" : "";
}

if (typeof module !== "undefined") module.exports = { failDelay, videoPlay };
