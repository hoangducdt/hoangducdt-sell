const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "bmp", "gif"];
const VIDEO_EXT = ["mp4", "webm", "mkv", "mov"];

function _ext(path) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const i = name.lastIndexOf(".");
    return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}

function kind(path) {
    const e = _ext(String(path));
    if (IMAGE_EXT.indexOf(e) >= 0) return "image";
    if (VIDEO_EXT.indexOf(e) >= 0) return "video";
    return null;
}

function baseName(path) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const i = name.lastIndexOf(".");
    return i > 0 ? name.slice(0, i) : name;
}

function fold(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

function fileUrl(path) {
    if (!path) return "";
    return "file://" + String(path).split("/").map(encodeURIComponent).join("/");
}

function filterItems(paths, opts) {
    const o = opts || {};
    let out;
    switch (o.filter) {
    case "images": out = paths.filter(p => kind(p) === "image"); break;
    case "videos": out = paths.filter(p => kind(p) === "video"); break;
    case "favorites": { const f = o.favorites || []; out = paths.filter(p => f.indexOf(p) >= 0); break; }
    case "recent": { const set = new Set(paths); out = (o.history || []).filter(p => set.has(p)); break; }
    default: out = paths.slice();
    }
    if (o.color) {
        const c = o.colors || {};
        out = out.filter(p => c[p] === o.color);
    }
    if (o.res) {
        const z = o.sizes || {};
        out = out.filter(p => meetsRes(z[p], o.res));
    }
    const q = fold(o.query || "").trim();
    if (q) {
        const words = q.split(/\s+/);
        const cache = o.folded || {};
        out = out.filter(p => {
            const n = cache[p] !== undefined ? cache[p] : fold(baseName(p));
            return words.every(w => n.indexOf(w) >= 0);
        });
    }
    return out;
}

function nextRotation(paths, shown, rand) {
    if (paths.length === 0) return { pick: null, shown: [] };
    let pool = paths.filter(p => shown.indexOf(p) < 0);
    let seen = shown;
    if (pool.length === 0) {
        const last = shown[shown.length - 1];
        pool = paths.length > 1 ? paths.filter(p => p !== last) : paths;
        seen = [];
    }
    const pick = pool[Math.floor(rand() * pool.length)];
    return { pick, shown: seen.concat([pick]) };
}

function pushHistory(history, path, max) {
    return [path].concat(history.filter(p => p !== path)).slice(0, max);
}

const COLOR_BUCKETS = ["red", "orange", "yellow", "green", "blue", "purple", "pink", "gray"];

function hsv(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const n = parseInt(m[1], 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d > 0) {
        if (max === r) h = 60 * (((g - b) / d) % 6);
        else if (max === g) h = 60 * ((b - r) / d + 2);
        else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    return { h, s: max === 0 ? 0 : d / max, v: max };
}

function hueBucket(h) {
    if (h < 15 || h >= 345) return "red";
    if (h < 40) return "orange";
    if (h < 70) return "yellow";
    if (h < 170) return "green";
    if (h < 255) return "blue";
    if (h < 290) return "purple";
    return "pink";
}

function colorBucket(hexes) {
    const w = {};
    let n = 0;
    for (const x of hexes || []) {
        const c = hsv(x);
        if (!c) continue;
        n++;
        if (c.s < 0.18 || c.v < 0.15) continue;
        const k = hueBucket(c.h);
        w[k] = (w[k] || 0) + c.s * c.v;
    }
    let best = "gray", bw = 0;
    for (const k in w) if (w[k] > bw) { bw = w[k]; best = k; }
    return n > 0 && bw >= 0.06 * n ? best : "gray";
}

function parseColorLines(text) {
    const out = {};
    for (const line of String(text).split("\n")) {
        const i = line.indexOf("\t");
        if (i <= 0) continue;
        out[line.slice(0, i)] = colorBucket(line.slice(i + 1).trim().split(/\s+/).filter(x => x));
    }
    return out;
}

function parseSizeLines(text) {
    const out = {};
    for (const line of String(text).split("\n")) {
        const i = line.indexOf("\t");
        if (i <= 0) continue;
        const m = /^(\d{1,6})x(\d{1,6})$/.exec(line.slice(i + 1).trim());
        out[line.slice(0, i)] = m ? [+m[1], +m[2]] : [0, 0];
    }
    return out;
}
function meetsRes(size, min) {
    if (!min) return true;
    if (!size) return false;
    const a = Math.max(size[0], size[1]), b = Math.min(size[0], size[1]);
    return a >= Math.max(min[0], min[1]) && b >= Math.min(min[0], min[1]);
}

function currentFor(state, name, key, id) {
    const per = state && state.perScreen;
    const p = per && (per[name] || (key && per[key]) || (id && per[id]));
    return p || (state ? state.current : "");
}
function applyTo(state, path, screens, allNames, keys, ids) {
    const names = allNames || [];
    const chosen = (screens || []).filter(n => names.indexOf(n) >= 0);
    if (chosen.length === 0) return { current: path, perScreen: {} };
    const k = n => (keys && keys[n]) || n, id = n => (ids && ids[n]) || "";
    const per = {}, connected = {};
    for (const n of names) { connected[n] = true; connected[k(n)] = true; if (id(n)) connected[id(n)] = true; }
    const old = (state && state.perScreen) || {};
    for (const e in old) if (!connected[e]) per[e] = old[e];
    if (chosen.length === names.length) {
        return { current: path, perScreen: per };
    }
    for (const n of names) per[k(n)] = chosen.indexOf(n) >= 0 ? path : currentFor(state, n, k(n), id(n));
    return { current: path, perScreen: per };
}

const MPV_MIN_UPTIME = 1500;
const MPV_KILL_AFTER = 3000;
function mpvStopDelay(startedAt, now) {
    if (!startedAt) return 0;
    return Math.max(0, startedAt + MPV_MIN_UPTIME - now);
}

function mpvInit() {
    return { wanted: null, running: false, cmd: null, startedAt: 0, stopSentAt: 0 };
}
function _same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function mpvStep(state, ev) {
    const st = Object.assign({}, state);
    const actions = [];
    const now = ev.now;
    if (ev.type === "want") st.wanted = ev.cmd || null;
    else if (ev.type === "exited") { st.running = false; st.cmd = null; st.startedAt = 0; st.stopSentAt = 0; }

    if (!st.running) {
        if (st.wanted) {
            st.running = true; st.cmd = st.wanted; st.startedAt = now; st.stopSentAt = 0;
            actions.push({ type: "start", cmd: st.wanted });
        }
    } else if (st.stopSentAt) {
        const left = st.stopSentAt + MPV_KILL_AFTER - now;
        if (left <= 0) actions.push({ type: "kill" });
        else if (ev.type !== "want") actions.push({ type: "tick", ms: left });
    } else if (!_same(st.cmd, st.wanted)) {
        const wait = mpvStopDelay(st.startedAt, now);
        if (wait > 0) actions.push({ type: "tick", ms: wait });
        else {
            st.stopSentAt = now;
            actions.push({ type: "stop" }, { type: "tick", ms: MPV_KILL_AFTER });
        }
    }
    return { state: st, actions };
}

const RELEASE_MINUTES = [0, 2, 5, 15];
const RELEASE_DEFAULT = 5;
function videoRelease(pausedSince, now, minutes) {
    const m = Number(minutes);
    if (!pausedSince || !(m > 0)) return -1;
    return Math.max(0, pausedSince + m * 60000 - now);
}
function mpvCommandFor(cmd, released) { return released ? null : (cmd || null); }

const MPV_REVEAL_AFTER = 1200;
function mpvRevealDelay(state, processRunning, now) {
    if (!processRunning || !state.running || state.stopSentAt || !state.wanted || !_same(state.cmd, state.wanted)) return -1;
    return Math.max(0, state.startedAt + MPV_REVEAL_AFTER - now);
}

const RESOLUTIONS = ["auto", 720, 1080, 1440, 2160, "source"];
function resolutionChoice(value, matchScreen) {
    if (value === undefined || value === null || value === "") return matchScreen === false ? "source" : "auto";
    const n = Number(value);
    if (RESOLUTIONS.indexOf(n) >= 0) return n;
    return RESOLUTIONS.indexOf(value) >= 0 ? value : "auto";
}
function resolutionFor(screenName, globalValue, perScreen, matchScreen) {
    const own = perScreen && perScreen[screenName];
    if (own !== undefined && own !== null && own !== "") return resolutionChoice(own, true);
    return resolutionChoice(globalValue, matchScreen);
}
function scaledPick(path, out, check, scale) {
    if (scale !== undefined) return scale ? out : path;
    if (check === undefined) return "";
    return check ? out : path;
}
function scaleTarget(choice, sw, sh) {
    if (!(sw > 0 && sh > 0) || choice === "source") return null;
    const h = typeof choice === "number" && RESOLUTIONS.indexOf(choice) >= 0 ? choice : 0;
    if (!h) return { w: sw, h: sh };
    return { w: Math.round(h * sw / sh / 2) * 2, h };
}
function coverHeight(vw, vh, sw, sh) {
    if (!(vw > 0 && vh > 0 && sw > 0 && sh > 0)) return 0;
    return Math.round(Math.min(vh, vw * sh / sw));
}

function qtVideo(o) {
    if (o.kind !== "video" || !o.allowed) return false;
    return o.backend === "qt" || (o.probed && !o.hasMpvpaper);
}

const PAUSE_MODES = ["never", "fullscreen", "windows"];
const IDLE_PAUSE_MINUTES = [0, 5, 15, 30];
function videoPaused(mode, s) {
    s = s || {};
    if (s.locked || s.performance || s.idle || s.dimming) return true;
    const m = PAUSE_MODES.indexOf(mode) >= 0 ? mode : "windows";
    if (m === "never") return false;
    if (m === "fullscreen") return !!s.fullscreen;
    return !!s.fullscreen || (s.windows || 0) > 0;
}
function mpvOptions(socket, fps, fit) {
    const f = Math.floor(Number(fps));
    return ["no-audio", "load-scripts=no", "loop", "hwdec=auto-safe", fit && fit !== "cover" ? "panscan=0.0" : "panscan=1.0", "profile=fast", "interpolation=no", "deband=no"]
        .concat(f > 0 ? ["vf=fps=" + f] : [])
        .concat(socket ? ["input-ipc-server=" + socket] : []).join(" ");
}

const FITS = ["cover", "contain", "blur"];
function fitFor(screenName, globalValue, perScreen) {
    const own = perScreen && perScreen[screenName];
    if (FITS.indexOf(own) >= 0) return own;
    return FITS.indexOf(globalValue) >= 0 ? globalValue : "cover";
}

function colorsNext(code, pending) { return code === 0 || !!pending; }

if (typeof module !== "undefined") module.exports = { parseSizeLines, meetsRes, FITS, fitFor, colorsNext, qtVideo, PAUSE_MODES, IDLE_PAUSE_MINUTES, videoPaused, mpvOptions, RESOLUTIONS, resolutionChoice, resolutionFor, scaledPick, scaleTarget, coverHeight, MPV_MIN_UPTIME, MPV_KILL_AFTER, MPV_REVEAL_AFTER, mpvStopDelay, mpvInit, mpvStep, mpvRevealDelay, RELEASE_MINUTES, RELEASE_DEFAULT, videoRelease, mpvCommandFor, kind, baseName, fold, fileUrl, filterItems, nextRotation, pushHistory, IMAGE_EXT, VIDEO_EXT, COLOR_BUCKETS, colorBucket, parseColorLines, currentFor, applyTo };
