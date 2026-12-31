"use strict";

const api = SellRules.api, by = (id) => document.getElementById(id), say = (k) => api.i18n.getMessage(k);

for (const el of document.querySelectorAll("[data-t]")) el.textContent = say(el.dataset.t);

const SIZES = [0, 1, 5, 20, 100];
let tab = null, site = "";

for (const n of SIZES) by("smallest").append(new Option(n ? `${n} MB` : say("anySize"), String(n << 20)));

for (const [v, name] of [[0, say("best")], ...SellRules.usual.map((h) => [h, `${h}p`]), [-1, say("audioOnly")]]) by("quality").append(new Option(name, String(v)));

async function draw() {
    const s = await api.storage.local.get(SellRules.defaults), audio = s.quality < 0;
    if (!by("quality").querySelector(`option[value="${Number(s.quality)}"]`)) by("quality").append(new Option(`${Number(s.quality)}p`, String(s.quality)));
    by("quality").value = String(s.quality);
    by("form").replaceChildren(...(audio ? SellRules.sounds : SellRules.boxes).map((x) => new Option(x ? x.toUpperCase() : say(audio ? "asIs" : "auto"), x)));
    by("form").value = audio ? s.sound : s.box;
    by("smallest").value = String(s.smallest);
    by("here").hidden = !site;
    by("here").firstElementChild.textContent = api.i18n.getMessage("optSite", [site]);
    by("site").checked = !s.skip.includes(site);
    by("catch").checked = s.catch;
    by("button").checked = s.button;
    by("unhide").hidden = !s.hidden.length;
}

for (const id of ["catch", "button"]) by(id).addEventListener("change", (e) => api.storage.local.set({ [id]: e.target.checked }));
by("unhide").addEventListener("click", async () => { await api.storage.local.set({ hidden: [] }); draw(); });

by("smallest").addEventListener("change", (e) => api.storage.local.set({ smallest: Number(e.target.value) }));
by("quality").addEventListener("change", async (e) => { await api.storage.local.set({ quality: Number(e.target.value) }); draw(); });
by("form").addEventListener("change", (e) => api.storage.local.set({ [Number(by("quality").value) < 0 ? "sound" : "box"]: e.target.value }));
by("site").addEventListener("change", async (e) => {
    const { skip } = await api.storage.local.get(SellRules.defaults), rest = skip.filter((h) => h !== site);
    await api.storage.local.set({ skip: e.target.checked ? rest : [...rest, site] });
});

async function streams() {
    [tab] = await api.tabs.query({ active: true, currentWindow: true });
    site = tab && SellRules.web(tab.url) ? SellRules.host(tab.url) : "";
    const key = `tab-${tab?.id}`, found = (await api.storage.session.get({ [key]: [] }))[key];
    by("streams").hidden = !found.length;
    by("streams").querySelector("ul").replaceChildren(...found.map((x) => {
        const row = document.createElement("li"), name = document.createElement("span"), get = document.createElement("button");
        name.textContent = SellRules.streamName(x.url);
        name.title = x.url;
        get.textContent = say("get");
        get.addEventListener("click", async () => {
            get.disabled = true;
            const r = await api.runtime.sendMessage({ ask: "stream", url: x.url, kind: x.kind, tab: tab.id }).catch(() => null);
            get.textContent = r?.ok ? "✓" : "!";
            get.title = r?.ok ? say("sent") : say(`why_${r?.why}`) || say("why_service");
        });
        row.append(name, get);
        return row;
    }));
}

api.runtime.sendMessage({ ask: "check" }).then((r) => {
    by("state").dataset.ok = r?.ok ? "yes" : "no";
    by("state").textContent = r?.ok ? say("ready") : say("why_host");
});
streams().then(draw);
