"use strict";

function make(pages) {
    const letters = [...new Set(pages.join("").replace(/\n/g, ""))], code = c => letters.indexOf(c) + 33;
    const hex = n => n.toString(16).padStart(2, "0"), n = pages.length, objs = [];
    const id = i => 10 + i * 3;
    const stream = text => `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
    const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def 1 begincodespacerange <00> <ff> endcodespacerange ${letters.length} beginbfchar\n`
        + letters.map(c => `<${hex(code(c))}> <${Buffer.from(c, "utf16le").swap16().toString("hex")}>`).join("\n") + "\nendbfchar endcmap end end";
    objs[1] = "<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R >>";
    objs[2] = `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => id(i) + " 0 R").join(" ")}] >>`;
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 4 0 R >>";
    objs[4] = stream(cmap);
    objs[5] = "<< /Type /Outlines /First 6 0 R /Last 6 0 R /Count 1 >>";
    objs[6] = `<< /Title (One) /Parent 5 0 R /Dest [${id(0)} 0 R /XYZ 0 700 0] /First 7 0 R /Last 7 0 R /Count 1 >>`;
    objs[7] = `<< /Title (Two) /Parent 6 0 R /Dest [${id(n - 1)} 0 R /XYZ 0 792 0] >>`;
    pages.forEach((text, i) => {
        const note = ` /Annots [<< /Type /Annot /Subtype /Link /Rect [100 100 200 120] /A << /S /URI /URI (https://example.org/x) >> >> << /Type /Annot /Subtype /Link /Rect [300 100 400 120] /Dest [${id(n - 1)} 0 R /XYZ 0 692 0] >>]`;
        objs[id(i)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${id(i) + 1} 0 R /Resources << /Font << /F 3 0 R >> >>${note} >>`;
        objs[id(i) + 1] = stream("BT /F 12 Tf 14 TL 72 720 Td " + text.split("\n").map(l => `<${[...l].map(c => hex(code(c))).join("")}> Tj T*`).join(" ") + " ET");
    });
    const parts = [Buffer.from("%PDF-1.4\n")], at = [];
    let size = parts[0].length;
    const push = b => { parts.push(b); size += b.length; };
    objs.forEach((o, i) => { at[i] = size; push(Buffer.from(`${i} 0 obj\n${o}\nendobj\n`, "latin1")); });
    const start = size;
    push(Buffer.from(`xref\n0 ${objs.length}\n` + Array.from({ length: objs.length }, (_, i) => at[i] === undefined ? "0000000000 65535 f \n" : String(at[i]).padStart(10, "0") + " 00000 n \n").join("")
        + `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`));
    return Buffer.concat(parts);
}
module.exports = { make };
