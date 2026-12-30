"use strict";

const by = (id) => document.getElementById(id), say = (k) => chrome.i18n.getMessage(k);

for (const el of document.querySelectorAll("[data-t]")) el.textContent = say(el.dataset.t);

async function draw() {
    const s = await chrome.storage.local.get(SellRules.defaults);
    by("catch").checked = s.catch;
    by("button").checked = s.button;
    by("unhide").hidden = !s.hidden.length;
}

for (const id of ["catch", "button"]) by(id).addEventListener("change", (e) => chrome.storage.local.set({ [id]: e.target.checked }));
by("unhide").addEventListener("click", async () => { await chrome.storage.local.set({ hidden: [] }); draw(); });

chrome.runtime.sendMessage({ ask: "check" }).then((r) => {
    by("state").dataset.ok = r?.ok ? "yes" : "no";
    by("state").textContent = r?.ok ? say("ready") : say("why_host");
});
draw();
