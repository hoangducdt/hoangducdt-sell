"use strict";

if (typeof importScripts === "function") importScripts("rules.js");

const HOST = "io.github.hoangducdt.sell_get";
const R = globalThis.SellRules || SellRules;
const methods = new Map();
const ours = new Set();

const settings = () => chrome.storage.local.get(R.defaults);

chrome.webRequest.onBeforeRequest.addListener((d) => {
    methods.set(d.url, d.method);
    if (methods.size > 500) methods.delete(methods.keys().next().value);
}, { urls: ["http://*/*", "https://*/*"], types: ["main_frame", "sub_frame", "other"] });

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

async function hand(url, { page = "", name = "", tab } = {}) {
    const visit = { agent: navigator.userAgent, cookie: await cookiesFor(url, await storeOf(tab)) };
    if (R.web(page)) visit.page = page;
    try {
        return await chrome.runtime.sendNativeMessage(HOST, { url, name, visit }) || { ok: false, why: "service" };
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
    if (ours.has(item.url)) return;
    if (item.state && item.state !== "in_progress") return;
    const link = item.finalUrl || item.url;
    if (!R.takes(item, await settings(), methods.get(link) || methods.get(item.url))) return;
    try { await chrome.downloads.pause(item.id); } catch { return; }
    const r = await hand(link, { page: item.referrer, name: R.leaf(item.filename) });
    if (r.ok) {
        await chrome.downloads.cancel(item.id).catch(() => {});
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
    });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    const url = info.menuItemId === "link" ? info.linkUrl : info.srcUrl;
    if (!R.web(url)) return badge({ ok: false, why: "link" });
    await badge(await hand(url, { page: info.frameUrl || info.pageUrl, tab }));
});

chrome.runtime.onMessage.addListener((m, from, answer) => {
    if (from.id !== chrome.runtime.id) return false;
    if (m.ask === "media" && from.tab && R.web(m.url)) {
        hand(m.url, { page: from.url, tab: from.tab }).then(answer);
        return true;
    }
    if (m.ask === "check" && !from.tab) {
        chrome.runtime.sendNativeMessage(HOST, { url: "" }).then(answer, () => answer({ ok: false, why: "host" }));
        return true;
    }
    return false;
});
