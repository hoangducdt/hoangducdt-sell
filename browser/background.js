"use strict";

if (typeof importScripts === "function") importScripts("rules.js");

const HOST = "io.github.hoangducdt.sell_get";
const R = globalThis.SellRules || SellRules;
const methods = new Map();

const settings = () => chrome.storage.local.get(R.defaults);

chrome.webRequest.onBeforeRequest.addListener((d) => {
    methods.set(d.url, d.method);
    if (methods.size > 500) methods.delete(methods.keys().next().value);
}, { urls: ["http://*/*", "https://*/*"], types: ["main_frame", "sub_frame", "other"] });

const spot = (tab) => `tab-${tab}`;

chrome.webRequest.onHeadersReceived.addListener(async (d) => {
    if (d.tabId < 0 || d.statusCode >= 400) return;
    const type = d.responseHeaders?.find((h) => h.name.toLowerCase() === "content-type")?.value;
    const kind = R.streamKind(d.url, type);
    if (!kind) return;
    const key = spot(d.tabId), had = (await chrome.storage.session.get({ [key]: [] }))[key];
    await chrome.storage.session.set({ [key]: R.remember(had, { url: d.url, kind, frame: d.frameId }) });
}, { urls: ["http://*/*", "https://*/*"], types: ["xmlhttprequest", "media", "other"] }, ["responseHeaders"]);

chrome.tabs.onUpdated.addListener((id, change) => { if (change.url) chrome.storage.session.remove(spot(id)); });
chrome.tabs.onRemoved.addListener((id) => chrome.storage.session.remove(spot(id)));

async function wishFor(m, from) {
    if (!m.video) return R.web(m.url) ? { url: m.url } : null;
    const key = spot(from.tab.id), seen = (await chrome.storage.session.get({ [key]: [] }))[key];
    return R.videoWish(R.web(m.url) ? m.url : "", R.bestStream(seen, from.frameId), from.frameId ? from.url : from.tab.url || from.url);
}

async function cookiesFor(url, storeId) {
    const query = { url };
    if (storeId) query.storeId = storeId;
    try { return R.cookieLine(await chrome.cookies.getAll(query)); } catch { return ""; }
}

async function storeOf(tab) {
    if (!tab) return "";
    if (tab.cookieStoreId) return tab.cookieStoreId;
    const all = await chrome.cookies.getAllCookieStores();
    return all.find((s) => s.tabIds.includes(tab.id))?.id || "";
}

async function hand(url, { page = "", name = "", media, tab } = {}) {
    const visit = { agent: navigator.userAgent, cookie: await cookiesFor(url, await storeOf(tab)) };
    if (R.web(page)) visit.page = page;
    try {
        return await chrome.runtime.sendNativeMessage(HOST, { url, name, visit, media }) || { ok: false, why: "service" };
    } catch {
        return { ok: false, why: "host" };
    }
}

async function badge(r) {
    await chrome.action.setBadgeBackgroundColor({ color: r.ok ? "#2e7d32" : "#c62828" });
    await chrome.action.setBadgeText({ text: r.ok ? "✓" : "!" });
    await chrome.storage.local.set({ last: r });
    setTimeout(() => chrome.action.setBadgeText({ text: "" }), 4000);
}

chrome.downloads.onCreated.addListener(async (item) => {
    if (item.state && item.state !== "in_progress") return;
    const link = item.finalUrl || item.url;
    if (!R.takes(item, await settings(), methods.get(link) || methods.get(item.url))) return;
    try { await chrome.downloads.pause(item.id); } catch { return; }
    const r = await hand(link, { page: item.referrer, name: R.leaf(item.filename) });
    if (r.ok) {
        await chrome.downloads.cancel(item.id).catch(() => {});
        const [now] = await chrome.downloads.search({ id: item.id }).catch(() => []);
        if (now?.state === "complete") await chrome.downloads.removeFile(item.id).catch(() => {});
        await chrome.downloads.erase({ id: item.id }).catch(() => {});
    } else {
        await chrome.downloads.resume(item.id).catch(() => {});
    }
    await badge(r);
});

chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({ id: "link", title: chrome.i18n.getMessage("menuLink"), contexts: ["link"] });
        chrome.contextMenus.create({ id: "media", title: chrome.i18n.getMessage("menuMedia"), contexts: ["image", "video", "audio"] });
        chrome.contextMenus.create({ id: "page", title: chrome.i18n.getMessage("menuPage"), contexts: ["page"] });
    });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    const page = info.frameUrl || info.pageUrl;
    const url = info.menuItemId === "link" ? info.linkUrl : info.srcUrl;
    const w = info.menuItemId === "page" ? { url: info.pageUrl, media: {} }
        : info.mediaType === "video" ? await wishFor({ video: true, url }, { tab, frameId: info.frameId || 0, url: page }) : { url };
    if (!w || !R.web(w.url)) return badge({ ok: false, why: "link" });
    await badge(await hand(w.url, { page, name: w.media ? R.leaf(tab?.title) : "", media: w.media, tab }));
});

chrome.runtime.onMessage.addListener((m, from, answer) => {
    if (from.id !== chrome.runtime.id) return false;
    if (m.ask === "media" && from.tab) {
        wishFor(m, from).then((w) => (w ? hand(w.url, { page: from.url, name: w.media ? R.leaf(from.tab.title) : "", media: w.media, tab: from.tab }) : { ok: false, why: "link" })).then(answer, () => answer({ ok: false, why: "service" }));
        return true;
    }
    if (m.ask === "stream" && !from.tab) {
        chrome.tabs.get(m.tab).then((tab) => hand(m.url, { page: tab.url, name: R.leaf(tab.title), media: m.kind === "list" ? {} : undefined, tab }))
            .then(answer, () => answer({ ok: false, why: "service" }));
        return true;
    }
    if (m.ask === "check" && !from.tab) {
        chrome.runtime.sendNativeMessage(HOST, { url: "" }).then(answer, () => answer({ ok: false, why: "host" }));
        return true;
    }
    return false;
});
