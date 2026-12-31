"use strict";

const SellRules = (() => {
    const api = globalThis.chrome?.runtime?.getManifest?.().manifest_version === 2 ? globalThis.browser : globalThis.chrome;

    const web = (link) => {
        try { return ["http:", "https:"].includes(new URL(link).protocol); } catch { return false; }
    };

    const absolute = (link, base) => {
        try { return new URL(link, base).href; } catch { return ""; }
    };

    const largest = (srcset, base) => {
        let best = "", most = 0;
        for (const m of String(srcset || "").matchAll(/([^\s,]\S*[^\s,])(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g)) {
            const size = m[2] ? Number(m[2]) * (m[3] === "x" ? 1000 : 1) : 1000;
            if (size > most) { most = size; best = absolute(m[1], base); }
        }
        return best;
    };

    const mediaLink = (el, base) => {
        const tag = String(el.tagName).toLowerCase();
        const options = tag === "img"
            ? [largest(el.srcset, base), el.currentSrc, el.src]
            : [el.currentSrc, el.src, ...Array.from(el.querySelectorAll ? el.querySelectorAll("source") : [], (s) => s.src)];
        return options.map((o) => (o ? absolute(o, base) : "")).find(web) || "";
    };

    const bigEnough = (tag, w, h) => (tag === "audio" ? w > 0 : w >= 120 && h >= 80);

    const place = (box, view, size) => {
        const right = Math.min(box.right, view.width), top = Math.max(box.top, 0);
        return {
            left: Math.max(0, Math.min(right - size.width - 8, view.width - size.width)),
            top: Math.max(0, Math.min(top + 8, view.height - size.height)),
        };
    };

    const streamKind = (link, type, piece) => {
        const t = String(type || "").split(";")[0].trim().toLowerCase();
        let path = "";
        try { path = new URL(link).pathname.toLowerCase(); } catch { return ""; }
        if (/mpegurl$/.test(t) || /\.m3u8$/.test(path)) return "list";
        if (t === "application/dash+xml" || /\.mpd$/.test(path)) return "list";
        if (piece || /\/videoplayback$/.test(path)) return "";
        if (/^(video|audio)\//.test(t) && !/\.(ts|m4s|aac|vtt)$/.test(path) && t !== "video/mp2t" && t !== "video/iso.segment") return "file";
        return "";
    };

    const remember = (list, found, most = 20) => [...list.filter((x) => x.url !== found.url), found].slice(-most);

    const bestStream = (list, frame) => {
        const near = list.filter((x) => x.frame === frame), from = near.length ? near : list;
        return from.find((x) => x.kind === "list") || from.findLast((x) => x.kind === "file" && x.film) || null;
    };

    const videoWish = (direct, stream, page) => {
        if (direct) return { url: direct };
        if (stream) return stream.kind === "list" ? { url: stream.url, media: {} } : { url: stream.url };
        return web(page) ? { url: page, media: {} } : null;
    };

    const cookieLine = (list) => {
        const seen = new Set();
        return list.slice().sort((a, b) => (b.path || "").length - (a.path || "").length)
            .filter((c) => !seen.has(c.name) && seen.add(c.name)).map((c) => `${c.name}=${c.value}`).join("; ");
    };

    const cookieShared = (list) => fits(list.filter((c) => c.domain && !/[\t\r\n]/.test(c.name + c.value + c.path)).sort((a, b) => (b.path || "").length - (a.path || "").length)
        .map((c) => [(c.hostOnly ? "=" : "") + c.domain.replace(/^\./, ""), c.path || "/", c.secure ? "1" : "", `${c.name}=${c.value}`].join("\t")).join("\n"));

    const SHARED_MAX = 65536;
    const fits = (text) => (new TextEncoder().encode(text).length <= SHARED_MAX ? text : "");

    const leaf = (name) => String(name || "").split(/[\\/]/).pop();

    const titleFor = (wish, tab) => (wish.media && wish.url !== tab?.url ? leaf(tab?.title) : "");

    const host = (link) => { try { return new URL(link).hostname; } catch { return ""; } };

    const streamName = (link) => {
        try { return decodeURIComponent(new URL(link).pathname.split("/").filter(Boolean).pop() || new URL(link).hostname); } catch { return String(link); }
    };

    const takes = (item, settings, method) => {
        const link = item.finalUrl || item.url;
        if (!settings.catch || item.incognito || item.byExtensionId || !web(link)) return false;
        if (method && method !== "GET") return false;
        if (settings.skip.includes(host(item.referrer) || host(link))) return false;
        const size = Math.max(item.fileSize || 0, item.totalBytes || 0);
        return size <= 0 || size >= settings.smallest;
    };

    const boxes = ["", "mp4", "mkv", "webm"], sounds = ["", "mp3", "m4a", "opus", "flac", "wav"], usual = [2160, 1440, 1080, 720, 480, 360];

    const heights = (found) => {
        const real = (found?.heights || []).filter((h) => Number.isInteger(h) && h > 0);
        return [...new Set(real.length ? real : usual)].sort((a, b) => b - a);
    };

    const mediaOf = (s) => {
        const q = Number(s.quality) || 0, m = {};
        if (q) m.quality = q;
        if (q < 0) { if (sounds.includes(s.sound) && s.sound) m.sound = s.sound; } else if (boxes.includes(s.box) && s.box) m.box = s.box;
        return m;
    };

    const defaults = { catch: true, button: true, smallest: 1 << 20, hidden: [], skip: [], quality: 0, box: "", sound: "" };

    return { api, web, absolute, largest, mediaLink, bigEnough, place, streamKind, remember, bestStream, videoWish, cookieLine, cookieShared, leaf, titleFor, host, streamName, takes, boxes, sounds, usual, heights, mediaOf, defaults };
})();

if (typeof module !== "undefined") module.exports = SellRules;
