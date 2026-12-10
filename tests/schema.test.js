const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/schema.js");

const schema = {
    $defs: { rule: { type: "string", description: "A rule" } },
    properties: {
        model: { type: "string", description: "Override the default model. Second sentence." },
        verbose: { type: "boolean" },
        cleanupPeriodDays: { type: "integer", description: "Days" },
        editorMode: { type: "string", enum: ["normal", "vim"] },
        theme: { anyOf: [{ type: "string", enum: ["auto", "dark"] }, { type: "string", pattern: "^custom:" }] },
        dirs: { type: "array", items: { $ref: "#/$defs/rule" } },
        perms: { type: "object", properties: { allow: { type: "array", items: { type: "string" } } } },
        both: { type: ["string", "null"] }
    }
};

test("fields: flattened kind, enum, short description", () => {
    const f = S.fields(schema);
    const by = k => f.find(x => x.key === k);
    assert.equal(by("model").kind, "string");
    assert.equal(by("model").desc, "Override the default model.");
    assert.equal(by("verbose").kind, "boolean");
    assert.equal(by("cleanupPeriodDays").kind, "number");
    assert.deepEqual([by("editorMode").kind, by("editorMode").enum], ["enum", ["normal", "vim"]]);
    assert.deepEqual([by("theme").kind, by("theme").enum], ["enum", ["auto", "dark"]]);    // anyOf: enum branch, free text allowed
    assert.equal(by("theme").free, true);
    assert.equal(by("dirs").kind, "list");
    assert.equal(by("perms").kind, "object");
    assert.deepEqual(by("perms").children.map(c => [c.key, c.kind]), [["allow", "list"]]);
    assert.equal(by("both").kind, "string");
    assert.deepEqual(f.map(x => x.key), ["model", "verbose", "cleanupPeriodDays", "editorMode", "theme", "dirs", "perms", "both"]);
});

test("search matches key and description, case-insensitive", () => {
    const f = S.fields(schema);
    assert.deepEqual(S.search(f, "VIM").map(x => x.key), ["editorMode"]);
    assert.deepEqual(S.search(f, "model").map(x => x.key), ["model"]);
    assert.equal(S.search(f, "").length, f.length);
});

test("review: schema default is kept on the field", () => {
    const f = S.fields({ properties: { a: { type: "boolean", default: true }, b: { type: "boolean" } } });
    assert.equal(f[0].def, true);
    assert.equal(f[1].def, undefined);
    assert.equal(S.isSchema({ properties: { a: {}, b: {} } }), false);
    assert.equal(S.isSchema({ $schema: "x", properties: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ["k" + i, {}])) }), true);
    assert.equal(S.isSchema({}), false);
});
