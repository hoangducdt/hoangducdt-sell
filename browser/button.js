"use strict";

(() => {
    const R = SellRules, api = R.api, say = (k) => api.i18n.getMessage(k);
    let on = false, target = null, bar = null, label = null, holder = null, timer = 0, busy = false, menu = null, open = 0, turn = 0;

    const CSS = `:host{all:initial}
.bar{position:fixed;display:flex;align-items:center;height:32px;border-radius:9px;background:#26262aee;color:#fff;
font:600 13px system-ui,sans-serif;box-shadow:0 2px 10px #0008;border:1px solid #ffffff22;z-index:2147483647;user-select:none}
button{all:unset;display:flex;align-items:center;gap:8px;height:100%;padding:0 12px;cursor:pointer;border-radius:8px;white-space:nowrap}
button:hover,button:focus-visible{background:#ffffff1f}
.shut{padding:0 9px;border-left:1px solid #ffffff22}
.menu{position:fixed;box-sizing:border-box;width:300px;border-radius:9px;background:#26262af7;color:#fff;font:600 13px system-ui,sans-serif;
box-shadow:0 2px 10px #0008;border:1px solid #ffffff22;z-index:2147483647;user-select:none;padding:12px}
.menu:empty{display:none}
.head{color:#ffffffb0;font-weight:500;font-size:12px;margin:0 0 6px}
.row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.row button{height:28px;padding:0 10px;border:1px solid #ffffff33}
.row button[aria-pressed=true]{background:#fff;color:#1b1b1f}
.menu .go{height:34px;justify-content:center;background:#ffffff2b}
svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}`;

    const icon = (d) => {
        const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
        s.setAttribute("viewBox", "0 0 16 16");
        p.setAttribute("d", d);
        s.append(p);
        return s;
    };

    const hide = () => { clearTimeout(timer); shutMenu(); if (holder) holder.remove(); target = null; busy = false; };

    async function send(m) {
        busy = true;
        const r = await api.runtime.sendMessage(m).catch(() => null);
        label.textContent = r?.ok ? say("sent") : say(`why_${r?.why}`) || say("why_service");
        timer = setTimeout(hide, 1800);
    }

    const shutMenu = () => { open = 0; if (menu) menu.replaceChildren(); };

    function chips(title, list, value, pick) {
        const box = document.createElement("div"), head = document.createElement("div"), row = document.createElement("div");
        head.className = "head";
        head.textContent = title;
        row.className = "row";
        for (const [v, name] of list) {
            const b = document.createElement("button");
            b.textContent = name;
            b.setAttribute("aria-pressed", String(v === value));
            b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (e.isTrusted) pick(v); });
            row.append(b);
        }
        box.append(head, row);
        return box;
    }

    async function openMenu(url) {
        const mine = open = ++turn, how = await api.storage.local.get({ quality: 0, box: "", sound: "" });
        let found = null, note = say("looking");
        const draw = () => {
            if (open !== mine) return;
            const go = document.createElement("button"), said = document.createElement("div"), audio = how.quality < 0;
            const known = found ? R.heights(found) : R.usual;
            const list = [[0, say("best")], ...known.map((h) => [h, `${h}p`]), [-1, say("audioOnly")]];
            if (!list.some(([v]) => v === how.quality)) how.quality = known.find((h) => h <= how.quality) || 0;
            const change = (k) => (v) => { how[k] = v; draw(); };
            go.className = "go";
            go.append(icon("M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10"), say("get"));
            go.addEventListener("click", (e) => {
                e.preventDefault(); e.stopPropagation();
                if (!e.isTrusted || busy) return;
                api.storage.local.set(how);
                shutMenu();
                send({ ask: "media", url, video: true, how });
            });
            said.className = "head";
            said.textContent = note;
            menu.replaceChildren(chips(say("quality"), list, how.quality, change("quality")),
                audio ? chips(say("format"), R.sounds.map((x) => [x, x ? x.toUpperCase() : say("asIs")]), how.sound, change("sound"))
                    : chips(say("format"), R.boxes.map((x) => [x, x ? x.toUpperCase() : say("auto")]), how.box, change("box")), said, go);
            const b = bar.getBoundingClientRect(), m = menu.getBoundingClientRect();
            menu.style.left = `${Math.max(8, Math.min(b.right - m.width, innerWidth - m.width - 8))}px`;
            menu.style.top = `${Math.max(8, Math.min(b.bottom + 6, innerHeight - m.height - 8))}px`;
        };
        draw();
        const r = await api.runtime.sendMessage({ ask: "look", url, video: true }).catch(() => null);
        found = r?.ok ? r.found : null;
        note = r?.ok ? "" : say(`why_${r?.why}`) || say("lookFailed");
        draw();
    }

    function build() {
        holder = document.createElement("div");
        const root = holder.attachShadow({ mode: "closed" });
        const css = new CSSStyleSheet();
        css.replaceSync(CSS);
        root.adoptedStyleSheets = [css];
        bar = document.createElement("div");
        bar.className = "bar";
        const get = document.createElement("button"), shut = document.createElement("button");
        label = document.createElement("span");
        get.append(icon("M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10"), label);
        shut.className = "shut";
        shut.title = say("hideHere");
        shut.append(icon("M4 4l8 8M12 4l-8 8"));
        bar.append(get, shut);
        root.append(bar);
        menu = document.createElement("div");
        menu.className = "menu";
        root.append(menu);
        get.addEventListener("click", async (e) => {
            e.preventDefault(); e.stopPropagation();
            if (!e.isTrusted || busy || !target) return;
            if (open) { shutMenu(); return; }
            const url = R.mediaLink(target, document.baseURI), video = /^video$/i.test(target.tagName);
            if (!url && !video) return;
            if (!video) { send({ ask: "media", url, video }); return; }
            busy = true;
            const r = await api.runtime.sendMessage({ ask: "plain", url, video }).catch(() => null);
            busy = false;
            if (!r?.ok || r.plain) send({ ask: "media", url, video });
            else openMenu(url);
        });
        shut.addEventListener("click", async (e) => {
            e.preventDefault(); e.stopPropagation();
            if (!e.isTrusted) return;
            const { hidden } = await api.storage.local.get(R.defaults);
            await api.storage.local.set({ hidden: [...new Set([...hidden, location.hostname])] });
        });
        holder.addEventListener("pointerenter", () => clearTimeout(timer));
        holder.addEventListener("pointerleave", () => leave());
    }

    const leave = () => { if (!busy && !open) { clearTimeout(timer); timer = setTimeout(hide, 350); } };

    function show(el) {
        if (open && target !== el) return;
        if (!bar) build();
        clearTimeout(timer);
        if (target !== el) { target = el; busy = false; label.textContent = say("button"); }
        if (!holder.isConnected) (document.fullscreenElement || document.documentElement).append(holder);
        const p = R.place(el.getBoundingClientRect(), { width: innerWidth, height: innerHeight }, bar.getBoundingClientRect());
        bar.style.left = `${p.left}px`;
        bar.style.top = `${p.top}px`;
    }

    const under = (x, y) => document.elementsFromPoint(x, y).find((el) => {
        if (!/^(img|video|audio)$/i.test(el.tagName)) return false;
        const b = el.getBoundingClientRect();
        return R.bigEnough(el.tagName.toLowerCase(), b.width, b.height) && (/^video$/i.test(el.tagName) || R.mediaLink(el, document.baseURI));
    });

    let last = 0;
    addEventListener("pointermove", (e) => {
        if (!on || e.timeStamp - last < 80 || e.composedPath()[0] === holder || e.target === holder) return;
        last = e.timeStamp;
        const el = under(e.clientX, e.clientY);
        if (el) show(el); else if (target) leave();
    }, { passive: true, capture: true });
    addEventListener("scroll", () => { if (!busy && !open) hide(); }, { passive: true, capture: true });

    addEventListener("pointerdown", (e) => { if (open && e.target !== holder) hide(); }, { capture: true });
    addEventListener("keydown", (e) => { if (open && e.key === "Escape") { e.stopPropagation(); hide(); } }, { capture: true });

    const load = async () => {
        const s = await api.storage.local.get(R.defaults);
        on = s.button && !s.hidden.includes(location.hostname);
        if (!on) hide();
    };
    api.storage.onChanged.addListener(load);
    load();
})();
