(function () {
    const root = document.documentElement;
    let saved = null;
    try { saved = localStorage.getItem("palette"); } catch (e) { }
    if (saved) root.dataset.palette = saved;

    document.addEventListener("DOMContentLoaded", () => {
        const set = document.querySelector(".palettes");
        if (set) {
            set.hidden = false;
            for (const i of set.querySelectorAll("input")) {
                i.checked = i.value === (saved || "sunset");
                i.addEventListener("change", () => {
                    root.dataset.palette = i.value;
                    try { localStorage.setItem("palette", i.value); } catch (e) { }
                });
            }
        }
        for (const box of document.querySelectorAll(".code")) {
            if (!navigator.clipboard) continue;
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = box.dataset.copy;
            b.setAttribute("aria-live", "polite");
            b.addEventListener("click", () => navigator.clipboard.writeText(box.querySelector("code").textContent).then(() => {
                b.textContent = box.dataset.copied;
                setTimeout(() => { b.textContent = box.dataset.copy; }, 2000);
            }, () => { }));
            box.append(b);
        }
    });
})();
