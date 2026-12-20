// ESLint (CI job `lint`): lib/*.js runs both in QML (plain script, no modules) and in node (the tests);
// tests and scripts are node CommonJS.
const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
    { ignores: ["temp/**", ".superpowers/**", "node_modules/**"] },
    js.configs.recommended,
    {
        files: ["**/*.js"],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "commonjs",
            globals: { ...globals.node },
        },
        rules: {
            "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
            // terminal / Unicode parsing matches control characters on purpose
            "no-control-regex": "off",
        },
    },
    {
        // QML JavaScript (a plain script, no modules): top-level functions are the file's API, used from
        // QML and exported to node at the end (`if (typeof module !== "undefined") module.exports = …`)
        files: ["lib/**/*.js", "sddm/**/*.js", "scripts/settingsindex.tail.js"],
        languageOptions: { sourceType: "script", globals: { Qt: "readonly", console: "readonly", module: "writable" } },
        rules: { "no-unused-vars": ["error", { vars: "local", args: "none", caughtErrors: "none" }] },
    },
    { files: ["site/app.js"], languageOptions: { sourceType: "script", globals: { ...globals.browser } } },
    // appended after the generated ENTRIES (scripts/gen-settings-index.js)
    { files: ["scripts/settingsindex.tail.js"], languageOptions: { globals: { ENTRIES: "readonly" } } },
];
