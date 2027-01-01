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

if (typeof module !== "undefined") module.exports = { shift, textOf };
