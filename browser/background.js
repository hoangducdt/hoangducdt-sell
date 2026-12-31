"use strict";

if (typeof importScripts === "function") importScripts("rules.js");

const HOST = "io.github.hoangducdt.sell_get";
const R = globalThis.SellRules || SellRules, api = R.api;
const badgeOf = api.action || api.browserAction;
const methods = new Map();

const settings = () => api.storage.local.get(R.defaults);

api.webRequest.onBeforeRequest.addListener((d) => {
    methods.set(d.url, d.method);
    if (methods.size > 500) methods.delete(methods.keys().next().value);
}, { urls: ["http://*/*", "https://*/*"], types: ["main_frame", "sub_frame", "other"] });

const spot = (tab) => `tab-${tab}`;

api.webRequest.onHeadersReceived.addListener(async (d) => {
    if (d.tabId < 0 || d.statusCode >= 400) return;
    const type = d.responseHeaders?.find((h) => h.name.toLowerCase() === "content-type")?.value;
    const kind = R.streamKind(d.url, type, d.type === "xmlhttprequest" && (d.statusCode === 206 || d.method === "POST"));
    if (!kind) return;
    const key = spot(d.tabId), had = (await api.storage.session.get({ [key]: [] }))[key];
    await api.storage.session.set({ [key]: R.remember(had, { url: d.url, kind, frame: d.frameId, film: /^video\//i.test(type || "") }) });
}, { urls: ["http://*/*", "https://*/*"], types: ["xmlhttprequest", "media", "other"] }, ["responseHeaders"]);

api.tabs.onUpdated.addListener((id, change) => { if (change.url) api.storage.session.remove(spot(id)); });
api.tabs.onRemoved.addListener((id) => api.storage.session.remove(spot(id)));

async function wishFor(m, from) {
    if (!m.video) return R.web(m.url) ? { url: m.url } : null;
    const key = spot(from.tab.id), seen = (await api.storage.session.get({ [key]: [] }))[key];
    return R.videoWish(R.web(m.url) ? m.url : "", R.bestStream(seen, from.frameId), from.frameId ? from.url : from.tab.url || from.url);
}

async function cookiesFor(url, storeId) {
    const query = { url };
    if (storeId) query.storeId = storeId;
    try {
        const list = await api.cookies.getAll(query), cookie = R.cookieLine(list), shared = R.cookieShared(list);
        return shared ? { cookie, shared } : { cookie };
    } catch { return { cookie: "" }; }
}

async function storeOf(tab) {
    if (!tab) return "";
    if (tab.cookieStoreId) return tab.cookieStoreId;
    const all = await api.cookies.getAllCookieStores();
    return all.find((s) => s.tabIds.includes(tab.id))?.id || "";
}

async function hand(url, { page = "", name = "", media, tab } = {}) {
    const visit = { agent: navigator.userAgent, ...await cookiesFor(url, await storeOf(tab)) };
    if (R.web(page)) visit.page = page;
    try {
        return await api.runtime.sendNativeMessage(HOST, { url, name, visit, media }) || { ok: false, why: "service" };
    } catch {
        return { ok: false, why: "host" };
    }
}

async function look(m, from) {
    const w = await wishFor(m, from);
    if (!w) return { ok: false, why: "link" };
    if (!w.media) return { ok: true, plain: true };
    if (m.ask === "plain") return { ok: true, plain: false };
    const visit = { agent: navigator.userAgent, ...await cookiesFor(w.url, await storeOf(from.tab)) };
    if (R.web(from.url)) visit.page = from.url;
    try { return await api.runtime.sendNativeMessage(HOST, { url: w.url, visit, media: {}, look: true }) || { ok: false, why: "service" }; } catch { return { ok: false, why: "host" }; }
}

async function badge(r) {
    await badgeOf.setBadgeBackgroundColor({ color: r.ok ? "#2e7d32" : "#c62828" });
    await badgeOf.setBadgeText({ text: r.ok ? "✓" : "!" });
    await api.storage.local.set({ last: r });
    setTimeout(() => badgeOf.setBadgeText({ text: "" }), 4000);
}

api.downloads.onCreated.addListener(async (item) => {
    if (item.state && item.state !== "in_progress") return;
    const link = item.finalUrl || item.url;
    if (!R.takes(item, await settings(), methods.get(link) || methods.get(item.url))) return;
    try { await api.downloads.pause(item.id); } catch { return; }
    const r = await hand(link, { page: item.referrer, name: R.leaf(item.filename) });
    if (r.ok) {
        await api.downloads.cancel(item.id).catch(() => {});
        const [now] = await api.downloads.search({ id: item.id }).catch(() => []);
        if (now?.state === "complete") await api.downloads.removeFile(item.id).catch(() => {});
        await api.downloads.erase({ id: item.id }).catch(() => {});
    } else {
        await api.downloads.resume(item.id).catch(() => {});
    }
    await badge(r);
});

async function menus() {
    await api.contextMenus.removeAll();
    api.contextMenus.create({ id: "link", title: api.i18n.getMessage("menuLink"), contexts: ["link"] });
    api.contextMenus.create({ id: "media", title: api.i18n.getMessage("menuMedia"), contexts: ["image", "video", "audio"] });
    api.contextMenus.create({ id: "page", title: api.i18n.getMessage("menuPage"), contexts: ["page"] });
}
api.runtime.onInstalled.addListener(menus);
if (api.browserAction) menus();

api.contextMenus.onClicked.addListener(async (info, tab) => {
    const page = info.frameUrl || info.pageUrl;
    const url = info.menuItemId === "link" ? info.linkUrl : info.srcUrl;
    const w = info.menuItemId === "page" ? { url: info.pageUrl, media: {} }
        : info.mediaType === "video" ? await wishFor({ video: true, url }, { tab, frameId: info.frameId || 0, url: page }) : { url };
    if (!w || !R.web(w.url)) return badge({ ok: false, why: "link" });
    await badge(await hand(w.url, { page, name: R.titleFor(w, tab), media: w.media && R.mediaOf(await settings()), tab }));
});

api.runtime.onMessage.addListener((m, from, answer) => {
    if (from.id !== api.runtime.id) return false;
    if ((m.ask === "look" || m.ask === "plain") && from.tab) {
        look(m, from).then(answer, () => answer({ ok: false, why: "service" }));
        return true;
    }
    if (m.ask === "media" && from.tab) {
        wishFor(m, from).then((w) => (w ? hand(w.url, { page: from.url, name: R.titleFor(w, from.tab), media: w.media && R.mediaOf(m.how || {}), tab: from.tab }) : { ok: false, why: "link" })).then(answer, () => answer({ ok: false, why: "service" }));
        return true;
    }
    if (m.ask === "stream" && !from.tab) {
        Promise.all([api.tabs.get(m.tab), settings()]).then(([tab, s]) => hand(m.url, { page: tab.url, name: R.leaf(tab.title), media: m.kind === "list" ? R.mediaOf(s) : undefined, tab }))
            .then(answer, () => answer({ ok: false, why: "service" }));
        return true;
    }
    if (m.ask === "check" && !from.tab) {
        api.runtime.sendNativeMessage(HOST, { url: "" }).then(answer, () => answer({ ok: false, why: "host" }));
        return true;
    }
    return false;
});
