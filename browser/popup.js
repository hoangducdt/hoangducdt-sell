"use strict";

const by = (id) => document.getElementById(id), say = (k) => chrome.i18n.getMessage(k);

for (const el of document.querySelectorAll("[data-t]")) el.textContent = say(el.dataset.t);

const SIZES = [0, 1, 5, 20, 100];
let tab = null, site = "";

for (const n of SIZES) by("smallest").append(new Option(n ? `${n} MB` : say("anySize"), String(n << 20)));

async function draw() {
    const s = await chrome.storage.local.get(SellRules.defaults);
    by("smallest").value = String(s.smallest);
    by("here").hidden = !site;
    by("here").firstElementChild.textContent = chrome.i18n.getMessage("optSite", [site]);
    by("site").checked = !s.skip.includes(site);
    by("catch").checked = s.catch;
    by("button").checked = s.button;
    by("unhide").hidden = !s.hidden.length;
}

for (const id of ["catch", "button"]) by(id).addEventListener("change", (e) => chrome.storage.local.set({ [id]: e.target.checked }));
by("unhide").addEventListener("click", async () => { await chrome.storage.local.set({ hidden: [] }); draw(); });

by("smallest").addEventListener("change", (e) => chrome.storage.local.set({ smallest: Number(e.target.value) }));
by("site").addEventListener("change", async (e) => {
    const { skip } = await chrome.storage.local.get(SellRules.defaults), rest = skip.filter((h) => h !== site);
    await chrome.storage.local.set({ skip: e.target.checked ? rest : [...rest, site] });
});

async function streams() {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    site = tab && SellRules.web(tab.url) ? SellRules.host(tab.url) : "";
    const key = `tab-${tab?.id}`, found = (await chrome.storage.session.get({ [key]: [] }))[key];
    by("streams").hidden = !found.length;
    by("streams").querySelector("ul").replaceChildren(...found.map((x) => {
        const row = document.createElement("li"), name = document.createElement("span"), get = document.createElement("button");
        name.textContent = SellRules.streamName(x.url);
        name.title = x.url;
        get.textContent = say("get");
        get.addEventListener("click", async () => {
            get.disabled = true;
            const r = await chrome.runtime.sendMessage({ ask: "stream", url: x.url, kind: x.kind, tab: tab.id }).catch(() => null);
            get.textContent = r?.ok ? "✓" : "!";
            get.title = r?.ok ? say("sent") : say(`why_${r?.why}`) || say("why_service");
        });
        row.append(name, get);
        return row;
    }));
}

chrome.runtime.sendMessage({ ask: "check" }).then((r) => {
    by("state").dataset.ok = r?.ok ? "yes" : "no";
    by("state").textContent = r?.ok ? say("ready") : say("why_host");
});
streams().then(draw);
