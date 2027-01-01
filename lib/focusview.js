function shift(top, height, viewTop, viewHeight, contentHeight, margin) {
    if (height > viewHeight) return viewTop;
    let y = viewTop;
    if (top - margin < viewTop) y = top - margin;
    else if (top + height + margin > viewTop + viewHeight) y = top + height + margin - viewHeight;
    return Math.max(0, Math.min(Math.max(0, contentHeight - viewHeight), y));
}

function textOf(item, depth) {
    if (!item || depth < 0) return "";
    const kids = item.children || [];
    const out = [];
    for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (!k || k.visible === false) continue;
        if (typeof k.text === "string" && k.text !== "" && k.font && k.icon === undefined) out.push(k.text);
        else { const t = textOf(k, depth - 1); if (t) out.push(t); }
    }
    return out.join(", ");
}

function inside(item, root) {
    for (let x = item; x; x = x.parent) if (x === root) return true;
    return false;
}

function tabbed(item) {
    for (let x = item; x; x = x.parent) if (x.activeFocusOnTab) return true;
    return false;
}

function fenced(item) {
    for (let x = item; x; x = x.parent) {
        const kids = x.children || [];
        for (let i = 0; i < kids.length; i++) if (kids[i] && kids[i].isFocusFence === true && kids[i].visible) return true;
    }
    return false;
}

function stops(root) {
    const out = [];
    for (let x = root.nextItemInFocusChain(true); x && x !== root && inside(x, root) && out.indexOf(x) < 0; x = x.nextItemInFocusChain(true)) out.push(x);
    return out;
}

function turn(list, last) {
    if (!list.length) return null;
    return list.length > 1 && last === list[0] ? list[list.length - 1] : list[0];
}

if (typeof module !== "undefined") module.exports = { shift, textOf, inside, tabbed, fenced, stops, turn };
